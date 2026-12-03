import asyncio
import random
import uuid
from datetime import datetime, timezone
from typing import List, Dict, Any, Optional, Union
from fastapi import HTTPException
from loguru import logger

from src.core.datetime import parse_reset_time_to_utc

from src.flashcard.models.flashcard_models import (
    FlashcardSetCreate,
    FlashcardSetUpdate,
    FlashcardSetResponse,
    FlashcardSessionStartResponse,
    SubmitAnswerRequest,
    SubmitAnswerResponse,
    SessionCompletedRequest,
    SessionCompletedResponse,
    AIGenerateRequest,
    FlashcardCard,
    FlashcardSettings,
    FlashcardInitRequest,
    RepetitionScheduleResponse,
    UpdateRepetitionScheduleRequest,
    RepetitionLoopItem,
    LeitnerConfig,
)
from src.flashcard.repositories.flashcard_repository import FlashcardRepository
from src.flashcard.engines.scoring_engine import ScoringEngine
from src.flashcard.engines.dynamic_generator import DynamicGenerator
from src.flashcard.engines.ai_generator import AIFlashcardGenerator
from src.shared.translate.definition_translator import translate_definitions_batch


class FlashcardService:
    """
    Nghiệp vụ cốt lõi của module Flashcard:
    - Quản lý bộ thẻ (Public, Private với mã mời / invite list)
    - Tạo nội dung (Manual, AI-gen, User dynamic Leitner, System dynamic)
    - Quản lý phiên học, lượt chơi mỗi ngày (reset 07:00), khung giờ mở/đóng
    - Chấm điểm & phân cấp bài tập theo ngưỡng thông thạo & ghi nhận từ vựng
    """

    def __init__(self, repo: Optional[FlashcardRepository] = None):
        self.repo = repo or FlashcardRepository()
        self.ai_generator = AIFlashcardGenerator()

    # ── FLASHCARD SET CRUD ───────────────────────────────────────────────────

    async def list_sets(self, user_id: Optional[str] = None) -> List[Dict[str, Any]]:
        """Lấy danh sách các bộ flashcard công khai hoặc bộ private được quyền truy cập."""
        sets = await self.repo.get_all_sets(user_id=user_id)
        if not sets:
            # Seed bộ thẻ mặc định ban đầu nếu hệ thống chưa có
            default_set = await self._seed_default_set()
            sets = [default_set]
        return sets

    async def get_set_by_id(self, set_id: str, user_id: Optional[str] = None) -> Dict[str, Any]:
        """Lấy chi tiết một bộ flashcard, kiểm tra quyền riêng tư (Private)."""
        card_set = await self.repo.get_set_by_id(set_id)
        if not card_set:
            raise HTTPException(status_code=404, detail="Không tìm thấy bộ flashcard này.")

        # Kiểm tra tính riêng tư
        is_public = card_set.get("is_public", True)
        creator_id = card_set.get("creator_id")
        allowed_users = card_set.get("allowed_user_ids") or []

        if not is_public:
            if not user_id or (user_id != creator_id and user_id not in allowed_users):
                raise HTTPException(
                    status_code=403,
                    detail="Bộ thẻ này là riêng tư (Private). Bạn cần có mã mời hoặc được người tạo cấp quyền."
                )

        return card_set

    async def initialize_flashcard(
        self,
        req: FlashcardInitRequest,
        creator_id: Optional[str] = None
    ) -> Dict[str, Any]:
        """
        Khởi tạo bộ flashcard theo các chế độ (system_dynamic, user_dynamic, default_seed, manual):
        - Tự động lấy cấu hình khoảng cách box ôn tập từ repetition_loops trong database
        - Thiết lập cài đặt thời gian, số lượng câu, dạng câu hỏi phù hợp
        - Lưu trữ đồng bộ vào database
        """
        # 1. Lấy cấu hình space repetition từ bảng repetition_loops trong database
        loops = await self.repo.get_repetition_loops()
        db_boxes = [l["day_repetition"] for l in loops]

        leitner_cfg = req.leitner_config or LeitnerConfig()
        if req.use_db_spaced_repetition or not leitner_cfg.boxes:
            leitner_cfg.boxes = db_boxes

        mode = req.mode.lower()
        title = req.title
        description = req.description or ""
        set_type = "manual"
        is_dynamic = False
        cards: List[FlashcardCard] = []

        if mode == "system_dynamic":
            set_type = "system_dynamic"
            is_dynamic = True
            title = title or "Bộ Thẻ Ôn Tập Hệ Thống (System Dynamic Leitner)"
            description = description or "Bộ thẻ tạo câu hỏi động từ kho từ vựng toàn hệ thống, tự động điều chỉnh theo thuật toán Leitner Space Repetition."
        elif mode == "user_dynamic":
            set_type = "user_dynamic"
            is_dynamic = True
            title = title or "Bộ Thẻ Cá Nhân Hóa (User Data Leitner SRS)"
            description = description or "Bộ thẻ tạo câu hỏi động từ kho từ vựng và lịch sử dịch của bạn, tự động ưu tiên ôn tập theo Leitner Box."
        elif mode == "default_seed":
            # Khởi tạo bộ thẻ mẫu cơ bản
            return await self._seed_default_set()
        else:
            set_type = "manual"
            is_dynamic = False
            title = title or "Bộ Flashcard Tự Chọn"
            description = description or "Bộ thẻ flashcard tự nhập liệu nội dung từ vựng."

        settings = FlashcardSettings(
            total_cards=req.total_cards,
            allowed_task_types=req.allowed_task_types or ["choice", "fill", "complete"],
            time_limit_mode=req.time_limit_mode,
            per_card_timer=req.per_card_timer,
            # user_dynamic là bộ thẻ cá nhân của user — không giới hạn lượt ngày
            daily_limit=0 if mode == "user_dynamic" else req.daily_limit,
            reset_time=req.reset_time,
            event_start_at=req.event_start_at,
            event_end_at=req.event_end_at,
            leitner_config=leitner_cfg
        )

        create_data = FlashcardSetCreate(
            title=title,
            description=description,
            is_public=req.is_public,
            set_type=set_type,
            settings=settings,
            cards=cards
        )
        return await self.create_set(create_data, creator_id=creator_id)

    async def create_set(self, data: FlashcardSetCreate, creator_id: Optional[str] = None) -> Dict[str, Any]:
        """Tạo mới một bộ flashcard (tích hợp cấu hình Space Repetition từ database)."""
        payload = data.model_dump()
        
        # Nếu là bộ dynamic, đánh dấu cờ phù hợp
        if data.set_type in ("user_dynamic", "system_dynamic"):
            payload["is_dynamic"] = True

        # Tự động đồng bộ cấu hình spaced repetition từ database nếu chưa có hoặc dùng mặc định
        loops = await self.repo.get_repetition_loops()
        db_boxes = [l["day_repetition"] for l in loops]

        if not payload.get("settings"):
            payload["settings"] = FlashcardSettings(
                leitner_config=LeitnerConfig(boxes=db_boxes)
            ).model_dump()
        else:
            st = payload["settings"]
            l_cfg = st.get("leitner_config")
            if not l_cfg:
                st["leitner_config"] = LeitnerConfig(boxes=db_boxes).model_dump()
            elif not l_cfg.get("boxes"):
                l_cfg["boxes"] = db_boxes

        created = await self.repo.create_set(payload, creator_id=creator_id)
        return created

    async def update_set(
        self,
        set_id: str,
        data: FlashcardSetUpdate,
        user_id: Optional[str] = None,
        is_admin: bool = False
    ) -> Dict[str, Any]:
        """Cập nhật bộ flashcard."""
        existing = await self.get_set_by_id(set_id, user_id=user_id)
        creator = existing.get("creator_id")
        if not is_admin and creator and user_id and creator != user_id:
            raise HTTPException(status_code=403, detail="Chỉ người tạo hoặc quản trị viên mới có quyền chỉnh sửa bộ thẻ này.")

        updated = await self.repo.update_set(set_id, data.model_dump(exclude_unset=True))
        if not updated:
            updated = await self.get_set_by_id(set_id)
        return updated

    async def delete_set(
        self,
        set_id: str,
        user_id: Optional[str] = None,
        is_admin: bool = False
    ) -> Dict[str, Any]:
        """Xóa bộ flashcard."""
        existing = await self.get_set_by_id(set_id, user_id=user_id)
        creator = existing.get("creator_id")
        if not is_admin and creator and user_id and creator != user_id:
            raise HTTPException(status_code=403, detail="Chỉ người tạo hoặc quản trị viên mới có quyền xóa bộ thẻ này.")

        await self.repo.delete_set(set_id)
        return {"status": "success", "message": "Đã xóa bộ flashcard thành công."}

    async def join_private_set(self, invite_code: str, user_id: str) -> Dict[str, Any]:
        """Tham gia bộ flashcard không công khai (Private) bằng mã mời."""
        if not invite_code:
            raise HTTPException(status_code=400, detail="Vui lòng cung cấp mã mời.")

        card_set = await self.repo.find_by_invite_code(invite_code)
        if not card_set:
            raise HTTPException(status_code=404, detail="Mã mời không hợp lệ hoặc bộ thẻ không tồn tại.")

        await self.repo.add_allowed_user(card_set["id"], user_id)
        return {
            "status": "success",
            "message": f"Bạn đã tham gia thành công bộ flashcard '{card_set.get('title')}'.",
            "set_id": card_set["id"]
        }

    # ── USAGE & EVENT SCHEDULE ──────────────────────────────────────────────

    async def get_usage(self, set_id: str, user_id: Optional[str] = None) -> Dict[str, Any]:
        """Kiểm tra lượt chơi trong ngày và lịch sự kiện."""
        if hasattr(self.repo, "get_set_settings"):
            card_set = await self.repo.get_set_settings(set_id)
        else:
            card_set = await self.repo.get_set_by_id(set_id)
        if not card_set:
            raise HTTPException(status_code=404, detail="Không tìm thấy bộ thẻ.")

        settings = card_set.get("settings") or {}
        daily_limit = int(settings.get("daily_limit", 5) or 0)
        reset_time = settings.get("reset_time", "07:00") or "07:00"
        event_start_at = settings.get("event_start_at")
        event_end_at = settings.get("event_end_at")

        if not user_id:
            event_status = FlashcardRepository.evaluate_event_status(event_start_at, event_end_at)
            _, reset_at_utc = parse_reset_time_to_utc(reset_time)
            is_unlimited = daily_limit <= 0
            remaining = 999999 if is_unlimited else daily_limit
            return {
                "can_play": (event_status == "active") and is_unlimited,
                "require_login": (event_status == "active") and (daily_limit > 0),
                "daily_limit": daily_limit,
                "used_today": 0,
                "remaining": remaining,
                "remaining_attempts": remaining,
                "event_status": event_status,
                "event_start_at": event_start_at,
                "event_end_at": event_end_at,
                "reset_time": reset_time,
                "reset_at": reset_at_utc.isoformat(),
            }

        usage = await self.repo.get_user_usage(
            user_id=user_id,
            set_id=set_id,
            daily_limit=daily_limit,
            reset_time_str=reset_time,
            event_start_at=event_start_at,
            event_end_at=event_end_at
        )
        return usage

    # ── START SESSION ────────────────────────────────────────────────────────

    async def start_session(
        self,
        set_id: str,
        user_id: Optional[str] = None,
        is_guest: bool = False
    ) -> FlashcardSessionStartResponse:
        """
        Bắt đầu một phiên luyện tập flashcard:
        - Kiểm tra quyền truy cập (nếu private)
        - Kiểm tra giới hạn số lần làm mỗi ngày / người (daily_limit)
        - Kiểm tra thời gian mở / đóng của bộ thẻ (event_start_at / event_end_at)
        - Xử lý các loại nguồn dữ liệu:
            + User data dynamic gen (tạo thẻ động từ kho từ user theo Leitner SRS)
            + System data dynamic gen (tạo thẻ động từ kho từ hệ thống)
            + Manual / AI gen (tải các thẻ đã tạo sẵn)
        - Ghi nhận từ vựng tiếng Anh xuất hiện trong flashcard và tăng match_count
        """
        card_set = await self.get_set_by_id(set_id, user_id=user_id)
        settings_dict = card_set.get("settings") or {}
        settings = FlashcardSettings(**settings_dict)

        # 1. Kiểm tra giới hạn chơi trong ngày và khung giờ (chưa tăng lượt cho tới khi chắc chắn có thẻ)
        usage: Optional[Dict[str, Any]] = None
        if not is_guest and user_id:
            usage = await self.repo.get_user_usage(
                user_id=user_id,
                set_id=set_id,
                daily_limit=settings.daily_limit,
                reset_time_str=settings.reset_time,
                event_start_at=settings.event_start_at,
                event_end_at=settings.event_end_at
            )
            if not usage["can_play"]:
                if usage.get("event_status") in ("not_started", "upcoming"):
                    raise HTTPException(status_code=400, detail="Bộ thẻ này chưa tới thời gian mở.")
                elif usage.get("event_status") == "ended":
                    raise HTTPException(status_code=400, detail="Bộ thẻ này đã kết thúc thời gian mở.")
                else:
                    raise HTTPException(
                        status_code=429,
                        detail=f"Bạn đã đạt giới hạn {settings.daily_limit} lượt làm hôm nay. Lượt chơi sẽ làm mới lúc {settings.reset_time}."
                    )
        elif is_guest and settings.daily_limit > 0:
            raise HTTPException(status_code=401, detail="Bộ thẻ này yêu cầu đăng nhập để ghi nhận tiến độ học tập.")

        # 2. Xử lý cards theo nguồn dữ liệu
        set_type = card_set.get("set_type", "manual")
        is_dynamic = set_type in ("user_dynamic", "system_dynamic") or card_set.get("is_dynamic", False)
        cards: List[FlashcardCard] = []
        prof_map: Optional[Dict[str, Dict[str, Any]]] = None

        if set_type == "user_dynamic" and user_id:
            cards = await DynamicGenerator.generate_user_dynamic_cards(
                user_id=user_id,
                settings=settings,
                supabase_client=self.repo.supabase
            )
        elif set_type == "system_dynamic":
            cards = await DynamicGenerator.generate_system_dynamic_cards(
                settings=settings,
                supabase_client=self.repo.supabase
            )
        else:
            # Manual hoặc AI-gen: lấy thẻ có sẵn trong bộ và áp dụng settings.total_cards
            raw_cards = [dict(c) for c in (card_set.get("cards") or [])]
            available_meanings = list(dict.fromkeys(
                str(c.get("meaning") or "").strip()
                for c in raw_cards
                if str(c.get("meaning") or "").strip()
            ))

            for card_data in raw_cards:
                word = str(card_data.get("word") or "").strip()
                meaning = str(card_data.get("meaning") or "").strip()
                def_en_raw = str(card_data.get("definition_en") or "").strip()
                if not word or (not meaning and not def_en_raw):
                    continue
                tasks = dict(card_data.get("tasks") or {})

                choice = tasks.get("choice")
                if isinstance(choice, dict) and choice.get("enabled"):
                    options = []
                    option_indices = {}
                    for raw_option in choice.get("options") or []:
                        if not isinstance(raw_option, dict):
                            continue
                        option = dict(raw_option)
                        option_text = str(option.get("text") or "").strip()
                        if not option_text:
                            if option.get("is_correct") and meaning:
                                option_text = meaning
                            else:
                                continue
                        option["text"] = option_text
                        normalized_option = option_text.casefold()
                        if normalized_option in option_indices:
                            existing_option = options[option_indices[normalized_option]]
                            if option.get("is_correct"):
                                existing_option["is_correct"] = True
                            continue
                        option_indices[normalized_option] = len(options)
                        options.append(option)

                    correct_options = [
                        option for option in options
                        if option.get("is_correct")
                    ]
                    if not correct_options and meaning:
                        options.append({"text": meaning, "is_correct": True})

                    option_texts = {
                        str(option.get("text") or "").strip().casefold()
                        for option in options
                    }
                    for distractor in available_meanings:
                        normalized_distractor = distractor.casefold()
                        if (
                            len(options) >= 4
                            or normalized_distractor == meaning.casefold()
                            or normalized_distractor in option_texts
                        ):
                            continue
                        options.append({"text": distractor, "is_correct": False})
                        option_texts.add(normalized_distractor)
                    choice["options"] = options
                    tasks["choice"] = choice

                fill = tasks.get("fill")
                if isinstance(fill, dict) and fill.get("enabled"):
                    answers = [
                        str(answer).strip()
                        for answer in (fill.get("answers") or [])
                        if str(answer or "").strip()
                    ]
                    if not answers and word:
                        answers = [word]
                    fill["answers"] = answers
                    tasks["fill"] = fill

                complete = tasks.get("complete")
                if isinstance(complete, dict) and complete.get("enabled"):
                    patterns = [
                        pattern
                        for pattern in (complete.get("patterns") or [])
                        if isinstance(pattern, dict)
                        and str(pattern.get("display_text") or "").strip()
                        and pattern.get("blanks")
                    ]
                    if not patterns and len(word) > 2:
                        patterns = DynamicGenerator._create_complete_patterns(word)
                    complete["patterns"] = patterns
                    tasks["complete"] = complete

                card_data["tasks"] = tasks
                cards.append(FlashcardCard(**card_data))

            # Giới hạn đúng số thẻ mỗi lần chơi (settings.total_cards)
            session_limit = max(1, int(settings.total_cards or 20))
            if len(cards) > session_limit:
                if user_id and hasattr(self.repo, "get_batch_user_word_proficiency"):
                    candidate_cards = (
                        cards if len(cards) <= 200
                        else random.sample(cards, min(len(cards), max(session_limit * 3, 100)))
                    )
                    prof_map = await self.repo.get_batch_user_word_proficiency(
                        user_id, [c.word for c in candidate_cards if c.word]
                    )
                    candidate_cards.sort(
                        key=lambda c: (
                            float(prof_map.get(c.word.strip().lower(), {}).get("proficiency", 0.0)),
                            int(prof_map.get(c.word.strip().lower(), {}).get("attempts", 0)),
                            random.random(),
                        )
                    )
                    cards = candidate_cards[:session_limit]
                else:
                    cards = random.sample(cards, session_limit)

        if not cards:
            raise HTTPException(status_code=400, detail="Bộ thẻ hiện chưa có từ vựng nào để luyện tập.")

        # 3. Đồng bộ điểm thông thạo & ghi nhận từ tiếng Anh theo Spec Mục 4
        if user_id:
            target_words = [c.word for c in cards if c.word]
            asyncio.create_task(self._record_words_background(user_id, target_words, cards=cards))

            if prof_map is None:
                if hasattr(self.repo, "get_batch_user_word_proficiency"):
                    prof_map = await self.repo.get_batch_user_word_proficiency(user_id, target_words)
                else:
                    prof_map = {}
                    for tw in target_words:
                        try:
                            prof_map[tw.strip().lower()] = await self.repo.get_user_word_proficiency(user_id, tw)
                        except Exception:
                            pass

            for card in cards:
                clean_w = card.word.strip().lower()
                prof_data = prof_map.get(clean_w, {})
                card.user_proficiency = prof_data.get("proficiency", 0.0)
                card.user_attempts = prof_data.get("attempts", 0)
                card.leitner_box = prof_data.get("leitner_box", 1)

        # Sau khi có proficiency, backend quyết định task type & sinh câu hỏi cho tất cả cards
        settings_allowed = list(settings.allowed_task_types or ["choice", "fill", "complete"])
        for card in cards:
            if not card.selected_task_type:
                prof = card.user_proficiency if card.user_proficiency is not None else 0.0
                has_ctx = bool(card.context and str(card.context).strip())
                has_def = bool(card.definition_en and str(card.definition_en).strip())
                card.selected_task_type = DynamicGenerator._select_task_type(
                    proficiency=prof,
                    allowed_task_types=settings_allowed,
                    has_context=has_ctx,
                    has_definition_en=has_def,
                )
            is_write_or_complete = card.selected_task_type in (
                "fill", "complete", "listen_write", "def_write"
            )
            if not card.question_text or is_write_or_complete:
                card.question_text = DynamicGenerator._build_question_text(
                    task_type=card.selected_task_type,
                    word=card.word,
                    meaning=card.meaning,
                    context=card.context,
                    definition_en=card.definition_en,
                    definition_vi=card.definition_vi,
                )

        # 4. Chạy song song: dịch definition_vi (nếu thiếu), tăng lượt chơi và lưu session
        session_id = f"sess_{uuid.uuid4().hex}"
        session_data = {
            "session_id": session_id,
            "set_id": set_id,
            "user_id": user_id,
            "is_guest": is_guest,
            "score": 0,
            "streak": 0,
            "cards_count": len(cards),
            "started_at": datetime.now(timezone.utc).isoformat(),
        }
        concurrent_tasks = [
            self._ensure_cards_vietnamese_definitions(cards, set_type=set_type),
            self.repo.create_session(session_data),
        ]
        if not is_guest and user_id:
            concurrent_tasks.append(
                self.repo.increment_usage(user_id=user_id, set_id=set_id, reset_time_str=settings.reset_time)
            )
            if usage is not None:
                is_unlimited = settings.daily_limit <= 0
                new_used = int(usage.get("used_today", 0) or 0) + 1
                new_rem = 999999 if is_unlimited else max(0, settings.daily_limit - new_used)
                usage = {
                    **usage,
                    "used_today": new_used,
                    "remaining": new_rem,
                    "remaining_attempts": new_rem,
                    "can_play": (usage.get("event_status", "active") == "active") and (is_unlimited or new_rem > 0),
                }

        await asyncio.gather(*concurrent_tasks)

        return FlashcardSessionStartResponse(
            session_id=session_id,
            id=set_id,
            title=card_set.get("title", ""),
            description=card_set.get("description", ""),
            is_public=card_set.get("is_public", True),
            is_dynamic=is_dynamic,
            all_mastered=False,
            settings=settings,
            cards=cards,
            usage=usage
        )

    async def start_session_by_box(
        self,
        set_id: str,
        box_number: Union[int, List[int]],
        user_id: str,
    ) -> FlashcardSessionStartResponse:
        """
        Bắt đầu phiên luyện tập flashcard chỉ với các từ trong một hoặc nhiều Leitner Box cụ thể.
        Tuân thủ theo nguyên lý Spaced Repetition và các quy tắc bài tập tại system-design/flashcard.md.
        """
        card_set = await self.get_set_by_id(set_id, user_id=user_id)
        settings_dict = card_set.get("settings") or {}
        settings = FlashcardSettings(**settings_dict)

        # 1. Kiểm tra khung giờ sự kiện (nếu có) — bỏ qua giới hạn lượt ngày cho box session
        # Box session là chế độ ôn tập có chủ đích, không nên bị giới hạn bởi daily_limit
        set_type = card_set.get("set_type", "manual")
        if settings.event_start_at or settings.event_end_at:
            usage = await self.repo.get_user_usage(
                user_id=user_id,
                set_id=set_id,
                daily_limit=0,  # bỏ qua daily_limit cho box session
                reset_time_str=settings.reset_time,
                event_start_at=settings.event_start_at,
                event_end_at=settings.event_end_at
            )
            if not usage["can_play"]:
                if usage.get("event_status") in ("not_started", "upcoming"):
                    raise HTTPException(status_code=400, detail="Bộ thẻ này chưa tới thời gian mở.")
                elif usage.get("event_status") == "ended":
                    raise HTTPException(status_code=400, detail="Bộ thẻ này đã kết thúc thời gian mở.")

        # 2. Sinh thẻ bài lọc theo box_number
        cards = await DynamicGenerator.generate_user_dynamic_cards_for_box(
            user_id=user_id,
            box_number=box_number,
            settings=settings,
            supabase_client=self.repo.supabase
        )

        box_label = ", ".join(str(b) for b in box_number) if isinstance(box_number, list) else str(box_number)

        if not cards:
            raise HTTPException(
                status_code=400,
                detail=f"Box {box_label} hiện chưa có từ vựng nào đến hạn ôn tập (next_review <= ngày hiện tại). Hãy luyện tập thêm hoặc quay lại khi tới hạn ôn tập nhé."
            )

        # 3. Ghi nhận từ vựng background
        target_words = [c.word for c in cards if c.word]
        asyncio.create_task(self._record_words_background(user_id, target_words, cards=cards))

        # 4. Dịch định nghĩa và tạo session song song
        session_id = f"sess_{uuid.uuid4().hex}"
        session_data = {
            "session_id": session_id,
            "set_id": set_id,
            "user_id": user_id,
            "is_guest": False,
            "score": 0,
            "streak": 0,
            "cards_count": len(cards),
            "started_at": datetime.now(timezone.utc).isoformat(),
        }
        await asyncio.gather(
            self._ensure_cards_vietnamese_definitions(cards, set_type=set_type),
            self.repo.create_session(session_data),
        )

        return FlashcardSessionStartResponse(
            session_id=session_id,
            id=set_id,
            title=f"{card_set.get('title', 'Bộ Thẻ')} (Box {box_label})",
            description=f"Phiên luyện tập Leitner Box {box_label} ({len(cards)} từ vựng)",
            is_public=card_set.get("is_public", True),
            is_dynamic=True,
            all_mastered=False,
            settings=settings,
            cards=cards,
            usage=None
        )

    async def get_user_leitner_stats(self, user_id: str) -> Dict[str, Any]:
        """Thống kê số lượng từ trong mỗi Leitner Box của user."""
        return await self.repo.get_user_leitner_box_stats(user_id=user_id)

    async def _record_words_background(
        self,
        user_id: Optional[str],
        words: List[str],
        cards: Optional[List[FlashcardCard]] = None,
    ):
        """Ghi nhận từ vựng tiếng Anh kèm nghĩa trong background."""
        if not user_id or not words:
            return
        try:
            if cards and hasattr(self.repo, "save_word_meanings_from_flashcard"):
                card_items = [
                    {
                        "word": c.word,
                        "meaning": c.meaning,
                        "ipa": c.ipa,
                        "definition_en": c.definition_en,
                        "definition_vi": c.definition_vi,
                        "example_en": c.context,
                        "sense_id": c.sense_id,
                    }
                    for c in cards
                    if c.word and (c.meaning or c.definition_vi)
                ]
                if card_items:
                    await self.repo.save_word_meanings_from_flashcard(card_items, user_id=user_id)

            for w in words[:20]:
                await self.repo.record_english_words_exposure(user_id=user_id, text=w)
        except Exception as e:
            logger.debug(f"_record_words_background notice: {e}")

    async def _ensure_cards_vietnamese_definitions(
        self,
        cards: List[FlashcardCard],
        set_type: str = "manual",
    ) -> None:
        """
        Kiểm tra các thẻ flashcard khi bắt đầu phiên học:
        - Nếu thẻ có `definition_en` nhưng chưa có `definition_vi`, tự động dịch hàng loạt sang tiếng Việt.
        - Nếu thẻ thiếu `meaning`, dịch tạm từ `word` để không trống đáp án tiếng Việt.
        - Lưu bù `definition_vi` vào bảng `senses` / `flashcard_cards` trong background.
        """
        if not cards:
            return

        defs_to_translate: List[str] = []
        words_missing_meaning: List[str] = []

        for card in cards:
            def_en = (card.definition_en or "").strip()
            def_vi = (card.definition_vi or "").strip()
            if def_en and not def_vi:
                defs_to_translate.append(def_en)
            if not (card.meaning or "").strip() and (card.word or "").strip():
                words_missing_meaning.append(card.word.strip())

        if not defs_to_translate and not words_missing_meaning:
            return

        try:
            trans_map = await asyncio.wait_for(
                translate_definitions_batch(defs_to_translate + words_missing_meaning),
                timeout=5.0,
            )
        except asyncio.TimeoutError:
            logger.warning("translate_definitions_batch timed out after 5s; continuing session start.")
            return
        if not trans_map:
            return

        is_static = set_type in ("manual", "ai_gen")
        persist_updates: List[Dict[str, Any]] = []

        for card in cards:
            def_en = (card.definition_en or "").strip()
            def_vi = (card.definition_vi or "").strip()

            if not (card.meaning or "").strip() and (card.word or "").strip():
                translated_meaning = trans_map.get(card.word.strip())
                if translated_meaning:
                    card.meaning = translated_meaning
                    if isinstance(card.tasks, dict):
                        choice = card.tasks.get("choice")
                        if isinstance(choice, dict):
                            opts = list(choice.get("options") or [])
                            if not any(o.get("is_correct") for o in opts if isinstance(o, dict)):
                                opts.insert(0, {"text": translated_meaning, "is_correct": True})
                                choice["options"] = opts
                                card.tasks["choice"] = choice
                    card.question_text = DynamicGenerator._build_question_text(
                        task_type=card.selected_task_type or "choice",
                        word=card.word,
                        meaning=card.meaning,
                        context=card.context,
                        definition_en=card.definition_en,
                        definition_vi=card.definition_vi,
                    )

            if def_en and not def_vi:
                translated_def = trans_map.get(def_en)
                if translated_def:
                    card.definition_vi = translated_def

                    if (
                        not (card.hint or "").strip()
                        or card.hint == def_en
                        or str(card.hint).startswith("Chữ cái đầu:")
                        or str(card.hint).startswith("Bắt đầu bằng chữ")
                    ):
                        card.hint = translated_def

                    # Bổ sung đáp án tiếng Việt hợp lệ cho dạng context_def_vi
                    if isinstance(card.tasks, dict):
                        ctx_task = card.tasks.get("context_def_vi")
                        if isinstance(ctx_task, dict):
                            answers = list(ctx_task.get("answers") or [])
                            t_lower = translated_def.strip().lower()
                            if t_lower and t_lower not in [str(a).strip().lower() for a in answers]:
                                answers.append(t_lower)
                                ctx_task["answers"] = answers
                                card.tasks["context_def_vi"] = ctx_task

                    if card.sense_id or is_static:
                        persist_updates.append({
                            "sense_id": card.sense_id,
                            "card_id": card.id,
                            "definition_vi": translated_def,
                            "is_static_card": is_static,
                        })

        if persist_updates and getattr(self.repo, "supabase", None) and hasattr(self.repo, "persist_card_definitions_vi"):
            asyncio.create_task(self.repo.persist_card_definitions_vi(persist_updates))

    # ── SUBMIT ANSWER & SRS UPDATE ───────────────────────────────────────────

    async def _record_exposure_background(
        self,
        user_id: Optional[str],
        req: SubmitAnswerRequest,
        is_answer: bool = True,
    ):
        try:
            clean_word = (req.word or "").strip()
            if not clean_word:
                return

            card_meta: Dict[str, Any] = {
                "word": clean_word,
                "meaning": req.meaning,
                "ipa": req.ipa,
                "definition_en": req.definition_en,
                "definition_vi": req.definition_vi,
                "example_en": req.example_en,
                "sense_id": req.sense_id,
            }

            # Fallback 1: recover meaning/context from the flashcard set if omitted by client
            if not (card_meta.get("meaning") or "").strip() and req.set_id and hasattr(self.repo, "get_set_by_id"):
                try:
                    c_set = await self.repo.get_set_by_id(req.set_id)
                    if c_set and isinstance(c_set.get("cards"), list):
                        w_low = clean_word.lower()
                        matched = next(
                            (
                                c for c in c_set["cards"]
                                if (req.card_id and str(c.get("id")) == str(req.card_id))
                                or str(c.get("word") or "").strip().lower() == w_low
                            ),
                            None,
                        )
                        if matched:
                            card_meta["meaning"] = matched.get("meaning") or card_meta["meaning"]
                            card_meta["ipa"] = card_meta["ipa"] or matched.get("ipa")
                            card_meta["definition_en"] = card_meta["definition_en"] or matched.get("definition_en")
                            card_meta["definition_vi"] = card_meta["definition_vi"] or matched.get("definition_vi")
                            card_meta["example_en"] = card_meta["example_en"] or matched.get("context") or matched.get("example_en")
                            card_meta["sense_id"] = card_meta["sense_id"] or matched.get("sense_id")
                except Exception:
                    pass

            # Fallback 2: if still missing meaning and not already in senses, auto-translate word
            if (
                not (card_meta.get("meaning") or card_meta.get("definition_vi") or "").strip()
                and getattr(self.repo, "supabase", None) is not None
            ):
                has_existing_sense_meaning = False
                try:
                    w_res = await self.repo._run(
                        lambda: self.repo.supabase.table("words")
                        .select("id")
                        .eq("word_text", clean_word.lower())
                        .maybe_single()
                        .execute()
                    )
                    if w_res and w_res.data and w_res.data.get("id"):
                        s_res = await self.repo._run(
                            lambda _wid=w_res.data["id"]: self.repo.supabase.table("senses")
                            .select("meaning_vi")
                            .eq("word_id", _wid)
                            .execute()
                        )
                        if s_res and s_res.data:
                            has_existing_sense_meaning = any(
                                bool(str(s.get("meaning_vi") or "").strip())
                                for s in s_res.data
                            )
                except Exception:
                    pass

                if not has_existing_sense_meaning:
                    try:
                        trans_map = await asyncio.wait_for(
                            translate_definitions_batch([clean_word]),
                            timeout=3.5,
                        )
                        translated = (trans_map or {}).get(clean_word) or (trans_map or {}).get(clean_word.lower())
                        if translated and str(translated).strip() and str(translated).strip().lower() != clean_word.lower():
                            card_meta["meaning"] = str(translated).strip()
                    except Exception:
                        pass

            is_phrase = (" " in clean_word or "-" in clean_word)
            has_meaning = bool((card_meta.get("meaning") or card_meta.get("definition_vi") or "").strip())

            if has_meaning and hasattr(self.repo, "save_word_meanings_from_flashcard"):
                await self.repo.save_word_meanings_from_flashcard(
                    [card_meta],
                    user_id=user_id,
                    ensure_user_exposure=is_phrase,
                )

            if not is_phrase or not has_meaning:
                await self.repo.record_english_words_exposure(
                    user_id=user_id,
                    text=clean_word,
                    is_answer=is_answer,
                )
        except Exception as e:
            logger.debug(f"_record_exposure_background notice: {e}")

    async def submit_answer(
        self,
        req: SubmitAnswerRequest,
        user_id: Optional[str] = None
    ) -> SubmitAnswerResponse:
        """
        Chấm điểm câu trả lời và cập nhật theo Mục 4 Specification (tối ưu song song + background).
        """
        if not req.word or not req.word.strip():
            raise HTTPException(status_code=400, detail="Thiếu từ vựng cần chấm điểm.")

        # 1. Ghi nhận từ tiếng Anh xuất hiện kèm nghĩa ở background để không chặn phản hồi
        asyncio.create_task(
            self._record_exposure_background(
                user_id=user_id,
                req=req,
                is_answer=True,
            )
        )

        # 2. Tính điểm cộng hoặc điểm trừ & chạy song song các tác vụ DB
        points_earned = 0
        new_prof = 0.0
        leitner_box = 1
        bonus_toast = None
        word_stats = None
        sess: Optional[Dict[str, Any]] = None
        prof_update_res: Optional[Dict[str, Any]] = None

        time_limit = req.time_limit if req.time_limit and req.time_limit > 0 else 15.0

        if req.is_correct:
            points_earned = ScoringEngine.calculate_correct_score(
                time_spent=req.time_spent,
                time_limit=time_limit
            )
            feedback = "Chính xác! Làm rất tốt."

            tasks = []
            if user_id:
                tasks.append(
                    self.repo.update_user_word_proficiency(
                        user_id=user_id,
                        word=req.word,
                        delta=points_earned,
                        is_correct=True,
                        sense_id=req.sense_id,
                    )
                )
            if req.session_id:
                tasks.append(self.repo.get_session(req.session_id))

            if tasks:
                results = await asyncio.gather(*tasks)
                idx = 0
                if user_id:
                    prof_update_res = results[idx]
                    idx += 1
                if req.session_id:
                    sess = results[idx]
        else:
            encountered_count = req.encounter_count if req.encounter_count is not None else 0
            translated_count = req.translate_count if req.translate_count is not None else 0

            if user_id and encountered_count == 0 and translated_count == 0:
                if req.session_id:
                    prof_data, sess = await asyncio.gather(
                        self.repo.get_user_word_proficiency(user_id, req.word, sense_id=req.sense_id),
                        self.repo.get_session(req.session_id),
                    )
                else:
                    prof_data = await self.repo.get_user_word_proficiency(user_id, req.word, sense_id=req.sense_id)
                encountered_count = prof_data.get("attempts", 0)
            elif req.session_id:
                sess = await self.repo.get_session(req.session_id)

            penalty = ScoringEngine.calculate_incorrect_penalty(
                encountered_count=encountered_count,
                translated_count=translated_count,
                word=req.word
            )
            points_earned = -int(round(penalty))
            feedback = f"Chưa chính xác. Hãy ghi nhớ từ '{req.word}' nhé!"

            if user_id:
                prof_update_res = await self.repo.update_user_word_proficiency(
                    user_id=user_id,
                    word=req.word,
                    delta=points_earned,
                    is_correct=False,
                    sense_id=req.sense_id,
                )

        if user_id and prof_update_res:
            new_prof = prof_update_res["proficiency"]
            leitner_box = prof_update_res["leitner_box"]

            if req.is_correct:
                asyncio.create_task(
                    self.repo.increment_word_translate_count(user_id=user_id, word=req.word)
                )

            word_stats = {
                "word": req.word,
                "new_proficiency": new_prof,
                "leitner_box": leitner_box,
                "attempts": prof_update_res.get("attempts", 0),
                "correct_count": prof_update_res.get("correct_count", 0),
                "next_review": prof_update_res.get("next_review"),
            }

            if new_prof >= 100:
                bonus_toast = {
                    "type": "mastered",
                    "title": "Thành thạo từ vựng!",
                    "message": f"Bạn đã hoàn toàn làm chủ từ '{req.word}'!",
                }
            elif new_prof >= 50 and points_earned > 0:
                bonus_toast = {
                    "type": "milestone",
                    "title": "Tiến bộ xuất sắc!",
                    "message": f"Từ '{req.word}' đã đạt mức thành thạo {new_prof:.0f}/100!",
                }

        # 4. Cập nhật phiên học trong background
        current_streak = 0
        if req.session_id and sess:
            current_streak = (sess.get("streak", 0) + 1) if req.is_correct else 0
            asyncio.create_task(
                self.repo.update_session(req.session_id, {
                    "score": sess.get("score", 0) + max(0, points_earned),
                    "streak": current_streak
                })
            )

        return SubmitAnswerResponse(
            is_correct=req.is_correct,
            points_earned=points_earned,
            streak=current_streak,
            new_proficiency=new_prof,
            feedback=feedback,
            leitner_box=leitner_box,
            bonus_toast=bonus_toast,
            word_stats=word_stats
        )

    # ── COMPLETE SESSION ─────────────────────────────────────────────────────

    async def complete_session(
        self,
        req: SessionCompletedRequest,
        user_id: Optional[str] = None
    ) -> SessionCompletedResponse:
        """Kết thúc phiên học flashcard, tính toán tổng kết và dọn dẹp session."""
        results = req.results or []
        total_cards = len(results)
        correct_count = sum(1 for r in results if r.get("is_correct") is True)
        accuracy = round((correct_count / max(1, total_cards)) * 100, 1)

        # Xóa phiên học active
        await self.repo.delete_session(req.session_id)

        # Cập nhật chuỗi ngày học streak trong user_stats
        if user_id and self.repo.supabase:
            try:
                self.repo.supabase.table("user_stats").upsert({
                    "user_id": user_id,
                    "last_review": datetime.now(timezone.utc).isoformat(),
                    "updated_at": datetime.now(timezone.utc).isoformat()
                }, on_conflict="user_id").execute()
            except Exception as e:
                logger.debug(f"Update user_stats streak error: {e}")

        return SessionCompletedResponse(
            status="success",
            message="Chúc mừng bạn đã hoàn thành phiên luyện tập flashcard!",
            final_score=req.total_score,
            max_streak=req.streak,
            cards_reviewed=total_cards,
            correct_count=correct_count,
            accuracy_rate=accuracy,
            streak_days=1
        )

    async def sync_offline_progress(
        self,
        items: List[Dict[str, Any]],
        user_id: Optional[str] = None
    ) -> Dict[str, Any]:
        """Đồng bộ hàng đợi kết quả ngoại tuyến (offline sync queue)."""
        synced_count = 0
        for item in items:
            try:
                req = SubmitAnswerRequest(
                    card_id=item.get("card_id", ""),
                    set_id=item.get("set_id"),
                    word=item.get("word", ""),
                    sense_id=item.get("sense_id"),
                    meaning=item.get("meaning"),
                    ipa=item.get("ipa"),
                    definition_en=item.get("definition_en"),
                    definition_vi=item.get("definition_vi"),
                    example_en=item.get("example_en") or item.get("context"),
                    user_answer=item.get("user_answer", ""),
                    is_correct=item.get("is_correct", False),
                    task_type=item.get("task_type", "choice"),
                    time_spent=item.get("time_spent", 0.0),
                    time_limit=item.get("time_limit", 15.0),
                )
                await self.submit_answer(req, user_id=user_id)
                synced_count += 1
            except Exception as e:
                logger.warning(f"Error syncing progress item: {e}")

        return {"status": "success", "synced_count": synced_count}

    # ── AI GENERATION ────────────────────────────────────────────────────────

    async def generate_ai_cards(self, req: AIGenerateRequest) -> List[FlashcardCard]:
        """Sinh bộ câu hỏi flashcard thông qua Generative AI."""
        return await self.ai_generator.generate_cards(req)

    # ── SEED DATA HELPER ─────────────────────────────────────────────────────

    async def _seed_default_set(self) -> Dict[str, Any]:
        """Tạo bộ flashcard mẫu cốt lõi hỗ trợ các dạng bài tập theo spec."""
        default_payload = {
            "title": "Từ Vựng Tiếng Anh Giao Tiếp Cốt Lõi",
            "description": "Bộ thẻ flashcard tương tác đa dạng câu hỏi trắc nghiệm, điền từ, hoàn thành từ và nghe.",
            "is_public": True,
            "set_type": "manual",
            "settings": {
                "total_cards": 5,
                "allowed_task_types": ["choice", "fill", "complete"],
                "daily_limit": 10,
                "reset_time": "07:00",
                "per_card_timer": 15,
            },
            "cards": [
                {
                    "id": "card_seed_1",
                    "word": "adapt",
                    "meaning": "thích nghi",
                    "ipa": "/əˈdæpt/",
                    "question": "Chọn nghĩa phù hợp của 'adapt'",
                    "hint": "Bắt đầu bằng chữ 'a'",
                    "context": "Animals must adapt to their environment to survive.",
                    "difficulty": "medium",
                    "timer": 15,
                    "points": 10,
                    "tasks": {
                        "choice": {
                            "enabled": True,
                            "options": [
                                {"text": "thích nghi", "is_correct": True},
                                {"text": "từ chối", "is_correct": False},
                                {"text": "mở rộng", "is_correct": False},
                                {"text": "phát triển", "is_correct": False},
                            ]
                        },
                        "fill": {"enabled": True, "answers": ["adapt"]},
                        "complete": {
                            "enabled": True,
                            "patterns": [{"display_text": "ad_pt", "blanks": ["a"]}]
                        }
                    }
                },
                {
                    "id": "card_seed_2",
                    "word": "brilliant",
                    "meaning": "xuất sắc, tài giỏi",
                    "ipa": "/ˈbrɪliənt/",
                    "question": "Điền hoặc chọn nghĩa đúng của 'brilliant'",
                    "hint": "Đồng nghĩa với talented / smart",
                    "context": "She is a brilliant student with a bright future.",
                    "difficulty": "medium",
                    "timer": 15,
                    "points": 10,
                    "tasks": {
                        "choice": {
                            "enabled": True,
                            "options": [
                                {"text": "xuất sắc, tài giỏi", "is_correct": True},
                                {"text": "chậm chạp", "is_correct": False},
                                {"text": "nhạt nhẽo", "is_correct": False},
                                {"text": "bình thường", "is_correct": False},
                            ]
                        },
                        "fill": {"enabled": True, "answers": ["brilliant"]},
                        "complete": {
                            "enabled": True,
                            "patterns": [{"display_text": "br_ll_ant", "blanks": ["i", "i"]}]
                        }
                    }
                }
            ]
        }
        return await self.repo.create_set(default_payload)

    # ── SPACE REPETITION SCHEDULE & DICTIONARY CACHE ─────────────────────────

    async def get_repetition_config(self) -> RepetitionScheduleResponse:
        """Lấy danh sách cấu hình các box và khoảng cách ngày ôn tập từ database."""
        loops = await self.repo.get_repetition_loops()
        boxes = [int(l["day_repetition"]) for l in loops]
        loop_items = [
            RepetitionLoopItem(
                id=l.get("id"),
                loop_order=l["loop_order"],
                day_repetition=l["day_repetition"],
                pre_loop_id=l.get("pre_loop_id"),
                next_loop_id=l.get("next_loop_id"),
            )
            for l in loops
        ]
        return RepetitionScheduleResponse(
            total_boxes=len(boxes),
            boxes=boxes,
            loops=loop_items
        )

    async def get_system_repetition_config(self) -> Dict[str, Any]:
        """Lấy cấu hình các box, kèm theo thống kê toàn hệ thống và các hàng đợi chuyển giao dành cho Admin."""
        loops, system_stats = await asyncio.gather(
            self.repo.get_repetition_loops(),
            self.repo.get_system_leitner_stats(),
        )
        boxes = [int(l["day_repetition"]) for l in loops]
        loop_items = [
            RepetitionLoopItem(
                id=l.get("id"),
                loop_order=l["loop_order"],
                day_repetition=l["day_repetition"],
                pre_loop_id=l.get("pre_loop_id"),
                next_loop_id=l.get("next_loop_id"),
            )
            for l in loops
        ]
        return {
            "total_boxes": len(boxes),
            "boxes": boxes,
            "loops": [item.model_dump() for item in loop_items],
            "system_stats": system_stats
        }

    async def update_repetition_config(self, req: UpdateRepetitionScheduleRequest) -> RepetitionScheduleResponse:
        """Cập nhật các khoảng cách ngày ôn tập tương ứng với các box trong database."""
        loops = await self.repo.update_repetition_loops(req.boxes)
        boxes = [int(l["day_repetition"]) for l in loops]
        loop_items = [
            RepetitionLoopItem(
                id=l.get("id"),
                loop_order=l["loop_order"],
                day_repetition=l["day_repetition"],
                pre_loop_id=l.get("pre_loop_id"),
                next_loop_id=l.get("next_loop_id"),
            )
            for l in loops
        ]
        return RepetitionScheduleResponse(
            total_boxes=len(boxes),
            boxes=boxes,
            loops=loop_items
        )

    async def get_dictionary_cache(
        self,
        limit: int = 200,
        src: Optional[str] = None,
        dest: Optional[str] = None,
        offset: int = 0,
        search: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        """Lấy dữ liệu từ điển và các senses từ database để phục vụ import tạo thẻ flashcard."""
        return await self.repo.get_dictionary_cache(
            limit=limit, src=src, dest=dest, offset=offset, search=search
        )

    async def cleanup_old_sessions(self) -> Dict[str, Any]:
        """Dọn dẹp các session flashcard cũ quá 7 ngày."""
        return await self.repo.cleanup_old_sessions()

    async def mark_word_as_invalid(
        self,
        word: str,
        sense_id: Optional[str] = None,
        user_id: Optional[str] = None,
        reason: Optional[str] = None
    ) -> Dict[str, Any]:
        """
        Đánh dấu một từ là không hợp lệ (sai nghĩa, lỗi chính tả, vô nghĩa).
        - Cập nhật words: validation_status = 'invalid', is_validated = False, has_meaning = False
        - Nếu có user_id: xóa khỏi user_words, user_sense_progress, user_sense_notes, user_word_statistics
        - Từ này sẽ không bao giờ xuất hiện trong flashcard và kho từ học tập nữa.
        """
        clean_w = word.strip().lower()
        now_iso = datetime.now(timezone.utc).isoformat()
        logger.info(f"Marking word '{clean_w}' as invalid (user: {user_id}, sense: {sense_id})")

        if self.repo.supabase:
            try:
                # 1. Cập nhật bảng words
                w_res = self.repo.supabase.table("words").select("id").eq("word_text", clean_w).limit(1).execute()
                word_id = None
                if w_res and w_res.data:
                    word_id = w_res.data[0]["id"]
                    self.repo.supabase.table("words").update({
                        "is_validated": False,
                        "validation_status": "invalid",
                        "has_meaning": False,
                        "updated_at": now_iso
                    }).eq("id", word_id).execute()
                else:
                    new_w = self.repo.supabase.table("words").insert({
                        "word_text": clean_w,
                        "is_validated": False,
                        "validation_status": "invalid",
                        "has_meaning": False,
                        "created_at": now_iso,
                        "updated_at": now_iso
                    }).execute()
                    if new_w and new_w.data:
                        word_id = new_w.data[0]["id"]

                # 2. Xóa khỏi kho từ cá nhân nếu có user_id
                if user_id:
                    if word_id:
                        self.repo.supabase.table("user_words").delete().eq("user_id", user_id).eq("word_id", word_id).execute()
                    if sense_id:
                        self.repo.supabase.table("user_sense_progress").delete().eq("user_id", user_id).eq("sense_id", sense_id).execute()
                        self.repo.supabase.table("user_sense_notes").delete().eq("user_id", user_id).eq("sense_id", sense_id).execute()
                    self.repo.supabase.table("user_word_statistics").delete().eq("user_id", user_id).eq("word", clean_w).execute()
            except Exception as e:
                logger.error(f"Error marking word '{clean_w}' as invalid in Supabase: {e}")
                raise HTTPException(status_code=500, detail=f"Không thể cập nhật trạng thái từ: {str(e)}")

        return {
            "success": True,
            "message": f"Đã đánh dấu từ '{clean_w}' là không hợp lệ. Từ này sẽ không xuất hiện trong flashcard nữa.",
            "word": clean_w,
            "status": "invalid"
        }
