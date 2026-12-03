import asyncio
import random
import uuid
from datetime import datetime, timezone
from typing import List, Dict, Any, Optional, Union
from loguru import logger
from src.flashcard.models.flashcard_models import (
    FlashcardCard,
    LeitnerConfig,
    FlashcardSettings,
)


class DynamicGenerator:
    """
    Tạo nội dung câu hỏi và flashcard động mỗi khi bắt đầu phiên học:
    1. User data dynamic gen (từ kho từ, lịch sử học tập & cấu hình Leitner của user)
    2. System data dynamic gen (từ kho từ vựng toàn hệ thống)
    """

    @staticmethod
    def _create_complete_patterns(word: str) -> List[Dict[str, Any]]:
        """Tạo các dạng khuyết ký tự (vd: h_llo, he_lo)."""
        clean_word = word.strip()
        length = len(clean_word)
        if length <= 2:
            return [{"display_text": clean_word, "blanks": []}]

        patterns = []
        for _ in range(3):
            # Tạo số lượng chỗ trống từ 30% đến 50% độ dài
            blank_count = max(1, min(length - 1, int(length * random.uniform(0.3, 0.5))))
            indices = set(random.sample(range(length), blank_count))

            display = []
            blanks = []
            for idx, ch in enumerate(clean_word):
                if idx in indices:
                    display.append("_")
                    blanks.append(ch)
                else:
                    display.append(ch)

            patterns.append({
                "display_text": "".join(display),
                "blanks": blanks
            })
        return patterns

    @staticmethod
    def _select_task_type(
        proficiency: float,
        allowed_task_types: List[str],
        has_context: bool = False,
        has_definition_en: bool = False,
    ) -> str:
        """
        Chọn dạng bài phù hợp nhất dựa trên độ thông thạo theo spec mục 4:
        - Dưới 0  : chỉ choice
        - Trên 0  : choice, listen_choice
        - Trên 20 : + complete (hoàn thành từ còn thiếu)
        - Trên 30 : + fill (viết tiếng Anh theo nghĩa), listen_write
        - Trên 40 : + listen_write_vi, context_def_choice (chọn định nghĩa tiếng Anh trong câu)
        - Trên 50 : + def_choice (cho định nghĩa, chọn từ)
        - Trên 60 : + def_write (cho định nghĩa, viết từ)
        - Trên 70 : + context_def_vi (từ trong câu, viết nghĩa VI)
        - Trên 80 : + context_def_en (từ trong câu, viết nghĩa EN)
        Chọn dạng thử thách phù hợp trong giao của proficiency_allowed và allowed_task_types.
        """
        proficiency_allowed: List[str] = ["choice"]

        if proficiency >= 0:
            proficiency_allowed.append("listen_choice")
        if proficiency >= 20:
            proficiency_allowed.append("complete")
        if proficiency >= 30:
            proficiency_allowed += ["fill", "listen_write"]
        if proficiency >= 40:
            proficiency_allowed.append("listen_write_vi")
            if has_context and has_definition_en:
                proficiency_allowed.append("context_def_choice")
        if proficiency >= 50 and has_definition_en:
            proficiency_allowed.append("def_choice")
        if proficiency >= 60 and has_definition_en:
            proficiency_allowed.append("def_write")
        if proficiency >= 70 and has_context:
            proficiency_allowed.append("context_def_vi")
        if proficiency >= 80 and has_context:
            proficiency_allowed.append("context_def_en")

        # Giao với allowed_task_types của bộ thẻ
        candidates = [t for t in proficiency_allowed if t in allowed_task_types]
        if candidates:
            if len(candidates) == 1:
                return candidates[0]
            # Phân bổ trọng số: 50% dạng thử thách cao nhất, 50% chia đều cho các dạng còn lại để tạo độ đa dạng
            weights = [0.5 / (len(candidates) - 1)] * (len(candidates) - 1) + [0.5]
            return random.choices(candidates, weights=weights, k=1)[0]

        # Fallback theo thứ tự ưu tiên cơ bản
        for t in ["choice", "fill", "complete"]:
            if t in allowed_task_types:
                return t
        return "choice"

    @staticmethod
    def _build_question_text(
        task_type: str,
        word: str,
        meaning: str,
        context: Optional[str] = None,
        definition_en: Optional[str] = None,
        definition_vi: Optional[str] = None,
    ) -> str:
        """
        Sinh câu hỏi phù hợp với task_type đã chọn — KHÔNG tiết lộ đáp án:
        - choice      : hỏi nghĩa của từ (hiện từ, đáp án là nghĩa VI)
        - fill        : hỏi dịch sang tiếng Anh (hiện nghĩa VI, đáp án là từ tiếng Anh)
        - complete    : hỏi điền chữ còn thiếu (không hiện từ đầy đủ, kèm nghĩa VI)
        - listen_choice: nghe từ → chọn nghĩa tiếng Việt
        - listen_write : nghe từ → viết từ tiếng Anh (kèm nghĩa VI)
        - listen_write_vi: nghe từ → viết nghĩa tiếng Việt
        - def_choice  : cho định nghĩa → chọn từ tiếng Anh
        - def_write   : cho định nghĩa → viết từ tiếng Anh
        - context_def_choice: câu ví dụ → chọn định nghĩa tiếng Anh phù hợp
        - context_def_vi: từ trong câu → viết định nghĩa tiếng Việt
        - context_def_en: từ trong câu → viết định nghĩa tiếng Anh
        """
        clean_meaning = (meaning or "").strip()

        if task_type == "choice":
            if context and context.strip():
                return f'Trong câu ví dụ, từ "{word}" có nghĩa nào phù hợp nhất?'
            return f'Nghĩa của từ "{word}" là gì?'

        elif task_type == "fill":
            if clean_meaning:
                return f'Viết từ tiếng Anh có nghĩa là: "{clean_meaning}"'
            return "Viết từ tiếng Anh tương ứng"

        elif task_type == "complete":
            if clean_meaning:
                return f'Hoàn thành từ có nghĩa là: "{clean_meaning}"'
            return "Điền các chữ cái còn thiếu để hoàn thành từ"

        elif task_type == "listen_choice":
            return "Nghe từ tiếng Anh và chọn nghĩa tiếng Việt đúng"

        elif task_type == "listen_write":
            if clean_meaning:
                return f'Nghe và viết lại từ tiếng Anh (Nghĩa: "{clean_meaning}")'
            return "Nghe từ tiếng Anh và viết lại từ đó"

        elif task_type == "listen_write_vi":
            return "Nghe từ tiếng Anh và viết nghĩa tiếng Việt của từ"

        elif task_type in ("def_choice", "context_def_choice"):
            if context and context.strip() and task_type == "context_def_choice":
                return f'Trong câu ví dụ "{context}", từ "{word}" có định nghĩa tiếng Anh nào phù hợp nhất?'
            def_text = definition_en or definition_vi or ""
            if def_text:
                return f'Định nghĩa: "{def_text}" — Từ tiếng Anh nào phù hợp?'
            return "Chọn từ tiếng Anh phù hợp với định nghĩa trên"

        elif task_type == "def_write":
            def_text = definition_en or definition_vi or ""
            if def_text and clean_meaning:
                return f'Định nghĩa: "{def_text}" (Nghĩa: "{clean_meaning}") — Viết từ tiếng Anh tương ứng'
            elif def_text:
                return f'Định nghĩa: "{def_text}" — Viết từ tiếng Anh tương ứng'
            elif clean_meaning:
                return f'Viết từ tiếng Anh có nghĩa là: "{clean_meaning}"'
            return "Viết từ tiếng Anh phù hợp với định nghĩa trên"

        elif task_type == "context_def_vi":
            ctx = context or ""
            if ctx:
                return f'Câu: "{ctx}" — Viết định nghĩa tiếng Việt của từ "{word}"'
            return f'Viết định nghĩa tiếng Việt của từ "{word}"'

        elif task_type == "context_def_en":
            ctx = context or ""
            if ctx:
                return f'Câu: "{ctx}" — Viết định nghĩa tiếng Anh của từ "{word}"'
            return f'Viết định nghĩa tiếng Anh của từ "{word}"'

        return f'Nghĩa của từ "{word}" là gì?'

    @staticmethod
    def _build_card_tasks(
        word: str,
        meaning: str,
        distractors: List[str],
        allowed_task_types: List[str],
        proficiency: float = 0.0,
        definition_en: Optional[str] = None,
        word_distractors: Optional[List[str]] = None,
        definition_vi: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Xây dựng tất cả dạng bài tập cho card (backend cung cấp đủ data để frontend render)."""
        options = [{"text": meaning, "is_correct": True}]
        seen_meanings = {meaning.strip().casefold()}
        for distractor in distractors:
            clean_distractor = str(distractor or "").strip()
            normalized_distractor = clean_distractor.casefold()
            if (
                not clean_distractor
                or normalized_distractor in seen_meanings
            ):
                continue
            options.append({"text": clean_distractor, "is_correct": False})
            seen_meanings.add(normalized_distractor)
            if len(options) == 4:
                break
        random.shuffle(options)

        tasks: Dict[str, Any] = {
            "choice": {
                "enabled": "choice" in allowed_task_types,
                "multiple": False,
                "options": options
            },
            "fill": {
                "enabled": "fill" in allowed_task_types,
                "answers": [word.strip().lower()]
            },
            "complete": {
                "enabled": "complete" in allowed_task_types,
                "patterns": DynamicGenerator._create_complete_patterns(word)
            }
        }

        # listen_choice: nghe từ tiếng Anh → chọn nghĩa tiếng Việt
        if "listen_choice" in allowed_task_types or proficiency >= 0:
            tasks["listen_choice"] = {
                "enabled": True,
                "multiple": False,
                "options": options
            }

        # listen_write: nghe từ tiếng Anh → viết từ tiếng Anh
        if "listen_write" in allowed_task_types or proficiency >= 30:
            tasks["listen_write"] = {
                "enabled": True,
                "answers": [word.strip().lower()]
            }

        # def_choice / context_def_choice: cho định nghĩa → chọn từ tiếng Anh
        if definition_en and (proficiency >= 50 or "def_choice" in allowed_task_types or "context_def_choice" in allowed_task_types):
            en_distractors = word_distractors or []
            tasks["def_choice"] = {
                "enabled": True,
                "multiple": False,
                "options": [
                    {"text": word, "is_correct": True},
                    *[{"text": d, "is_correct": False} for d in en_distractors[:3]]
                ]
            }

        # def_write: cho định nghĩa → viết từ tiếng Anh
        if definition_en and (proficiency >= 60 or "def_write" in allowed_task_types):
            tasks["def_write"] = {
                "enabled": True,
                "answers": [word.strip().lower()]
            }

        # context_def_vi: cho từ trong câu → viết định nghĩa tiếng Việt
        if proficiency >= 70 or "context_def_vi" in allowed_task_types:
            ctx_vi_answers = [meaning.strip().lower()]
            if definition_vi and definition_vi.strip():
                def_vi_lower = definition_vi.strip().lower()
                if def_vi_lower not in ctx_vi_answers:
                    ctx_vi_answers.append(def_vi_lower)
            tasks["context_def_vi"] = {
                "enabled": True,
                "answers": ctx_vi_answers
            }

        # context_def_en: cho từ trong câu → viết định nghĩa tiếng Anh
        if definition_en and (proficiency >= 80 or "context_def_en" in allowed_task_types):
            tasks["context_def_en"] = {
                "enabled": True,
                "answers": [definition_en.strip().lower()]
            }

        return tasks


    @classmethod
    async def generate_user_dynamic_cards(
        cls,
        user_id: str,
        settings: FlashcardSettings,
        supabase_client: Any
    ) -> List[FlashcardCard]:
        """
        Tạo danh sách cards động từ kho từ của người dùng theo cấu hình Leitner và ưu tiên ôn tập từ Supabase:
        - Tự động lấy cấu hình khoảng cách box từ repetition_loops trong database
        - Ưu tiên ôn tập theo cấu hình: dịch nhiều/ít nhất, gặp nhiều/ít nhất, hoặc đến hạn (due review)
        - Lọc theo ngưỡng thông thạo bắt đầu ôn tập
        """
        total_cards = settings.total_cards or 20
        leitner = settings.leitner_config or LeitnerConfig()
        allowed_types = settings.allowed_task_types or ["choice", "fill", "complete"]

        words_data: List[Dict[str, Any]] = []
        now_iso = datetime.now(timezone.utc).isoformat()

        # 1 & 2. Truy vấn đồng thời user_words + user_word_statistics
        if supabase_client:
            def _query_user_words(supabase, uid):
                return supabase.table("user_words").select(
                    "word_id, translated_count, words(id, word_text, is_validated, validation_status, has_meaning)"
                ).eq("user_id", uid).limit(200).execute()

            def _query_user_stats(supabase, uid):
                return supabase.table("user_word_statistics").select(
                    "word, encountered_count, translated_count, total_count"
                ).eq("user_id", uid).limit(200).execute()

            try:
                user_words_result, stats_result = await asyncio.gather(
                    asyncio.to_thread(_query_user_words, supabase_client, user_id),
                    asyncio.to_thread(_query_user_stats, supabase_client, user_id),
                )
            except Exception as e:
                logger.warning(f"Error running concurrent queries: {e}")
                user_words_result = None
                stats_result = None

            # Process user_words result
            try:
                if user_words_result and user_words_result.data:
                    for row in user_words_result.data:
                        word_obj = row.get("words") or {}
                        word_text = word_obj.get("word_text")
                        val_status = str(word_obj.get("validation_status") or "unverified").lower()
                        is_val = bool(word_obj.get("is_validated", False))
                        has_m = word_obj.get("has_meaning")

                        # Không lấy các từ không hợp lệ (no_meaning, invalid, has_meaning is False)
                        if val_status in ("no_meaning", "invalid") or has_m is False:
                            continue

                        if word_text:
                            words_data.append({
                                "word": word_text,
                                "translated_count": row.get("translated_count", 0),
                                "encountered_count": 0,
                                "word_id": row.get("word_id") or word_obj.get("id"),
                                "next_review": None,
                                "is_validated": is_val,
                                "validation_status": "verified" if is_val else val_status,
                                "has_meaning": has_m,
                            })
            except Exception as e:
                logger.warning(f"Error processing user_words result: {e}")

            # Process user_word_statistics result
            try:
                if stats_result and stats_result.data:
                    for s in stats_result.data:
                        w = s.get("word")
                        if not w:
                            continue
                        found = next((item for item in words_data if item["word"].lower() == w.lower()), None)
                        if found:
                            found["encountered_count"] = max(found.get("encountered_count", 0), s.get("encountered_count", 0))
                            found["translated_count"] = max(found.get("translated_count", 0), s.get("translated_count", 0))
                        else:
                            words_data.append({
                                "word": w,
                                "translated_count": s.get("translated_count", 0),
                                "encountered_count": s.get("encountered_count", 0),
                                "word_id": None,
                                "next_review": None,
                                "is_validated": False,
                                "validation_status": "unverified",
                                "has_meaning": None,
                            })
            except Exception as e:
                logger.debug(f"Error processing user_word_statistics result: {e}")

        # 3. Batch query: Lấy senses & word_id & trạng thái xác thực nhanh chóng (chunk 150 + song song)
        missing_meta_texts = [w["word"].lower() for w in words_data if not w.get("word_id") or w.get("validation_status") == "unverified"]
        word_meta_map = {}
        if missing_meta_texts and supabase_client:
            try:
                def _fetch_words_chunk(chunk):
                    query = supabase_client.table("words").select("id, word_text, is_validated, validation_status, has_meaning")
                    has_in = hasattr(query, "in_")
                    res = query.in_("word_text", chunk).execute() if has_in else query.execute()
                    return res, has_in, chunk

                chunks = [missing_meta_texts[i:i + 150] for i in range(0, len(missing_meta_texts), 150)]
                chunk_results = await asyncio.gather(*[asyncio.to_thread(_fetch_words_chunk, ch) for ch in chunks])
                for w_res, has_in, ch in chunk_results:
                    if w_res and w_res.data:
                        for row in w_res.data:
                            wtxt = row.get("word_text", "").lower()
                            if not has_in and wtxt not in ch:
                                continue
                            word_meta_map[wtxt] = row
            except Exception as e:
                logger.debug(f"Batch fetch words error: {e}")

        # Cập nhật word_id và lọc các từ không hợp lệ
        valid_words_data = []
        for item in words_data:
            w_lower = item["word"].lower()
            if w_lower in word_meta_map:
                meta = word_meta_map[w_lower]
                item["word_id"] = meta.get("id") or item.get("word_id")
                is_val = bool(meta.get("is_validated", False))
                val_status = str(meta.get("validation_status") or "unverified").lower()
                has_m = meta.get("has_meaning")

                if val_status in ("no_meaning", "invalid") or has_m is False:
                    continue

                item["is_validated"] = is_val
                item["validation_status"] = "verified" if is_val else val_status
                item["has_meaning"] = has_m
            else:
                if item.get("validation_status") in ("no_meaning", "invalid") or item.get("has_meaning") is False:
                    continue
            valid_words_data.append(item)
        words_data = valid_words_data

        all_word_ids = [w["word_id"] for w in words_data if w.get("word_id")]

        # 3.2 Batch query lấy senses song song
        senses_by_word_id = {}
        if all_word_ids and supabase_client:
            try:
                def _fetch_senses_chunk(chunk):
                    query = supabase_client.table("senses").select(
                        "id, word_id, meaning_vi, ipa, definition_en, definition_vi, example_en"
                    )
                    has_in = hasattr(query, "in_")
                    res = query.in_("word_id", chunk).execute() if has_in else query.execute()
                    return res, has_in, chunk

                chunks = [all_word_ids[i:i + 150] for i in range(0, len(all_word_ids), 150)]
                chunk_results = await asyncio.gather(*[asyncio.to_thread(_fetch_senses_chunk, ch) for ch in chunks])
                for s_res, has_in, ch in chunk_results:
                    if s_res and s_res.data:
                        for s in s_res.data:
                            wid = s.get("word_id")
                            if not has_in and wid not in ch:
                                continue
                            senses_by_word_id.setdefault(wid, []).append(s)
            except Exception as e:
                logger.debug(f"Batch fetch senses error: {e}")

        all_sense_ids = []
        for item in words_data:
            wid = item.get("word_id")
            s_list = senses_by_word_id.get(wid, [])
            valid_senses = [s for s in s_list if str(s.get("meaning_vi") or "").strip()]
            if valid_senses:
                best_sense = max(valid_senses, key=lambda s: bool(str(s.get("example_en") or "").strip()))
                item["sense"] = best_sense
                item["sense_id"] = best_sense.get("id")
                all_sense_ids.append(best_sense.get("id"))

        # 3.3 Batch query lấy user_sense_progress song song
        progress_by_sense_id = {}
        if all_sense_ids and supabase_client:
            try:
                def _fetch_progress_chunk(chunk):
                    query = supabase_client.table("user_sense_progress").select(
                        "sense_id, mastery_score, current_repetition_id, next_review, wrong_count"
                    ).eq("user_id", user_id)
                    has_in = hasattr(query, "in_")
                    res = query.in_("sense_id", chunk).execute() if has_in else query.execute()
                    return res, has_in, chunk

                chunks = [all_sense_ids[i:i + 150] for i in range(0, len(all_sense_ids), 150)]
                chunk_results = await asyncio.gather(*[asyncio.to_thread(_fetch_progress_chunk, ch) for ch in chunks])
                for p_res, has_in, ch in chunk_results:
                    if p_res and p_res.data:
                        for p in p_res.data:
                            sid = p.get("sense_id")
                            if not has_in and sid not in ch:
                                continue
                            progress_by_sense_id[sid] = p
            except Exception as e:
                logger.debug(f"Batch fetch progress error: {e}")

        for item in words_data:
            sid = item.get("sense_id")
            p_data = progress_by_sense_id.get(sid, {})
            item["proficiency"] = p_data.get("mastery_score", 0.0)
            item["leitner_box"] = p_data.get("current_repetition_id") or 1
            item["next_review"] = p_data.get("next_review")
            item["attempts"] = item.get("encountered_count", 0) + item.get("translated_count", 0)

        # 4. Sắp xếp & Lọc theo:
        # 1. Ưu tiên lấy các từ đã được xác thực trước (is_verified = True)
        # 2. Sau đó ưu tiên theo số lượng dịch (translated_count desc)
        # 3. Tiếp theo là số lượng gặp (encountered_count desc)
        # 4. Kết hợp Spaced Repetition (đến hạn ôn tập is_due)
        now_iso = datetime.now(timezone.utc).isoformat()
        min_th = leitner.min_threshold
        max_th = leitner.max_threshold

        def is_due(item: Dict[str, Any]) -> bool:
            """Kiểm tra từ đã đến ngày ôn tập (due) theo box interval hay chưa."""
            nr = item.get("next_review")
            if not nr:
                return True  # Từ mới chưa ôn hoặc chưa có lịch -> sẵn sàng ôn tập
            try:
                return str(nr) <= now_iso
            except Exception:
                return True

        def get_count_priority_tuple(item: Dict[str, Any]) -> tuple:
            """Ưu tiên số lượng dịch, rồi đến số lượng gặp."""
            p = leitner.priority
            if p in ("translate_asc", "translated_asc"):
                return (-float(item.get("translated_count", 0)), -float(item.get("encountered_count", 0)))
            elif p in ("encounter_desc", "encountered_desc", "match_desc"):
                return (float(item.get("encountered_count", 0)), float(item.get("translated_count", 0)))
            elif p in ("encounter_asc", "encountered_asc", "match_asc"):
                return (-float(item.get("encountered_count", 0)), -float(item.get("translated_count", 0)))
            else:
                # Mặc định: số lượng dịch nhiều nhất, rồi đến số lượng gặp
                return (float(item.get("translated_count", 0)), float(item.get("encountered_count", 0)))

        sense_words = [item for item in words_data if item.get("sense")]

        # Tách thành 2 nhóm lớn: Đã xác thực vs Chưa xác thực
        verified_words = [
            w for w in sense_words
            if bool(w.get("is_validated") or str(w.get("validation_status", "")).lower() == "verified")
        ]
        unverified_words = [
            w for w in sense_words
            if not bool(w.get("is_validated") or str(w.get("validation_status", "")).lower() == "verified")
        ]

        def sort_group(words_list: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
            """Sắp xếp nội bộ nhóm từ: đến hạn (due) -> chưa đến hạn, ưu tiên theo số lượng dịch rồi số lượng gặp."""
            due_in_th = [w for w in words_list if (min_th <= w.get("proficiency", 0.0) <= max_th) and is_due(w)]
            not_due_in_th = [w for w in words_list if (min_th <= w.get("proficiency", 0.0) <= max_th) and not is_due(w)]
            th_words_set = {w["word"].lower() for w in (due_in_th + not_due_in_th)}
            due_other = [w for w in words_list if w["word"].lower() not in th_words_set and is_due(w)]
            not_due_other = [w for w in words_list if w["word"].lower() not in th_words_set and not is_due(w)]

            if leitner.priority == "due_first":
                due_in_th.sort(key=lambda x: str(x.get("next_review") or ""))
                not_due_in_th.sort(key=lambda x: str(x.get("next_review") or ""))
                due_other.sort(key=lambda x: str(x.get("next_review") or ""))
                not_due_other.sort(key=lambda x: str(x.get("next_review") or ""))
            else:
                due_in_th.sort(key=get_count_priority_tuple, reverse=True)
                not_due_in_th.sort(key=get_count_priority_tuple, reverse=True)
                due_other.sort(key=get_count_priority_tuple, reverse=True)
                not_due_other.sort(key=get_count_priority_tuple, reverse=True)

            return due_in_th + not_due_in_th + due_other + not_due_other

        # Ưu tiên lấy từ đã xác thực trước, sau đó mới lấy từ chưa xác thực
        sorted_verified = sort_group(verified_words)
        sorted_unverified = sort_group(unverified_words)
        selected_words = (sorted_verified + sorted_unverified)[:total_cards]

        # 6. Build choices & distractors
        available_meanings = list(dict.fromkeys(
            str(entry["sense"].get("meaning_vi") or "").strip()
            for entry in selected_words
            if entry.get("sense") and str(entry["sense"].get("meaning_vi") or "").strip()
        ))

        # Nếu danh sách distractors ít hơn 6, lấy thêm từ senses hệ thống để trắc nghiệm luôn đủ 4 đáp án
        if len(available_meanings) < 6 and supabase_client:
            try:
                def _fetch_extra_meanings():
                    query = supabase_client.table("senses").select("meaning_vi")
                    if hasattr(query, "not_"):
                        return query.not_.is_("meaning_vi", "null").limit(30).execute()
                    return query.limit(30).execute()

                extra_res = await asyncio.to_thread(_fetch_extra_meanings)
                if extra_res and extra_res.data:
                    for row in extra_res.data:
                        m_txt = str(row.get("meaning_vi") or "").strip()
                        if m_txt and m_txt not in available_meanings:
                            available_meanings.append(m_txt)
            except Exception as e:
                logger.debug(f"Fetch extra distractors error: {e}")

        cards: List[FlashcardCard] = []
        for item in selected_words:
            word_str = item["word"]
            s_data = item["sense"]
            meaning = str(s_data.get("meaning_vi") or "").strip()
            sense_id = s_data.get("id") or item.get("sense_id")
            distractors = [
                candidate
                for candidate in available_meanings
                if candidate.casefold() != meaning.casefold()
            ]

            prof = item.get("proficiency", 0.0)
            context_str = s_data.get("example_en")
            def_en = s_data.get("definition_en")
            def_vi = s_data.get("definition_vi")

            selected_task = cls._select_task_type(
                proficiency=prof,
                allowed_task_types=allowed_types,
                has_context=bool(context_str and context_str.strip()),
                has_definition_en=bool(def_en and def_en.strip()),
            )
            question_txt = cls._build_question_text(
                task_type=selected_task,
                word=word_str,
                meaning=meaning,
                context=context_str,
                definition_en=def_en,
                definition_vi=def_vi,
            )

            tasks = cls._build_card_tasks(
                word=word_str,
                meaning=meaning,
                distractors=distractors,
                allowed_task_types=allowed_types,
                proficiency=prof,
                definition_en=def_en,
                definition_vi=def_vi,
            )

            card = FlashcardCard(
                id=f"dyn_user_{uuid.uuid4().hex[:8]}",
                word=word_str,
                meaning=meaning,
                ipa=s_data.get("ipa"),
                question="",
                hint=def_vi or def_en or f"Bắt đầu bằng chữ '{word_str[0]}'",
                context=context_str,
                definition_en=def_en,
                definition_vi=def_vi,
                difficulty="medium" if prof >= 0 else "easy",
                timer=settings.per_card_timer or 15,
                points=10,
                tasks=tasks,
                sense_id=sense_id,
                user_proficiency=prof,
                user_attempts=item.get("attempts", 0),
                leitner_box=item.get("leitner_box", 1),
                selected_task_type=selected_task,
                question_text=question_txt,
                is_validated=bool(item.get("is_validated") or str(item.get("validation_status", "")).lower() == "verified"),
                validation_status="verified" if (item.get("is_validated") or str(item.get("validation_status", "")).lower() == "verified") else str(item.get("validation_status") or "unverified"),
            )
            cards.append(card)

        # 7. Nếu kho từ của user vẫn chưa đủ total_cards: Bổ sung từ kho hệ thống để đảm bảo luôn đủ số lượng thẻ
        if len(cards) < total_cards and supabase_client:
            try:
                existing_words = {c.word.lower() for c in cards}
                needed = total_cards - len(cards)
                system_cards = await cls.generate_system_dynamic_cards(
                    settings=settings,
                    supabase_client=supabase_client
                )
                for sc in system_cards:
                    if sc.word.lower() not in existing_words:
                        cards.append(sc)
                        existing_words.add(sc.word.lower())
                        if len(cards) >= total_cards:
                            break
            except Exception as e:
                logger.warning(f"Error supplementing system cards: {e}")

        return cards

    @classmethod
    async def generate_user_dynamic_cards_for_box(
        cls,
        user_id: str,
        box_number: Union[int, List[int]],
        settings: "FlashcardSettings",
        supabase_client: Any
    ) -> List["FlashcardCard"]:
        """
        Tạo danh sách cards động chỉ từ các từ trong một hoặc nhiều Leitner Box cụ thể của user.
        box_number là loop_order (số thứ tự box 1-5), cần chuyển sang loop id thực tế trong DB.
        """
        total_cards = settings.total_cards or 20
        allowed_types = settings.allowed_task_types or ["choice", "fill", "complete"]

        # Resolve mapping loop_id <-> loop_order & fetch user_sense_progress concurrently
        loop_id_to_order: Dict[Any, int] = {}
        target_boxes = [box_number] if isinstance(box_number, int) else list(box_number)

        words_in_box = []
        if supabase_client:
            try:
                def _fetch_loops():
                    return supabase_client.table("repetition_loops").select("id, loop_order").order("loop_order").execute()

                def _fetch_prog():
                    return supabase_client.table("user_sense_progress").select(
                        "sense_id, mastery_score, current_repetition_id, next_review, wrong_count"
                    ).eq("user_id", user_id).execute()

                loops_res, prog_res = await asyncio.gather(
                    asyncio.to_thread(_fetch_loops),
                    asyncio.to_thread(_fetch_prog),
                    return_exceptions=True,
                )
                if not isinstance(loops_res, Exception) and loops_res and loops_res.data:
                    loop_id_to_order = {l["id"]: l["loop_order"] for l in loops_res.data if l.get("loop_order") and l.get("id")}
                if isinstance(prog_res, Exception):
                    prog_res = None

                now = datetime.now(timezone.utc)
                eligible_progress = []
                for p in ((prog_res.data if prog_res else None) or []):
                    raw_rep = p.get("current_repetition_id") or 1
                    box_num = loop_id_to_order.get(raw_rep, raw_rep)
                    if box_num not in target_boxes:
                        continue

                    next_review_str = p.get("next_review")
                    is_due = True
                    if next_review_str:
                        try:
                            clean_dt_str = str(next_review_str).replace("Z", "+00:00")
                            nr_dt = datetime.fromisoformat(clean_dt_str)
                            if nr_dt.tzinfo is None:
                                nr_dt = nr_dt.replace(tzinfo=timezone.utc)
                            if (nr_dt - now).total_seconds() > 0:
                                is_due = False
                        except Exception:
                            is_due = True

                    if is_due:
                        eligible_progress.append(p)

                if eligible_progress:
                    sense_ids = [p["sense_id"] for p in eligible_progress]
                    progress_map = {p["sense_id"]: p for p in eligible_progress}

                    def _fetch_senses():
                        s_query = supabase_client.table("senses").select(
                            "id, word_id, meaning_vi, ipa, definition_en, definition_vi, example_en"
                        )
                        has_in = hasattr(s_query, "in_")
                        res = s_query.in_("id", sense_ids[:200]).execute() if has_in else s_query.execute()
                        return res, has_in

                    def _fetch_stats():
                        return supabase_client.table("user_word_statistics").select(
                            "word, encountered_count, translated_count"
                        ).eq("user_id", user_id).execute()

                    (senses_res, s_has_in), stat_res = await asyncio.gather(
                        asyncio.to_thread(_fetch_senses),
                        asyncio.to_thread(_fetch_stats),
                    )

                    if senses_res and senses_res.data:
                        raw_senses = [s for s in senses_res.data if (s_has_in or s.get("id") in sense_ids)]
                        word_ids = list({s["word_id"] for s in raw_senses if s.get("word_id")})

                        def _fetch_words():
                            w_query = supabase_client.table("words").select("id, word_text, is_validated, validation_status, has_meaning")
                            has_in = hasattr(w_query, "in_")
                            res = w_query.in_("id", word_ids).execute() if has_in else w_query.execute()
                            return res, has_in

                        words_res, w_has_in = await asyncio.to_thread(_fetch_words)
                        word_obj_map = {}
                        if words_res and words_res.data:
                            word_obj_map = {w["id"]: w for w in words_res.data if (w_has_in or w.get("id") in word_ids)}

                        stat_map = {}
                        if stat_res and stat_res.data:
                            stat_map = {s["word"].lower(): s for s in stat_res.data}

                        for sense in raw_senses:
                            sense_id = sense["id"]
                            word_id = sense.get("word_id")
                            word_info = word_obj_map.get(word_id, {})
                            word_text = word_info.get("word_text", "")
                            if not word_text or not str(sense.get("meaning_vi") or "").strip():
                                continue

                            val_status = str(word_info.get("validation_status") or "unverified").lower()
                            has_m = word_info.get("has_meaning")
                            is_val = bool(word_info.get("is_validated", False))
                            if val_status in ("no_meaning", "invalid") or has_m is False:
                                continue

                            prog = progress_map.get(sense_id, {})
                            stat = stat_map.get(word_text.lower(), {})

                            words_in_box.append({
                                "word": word_text,
                                "sense": sense,
                                "sense_id": sense_id,
                                "proficiency": prog.get("mastery_score", 0.0),
                                "leitner_box": loop_id_to_order.get(prog.get("current_repetition_id") or 1, 1),
                                "next_review": prog.get("next_review"),
                                "encountered_count": stat.get("encountered_count", 0),
                                "translated_count": stat.get("translated_count", 0),
                                "attempts": stat.get("encountered_count", 0) + stat.get("translated_count", 0),
                                "is_validated": is_val,
                                "validation_status": "verified" if is_val else val_status,
                            })
            except Exception as e:
                logger.warning(f"Error querying box {box_number} words: {e}")

        if not words_in_box:
            return []

        # Build distractors pool từ toàn bộ words_in_box
        available_meanings = list(dict.fromkeys(
            str(item["sense"].get("meaning_vi") or "").strip()
            for item in words_in_box
            if str(item["sense"].get("meaning_vi") or "").strip()
        ))

        # Bổ sung distractors nếu pool quá nhỏ
        if len(available_meanings) < 6 and supabase_client:
            try:
                query = supabase_client.table("senses").select("meaning_vi")
                if hasattr(query, "not_"):
                    extra_res = query.not_.is_("meaning_vi", "null").limit(50).execute()
                else:
                    extra_res = query.limit(50).execute()
                if extra_res and extra_res.data:
                    for row in extra_res.data:
                        m_txt = str(row.get("meaning_vi") or "").strip()
                        if m_txt and m_txt not in available_meanings:
                            available_meanings.append(m_txt)
            except Exception:
                pass

        # Sắp xếp ưu tiên: từ đã xác thực trước -> theo số lượng dịch -> theo số lượng gặp
        words_in_box.sort(
            key=lambda x: (
                1 if (x.get("is_validated") or str(x.get("validation_status", "")).lower() == "verified") else 0,
                x.get("translated_count", 0),
                x.get("encountered_count", 0),
            ),
            reverse=True,
        )
        selected = words_in_box[:total_cards]

        cards = []
        for item in selected:
            word_str = item["word"]
            s_data = item["sense"]
            meaning = str(s_data.get("meaning_vi") or "").strip()
            sense_id = item["sense_id"]
            prof = item.get("proficiency", 0.0)
            context_str = s_data.get("example_en")
            def_en = s_data.get("definition_en")
            def_vi = s_data.get("definition_vi")

            distractors = [m for m in available_meanings if m.casefold() != meaning.casefold()]

            selected_task = cls._select_task_type(
                proficiency=prof,
                allowed_task_types=allowed_types,
                has_context=bool(context_str and context_str.strip()),
                has_definition_en=bool(def_en and def_en.strip()),
            )
            question_txt = cls._build_question_text(
                task_type=selected_task,
                word=word_str,
                meaning=meaning,
                context=context_str,
                definition_en=def_en,
                definition_vi=def_vi,
            )
            tasks = cls._build_card_tasks(
                word=word_str,
                meaning=meaning,
                distractors=distractors,
                allowed_task_types=allowed_types,
                proficiency=prof,
                definition_en=def_en,
                definition_vi=def_vi,
            )

            card = FlashcardCard(
                id=f"box_{box_number}_{uuid.uuid4().hex[:8]}",
                word=word_str,
                meaning=meaning,
                ipa=s_data.get("ipa"),
                question="",
                hint=def_vi or def_en or f"Bắt đầu bằng chữ '{word_str[0]}'",
                context=context_str,
                definition_en=def_en,
                definition_vi=def_vi,
                difficulty="medium" if prof >= 0 else "easy",
                timer=settings.per_card_timer or 15,
                points=10,
                tasks=tasks,
                sense_id=sense_id,
                user_proficiency=prof,
                user_attempts=item.get("attempts", 0),
                leitner_box=item.get("leitner_box", box_number),
                selected_task_type=selected_task,
                question_text=question_txt,
                is_validated=bool(item.get("is_validated") or str(item.get("validation_status", "")).lower() == "verified"),
                validation_status="verified" if (item.get("is_validated") or str(item.get("validation_status", "")).lower() == "verified") else str(item.get("validation_status") or "unverified"),
            )
            cards.append(card)

        return cards

    @classmethod
    async def generate_system_dynamic_cards(
        cls,
        settings: FlashcardSettings,
        supabase_client: Any
    ) -> List[FlashcardCard]:
        """
        Tạo danh sách cards động từ kho từ vựng toàn hệ thống (bảng senses và words).
        """
        total_cards = settings.total_cards or 20
        allowed_types = settings.allowed_task_types or ["choice", "fill", "complete"]

        cards: List[FlashcardCard] = []
        items = []

        if supabase_client:
            try:
                by_word: Dict[str, Dict[str, Any]] = {}
                target_rows = max(total_cards * 2, 40)
                page_size = min(1000, max(120, target_rows))
                offset = 0

                for _ in range(5):
                    def _fetch_sys_senses(_off=offset, _sz=page_size):
                        q = supabase_client.table("senses").select(
                            "id, meaning_vi, ipa, definition_en, definition_vi, example_en, words(word_text, is_validated, validation_status, has_meaning)"
                        )
                        if hasattr(q, "not_"):
                            q = q.not_.is_("meaning_vi", "null")
                        if hasattr(q, "range"):
                            return q.range(_off, _off + _sz - 1).execute()
                        return q.limit(_sz).execute()

                    senses_res = await asyncio.to_thread(_fetch_sys_senses)
                    rows = (senses_res.data if senses_res else None) or []
                    if not rows:
                        break

                    for row in rows:
                        w_obj = row.get("words") or {}
                        w_text = str(w_obj.get("word_text") or "").strip()
                        meaning_vi = str(row.get("meaning_vi") or "").strip()
                        val_status = str(w_obj.get("validation_status") or "unverified").lower()
                        has_m = w_obj.get("has_meaning")
                        is_val = bool(w_obj.get("is_validated", False))

                        # Bỏ qua từ không hợp lệ hoặc thiếu nghĩa
                        if val_status in ("no_meaning", "invalid") or has_m is False:
                            continue
                        if not w_text or not meaning_vi:
                            continue

                        w_key = w_text.lower()
                        score = (2 if is_val else 0) + (1 if str(row.get("example_en") or "").strip() else 0)
                        cand = {
                            "id": row.get("id"),
                            "word": w_text,
                            "meaning_vi": meaning_vi,
                            "ipa": row.get("ipa"),
                            "definition_en": row.get("definition_en"),
                            "definition_vi": row.get("definition_vi"),
                            "example_en": row.get("example_en"),
                            "is_validated": is_val,
                            "validation_status": "verified" if is_val else val_status,
                            "_score": score,
                        }
                        prev = by_word.get(w_key)
                        if not prev or cand["_score"] > prev["_score"]:
                            by_word[w_key] = cand

                    if len(by_word) >= total_cards or len(rows) < page_size:
                        break
                    offset += len(rows)

                items = list(by_word.values())
            except Exception as e:
                logger.warning(f"Error fetching system senses: {e}")

        if not items:
            return []

        # Ưu tiên từ đã xác thực trước trong hệ thống, xáo trộn nhẹ trong cùng nhóm để mỗi lượt học đa dạng hơn
        verified_items = [
            it for it in items
            if it.get("is_validated") or str(it.get("validation_status", "")).lower() == "verified"
        ]
        other_items = [
            it for it in items
            if not (it.get("is_validated") or str(it.get("validation_status", "")).lower() == "verified")
        ]
        random.shuffle(verified_items)
        random.shuffle(other_items)
        items = verified_items + other_items
        selected = items[:total_cards]
        all_meanings = list(dict.fromkeys(
            str(it.get("meaning_vi") or "").strip()
            for it in items
            if str(it.get("meaning_vi") or "").strip()
        ))

        for it in selected:
            word_str = it.get("word") or "word"
            meaning = it.get("meaning_vi") or "nghĩa"
            context_str = it.get("example_en")
            def_en = it.get("definition_en")
            def_vi = it.get("definition_vi")
            distractors = [m for m in all_meanings if m != meaning]
            random.shuffle(distractors)

            # System dynamic: proficiency=0, backend chọn task type theo spec
            selected_task = cls._select_task_type(
                proficiency=0.0,
                allowed_task_types=allowed_types,
                has_context=bool(context_str and context_str.strip()),
                has_definition_en=bool(def_en and def_en.strip()),
            )
            question_txt = cls._build_question_text(
                task_type=selected_task,
                word=word_str,
                meaning=meaning,
                context=context_str,
                definition_en=def_en,
                definition_vi=def_vi,
            )

            tasks = cls._build_card_tasks(
                word=word_str,
                meaning=meaning,
                distractors=distractors,
                allowed_task_types=allowed_types,
                proficiency=0.0,
                definition_en=def_en,
                definition_vi=def_vi,
            )

            card = FlashcardCard(
                id=f"dyn_sys_{uuid.uuid4().hex[:8]}",
                word=word_str,
                meaning=meaning,
                ipa=it.get("ipa"),
                question="",
                hint=def_en or f"Chữ cái đầu: {word_str[0]}",
                context=context_str,
                definition_en=def_en,
                definition_vi=def_vi,
                difficulty="medium",
                timer=settings.per_card_timer or 15,
                points=10,
                tasks=tasks,
                sense_id=it.get("id"),
                user_proficiency=0.0,
                user_attempts=0,
                leitner_box=1,
                selected_task_type=selected_task,
                question_text=question_txt,
                is_validated=bool(it.get("is_validated") or str(it.get("validation_status", "")).lower() == "verified"),
                validation_status="verified" if (it.get("is_validated") or str(it.get("validation_status", "")).lower() == "verified") else str(it.get("validation_status") or "unverified"),
            )
            cards.append(card)

        return cards
