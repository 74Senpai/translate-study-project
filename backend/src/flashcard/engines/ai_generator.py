import asyncio
import json
import uuid
from typing import List, Dict, Any, Optional, Tuple
from loguru import logger
from google import genai
from google.genai import types as genai_types
from pydantic import BaseModel, Field

from src.config import get_settings
from src.flashcard.models.flashcard_models import FlashcardCard, AIGenerateRequest
from src.flashcard.engines.dynamic_generator import DynamicGenerator


class AIGeneratedCardItem(BaseModel):
    word: str = Field(description="Từ hoặc cụm từ tiếng Anh")
    meaning: str = Field(description="Nghĩa tiếng Việt chuẩn xác")
    ipa: Optional[str] = Field(default="", description="Phiên âm IPA")
    example: Optional[str] = Field(default="", description="Câu ví dụ tiếng Anh có chứa từ")
    definition_en: Optional[str] = Field(default="", description="Định nghĩa ngắn gọn bằng tiếng Anh")
    definition_vi: Optional[str] = Field(default="", description="Định nghĩa bằng tiếng Việt")
    hint: Optional[str] = Field(default="", description="Gợi ý trả lời")
    distractors: List[str] = Field(default=[], description="3 phương án tiếng Việt sai cho bài trắc nghiệm")


class AIGeneratedCardList(BaseModel):
    cards: List[AIGeneratedCardItem]


# Diverse batch focus angles to minimize duplicates across concurrent LLM batches
_BATCH_ANGLES = [
    "core high-frequency nouns and verbs",
    "descriptive adjectives, adverbs, and modifiers",
    "practical expressions, collocations, and everyday usage",
    "advanced, nuanced, or specialized terms and idioms",
]


