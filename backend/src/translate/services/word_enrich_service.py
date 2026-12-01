import re
import uuid
from typing import Dict, Any, List, Optional
from datetime import datetime, timezone
from loguru import logger
import nltk
from nltk.corpus import wordnet as wn
from supabase import Client

from src.core.supabase import get_system_client
from src.core.nlp_resources import ensure_nltk_resource
from src.translate.services.ipa_service import get_ipa_service
from src.translate.manager.translate_engine_manager import (
    TranslateEngineManager,
    get_translate_engine_manager,
)
from src.translate.services.vocab_service import VocabService
from src.shared.translate.definition_translator import translate_definitions_batch


class WordEnrichService:
    """
    Service làm giàu dữ liệu từ vựng bằng các phương thức có sẵn trong hệ thống:
    1. Phiên âm IPA chuẩn từ IpaService.
    2. Các nghĩa (senses), định nghĩa tiếng Anh, ví dụ, từ đồng nghĩa (synonyms),
       từ trái nghĩa (antonyms) từ WordNet (NLTK) thông qua VocabService.
    3. Chọn và xác định nghĩa tiếng Việt chuẩn theo cơ chế probes & ngữ cảnh của VocabService,
       thực hiện qua TranslateEngineManager thống nhất.
    4. Lưu trữ và đồng bộ vào bảng words, senses, user_words, user_sense_notes.
    """

    def __init__(
        self,
        client: Optional[Client] = None,
        engine_manager: Optional[TranslateEngineManager] = None,
        vocab_service: Optional[VocabService] = None,
    ):
        self.client = client or get_system_client()
        self.ipa_service = get_ipa_service()
        self.engine_manager = engine_manager or get_translate_engine_manager()
        if vocab_service is not None:
            self.vocab_service = vocab_service
        else:
            from src.translate.routers.translate_router import get_vocab_service
            from src.translate.services.translate_service import TranslateService
            self.vocab_service = get_vocab_service(
                translator=TranslateService(engine_manager=self.engine_manager)
            )

    async def _translate_meaning(self, word: str) -> str:
        """Dịch nghĩa tiếng Việt súc tích cho từ vựng bằng TranslateEngineManager."""
        try:
            vi_meanings = await self.engine_manager.translate(
                source="en",
                text=word,
                target_lang="vi"
            )
            if vi_meanings:
                clean_m = vi_meanings.strip()
                if "(NOTICE:" in clean_m:
                    clean_m = clean_m[:clean_m.index("(NOTICE:")].strip()
                # Lấy 1-2 nghĩa đầu tiên nếu kết quả phân tách bằng dấu phẩy
                parts = [p.strip() for p in clean_m.split(",") if p.strip()]
                if parts:
                    return ", ".join(parts[:2])
                return clean_m
        except Exception as e:
            logger.debug(f"Translate meaning failed for '{word}': {e}")
        return word

    async def enrich_word(self, word: str, user_id: Optional[str] = None) -> Dict[str, Any]:
        """
        Làm giàu và cập nhật toàn bộ thông tin từ vựng:
        - Cập nhật IPA
        - Cập nhật các nghĩa (Senses) từ WordNet
        - Cập nhật câu ví dụ, từ đồng nghĩa, trái nghĩa
        - Dịch nghĩa tiếng Việt
        - Lưu vào words và senses
        """
        clean_w = word.strip().lower()
        now_iso = datetime.now(timezone.utc).isoformat()

        # 1. Lấy phiên âm IPA chuẩn
        ipa_val = self.ipa_service.get_ipa(clean_w) or ""

        # 2. Đảm bảo bản ghi trong bảng words
        word_rec = self.client.table("words").select("*").eq("word_text", clean_w).limit(1).execute()
        word_id = None
        if word_rec and word_rec.data:
            word_id = word_rec.data[0]["id"]
            self.client.table("words").update({
                "is_validated": True,
                "validation_status": "verified",
                "has_meaning": True,
                "updated_at": now_iso
            }).eq("id", word_id).execute()
        else:
            new_w = self.client.table("words").insert({
                "word_text": clean_w,
                "is_validated": True,
                "validation_status": "verified",
                "has_meaning": True,
                "created_at": now_iso,
                "updated_at": now_iso
            }).execute()
            if new_w and new_w.data:
                word_id = new_w.data[0]["id"]

        if not word_id:
            word_id = str(uuid.uuid4())

        # Lấy trước dữ liệu cá nhân của user (nếu có) để phục vụ WSD
        personal_translation = ""
        personal_context = ""
        user_stats = {}
        if user_id:
            try:
                stat_res = self.client.table("user_word_statistics").select("*").eq("user_id", user_id).eq("word", clean_w).limit(1).execute()
                if stat_res and stat_res.data:
                    user_stats = stat_res.data[0]
            except Exception as e:
                logger.debug(f"User stats notice: {e}")

            try:
                s_ids_res = self.client.table("senses").select("id").eq("word_id", word_id).execute()
                old_s_ids = [s["id"] for s in (s_ids_res.data or []) if s.get("id")]
                if old_s_ids:
                    note_res = self.client.table("user_sense_notes").select("meaning_note, context").eq("user_id", user_id).in_("sense_id", old_s_ids).limit(1).execute()
                    if note_res and note_res.data:
                        personal_translation = note_res.data[0].get("meaning_note") or ""
                        personal_context = note_res.data[0].get("context") or ""
            except Exception as e:
                logger.debug(f"Early note lookup notice: {e}")

        # Dịch câu ngữ cảnh sang tiếng Việt (nếu có) để đối chiếu xác minh nghĩa
        translated_context = None
        if personal_context and personal_context.strip():
            try:
                translated_context = await self.engine_manager.translate(
                    source="en",
                    text=personal_context.strip(),
                    target_lang="vi"
                )
            except Exception as e:
                logger.debug(f"Translate personal_context notice: {e}")

        # 3. Trích xuất các senses từ WordNet
        ensure_nltk_resource("corpora/wordnet", "wordnet")
        pos_map = {"n": "noun", "v": "verb", "a": "adjective", "s": "adjective", "r": "adverb"}
        synsets = wn.synsets(clean_w)
        if not synsets and (" " in clean_w or "-" in clean_w):
            synsets = wn.synsets(clean_w.replace(" ", "_").replace("-", "_"))

        extracted_senses: List[Dict[str, Any]] = []

        # Dịch bản dịch nghĩa chuẩn của từ gốc trước để làm fallback súc tích
        default_word_vi = await self._translate_meaning(clean_w)

        if synsets:
            context_vec = None
            if personal_context and personal_context.strip():
                try:
                    context_vec = self.vocab_service.embedding_service.get_embedding(personal_context)
                except Exception as e:
                    logger.debug(f"Embed personal_context notice: {e}")

            scored_senses = []
            # Lấy tối đa 5 synsets tiêu biểu nhất của từ
            for syn in synsets[:5]:
                syn_name = syn.name()
                pos_char = syn.pos()
                part_of_speech = pos_map.get(pos_char, "noun")
                definition_en = syn.definition() or ""
                examples = syn.examples()
                example_en = examples[0] if examples else ""

                # Dùng chung cơ chế trích xuất synonyms / antonyms từ VocabService
                synonyms = self.vocab_service._extract_synonyms_from_synset(
                    syn, excluded_words=[clean_w], max_synonyms=6
                )
                antonyms = self.vocab_service._extract_antonyms_from_synset(
                    syn, max_antonyms=6
                )

                # Dùng chung cơ chế chọn nghĩa tiếng Việt từ VocabService
                # Chỉ dùng từ đồng nghĩa (synonyms) làm probes, không dịch định nghĩa vào meaning_vi
                vi_meanings = await self.vocab_service._get_vi_meanings(
                    word=clean_w,
                    synset_name=syn_name,
                    best_substitutes=synonyms[:2],
                    definition="",
                    sentence_text=personal_context or example_en or clean_w,
                    translated_sentence=translated_context,
                    pos_tag=part_of_speech,
                )
                meaning_vi = ", ".join(vi_meanings[:2]) if vi_meanings else ""
                # Nếu không tìm thấy nghĩa khác qua từ đồng nghĩa, dùng trực tiếp bản dịch nghĩa của từ gốc
                if not meaning_vi:
                    meaning_vi = default_word_vi

                # Tính điểm phù hợp ngữ cảnh (WSD scoring) nếu user có ngữ cảnh cá nhân
                context_score = 0.0
                if personal_context and context_vec is not None:
                    try:
                        lesk_s = self.vocab_service._compute_lesk_score(personal_context, syn)
                        def_s = self.vocab_service._compute_ctx_definition_score(syn, context_vec)
                        context_score = (0.5 * lesk_s) + (0.5 * def_s)
                    except Exception as e:
                        logger.debug(f"Score sense notice: {e}")

                sense_id = f"wn_{clean_w[:8]}_{syn_name.replace('.', '_')}"
                scored_senses.append((
                    context_score,
                    {
                        "id": sense_id,
                        "word_id": word_id,
                        "meaning_vi": meaning_vi,
                        "definition_en": definition_en,
                        "example_en": example_en,
                        "synonyms": synonyms[:6],
                        "antonyms": antonyms[:6],
                        "part_of_speech": part_of_speech,
                        "ipa": ipa_val,
                        "is_trusted": True,
                    }
                ))

            # Nếu có ngữ cảnh cá nhân, sắp xếp senses theo điểm phù hợp ngữ cảnh cao nhất lên đầu
            if personal_context:
                scored_senses.sort(key=lambda x: x[0], reverse=True)

            extracted_senses = [s[1] for s in scored_senses]

            # Dịch hàng loạt các định nghĩa tiếng Anh (definition_en) sang tiếng Việt (definition_vi)
            def_vi_map = await translate_definitions_batch(
                [s.get("definition_en") for s in extracted_senses],
                engine_manager=self.engine_manager,
            )
            for s in extracted_senses:
                d_en = (s.get("definition_en") or "").strip()
                s["definition_vi"] = def_vi_map.get(d_en, "") if d_en else ""
        else:
            # Fallback nếu từ không có trong WordNet (từ tech mới / từ đặc thù)
            meaning_vi = await self._translate_meaning(clean_w)
            sense_id = f"enrich_{clean_w[:8]}_{uuid.uuid4().hex[:6]}"
            extracted_senses.append({
                "id": sense_id,
                "word_id": word_id,
                "meaning_vi": meaning_vi,
                "definition_en": "",
                "definition_vi": "",
                "example_en": "",
                "synonyms": [],
                "antonyms": [],
                "part_of_speech": "noun",
                "ipa": ipa_val,
                "is_trusted": True,
            })

        # 4. Upsert các senses vào bảng senses
        for s in extracted_senses:
            try:
                # Kiểm tra sense đã tồn tại theo id hoặc (word_id, definition_en)
                existing = None
                res_id = self.client.table("senses").select("id, meaning_vi, definition_vi").eq("id", s["id"]).limit(1).execute()
                if res_id and res_id.data:
                    existing = res_id.data[0]
                elif s.get("definition_en"):
                    res_def = self.client.table("senses").select("id, meaning_vi, definition_vi").eq("word_id", word_id).eq("definition_en", s["definition_en"]).limit(1).execute()
                    if res_def and res_def.data:
                        existing = res_def.data[0]

                if existing:
                    # Cập nhật nghĩa mới nhất cho sense, fallback về nghĩa cũ nếu rỗng
                    final_vi = s["meaning_vi"] or existing.get("meaning_vi") or default_word_vi
                    final_def_vi = s.get("definition_vi") or existing.get("definition_vi") or ""
                    self.client.table("senses").update({
                        "meaning_vi": final_vi,
                        "definition_en": s["definition_en"],
                        "definition_vi": final_def_vi,
                        "example_en": s["example_en"],
                        "synonyms": s["synonyms"],
                        "antonyms": s["antonyms"],
                        "part_of_speech": s["part_of_speech"],
                        "ipa": ipa_val,
                        "is_trusted": True,
                        "updated_at": now_iso
                    }).eq("id", existing["id"]).execute()
                    s["id"] = existing["id"]
                    s["meaning_vi"] = final_vi
                    s["definition_vi"] = final_def_vi
                else:
                    self.client.table("senses").insert({
                        "id": s["id"],
                        "word_id": word_id,
                        "meaning_vi": s["meaning_vi"],
                        "definition_en": s["definition_en"],
                        "definition_vi": s.get("definition_vi") or "",
                        "example_en": s["example_en"],
                        "synonyms": s["synonyms"],
                        "antonyms": s["antonyms"],
                        "part_of_speech": s["part_of_speech"],
                        "ipa": ipa_val,
                        "is_trusted": True,
                        "created_at": now_iso,
                        "updated_at": now_iso
                    }).execute()
            except Exception as e:
                logger.warning(f"Error upserting sense '{s['id']}': {e}")

        # 5. Nếu chưa có ghi chú cá nhân, thử lấy theo primary_sense_id
        if user_id and not personal_translation and not personal_context:
            try:
                primary_sense_id = extracted_senses[0]["id"] if extracted_senses else None
                if primary_sense_id:
                    note_res = self.client.table("user_sense_notes").select("meaning_note, context").eq("user_id", user_id).eq("sense_id", primary_sense_id).limit(1).execute()
                    if note_res and note_res.data:
                        personal_translation = note_res.data[0].get("meaning_note") or ""
                        personal_context = note_res.data[0].get("context") or ""
            except Exception as e:
                logger.debug(f"User sense notes notice: {e}")

        return {
            "success": True,
            "word": clean_w,
            "ipa": ipa_val,
            "validation_status": "verified",
            "is_validated": True,
            "has_meaning": True,
            "encountered_count": user_stats.get("encountered_count", 0),
            "translated_count": user_stats.get("translated_count", 0),
            "total_count": user_stats.get("total_count", 0),
            "last_seen": user_stats.get("last_seen"),
            "personal_translation": personal_translation,
            "personal_context": personal_context,
            "senses_count": len(extracted_senses),
            "senses": extracted_senses,
            "message": f"Đã cập nhật nghĩa, IPA, ví dụ và từ đồng/trái nghĩa cho '{clean_w}' thành công."
        }

    async def get_word_details(self, word: str, user_id: Optional[str] = None) -> Dict[str, Any]:
        """Lấy toàn bộ thông tin chi tiết và danh sách tất cả các nghĩa (senses) của từ."""
        clean_w = word.strip().lower()

        # 1. Lấy thông tin từ bảng words
        word_rec = self.client.table("words").select("*").eq("word_text", clean_w).limit(1).execute()
        if not word_rec or not word_rec.data:
            # Nếu từ chưa có trong DB, tự động làm giàu
            return await self.enrich_word(clean_w, user_id)

        w_data = word_rec.data[0]
        word_id = w_data["id"]

        # 2. Lấy danh sách tất cả các senses
        s_res = self.client.table("senses").select("*").eq("word_id", word_id).order("match_count", desc=True).execute()
        senses = s_res.data or []

        # Nếu chưa có sense nào hoặc sense chưa có IPA/nghĩa, tự động chạy enrich
        if not senses or not any(s.get("meaning_vi") for s in senses) or not any(s.get("ipa") for s in senses):
            return await self.enrich_word(clean_w, user_id)

        # Bổ sung definition_vi cho các senses có definition_en nhưng chưa có nghĩa tiếng Việt
        missing_def_senses = [
            s for s in senses
            if (s.get("definition_en") or "").strip() and not (s.get("definition_vi") or "").strip()
        ]
        if missing_def_senses:
            def_vi_map = await translate_definitions_batch(
                [s.get("definition_en") for s in missing_def_senses],
                engine_manager=self.engine_manager,
            )
            if def_vi_map:
                now_iso = datetime.now(timezone.utc).isoformat()
                for s in missing_def_senses:
                    d_en = (s.get("definition_en") or "").strip()
                    d_vi = def_vi_map.get(d_en)
                    if d_vi:
                        s["definition_vi"] = d_vi
                        try:
                            self.client.table("senses").update({
                                "definition_vi": d_vi,
                                "updated_at": now_iso,
                            }).eq("id", s["id"]).execute()
                        except Exception as e:
                            logger.debug(f"Backfill definition_vi failed for sense '{s.get('id')}': {e}")

        # Lấy IPA từ sense đầu tiên hoặc từ IpaService
        ipa_val = senses[0].get("ipa") or self.ipa_service.get_ipa(clean_w) or ""

        # 3. Lấy dữ liệu cá nhân của user
        user_stats = {}
        personal_translation = ""
        personal_context = ""
        if user_id:
            try:
                stat_res = self.client.table("user_word_statistics").select("*").eq("user_id", user_id).eq("word", clean_w).limit(1).execute()
                if stat_res and stat_res.data:
                    user_stats = stat_res.data[0]
            except Exception as e:
                logger.debug(f"User stats notice: {e}")

            # Lấy ghi chú cá nhân từ user_sense_notes
            try:
                sense_ids = [s["id"] for s in senses if s.get("id")]
                if sense_ids:
                    note_res = self.client.table("user_sense_notes").select("meaning_note, context").eq("user_id", user_id).in_("sense_id", sense_ids).limit(1).execute()
                    if note_res and note_res.data:
                        personal_translation = note_res.data[0].get("meaning_note") or ""
                        personal_context = note_res.data[0].get("context") or ""
            except Exception as e:
                logger.debug(f"User note notice: {e}")

        return {
            "success": True,
            "word": clean_w,
            "ipa": ipa_val,
            "validation_status": w_data.get("validation_status") or "verified",
            "is_validated": bool(w_data.get("is_validated", False)),
            "has_meaning": w_data.get("has_meaning") is not False,
            "encountered_count": user_stats.get("encountered_count", 0),
            "translated_count": user_stats.get("translated_count", 0),
            "total_count": user_stats.get("total_count", 0),
            "last_seen": user_stats.get("last_seen"),
            "personal_translation": personal_translation,
            "personal_context": personal_context,
            "senses_count": len(senses),
            "senses": senses
        }