class AIFlashcardGenerator:
    """
    Sinh thẻ flashcard tự động bằng Generative AI (Gemini) hoặc thông qua tri thức ngữ liệu.
    Hỗ trợ chia batch song song để sinh đủ số lượng thẻ lớn (lên đến 300 thẻ, bao gồm 200 thẻ).
    """

    MAX_CARDS = 300
    BATCH_SIZE = 25
    MAX_CONCURRENT_BATCHES = 4
    MAX_WAVES = 4

    def __init__(self):
        settings = get_settings()
        self.api_key = settings.get_gemini_key("admin")
        self.backup_api_key = settings.gemini_api_key_backup
        self.model = settings.gemini_model or "gemini-2.5-flash"
        self.client = None
        if self.api_key:
            try:
                self.client = genai.Client(api_key=self.api_key)
            except Exception as e:
                logger.warning(f"Could not initialize Gemini Client for Flashcards: {e}")

    def _call_gemini_batch_sync(
        self,
        prompt: str,
        batch_count: int,
        difficulties: List[str],
        exclude_words: List[str],
        batch_angle: str,
    ) -> List[Dict[str, Any]]:
        """Gọi Gemini đồng bộ cho 1 batch (được bọc bằng asyncio.to_thread)."""
        diff_str = ", ".join(difficulties) if difficulties else "medium"
        exclude_clause = ""
        if exclude_words:
            sample_excluded = ", ".join(exclude_words[-150:])
            exclude_clause = f"\nDo NOT repeat or include any of these already-generated words: {sample_excluded}."

        prompt_text = (
            f"Create EXACTLY {batch_count} unique English vocabulary flashcards based on the theme/request: '{prompt}'.\n"
            f"Focus for this batch: {batch_angle}.\n"
            f"Difficulty distribution: {diff_str}.\n"
            f"You MUST return exactly {batch_count} distinct items in the 'cards' array.{exclude_clause}\n"
            f"For each item include: word (English word/phrase), accurate Vietnamese meaning, IPA pronunciation, "
            f"a short English example sentence containing the word, brief definition_en, definition_vi, "
            f"a helpful Vietnamese hint, and 3 plausible wrong Vietnamese distractors."
        )

        config = genai_types.GenerateContentConfig(
            response_mime_type="application/json",
            response_schema=AIGeneratedCardList,
            temperature=0.75,
            max_output_tokens=8192,
        )

        clients: List[Tuple[str, Any]] = []
        if self.client:
            clients.append(("primary", self.client))
        if self.backup_api_key and self.backup_api_key != self.api_key:
            try:
                clients.append(("backup", genai.Client(api_key=self.backup_api_key)))
            except Exception as be:
                logger.warning(f"Could not initialize backup Gemini client: {be}")

        for label, client in clients:
            try:
                resp = client.models.generate_content(
                    model=self.model,
                    contents=prompt_text,
                    config=config,
                )
                if resp and resp.text:
                    parsed = json.loads(resp.text)
                    items = parsed.get("cards", [])
                    if isinstance(items, list) and items:
                        return items
            except Exception as e:
                logger.warning(f"Gemini ({label}) batch generation failed ({batch_count} cards): {e}")

        return []

    async def generate_cards(self, req: AIGenerateRequest) -> List[FlashcardCard]:
        """
        Sinh danh sách cards dựa trên prompt, số lượng, độ khó và các dạng task types.
        Tự động chia nhiều batch song song khi req.count > 25 để đảm bảo sinh đủ 200-300 thẻ.
        """
        settings = get_settings()
        count = min(self.MAX_CARDS, max(1, req.count))
        task_types = req.task_types or ["choice", "fill", "complete"]
        difficulties = [d for d in (req.difficulty or ["medium"]) if d] or ["medium"]

        if not settings.ai_admin_enable:
            logger.info("AI Admin Flashcard generation bị tắt (AI_ADMIN_ENABLE=false). Dùng fallback pool.")
            return self._generate_fallback_cards(req.prompt, count, task_types, difficulties, req.include_hint)

        collected_items: List[Dict[str, Any]] = []
        seen_words: set[str] = set()

        if self.client or self.backup_api_key:
            for wave_idx in range(self.MAX_WAVES):
                remaining = count - len(collected_items)
                if remaining <= 0:
                    break

                # Chia số thẻ còn lại thành các batch nhỏ (25 thẻ/batch, tối đa 4 batch mỗi wave)
                batch_sizes: List[int] = []
                to_request = remaining
                while to_request > 0 and len(batch_sizes) < self.MAX_CONCURRENT_BATCHES:
                    chunk = min(self.BATCH_SIZE, to_request)
                    batch_sizes.append(chunk)
                    to_request -= chunk

                exclude_snapshot = list(seen_words)
                tasks = [
                    asyncio.to_thread(
                        self._call_gemini_batch_sync,
                        req.prompt,
                        b_size,
                        difficulties,
                        exclude_snapshot,
                        _BATCH_ANGLES[(wave_idx * self.MAX_CONCURRENT_BATCHES + b_idx) % len(_BATCH_ANGLES)],
                    )
                    for b_idx, b_size in enumerate(batch_sizes)
                ]

                wave_results = await asyncio.gather(*tasks, return_exceptions=True)
                added_in_wave = 0
                for res in wave_results:
                    if isinstance(res, Exception) or not isinstance(res, list):
                        continue
                    for item in res:
                        if not isinstance(item, dict):
                            continue
                        w_raw = str(item.get("word") or "").strip()
                        m_raw = str(item.get("meaning") or "").strip()
                        if not w_raw or not m_raw:
                            continue
                        w_key = w_raw.lower()
                        if w_key in seen_words:
                            continue
                        seen_words.add(w_key)
                        collected_items.append(item)
                        added_in_wave += 1
                        if len(collected_items) >= count:
                            break
                    if len(collected_items) >= count:
                        break

                if added_in_wave == 0:
                    # Gemini không trả thêm được từ mới -> chuyển sang bổ sung fallback
                    break

        # Nếu vẫn thiếu so với count (do LLM trả ít hơn hoặc thiếu API key), bù từ fallback pool
        if len(collected_items) < count:
            missing = count - len(collected_items)
            logger.info(f"AI generated {len(collected_items)}/{count} cards; supplementing {missing} cards from lexical pool.")
            fallback_items = self._get_fallback_items(missing, exclude_words=seen_words)
            collected_items.extend(fallback_items)

        return self._convert_items_to_cards(
            collected_items[:count],
            task_types=task_types,
            difficulties=difficulties,
            include_hint=req.include_hint,
        )

    def _convert_items_to_cards(
        self,
        items: List[Dict[str, Any]],
        task_types: List[str],
        difficulties: List[str],
        include_hint: bool
    ) -> List[FlashcardCard]:
        cards: List[FlashcardCard] = []
        diff_list = difficulties or ["medium"]
        for idx, item in enumerate(items):
            word = str(item.get("word") or "").strip()
            meaning = str(item.get("meaning") or "").strip()
            if not word or not meaning:
                continue

            distractors = item.get("distractors") or []
            def_en = item.get("definition_en")
            def_vi = item.get("definition_vi")
            tasks = DynamicGenerator._build_card_tasks(
                word=word,
                meaning=meaning,
                distractors=distractors,
                allowed_task_types=task_types,
                proficiency=0.0,
                definition_en=def_en,
                definition_vi=def_vi,
            )

            hint = item.get("hint") if include_hint else ""
            if not hint and include_hint:
                hint = def_vi or f"Bắt đầu bằng chữ '{word[0]}'"

            context_str = item.get("example")
            card_diff = item.get("difficulty") or diff_list[idx % len(diff_list)]

            selected_task = DynamicGenerator._select_task_type(
                proficiency=0.0,
                allowed_task_types=task_types,
                has_context=bool(context_str and str(context_str).strip()),
                has_definition_en=bool(def_en and str(def_en).strip()),
            )
            question_txt = DynamicGenerator._build_question_text(
                task_type=selected_task,
                word=word,
                meaning=meaning,
                context=context_str,
                definition_en=def_en,
                definition_vi=def_vi,
            )

            card = FlashcardCard(
                id=f"ai_{uuid.uuid4().hex[:8]}",
                word=word,
                meaning=meaning,
                ipa=item.get("ipa"),
                question="",
                hint=hint,
                context=context_str,
                definition_en=def_en,
                definition_vi=def_vi,
                difficulty=card_diff,
                timer=15,
                points=10,
                tasks=tasks,
                user_proficiency=0.0,
                user_attempts=0,
                leitner_box=1,
                selected_task_type=selected_task,
                question_text=question_txt,
            )
            cards.append(card)
        return cards

    def _get_fallback_items(self, count: int, exclude_words: Optional[set[str]] = None) -> List[Dict[str, Any]]:
        """Trả về tối đa `count` mục từ vựng dự phòng không trùng lặp trước khi lặp nếu cần."""
        fallback_pool = [
            {"word": "achieve", "meaning": "đạt được", "ipa": "/əˈtʃiːv/", "example": "She worked hard to achieve her goal.", "distractors": ["thất bại", "từ chối", "trì hoãn"]},
            {"word": "benefit", "meaning": "lợi ích", "ipa": "/ˈbenɪfɪt/", "example": "Regular exercise provides many health benefits.", "distractors": ["tổn hại", "nguy cơ", "khó khăn"]},
            {"word": "create", "meaning": "tạo ra", "ipa": "/kriˈeɪt/", "example": "The artist created a magnificent sculpture.", "distractors": ["phá hủy", "xóa bỏ", "hạn chế"]},
            {"word": "discover", "meaning": "khám phá", "ipa": "/dɪˈskʌvər/", "example": "Scientists discovered a new species.", "distractors": ["che giấu", "quên lãng", "bỏ qua"]},
            {"word": "expand", "meaning": "mở rộng", "ipa": "/ɪkˈspænd/", "example": "The company plans to expand internationally.", "distractors": ["thu hẹp", "đóng cửa", "ngăn chặn"]},
            {"word": "focus", "meaning": "tập trung", "ipa": "/ˈfoʊkəs/", "example": "You need to focus on your main objectives.", "distractors": ["phân tán", "lơ là", "bỏ dở"]},
            {"word": "generate", "meaning": "tạo ra, phát sinh", "ipa": "/ˈdʒenəreɪt/", "example": "Solar panels generate clean electricity.", "distractors": ["tiêu hao", "dập tắt", "tiêu diệt"]},
            {"word": "improve", "meaning": "cải thiện", "ipa": "/ɪmˈpruːv/", "example": "He practiced every day to improve his English.", "distractors": ["làm tệ đi", "đứng yên", "suy giảm"]},
            {"word": "maintain", "meaning": "duy trì", "ipa": "/meɪnˈteɪn/", "example": "It is important to maintain healthy habits.", "distractors": ["bỏ bê", "phá vỡ", "thay đổi"]},
            {"word": "resolve", "meaning": "giải quyết", "ipa": "/rɪˈzɑːlv/", "example": "They met to resolve their differences.", "distractors": ["gây tranh cãi", "phức tạp hóa", "trốn tránh"]},
            {"word": "analyze", "meaning": "phân tích", "ipa": "/ˈænəlaɪz/", "example": "Researchers analyze the survey data carefully.", "distractors": ["phỏng đoán", "bỏ qua", "tổng hợp"]},
            {"word": "collaborate", "meaning": "hợp tác", "ipa": "/kəˈlæbəreɪt/", "example": "Teams collaborate across different regions.", "distractors": ["cạnh tranh", "tách rời", "phản đối"]},
            {"word": "demonstrate", "meaning": "chứng minh, minh họa", "ipa": "/ˈdemənstreɪt/", "example": "These results demonstrate clear progress.", "distractors": ["che đậy", "bác bỏ", "nghi ngờ"]},
            {"word": "evaluate", "meaning": "đánh giá", "ipa": "/ɪˈvæljueɪt/", "example": "Teachers evaluate student performance fairly.", "distractors": ["phớt lờ", "từ chối", "trì hoãn"]},
            {"word": "facilitate", "meaning": "tạo điều kiện thuận lợi", "ipa": "/fəˈsɪlɪteɪt/", "example": "New tools facilitate faster communication.", "distractors": ["cản trở", "làm chậm", "ngăn cấm"]},
            {"word": "implement", "meaning": "triển khai, thực hiện", "ipa": "/ˈɪmplɪment/", "example": "We will implement the new policy next month.", "distractors": ["hủy bỏ", "đình chỉ", "trì hoãn"]},
            {"word": "innovate", "meaning": "đổi mới, sáng tạo", "ipa": "/ˈɪnəveɪt/", "example": "Tech firms must constantly innovate to grow.", "distractors": ["bắt chước", "lặp lại", "thoái lui"]},
            {"word": "negotiate", "meaning": "đàm phán, thương lượng", "ipa": "/nɪˈɡoʊʃieɪt/", "example": "Both sides agreed to negotiate a fair deal.", "distractors": ["cắt đứt", "áp đặt", "từ chối"]},
            {"word": "optimize", "meaning": "tối ưu hóa", "ipa": "/ˈɑːptɪmaɪz/", "example": "Engineers optimize the system for speed.", "distractors": ["làm phức tạp", "lãng phí", "giảm sút"]},
            {"word": "prioritize", "meaning": "ưu tiên", "ipa": "/praɪˈɔːrətaɪz/", "example": "You should prioritize the most urgent tasks.", "distractors": ["xem nhẹ", "bỏ sót", "xếp sau"]},
            {"word": "adapt", "meaning": "thích nghi", "ipa": "/əˈdæpt/", "example": "Businesses adapt quickly to market changes.", "distractors": ["cứng nhắc", "chống đối", "từ bỏ"]},
            {"word": "clarify", "meaning": "làm rõ", "ipa": "/ˈklærəfaɪ/", "example": "Could you clarify your main point?", "distractors": ["làm rối", "giấu giếm", "bỏ lửng"]},
            {"word": "efficient", "meaning": "hiệu quả", "ipa": "/ɪˈfɪʃənt/", "example": "Electric motors are highly efficient.", "distractors": ["lãng phí", "chậm chạp", "kém cỏi"]},
            {"word": "flexible", "meaning": "linh hoạt", "ipa": "/ˈfleksəbl/", "example": "Our team keeps a flexible schedule.", "distractors": ["cứng nhắc", "bất biến", "gò bó"]},
            {"word": "highlight", "meaning": "làm nổi bật", "ipa": "/ˈhaɪlaɪt/", "example": "The report highlights key achievements.", "distractors": ["che khuất", "làm mờ", "bỏ qua"]},
            {"word": "justify", "meaning": "biện minh, chứng minh hợp lý", "ipa": "/ˈdʒʌstɪfaɪ/", "example": "Can you justify this extra expense?", "distractors": ["phủ nhận", "chỉ trích", "bác bỏ"]},
            {"word": "momentum", "meaning": "động lực, đà phát triển", "ipa": "/moʊˈmentəm/", "example": "The campaign is gaining strong momentum.", "distractors": ["sự đình trệ", "rào cản", "sự suy yếu"]},
            {"word": "perspective", "meaning": "góc nhìn, quan điểm", "ipa": "/pərˈspektɪv/", "example": "Travel gives you a broader perspective.", "distractors": ["định kiến", "sự mù quáng", "lỗi sai"]},
            {"word": "reliable", "meaning": "đáng tin cậy", "ipa": "/rɪˈlaɪəbl/", "example": "She is a reliable colleague.", "distractors": ["thất thường", "nghi ngờ", "gian dối"]},
            {"word": "sustainable", "meaning": "bền vững", "ipa": "/səˈsteɪnəbl/", "example": "We aim for sustainable economic growth.", "distractors": ["ngắn hạn", "cạn kiệt", "mong manh"]},
        ]

        excluded = exclude_words or set()
        unique_candidates = [item for item in fallback_pool if item["word"].lower() not in excluded]
        if len(unique_candidates) >= count:
            return unique_candidates[:count]

        result = list(unique_candidates)
        # Nếu vẫn thiếu khi offline/tắt AI, lấy tiếp từ pool để đủ số lượng yêu cầu
        remaining_pool = unique_candidates or fallback_pool
        idx = 0
        while len(result) < count:
            result.append(dict(remaining_pool[idx % len(remaining_pool)]))
            idx += 1
        return result

    def _generate_fallback_cards(
        self,
        topic: str,
        count: int,
        task_types: List[str],
        difficulty: Any,
        include_hint: bool
    ) -> List[FlashcardCard]:
        """Tạo thẻ fallback có cấu trúc phong phú theo chủ đề."""
        difficulties = difficulty if isinstance(difficulty, list) else [difficulty]
        items = self._get_fallback_items(count)
        return self._convert_items_to_cards(items, task_types, difficulties, include_hint)
