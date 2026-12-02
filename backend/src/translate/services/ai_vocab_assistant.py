import json
import uuid
import re
from typing import List, Dict, Any, Optional, Tuple
from datetime import datetime, timezone
from loguru import logger
from google import genai
from google.genai import types as genai_types
from pydantic import BaseModel, Field
from supabase import Client

from src.config import get_settings
from src.translate.manager.translate_engine_manager import get_translate_engine_manager

# ──────────────────────────────────────────────────────────────────────────────
# Pydantic Output Models (dùng làm response_schema cho Gemini Structured Output)
# ──────────────────────────────────────────────────────────────────────────────

class WordVerificationItem(BaseModel):
    word: str
    is_valid: bool = Field(description="Từ này có phải là từ tiếng Anh chuẩn xác hay không")
    has_meaning: bool = Field(description="Từ này có nghĩa từ vựng thực tế hay không")
    primary_meaning_vi: Optional[str] = Field(default="", description="Nghĩa tiếng Việt chuẩn, súc tích trong ngữ cảnh (rỗng nếu sai)")
    ipa: Optional[str] = Field(default="", description="Phiên âm IPA chuẩn quốc tế")
    part_of_speech: Optional[str] = Field(default="noun", description="Từ loại: noun, verb, adjective, adverb, ...")
    definition_en: Optional[str] = Field(default="", description="Định nghĩa ngắn gọn bằng tiếng Anh (rỗng nếu sai)")
    definition_vi: Optional[str] = Field(default="", description="Định nghĩa bằng tiếng Việt (để trống nếu từ sai/không hợp lệ)")
    example_en: Optional[str] = Field(default="", description="Câu ví dụ tiếng Anh (dùng lại câu context chung nếu có, rỗng nếu sai)")
    cefr_level: Optional[str] = Field(default="B1", description="Cấp độ CEFR: A1, A2, B1, B2, C1, C2")


class WordVerificationResponse(BaseModel):
    items: List[WordVerificationItem]


class WordMeaningFallback(BaseModel):
    meaning_vi: str = Field(description="Nghĩa tiếng Việt chính xác và ngắn gọn của từ")


class SuggestedTheme(BaseModel):
    theme: str = Field(description="Tên domain/lĩnh vực từ vựng (ví dụ: 'IT Infrastructure & Cloud')")
    description: str = Field(description="Lý do tại sao domain này phù hợp dựa trên từ vựng hiện tại của user")


class CEFRBreakdown(BaseModel):
    """Phân bố tỷ lệ % theo từng cấp độ CEFR — dùng named fields để tránh lỗi additionalProperties."""
    A1: float = Field(default=0.0, description="Tỷ lệ % từ cấp A1")
    A2: float = Field(default=0.0, description="Tỷ lệ % từ cấp A2")
    B1: float = Field(default=0.0, description="Tỷ lệ % từ cấp B1")
    B2: float = Field(default=0.0, description="Tỷ lệ % từ cấp B2")
    C1: float = Field(default=0.0, description="Tỷ lệ % từ cấp C1")
    C2: float = Field(default=0.0, description="Tỷ lệ % từ cấp C2")

    def to_dict(self) -> Dict[str, float]:
        return {"A1": self.A1, "A2": self.A2, "B1": self.B1, "B2": self.B2, "C1": self.C1, "C2": self.C2}


class AIProfileAnalysis(BaseModel):
    cefr_level: str = Field(description="Cấp độ CEFR dự đoán kèm mô tả (ví dụ: 'B1 - Intermediate', 'B2 - Upper Intermediate')")
    estimated_vocab_size: int = Field(description="Quy mô tổng vốn từ ước tính tương đối của người dùng")
    active_vocab_size: int = Field(description="Số lượng từ vựng chủ động (từ dùng được, dịch đúng)")
    passive_vocab_size: int = Field(description="Số lượng từ vựng thụ động (từ nhận biết được khi đọc)")
    accuracy_rate: float = Field(description="Tỷ lệ chính xác ước tính từ lịch sử bài tập/flashcard (%)")
    retention_score: float = Field(description="Điểm duy trì trí nhớ Spaced Repetition (thang điểm 0 - 100)")
    level_breakdown: CEFRBreakdown = Field(description="Tỷ lệ phân bố % các cấp độ A1, A2, B1, B2, C1, C2")
    strengths: List[str] = Field(description="Danh sách các điểm mạnh về vốn từ của user")
    weaknesses: List[str] = Field(description="Danh sách các điểm yếu / lỗ hổng từ vựng cần cải thiện")
    error_patterns: List[str] = Field(description="Quy luật hoặc dạng bài/dạng từ user hay trả lời sai")
    recommendations: List[str] = Field(description="Các đề xuất hành động cụ thể để nâng cao trình độ")
    suggested_themes: List[SuggestedTheme] = Field(
        description="3-4 domain/lĩnh vực từ vựng chuyên sâu được xác định TỪ vốn từ THỰC TẾ của user, mỗi mục có theme và description"
    )
    raw_summary: str = Field(description="Đoạn văn tổng kết và lời khuyên truyền cảm hứng bằng tiếng Việt")


# ──────────────────────────────────────────────────────────────────────────────
# Hằng số & Danh mục lọc Typo / Rác
# ──────────────────────────────────────────────────────────────────────────────

MAX_CHARS_PER_BATCH = 10_000  # Giới hạn ký tự mỗi lần gửi lên Gemini để xác thực

# Tập hợp các từ tiếng Anh 2 chữ cái hợp lệ phổ biến
VALID_2LETTER_WORDS = {
    "am", "an", "as", "at", "be", "by", "do", "eu", "go", "he", "hi",
    "if", "in", "is", "it", "me", "my", "no", "of", "ok", "on", "or",
    "so", "to", "up", "us", "we", "tv", "id", "ai", "ex", "ox"
}

# Các chuỗi gõ phím ngẫu nhiên (keyboard smash) phổ biến
KEYBOARD_SMASH_PATTERNS = [
    "asdf", "sdfg", "dfgh", "fghj", "ghjk", "hjkl",
    "qwerty", "werty", "ertyu", "rtyui",
    "zxcv", "xcvb", "cvbn"
]

# Tên riêng tiếng Việt hoặc từ tiếng Việt không phải từ vựng tiếng Anh
COMMON_VN_NON_ENGLISH = {
    "anh", "cao", "phu", "tho", "nguyen", "tran", "pham", "hoang",
    "huynh", "phan", "dang", "bui", "ngo", "duong", "khong"
}

# Các mảnh từ bị cắt cụt do thao tác bôi đen chọn từ dở dang
COMMON_TRUNCATED_FRAGMENTS = {
    "aftern", "afterno", "afternon", "befor", "becaus", "differen", "importan"
}

ENGLISH_VOWELS = set("aeiouy")


class AIVocabAssistant:
    def __init__(self):
        settings = get_settings()
        self.api_key = settings.get_gemini_key("analysis")
        self.backup_api_key = settings.gemini_api_key_backup
        self.primary_model = settings.gemini_model or "gemini-2.5-flash"
        self.fallback_models = [
            self.primary_model,
            "gemini-2.0-flash",
            "gemini-2.5-flash-lite",
            "gemini-1.5-flash"
        ]
        self.client = None
        if self.api_key:
            try:
                self.client = genai.Client(api_key=self.api_key)
            except Exception as e:
                logger.warning(f"AIVocabAssistant: Không thể khởi tạo Gemini client: {e}")

    # ──────────────────────────────────────────────────────────────────────────
    # CORE: Gọi Gemini với Structured Output (Output Model / response_schema)
    # ──────────────────────────────────────────────────────────────────────────

    def _call_gemini_structured(self, prompt: str, response_schema) -> Optional[Any]:
        """
        Gọi Gemini với Structured Output (response_schema = Pydantic model).
        Tự động fallback qua các model và API key dự phòng khi gặp lỗi 503/429/overload.
        Trả về dict (đã parse từ JSON), hoặc None nếu tất cả model đều lỗi.
        """
        if not self.client and self.backup_api_key:
            try:
                self.client = genai.Client(api_key=self.backup_api_key)
            except Exception:
                pass

        if not self.client:
            logger.warning("AIVocabAssistant: Client Gemini chưa được khởi tạo.")
            return None

        # Loại bỏ model trùng lặp trong danh sách fallback
        models = []
        for m in self.fallback_models:
            if m and m not in models:
                models.append(m)

        def _try_models(client_inst):
            last_err = None
            for m in models:
                try:
                    config = genai_types.GenerateContentConfig(
                        response_mime_type="application/json",
                        response_schema=response_schema
                    )
                    resp = client_inst.models.generate_content(
                        model=m,
                        contents=prompt,
                        config=config
                    )
                    if resp and resp.text:
                        return json.loads(resp.text.strip()), None
                except Exception as e:
                    last_err = e
                    logger.warning(f"AIVocabAssistant: Gemini model '{m}' thất bại: {e}")
                    continue
            return None, last_err

        res, last_error = _try_models(self.client)
        if res is not None:
            return res

        # Thử fallback sang backup API key nếu có
        if self.backup_api_key and self.backup_api_key != self.api_key:
            try:
                logger.info("AIVocabAssistant: Thử fallback sang GEMINI_API_KEY_BACKUP...")
                backup_client = genai.Client(api_key=self.backup_api_key)
                b_res, b_err = _try_models(backup_client)
                if b_res is not None:
                    self.client = backup_client
                    return b_res
                last_error = b_err
            except Exception as be:
                logger.warning(f"AIVocabAssistant: Backup API key thất bại: {be}")

        logger.error(f"AIVocabAssistant: Tất cả Gemini model đều lỗi. Lỗi cuối: {last_error}")
        return None

    # ──────────────────────────────────────────────────────────────────────────
    # HELPER: Lớp Filter Typo / Rác / Mảnh cắt cụt cục bộ (tránh lãng phí AI)
    # ──────────────────────────────────────────────────────────────────────────

    def _is_single_token_typo(self, tok: str) -> bool:
        """Kiểm tra một token đơn lẻ có phải là typo / rác / mảnh cắt cụt hay không."""
        t = tok.strip().lower()
        if not t:
            return True
        t_letters = re.sub(r"[^a-z]", "", t)
        if not t_letters:
            return True
        # 1 ký tự (trừ 'a', 'i')
        if len(t_letters) == 1 and t_letters not in {"a", "i"}:
            return True
        # 3 ký tự liên tiếp giống nhau (vd: 'aaa', 'hellooo')
        if re.search(r"([a-z])\1\1", t_letters):
            return True
        # Từ 3 ký tự trở lên không có nguyên âm nào (vd: 'bcdf', 'zxcv')
        if len(t_letters) >= 3 and not any(c in ENGLISH_VOWELS for c in t_letters):
            return True
        # 5 phụ âm liên tiếp trở lên (keyboard smash)
        if re.search(r"[^aeiouy]{5,}", t_letters):
            return True
        # Chuỗi phím bấm bàn phím
        for pat in KEYBOARD_SMASH_PATTERNS:
            if pat in t_letters:
                return True
        # Từ 2 chữ cái không thuộc danh mục tiếng Anh chuẩn
        if len(t_letters) == 2 and t_letters not in VALID_2LETTER_WORDS:
            return True
        # Mảnh cắt cụt dở dang hoặc tên riêng tiếng Việt
        if t_letters in COMMON_TRUNCATED_FRAGMENTS or t_letters in COMMON_VN_NON_ENGLISH:
            return True
        return False

    def _is_obvious_typo_or_noise(self, phrase: str) -> bool:
        """
        Lớp filter Typo / rác cục bộ trước khi gửi lên AI:
        - Loại bỏ từ có chứa chữ số, ký tự đặc biệt lạ
        - Hỗ trợ cụm từ ghép (vd: 'turning point', 'good morning')
        - Trả về True nếu từ/cụm từ rõ ràng là rác / lỗi chính tả / mảnh cắt cụt
        """
        p = phrase.strip().lower()
        if not p:
            return True
        # Chứa số hoặc ký tự đặc biệt
        if re.search(r"[0-9_@#$%^&*+=/\\|~<>{}[\\]:;!?\.,]", p):
            return True
        # Phải là chuỗi chữ cái tiếng Anh hợp lệ (chấp nhận dấu cách, dấu gạch ngang, dấu nháy đơn)
        if not re.match(r"^[a-z]+([ -][a-z]+)*(\'[a-z]+)?$", p):
            return True
        tokens = p.replace("-", " ").split()
        for tok in tokens:
            if self._is_single_token_typo(tok):
                return True
        return False

    # ──────────────────────────────────────────────────────────────────────────
    # HELPER: Gom nhóm từ theo ngữ cảnh thực tế từ public.user_sense_notes.context
    # ──────────────────────────────────────────────────────────────────────────

    def _group_words_by_user_context(
        self,
        user_id: str,
        target_words: List[str],
        client: Client
    ) -> Tuple[Dict[str, List[str]], List[str]]:
        """
        Gom nhóm các từ trong target_words có cùng câu ngữ cảnh (context) từ bảng public.user_sense_notes.
        
        Trả về tuple:
        - context_to_words: Dict[câu_ngữ_cảnh, [từ_1, từ_2, ...]]
        - standalone_words: List[từ] (không có câu ngữ cảnh hoặc context chỉ là từ đơn)
        """
        word_to_contexts: Dict[str, str] = {}

        try:
            # Truy vấn context từ user_sense_notes của user này
            notes_res = client.table("user_sense_notes") \
                .select("context, senses(word_id, words(word_text))") \
                .eq("user_id", user_id) \
                .not_.is_("context", "null") \
                .execute()

            if notes_res and notes_res.data:
                for row in notes_res.data:
                    ctx = (row.get("context") or "").strip()
                    if not ctx:
                        continue
                    senses = row.get("senses")
                    if senses and isinstance(senses, dict):
                        w_obj = senses.get("words")
                        if w_obj and isinstance(w_obj, dict) and w_obj.get("word_text"):
                            w = w_obj["word_text"].strip().lower()
                            # Ưu tiên ngữ cảnh dài hơn nếu từ xuất hiện nhiều lần
                            if w not in word_to_contexts or len(ctx) > len(word_to_contexts[w]):
                                word_to_contexts[w] = ctx
        except Exception as e:
            logger.warning(f"AIVerify: Không thể đọc context từ user_sense_notes: {e}")

        context_to_words: Dict[str, List[str]] = {}
        standalone_words: List[str] = []

        for w in target_words:
            ctx = word_to_contexts.get(w)
            # Ngữ cảnh hợp lệ: là một câu văn thực sự (chứa khoảng trắng và dài hơn chính từ đó)
            if ctx and len(ctx) > len(w) + 10 and " " in ctx:
                context_to_words.setdefault(ctx, []).append(w)
            else:
                standalone_words.append(w)

        return context_to_words, standalone_words

    # ──────────────────────────────────────────────────────────────────────────
    # HELPER: Chia batch theo giới hạn ~10.000 ký tự
    # ──────────────────────────────────────────────────────────────────────────

    def _build_context_verification_batches(
        self,
        context_to_words: Dict[str, List[str]],
        standalone_words: List[str],
        max_chars: int = MAX_CHARS_PER_BATCH
    ) -> List[Dict[str, Any]]:
        """
        Chia các nhóm context và các từ độc lập thành từng batch sao cho
        kích thước prompt gửi lên AI không vượt quá max_chars (~10.000 ký tự).
        """
        # Dành ~1.800 ký tự cho cấu trúc prompt hướng dẫn cố định
        safe_limit = max_chars - 1800
        batches: List[Dict[str, Any]] = []

        cur_groups: Dict[str, List[str]] = {}
        cur_standalone: List[str] = []
        cur_chars = 0
        cur_words: List[str] = []

        # 1. Đưa các context groups vào batch
        for ctx, ws in context_to_words.items():
            grp_len = len(ctx) + sum(len(w) + 4 for w in ws) + 100
            if cur_chars + grp_len > safe_limit and cur_words:
                batches.append({
                    "context_groups": cur_groups,
                    "standalone_words": cur_standalone,
                    "all_words": cur_words
                })
                cur_groups = {}
                cur_standalone = []
                cur_chars = 0
                cur_words = []

            cur_groups[ctx] = ws
            cur_chars += grp_len
            cur_words.extend(ws)

        # 2. Đưa các từ độc lập vào batch
        for w in standalone_words:
            w_len = len(w) + 6
            if cur_chars + w_len > safe_limit and cur_words:
                batches.append({
                    "context_groups": cur_groups,
                    "standalone_words": cur_standalone,
                    "all_words": cur_words
                })
                cur_groups = {}
                cur_standalone = []
                cur_chars = 0
                cur_words = []

            cur_standalone.append(w)
            cur_chars += w_len
            cur_words.append(w)

        if cur_words:
            batches.append({
                "context_groups": cur_groups,
                "standalone_words": cur_standalone,
                "all_words": cur_words
            })

        return batches

    # ──────────────────────────────────────────────────────────────────────────
    # HELPER: Tạo prompt cho một batch (gom nhóm context + từ độc lập)
    # ──────────────────────────────────────────────────────────────────────────

    def _build_batch_prompt(
        self,
        context_groups: Dict[str, List[str]],
        standalone_words: List[str]
    ) -> str:
        groups_sections = []
        for idx, (ctx, words_in_ctx) in enumerate(context_groups.items(), start=1):
            words_json = json.dumps(words_in_ctx, ensure_ascii=False)
            groups_sections.append(
                f"[Context Group {idx}]\n"
                f"Shared Context Sentence: \"{ctx}\"\n"
                f"Words in this group: {words_json}"
            )

        context_block = ""
        if groups_sections:
            context_block = (
                "=== CONTEXT GROUPS (words that share the exact same source sentence) ===\n"
                + "\n\n".join(groups_sections)
                + "\n\n"
            )

        standalone_block = ""
        if standalone_words:
            standalone_block = (
                "=== INDEPENDENT WORDS (words without a shared context sentence) ===\n"
                f"Words: {json.dumps(standalone_words, ensure_ascii=False)}\n\n"
            )

        prompt = (
            "You are an expert English lexicographer and validator for an educational vocabulary platform.\n"
            "Analyze and strictly validate the following English words collected by the user into ĐÚNG (Valid) or SAI (Invalid).\n\n"
            "CRITICAL LEXICAL ACCURACY - ĐÁNH GIÁ ĐÚNG / SAI NGHIÊM NGẶT:\n"
            "- ĐÚNG (is_valid = true, has_meaning = true):\n"
            "  * Legitimate, correctly spelled English words or recognized compounds.\n"
            "  * Possesses a clear, distinct lexical definition and part of speech.\n"
            "  * Provide accurate, concise Vietnamese translation 'primary_meaning_vi' and IPA.\n"
            "  * NEVER leave 'primary_meaning_vi' empty for a valid word: use the context-specific meaning when context is provided, otherwise use its most common meaning.\n"
            "- SAI (is_valid = false, has_meaning = false):\n"
            "  * Misspelled words or typos (e.g. 'computr', 'definately').\n"
            "  * Incomplete fragments from partial copy-paste (e.g. 'goo', 'af', 'aftern', 'afterno', 'afternon').\n"
            "  * Non-English proper names, Vietnamese person/location names (e.g. 'phu', 'tho', 'anh', 'cao').\n"
            "  * Gibberish, random keystrokes, symbols, numbers (e.g. 'asdfgh', '123abc', 'oe').\n"
            "  * For SAI words: set 'primary_meaning_vi', 'definition_en', 'definition_vi', and 'example_en' to empty string '' (DO NOT write error explanations or reasons into 'definition_vi').\n\n"
            "SPECIAL INSTRUCTION FOR CONTEXT SHARING (CRITICAL):\n"
            "- For words in a CONTEXT GROUP: They were encountered together in that exact source sentence.\n"
            "  1. Evaluate their validity and meaning ACCORDING TO THAT SPECIFIC SENTENCE.\n"
            "  2. REUSE that exact shared context sentence (or a refined version of it) as the 'example_en' for ALL words in that group.\n"
            "- For INDEPENDENT WORDS: Provide their primary general lexical meaning and a clear, natural 'example_en'.\n\n"
            f"{context_block}"
            f"{standalone_block}"
            "Requirements for EACH word in the input:\n"
            "1. 'word': the exact word as given (lowercase).\n"
            "2. 'is_valid': boolean. true if ĐÚNG (real English word). false if SAI (typo, fragment, non-English name, gibberish).\n"
            "3. 'has_meaning': boolean. true if has meaningful lexical definition. false if meaningless, fragment, or invalid.\n"
            "4. 'primary_meaning_vi': accurate Vietnamese translation in this context (empty string '' if invalid/SAI).\n"
            "5. 'ipa': standard IPA pronunciation enclosed in slashes (e.g. '/ˈmɛmbər/').\n"
            "6. 'part_of_speech': primary part of speech ('noun', 'verb', 'adjective', 'adverb', etc.).\n"
            "7. 'definition_en': concise English definition (empty string '' if invalid/SAI).\n"
            "8. 'definition_vi': concise Vietnamese definition (leave empty string '' if invalid/SAI - do NOT write error explanation).\n"
            "9. 'example_en': English example sentence. For words in a context group, REUSE the shared context sentence (empty string '' if invalid/SAI).\n"
            "10. 'cefr_level': CEFR difficulty level ('A1', 'A2', 'B1', 'B2', 'C1', or 'C2').\n\n"
            "CRITICAL: Return exactly one item per word in the input. Do not omit any word, even if invalid."
        )
        return prompt

    async def _resolve_missing_meaning(
        self,
        word: str,
        context: Optional[str] = None,
    ) -> str:
        context_line = (
            f'Use this sentence to select the meaning: "{context.strip()}"'
            if context and context.strip()
            else "There is no sentence context; use the word's most common meaning."
        )
        prompt = (
            "You are an English-Vietnamese dictionary. Return one concise Vietnamese meaning "
            "for this valid English word. Prefer the meaning that fits the sentence when given; "
            "otherwise return the most common meaning. Do not return an explanation or an empty meaning.\n"
            f"Word: {word}\n"
            f"{context_line}"
        )

        result = self._call_gemini_structured(prompt, WordMeaningFallback)
        if isinstance(result, dict):
            meaning = str(result.get("meaning_vi") or "").strip()
            if meaning and meaning.casefold() != word.casefold():
                return meaning

        try:
            translated = await get_translate_engine_manager().translate(
                source="en",
                text=word,
                target_lang="vi",
            )
        except Exception as e:
            logger.warning(f"AIVerify: Không thể tạo nghĩa dự phòng cho từ '{word}': {e}")
            return ""

        meaning = str(translated or "").strip()
        return meaning if meaning and meaning.casefold() != word.casefold() else ""

    # ──────────────────────────────────────────────────────────────────────────
    # HELPER: Gom nhóm theo domain từ vựng (dùng cho analyze_user_proficiency)
    # ──────────────────────────────────────────────────────────────────────────

    def _cluster_words_by_domain(self, words: List[str]) -> Dict[str, List[str]]:
        domain_patterns = {
            "tech_software": [
                "api", "code", "debug", "deploy", "server", "client", "database", "db",
                "algorithm", "function", "variable", "interface", "class", "object",
                "array", "loop", "async", "await", "callback", "promise", "module",
                "framework", "library", "repository", "commit", "branch", "merge",
                "runtime", "compiler", "parser", "token", "cache", "buffer", "stack",
                "queue", "hash", "binary", "hex", "byte", "bit", "flag", "bool",
                "integer", "string", "float", "null", "undefined", "exception", "error",
                "log", "debug", "test", "mock", "fixture", "schema", "query", "index"
            ],
            "tech_infrastructure": [
                "cloud", "aws", "azure", "gcp", "docker", "kubernetes", "container",
                "microservice", "endpoint", "proxy", "gateway", "firewall", "ssl",
                "https", "http", "dns", "ip", "tcp", "udp", "bandwidth", "latency",
                "throughput", "scalable", "replica", "cluster", "node", "pod",
                "orchestration", "pipeline", "ci", "cd", "devops", "monitoring",
                "metrics", "dashboard", "alert", "incident", "downtime", "uptime"
            ],
            "business_finance": [
                "revenue", "profit", "loss", "budget", "cost", "expense", "investment",
                "roi", "equity", "liability", "asset", "debt", "credit", "debit",
                "invoice", "payment", "contract", "stakeholder", "shareholder",
                "dividend", "portfolio", "market", "stock", "bond", "fund",
                "acquisition", "merger", "startup", "venture", "pitch", "valuation",
                "forecast", "audit", "compliance", "regulation", "tax", "fiscal"
            ],
            "medical_health": [
                "symptom", "diagnosis", "treatment", "therapy", "medication", "drug",
                "dose", "prescription", "clinical", "patient", "doctor", "nurse",
                "hospital", "surgery", "chronic", "acute", "disease", "infection",
                "inflammation", "antibody", "vaccine", "immune", "gene", "cell",
                "tissue", "organ", "blood", "pressure", "glucose", "cholesterol",
                "obesity", "diabetes", "cancer", "tumor", "biopsy", "radiology"
            ],
            "academic_formal": [
                "hypothesis", "thesis", "dissertation", "methodology", "analysis",
                "synthesis", "conclusion", "abstract", "citation", "bibliography",
                "empirical", "theoretical", "qualitative", "quantitative", "variable",
                "correlation", "causation", "statistical", "significant", "research",
                "literature", "review", "publication", "journal", "conference",
                "seminar", "lecture", "curriculum", "pedagogy", "assessment"
            ],
            "legal_governance": [
                "legislation", "regulation", "statute", "clause", "contract",
                "agreement", "obligation", "liability", "jurisdiction", "court",
                "plaintiff", "defendant", "verdict", "appeal", "legal", "lawful",
                "illegal", "rights", "consent", "breach", "penalty", "enforcement",
                "policy", "governance", "compliance", "audit", "ethics", "integrity"
            ]
        }

        clusters: Dict[str, List[str]] = {"general": []}
        assigned = set()

        for word in words:
            w_lower = word.lower()
            matched_domain = None
            for domain, keywords in domain_patterns.items():
                if w_lower in keywords:
                    matched_domain = domain
                    break
                if any(w_lower.endswith(suf) for suf in ["tion", "sion", "ment", "ness", "ity", "ology", "ance", "ence"]):
                    if domain == "academic_formal":
                        matched_domain = domain
                        break

            if matched_domain and word not in assigned:
                if matched_domain not in clusters:
                    clusters[matched_domain] = []
                clusters[matched_domain].append(word)
                assigned.add(word)

        for word in words:
            if word not in assigned:
                clusters["general"].append(word)

        return {k: v for k, v in clusters.items() if v}

    # ──────────────────────────────────────────────────────────────────────────
    # 1. AI VERIFY VOCABULARY
    # ──────────────────────────────────────────────────────────────────────────

    async def verify_user_words(
        self,
        user_id: str,
        client: Client,
        batch_limit: int = 500,
        specific_words: Optional[List[str]] = None
    ) -> Dict[str, Any]:
        """
        Xác thực từ vựng thu thập được của user bằng AI Gemini (Structured Output):
        - Bỏ qua các từ đã xác định là 'no_meaning' hoặc không có nghĩa
        - Gom nhóm các từ có CÙNG ngữ cảnh từ public.user_sense_notes.context để dùng chung một câu ví dụ
        - Giới hạn mỗi lần gửi lên AI khoảng ~10.000 ký tự
        - Cập nhật words và senses an toàn (tránh lỗi 406 khi word có nhiều senses)
        """
        if not get_settings().ai_verify_enable:
            logger.info("AI Verify bị tắt trong cấu hình (AI_VERIFY_ENABLE=false).")
            return {
                "total_checked": 0,
                "verified_count": 0,
                "meaningless_count": 0,
                "message": "Tính năng AI xác thực từ vựng đang tạm tắt trong cấu hình hệ thống (AI_VERIFY_ENABLE=false)."
            }

        now_iso = datetime.now(timezone.utc).isoformat()

        # 1. Thu thập danh sách từ và trạng thái trong bảng words
        target_words: List[str] = []
        skipped_no_meaning_count = 0

        if specific_words and len(specific_words) > 0:
            raw_input_words = [w.strip().lower() for w in specific_words if w.strip()]
            # Kiểm tra trạng thái trong words để bỏ qua từ không có nghĩa
            w_res = client.table("words").select("word_text, validation_status, has_meaning").in_("word_text", raw_input_words).execute()
            no_meaning_set = {
                r["word_text"].lower()
                for r in (w_res.data or [])
                if r.get("validation_status") == "no_meaning" or r.get("has_meaning") is False
            }

            for w in raw_input_words:
                if w in no_meaning_set:
                    skipped_no_meaning_count += 1
                else:
                    target_words.append(w)
        else:
            # Lấy các từ từ user_word_statistics của user
            stats_res = client.table("user_word_statistics").select("word").eq("user_id", user_id).limit(600).execute()
            user_words = [r["word"].strip().lower() for r in (stats_res.data or []) if r.get("word")]

            if not user_words:
                return {
                    "total_checked": 0,
                    "verified_count": 0,
                    "meaningless_count": 0,
                    "skipped_count": 0,
                    "items": [],
                    "message": "Không có từ nào trong kho cần xác thực."
                }

            # Lấy trạng thái hiện tại từ bảng words
            w_res = client.table("words").select("word_text, is_validated, validation_status, has_meaning").in_("word_text", user_words).execute()

            # Phân loại từ:
            # 1. Bỏ qua từ đã xác định là 'no_meaning' hoặc has_meaning == False
            # 2. Bỏ qua từ đã xác thực (trừ khi user muốn chạy lại)
            skip_no_meaning = set()
            skip_verified = set()
            for r in (w_res.data or []):
                wt = r["word_text"].lower()
                if r.get("validation_status") == "no_meaning" or r.get("has_meaning") is False:
                    skip_no_meaning.add(wt)
                elif r.get("is_validated") is True and r.get("validation_status") == "verified":
                    skip_verified.add(wt)

            skipped_no_meaning_count = len([w for w in user_words if w in skip_no_meaning])

            # Lọc các từ cần xác thực (chưa xác thực và không phải no_meaning)
            for w in user_words:
                if w not in skip_no_meaning and w not in skip_verified:
                    target_words.append(w)

            # Nếu tất cả đã xác thực nhưng user bấm chạy lại, lấy lại các từ hợp lệ
            if not target_words:
                target_words = [w for w in user_words if w not in skip_no_meaning][:batch_limit]

        if not target_words:
            return {
                "total_checked": 0,
                "verified_count": 0,
                "meaningless_count": 0,
                "skipped_no_meaning_count": skipped_no_meaning_count,
                "items": [],
                "message": (
                    f"Toàn bộ từ vựng đã được xác thực trước đó "
                    f"({skipped_no_meaning_count} từ vô nghĩa/lỗi đã được tự động bỏ qua)."
                    if skipped_no_meaning_count > 0
                    else "Toàn bộ từ vựng đã được xác thực trước đó."
                )
            }

        # Giới hạn số lượng từ tối đa của lượt chạy
        target_words = target_words[:batch_limit]

        # 2. LỚP FILTER TYPO / RÁC CỤC BỘ (Tránh lãng phí tài nguyên gọi Gemini)
        clean_target_words: List[str] = []
        filtered_typos: List[str] = []
        all_parsed_map: Dict[str, Dict[str, Any]] = {}

        for w in target_words:
            if self._is_obvious_typo_or_noise(w):
                filtered_typos.append(w)
                # Đánh dấu sai trực tiếp, KHÔNG giải thích lý do vào definition_vi (để trống '')
                all_parsed_map[w.lower()] = {
                    "word": w.lower(),
                    "is_valid": False,
                    "has_meaning": False,
                    "primary_meaning_vi": "",
                    "ipa": "",
                    "part_of_speech": "",
                    "definition_en": "",
                    "definition_vi": "",
                    "example_en": "",
                    "cefr_level": ""
                }
            else:
                clean_target_words.append(w)

        if filtered_typos:
            logger.info(
                f"AIVerify: Lớp filter Typo đã loại bỏ trước {len(filtered_typos)} từ rác/lỗi chính tả/mảnh cắt cụt "
                f"(không gửi lên Gemini AI để tiết kiệm tài nguyên): {filtered_typos[:10]}..."
            )

        # 3. Gom nhóm ngữ cảnh và chia batch cho các từ hợp lệ cần gửi AI
        batches: List[Dict[str, Any]] = []
        context_by_word: Dict[str, str] = {}
        if clean_target_words:
            context_to_words, standalone_words = self._group_words_by_user_context(user_id, clean_target_words, client)
            context_by_word = {
                word.lower(): context
                for context, words in context_to_words.items()
                for word in words
            }

            shared_groups_count = len([ws for ws in context_to_words.values() if len(ws) > 1])
            single_context_count = len([ws for ws in context_to_words.values() if len(ws) == 1])
            logger.info(
                f"AIVerify: {len(clean_target_words)} từ hợp lệ cần xác thực bằng AI: "
                f"{shared_groups_count} nhóm chung câu ngữ cảnh, "
                f"{single_context_count} từ có câu riêng, "
                f"{len(standalone_words)} từ không có câu ngữ cảnh. "
                f"(Đã lọc cục bộ {len(filtered_typos)} typo, bỏ qua {skipped_no_meaning_count} từ vô nghĩa trước đó)."
            )

            # Chia thành các batch giới hạn khoảng ~10.000 ký tự mỗi batch
            batches = self._build_context_verification_batches(context_to_words, standalone_words, max_chars=MAX_CHARS_PER_BATCH)
            logger.info(f"AIVerify: Đã chia thành {len(batches)} batch(es) (giới hạn {MAX_CHARS_PER_BATCH} ký tự/batch)")
        else:
            logger.info("AIVerify: Toàn bộ từ kiểm tra đều là typo/rác cục bộ, bỏ qua gọi Gemini AI.")

        # 4. Gửi từng batch lên Gemini với Structured Output (nếu có từ hợp lệ)
        for batch_idx, batch_data in enumerate(batches):
            b_words = batch_data["all_words"]
            b_ctx_groups = batch_data["context_groups"]
            b_standalone = batch_data["standalone_words"]

            logger.info(f"AIVerify: Đang xử lý batch {batch_idx + 1}/{len(batches)} ({len(b_words)} từ)...")

            prompt = self._build_batch_prompt(b_ctx_groups, b_standalone)
            batch_result = self._call_gemini_structured(prompt, WordVerificationResponse)

            if batch_result:
                items_list = batch_result.get("items") or (batch_result if isinstance(batch_result, list) else [])
                for item in items_list:
                    if item.get("word"):
                        w_key = item["word"].lower()
                        # Đảm bảo nếu AI phân tích là SAI thì không ghi lý do vào definition_vi
                        if not (item.get("is_valid") and item.get("has_meaning")):
                            item["definition_vi"] = ""
                            item["primary_meaning_vi"] = ""
                            item["definition_en"] = ""
                            item["example_en"] = ""
                        all_parsed_map[w_key] = item

            logger.info(f"AIVerify: Batch {batch_idx + 1} hoàn thành, đã nhận {len(all_parsed_map)} từ")

        # 5. Lưu kết quả vào database an toàn (tránh lỗi 406 khi word có nhiều senses)
        all_verified_results: List[Dict[str, Any]] = []
        verified_count = 0
        meaningless_count = 0

        for w in target_words:
            w_lower = w.lower()
            item = all_parsed_map.get(w_lower)

            if not item:
                # Heuristic fallback nếu AI bỏ sót
                is_alphabetic = bool(re.match(r'^[a-zA-Z\'-]+$', w_lower)) and len(w_lower) >= 2
                item = {
                    "word": w_lower,
                    "is_valid": is_alphabetic,
                    "has_meaning": is_alphabetic,
                    "primary_meaning_vi": "",
                    "ipa": "",
                    "part_of_speech": "noun",
                    "definition_en": "",
                    "definition_vi": "",
                    "example_en": "",
                    "cefr_level": "B1" if is_alphabetic else ""
                }

            is_valid = bool(item.get("is_valid", False) and item.get("has_meaning", False))
            status_str = "verified" if is_valid else "no_meaning"

            if is_valid and not str(item.get("primary_meaning_vi") or "").strip():
                meaning = await self._resolve_missing_meaning(
                    w_lower,
                    context=context_by_word.get(w_lower),
                )
                if not meaning:
                    raise RuntimeError(
                        f"AIVerify: Không thể xác định nghĩa tiếng Việt cho từ hợp lệ '{w_lower}'."
                    )
                item["primary_meaning_vi"] = meaning

            # Đảm bảo nếu SAI thì definition_vi tuyệt đối để trống '' (không giải thích lý do)
            if not is_valid:
                item["definition_vi"] = ""
                item["primary_meaning_vi"] = ""
                item["definition_en"] = ""
                item["example_en"] = ""
                meaningless_count += 1
            else:
                verified_count += 1

            # Cập nhật hoặc chèn vào bảng words (dùng limit(1) thay vì maybe_single để an toàn)
            try:
                w_res = client.table("words").select("id").eq("word_text", w_lower).limit(1).execute()
                word_id = None
                if w_res and w_res.data:
                    word_id = w_res.data[0]["id"]
                    client.table("words").update({
                        "is_validated": is_valid,
                        "validation_status": status_str,
                        "has_meaning": is_valid,
                        "validated_at": now_iso,
                        "updated_at": now_iso
                    }).eq("id", word_id).execute()
                else:
                    new_w = client.table("words").insert({
                        "word_text": w_lower,
                        "is_validated": is_valid,
                        "validation_status": status_str,
                        "has_meaning": is_valid,
                        "validated_at": now_iso,
                        "created_at": now_iso,
                        "updated_at": now_iso
                    }).execute()
                    if new_w and new_w.data:
                        word_id = new_w.data[0]["id"]

                # Nếu từ hợp lệ: kiểm tra và lưu vào senses
                # Dùng limit(1).execute() để tránh lỗi 406 khi có nhiều senses cho 1 word (như 'member', 'eu')
                if is_valid and word_id and item.get("primary_meaning_vi"):
                    s_res = client.table("senses").select("id, meaning_vi, definition_en, definition_vi, ipa, example_en").eq("word_id", word_id).limit(1).execute()
                    if not s_res or not s_res.data:
                        sense_id = f"ai_{word_id[:8]}_{uuid.uuid4().hex[:6]}"
                        client.table("senses").insert({
                            "id": sense_id,
                            "word_id": word_id,
                            "meaning_vi": item["primary_meaning_vi"],
                            "definition_en": item.get("definition_en") or "",
                            "definition_vi": item.get("definition_vi") or "",
                            "example_en": item.get("example_en") or "",
                            "part_of_speech": item.get("part_of_speech") or "noun",
                            "ipa": item.get("ipa") or "",
                            "is_trusted": True,
                            "confidence_score": 0.95,
                            "created_at": now_iso,
                            "updated_at": now_iso
                        }).execute()
                    else:
                        first_sense = s_res.data[0]
                        sense_updates: Dict[str, Any] = {}
                        if not (first_sense.get("meaning_vi") or "").strip() and item.get("primary_meaning_vi"):
                            sense_updates["meaning_vi"] = item["primary_meaning_vi"]
                        if not (first_sense.get("definition_en") or "").strip() and item.get("definition_en"):
                            sense_updates["definition_en"] = item["definition_en"]
                        if not (first_sense.get("definition_vi") or "").strip() and item.get("definition_vi"):
                            sense_updates["definition_vi"] = item["definition_vi"]
                        if not (first_sense.get("ipa") or "").strip() and item.get("ipa"):
                            sense_updates["ipa"] = item["ipa"]
                        if not (first_sense.get("example_en") or "").strip() and item.get("example_en"):
                            sense_updates["example_en"] = item["example_en"]
                        if sense_updates:
                            sense_updates["updated_at"] = now_iso
                            client.table("senses").update(sense_updates).eq("id", first_sense["id"]).execute()

            except Exception as e:
                logger.error(f"AIVerify: Lỗi khi lưu từ '{w_lower}': {e}")

            all_verified_results.append({
                "word": w_lower,
                "is_validated": is_valid,
                "validation_status": status_str,
                "has_meaning": is_valid,
                "meaning_vi": item.get("primary_meaning_vi") or "",
                "ipa": item.get("ipa") or "",
                "cefr_level": item.get("cefr_level") or "B1",
                "example_en": item.get("example_en") or ""
            })

        total_batches = len(batches)
        skip_msg = f", đã bỏ qua {skipped_no_meaning_count} từ vô nghĩa trước đó" if skipped_no_meaning_count > 0 else ""
        typo_msg = f", đã lọc trước {len(filtered_typos)} lỗi typo cục bộ" if filtered_typos else ""
        return {
            "total_checked": len(target_words),
            "verified_count": verified_count,
            "meaningless_count": meaningless_count,
            "correct_count": verified_count,
            "incorrect_count": meaningless_count,
            "typo_filtered_count": len(filtered_typos),
            "skipped_no_meaning_count": skipped_no_meaning_count,
            "batches_processed": total_batches,
            "items": all_verified_results,
            "message": (
                f"Đã xác thực {len(target_words)} từ qua {total_batches} lượt: "
                f"{verified_count} từ ĐÚNG (hợp lệ), {meaningless_count} từ SAI (không hợp lệ/vô nghĩa{typo_msg}{skip_msg})."
            )
        }

    # ──────────────────────────────────────────────────────────────────────────
    # 2. DELETE BY OPTION (Chưa xác thực, Không có nghĩa, Xóa hết)
    # ──────────────────────────────────────────────────────────────────────────

    def get_delete_options_count(self, user_id: str, client: Client) -> Dict[str, int]:
        """
        Thống kê số lượng từ theo từng tùy chọn xóa:
        - 'unverified': từ chưa được xác thực
        - 'no_meaning': từ không có nghĩa / không hợp lệ
        - 'all': toàn bộ từ trong kho của user
        """
        stats_res = client.table("user_word_statistics").select("word").eq("user_id", user_id).execute()
        user_words = [r["word"].strip().lower() for r in (stats_res.data or []) if r.get("word")]
        total_all = len(user_words)

        if total_all == 0:
            return {"unverified": 0, "no_meaning": 0, "all": 0}

        # Truy vấn thông tin trong bảng words
        w_res = client.table("words").select("id, word_text, is_validated, validation_status, has_meaning").in_("word_text", user_words).execute()
        words_map = {r["word_text"].lower(): r for r in (w_res.data or [])}

        # Truy vấn các senses có nghĩa
        s_res = client.table("senses").select("word_id, meaning_vi").execute()
        word_ids_with_senses = set()
        if s_res and s_res.data:
            for s in s_res.data:
                if s.get("meaning_vi") and s.get("meaning_vi").strip():
                    word_ids_with_senses.add(s.get("word_id"))

        unverified_count = 0
        no_meaning_count = 0

        for w in user_words:
            w_rec = words_map.get(w)
            if not w_rec:
                unverified_count += 1
                no_meaning_count += 1
                continue

            status = w_rec.get("validation_status")
            is_val = w_rec.get("is_validated") is True
            has_m = w_rec.get("has_meaning")
            has_sense = w_rec.get("id") in word_ids_with_senses

            # Chưa xác thực
            if not is_val or status == "unverified":
                unverified_count += 1

            # Không có nghĩa
            if status == "no_meaning" or has_m is False or (not has_sense and not is_val):
                no_meaning_count += 1

        return {
            "unverified": unverified_count,
            "no_meaning": no_meaning_count,
            "all": total_all
        }

    def delete_words_by_option(self, user_id: str, option: str, client: Client) -> Dict[str, Any]:
        """
        Xóa từ trong kho của user theo 3 option:
        - 'unverified': Xóa các từ chưa xác thực
        - 'no_meaning': Xóa các từ không có nghĩa
        - 'all': Xóa tất cả từ trong kho cá nhân
        """
        stats_res = client.table("user_word_statistics").select("word").eq("user_id", user_id).execute()
        user_words = [r["word"].strip().lower() for r in (stats_res.data or []) if r.get("word")]

        if not user_words:
            return {"success": True, "deleted_count": 0, "message": "Kho từ của bạn hiện đang trống."}

        words_to_delete: List[str] = []

        if option == "all":
            words_to_delete = user_words

        elif option == "unverified":
            w_res = client.table("words").select("word_text, is_validated, validation_status").in_("word_text", user_words).execute()
            val_map = {
                r["word_text"].lower(): (r.get("is_validated") is True and r.get("validation_status") == "verified")
                for r in (w_res.data or [])
            }
            for w in user_words:
                if not val_map.get(w, False):
                    words_to_delete.append(w)

        elif option == "no_meaning":
            w_res = client.table("words").select("id, word_text, is_validated, validation_status, has_meaning").in_("word_text", user_words).execute()
            words_map = {r["word_text"].lower(): r for r in (w_res.data or [])}

            s_res = client.table("senses").select("word_id, meaning_vi").execute()
            senses_word_ids = {s["word_id"] for s in (s_res.data or []) if s.get("meaning_vi")}

            for w in user_words:
                rec = words_map.get(w)
                if not rec:
                    words_to_delete.append(w)
                else:
                    is_no_meaning = (
                        rec.get("validation_status") == "no_meaning"
                        or rec.get("has_meaning") is False
                        or (rec.get("id") not in senses_word_ids and not rec.get("is_validated"))
                    )
                    if is_no_meaning:
                        words_to_delete.append(w)
        else:
            raise ValueError(f"Tùy chọn không hợp lệ: '{option}'. Phải là 'unverified', 'no_meaning' hoặc 'all'.")

        if not words_to_delete:
            return {
                "success": True,
                "deleted_count": 0,
                "option": option,
                "message": f"Không có từ nào thỏa mãn điều kiện '{option}' để xóa."
            }

        # Tiến hành xóa khỏi user_word_statistics
        client.table("user_word_statistics").delete().eq("user_id", user_id).in_("word", words_to_delete).execute()

        # Dọn dẹp liên kết trong user_words & user_sense_notes
        try:
            w_found = client.table("words").select("id").in_("word_text", words_to_delete).execute()
            if w_found and w_found.data:
                w_ids = [r["id"] for r in w_found.data]
                client.table("user_words").delete().eq("user_id", user_id).in_("word_id", w_ids).execute()

                s_found = client.table("senses").select("id").in_("word_id", w_ids).execute()
                if s_found and s_found.data:
                    s_ids = [s["id"] for s in s_found.data]
                    client.table("user_sense_notes").delete().eq("user_id", user_id).in_("sense_id", s_ids).execute()
        except Exception as e:
            logger.debug(f"Dọn dẹp bảng liên quan (thông tin): {e}")

        option_names = {
            "unverified": "chưa xác thực",
            "no_meaning": "không có nghĩa",
            "all": "toàn bộ"
        }
        name_str = option_names.get(option, option)

        return {
            "success": True,
            "deleted_count": len(words_to_delete),
            "option": option,
            "message": f"Đã xóa thành công {len(words_to_delete)} từ ({name_str}) khỏi kho cá nhân."
        }

    # ──────────────────────────────────────────────────────────────────────────
    # 3. PERSONALIZED AI PROFICIENCY ANALYSIS
    # ──────────────────────────────────────────────────────────────────────────

    async def analyze_user_proficiency(self, user_id: str, client: Client) -> Dict[str, Any]:
        """
        Phân tích AI cá nhân hóa toàn diện:
        - Lấy dữ liệu từ vựng thực tế của user
        - Phân tích domain/lĩnh vực từ vựng hiện có
        - Dự đoán trình độ CEFR, vốn từ, điểm mạnh/yếu
        - Gợi ý DOMAIN/LĨNH VỰC chuyên sâu dựa trên từ vựng thực tế (không gợi ý ngẫu nhiên)
        - Lưu kết quả vào user_vocab_analysis
        """
        now_iso = datetime.now(timezone.utc).isoformat()

        # 1. Thu thập dữ liệu từ vựng
        word_stats_res = client.table("user_word_statistics").select("*").eq("user_id", user_id).execute()
        word_stats = word_stats_res.data or []
        total_collected_words = len(word_stats)

        all_words_list = [r["word"].lower() for r in word_stats if r.get("word")]
        total_encountered = sum(r.get("encountered_count", 0) for r in word_stats)
        total_translated = sum(r.get("translated_count", 0) for r in word_stats)

        # 2. Thu thập dữ liệu tiến độ Leitner & đúng/sai
        prog_res = client.table("user_sense_progress").select("*").eq("user_id", user_id).execute()
        progress_data = prog_res.data or []

        leitner_dist = {1: 0, 2: 0, 3: 0, 4: 0, 5: 0}
        total_wrongs = 0
        high_wrong_senses = []

        for p in progress_data:
            box = p.get("current_repetition_id") or 1
            if box in leitner_dist:
                leitner_dist[box] += 1
            w_cnt = p.get("wrong_count", 0)
            total_wrongs += w_cnt
            if w_cnt >= 2:
                high_wrong_senses.append({
                    "sense_id": p.get("sense_id"),
                    "wrong_count": w_cnt,
                    "mastery_score": p.get("mastery_score", 0)
                })

        # 3. Thu thập dữ liệu phiên Flashcard
        sess_res = client.table("flashcard_sessions").select(
            "score, streak, total_cards, cards_reviewed, correct_count, accuracy_rate, results"
        ).eq("user_id", user_id).order("started_at", desc=True).limit(10).execute()
        sessions = sess_res.data or []

        total_cards_reviewed = sum(s.get("cards_reviewed", 0) for s in sessions)
        total_correct = sum(s.get("correct_count", 0) for s in sessions)
        avg_session_accuracy = (
            round((total_correct / total_cards_reviewed) * 100, 1)
            if total_cards_reviewed > 0
            else 75.0
        )

        # Trích xuất lỗi sai cụ thể từ flashcard sessions
        detailed_mistakes = []
        for s in sessions:
            results_list = s.get("results") or []
            if isinstance(results_list, list):
                for card_res in results_list:
                    if isinstance(card_res, dict) and card_res.get("is_correct") is False:
                        detailed_mistakes.append({
                            "word": card_res.get("word") or card_res.get("card_word"),
                            "user_answer": card_res.get("user_answer"),
                            "correct_answer": card_res.get("correct_answer"),
                            "task_type": card_res.get("task_type")
                        })
                    if len(detailed_mistakes) >= 15:
                        break
            if len(detailed_mistakes) >= 15:
                break

        # 4. Mẫu từ vựng để AI đánh giá: lấy tối đa 80 từ đa dạng
        sample_words = all_words_list[:80] if len(all_words_list) > 80 else all_words_list

        # 5. Phân tích domain từ sample words để gợi ý chính xác
        domain_clusters = self._cluster_words_by_domain(sample_words)
        identified_domains = {k: v for k, v in domain_clusters.items() if k != "general" and len(v) >= 2}

        domain_display_names = {
            "tech_software": "Software Development & Programming",
            "tech_infrastructure": "IT Infrastructure & Cloud/DevOps",
            "business_finance": "Business, Finance & Entrepreneurship",
            "medical_health": "Medical, Health & Life Sciences",
            "academic_formal": "Academic & Formal Writing",
            "legal_governance": "Legal, Governance & Compliance"
        }

        domain_analysis_str = ""
        if identified_domains:
            domain_lines = []
            for domain, words_in_domain in identified_domains.items():
                display = domain_display_names.get(domain, domain)
                domain_lines.append(f"  - {display}: {', '.join(words_in_domain[:10])}")
            domain_analysis_str = (
                "\n\nPRE-ANALYZED VOCABULARY DOMAINS (CRITICAL - use these for suggested_themes):\n"
                "The following domains have been identified from the user's actual vocabulary:\n"
                + "\n".join(domain_lines)
            )
        else:
            domain_analysis_str = (
                "\n\nNote: No strong domain clustering detected yet. Analyze the sample vocabulary "
                "to identify what fields/topics the user is likely studying or working in."
            )

        # 6. Xây dựng context data
        context_data = {
            "total_collected_words": total_collected_words,
            "total_encountered_count": total_encountered,
            "total_translated_count": total_translated,
            "sample_user_vocabulary": sample_words,
            "leitner_boxes_distribution": {f"Box {k}": v for k, v in leitner_dist.items()},
            "quiz_accuracy_rate": avg_session_accuracy,
            "total_flashcard_cards_reviewed": total_cards_reviewed,
            "total_correct_answers": total_correct,
            "total_wrong_count_in_progress": total_wrongs,
            "frequent_mistakes_sample": detailed_mistakes[:10]
        }

        # 7. Xây dựng prompt với yêu cầu domain-focused
        prompt = (
            f"You are an expert psychometrician and English language assessment AI specialized in CEFR language leveling "
            f"and Spaced Repetition (SRS) vocabulary diagnostics.\n\n"
            f"Analyze this comprehensive user learning dataset:\n"
            f"{json.dumps(context_data, ensure_ascii=False, indent=2)}"
            f"{domain_analysis_str}\n\n"
            f"Diagnostic requirements:\n"
            f"1. 'cefr_level': Estimate user's CEFR vocabulary level with full title "
            f"(e.g. 'A2 - Elementary', 'B1 - Intermediate', 'B2 - Upper Intermediate', 'C1 - Advanced').\n"
            f"2. 'estimated_vocab_size': Realistic projection of overall vocabulary size based on sample variety, "
            f"box distribution, and accuracy (benchmarks: A1 ~800, A2 ~1500, B1 ~2500, B2 ~4000, C1 ~6000+).\n"
            f"3. 'active_vocab_size': Words user can actively reproduce correctly.\n"
            f"4. 'passive_vocab_size': Words user understands in reading/multiple-choice.\n"
            f"5. 'accuracy_rate': Estimated overall accuracy percentage (0.0 to 100.0).\n"
            f"6. 'retention_score': Score 0-100 representing memory retention (Box 4 & 5 vs Box 1).\n"
            f"7. 'level_breakdown': Percentages object with keys 'A1','A2','B1','B2','C1','C2' summing to 100.\n"
            f"8. 'strengths': 3-4 specific strengths (in Vietnamese) from their actual learning behavior.\n"
            f"9. 'weaknesses': 3-4 specific weakness points or vocabulary gaps (in Vietnamese).\n"
            f"10. 'error_patterns': 2-3 specific error patterns observed from mistakes.\n"
            f"11. 'recommendations': 3-5 concrete, actionable roadmap recommendations (in Vietnamese).\n"
            f"12. 'suggested_themes': CRITICAL REQUIREMENT - Provide 3-4 domain/field DEEPENING paths.\n"
            f"    RULES for suggested_themes:\n"
            f"    - MUST be directly derived from the user's ACTUAL vocabulary sample and identified domains above.\n"
            f"    - Each 'theme' must name a SPECIFIC sub-domain or specialization path within their existing domains.\n"
            f"    - Each 'description' (in Vietnamese) must explain HOW this connects to words ALREADY in their vocabulary.\n"
            f"    - DO NOT suggest generic topics unrelated to their vocabulary patterns.\n"
            f"13. 'raw_summary': 2-3 sentences encouraging, highly personalized analytical summary in Vietnamese.\n\n"
            f"Generate a thorough analysis. All Vietnamese text should be natural and encouraging."
        )

        ai_result = None
        if get_settings().ai_analysis_enable:
            ai_result = self._call_gemini_structured(prompt, AIProfileAnalysis)
        else:
            logger.info("AI Analysis bị tắt trong cấu hình (AI_ANALYSIS_ENABLE=false). Dùng phân tích thống kê heuristic.")
        analysis_data: Dict[str, Any] = {}

        if ai_result:
            # Normalize level_breakdown
            raw_breakdown = ai_result.get("level_breakdown") or {}
            if isinstance(raw_breakdown, dict):
                normalized_breakdown = {
                    "A1": float(raw_breakdown.get("A1", 0)),
                    "A2": float(raw_breakdown.get("A2", 0)),
                    "B1": float(raw_breakdown.get("B1", 0)),
                    "B2": float(raw_breakdown.get("B2", 0)),
                    "C1": float(raw_breakdown.get("C1", 0)),
                    "C2": float(raw_breakdown.get("C2", 0)),
                }
            else:
                normalized_breakdown = {"A1": 0, "A2": 0, "B1": 0, "B2": 0, "C1": 0, "C2": 0}
            ai_result["level_breakdown"] = normalized_breakdown

            # Normalize suggested_themes
            raw_themes = ai_result.get("suggested_themes") or []
            normalized_st = []
            for t in raw_themes:
                if isinstance(t, dict):
                    normalized_st.append({
                        "theme": t.get("theme") or t.get("name") or "Domain",
                        "description": t.get("description") or t.get("desc") or ""
                    })
            ai_result["suggested_themes"] = normalized_st

            analysis_data = ai_result
            logger.info(f"AIAnalysis: Nhận được kết quả từ Gemini cho user {user_id}")
        else:
            logger.warning(f"AIAnalysis: Gemini không trả về kết quả, dùng heuristic fallback cho user {user_id}")

        # Fallback heuristic nếu AI không hoạt động
        if not analysis_data or not analysis_data.get("cefr_level"):
            base_size = max(500, total_collected_words * 20 + total_translated * 15)
            if total_collected_words < 50:
                calc_level = "A2 - Elementary"
                calc_breakdown = {"A1": 50, "A2": 35, "B1": 15, "B2": 0, "C1": 0, "C2": 0}
            elif total_collected_words < 200:
                calc_level = "B1 - Intermediate"
                calc_breakdown = {"A1": 30, "A2": 40, "B1": 25, "B2": 5, "C1": 0, "C2": 0}
            else:
                calc_level = "B2 - Upper Intermediate"
                calc_breakdown = {"A1": 20, "A2": 30, "B1": 35, "B2": 12, "C1": 3, "C2": 0}

            fallback_themes = []
            for domain, words_in_domain in list(identified_domains.items())[:3]:
                display = domain_display_names.get(domain, domain)
                fallback_themes.append({
                    "theme": display,
                    "description": f"Mở rộng chuyên sâu trong lĩnh vực {display.lower()} dựa trên {len(words_in_domain)} từ bạn đã gặp như: {', '.join(words_in_domain[:5])}."
                })

            if not fallback_themes:
                fallback_themes = [
                    {"theme": "Từ vựng học thuật & văn phòng", "description": "Nâng cao vốn từ học thuật phổ biến trong môi trường làm việc và học tập."},
                    {"theme": "Phrasal Verbs thực dụng", "description": "Khắc phục điểm yếu với các cụm động từ thường gặp trong giao tiếp hàng ngày."}
                ]

            analysis_data = {
                "cefr_level": calc_level,
                "estimated_vocab_size": base_size,
                "active_vocab_size": int(base_size * 0.45),
                "passive_vocab_size": int(base_size * 0.9),
                "accuracy_rate": avg_session_accuracy,
                "retention_score": min(95.0, max(40.0, 50.0 + (leitner_dist.get(5, 0) * 3) - (total_wrongs * 2))),
                "level_breakdown": calc_breakdown,
                "strengths": [
                    f"Kho từ vựng thu thập được {total_collected_words} từ thực tế qua dịch và đọc hiểu.",
                    f"Có {leitner_dist.get(4, 0) + leitner_dist.get(5, 0)} từ đạt độ ghi nhớ vững chắc (Box 4 & 5).",
                    "Duy trì thói quen tra cứu từ mới thường xuyên."
                ],
                "weaknesses": [
                    f"Hiện có {leitner_dist.get(1, 0)} từ ở Box 1 cần ôn tập sớm để tránh quên.",
                    f"Ghi nhận {total_wrongs} lần trả lời sai cần củng cố chính tả và nghĩa ngữ cảnh."
                ],
                "error_patterns": [
                    "Các từ ít gặp khi dịch thường có tỷ lệ quên cao sau 3 ngày.",
                    "Dạng bài điền từ tự luận cần chú ý chia động từ và số nhiều."
                ],
                "recommendations": [
                    "Ưu tiên ôn tập flashcard Box 1 mỗi ngày để chuyển từ sang Box 2.",
                    "Dùng AI Xác thực để làm sạch và bổ sung nghĩa chuẩn cho từ mới.",
                    "Luyện viết câu ví dụ riêng cho các từ gặp nhiều lần nhất."
                ],
                "suggested_themes": fallback_themes,
                "raw_summary": (
                    f"Trình độ từ vựng ước tính của bạn đang ở mức {calc_level}. "
                    f"Vốn từ đang mở rộng ổn định với {total_collected_words} từ thu thập được. "
                    f"Hãy tập trung ôn Box 1 và khám phá sâu hơn trong lĩnh vực bạn đang học!"
                )
            }

        # Lưu kết quả phân tích vào user_vocab_analysis (Upsert an toàn dùng limit(1))
        db_payload = {
            "user_id": user_id,
            "cefr_level": analysis_data.get("cefr_level", "B1 - Intermediate"),
            "estimated_vocab_size": int(analysis_data.get("estimated_vocab_size", 2000)),
            "active_vocab_size": int(analysis_data.get("active_vocab_size", 1000)),
            "passive_vocab_size": int(analysis_data.get("passive_vocab_size", 2200)),
            "accuracy_rate": float(analysis_data.get("accuracy_rate", 75.0)),
            "retention_score": float(analysis_data.get("retention_score", 70.0)),
            "level_breakdown": analysis_data.get("level_breakdown") or {},
            "strengths": analysis_data.get("strengths") or [],
            "weaknesses": analysis_data.get("weaknesses") or [],
            "error_patterns": analysis_data.get("error_patterns") or [],
            "recommendations": analysis_data.get("recommendations") or [],
            "suggested_themes": analysis_data.get("suggested_themes") or [],
            "raw_summary": analysis_data.get("raw_summary") or "",
            "analyzed_at": now_iso,
            "updated_at": now_iso
        }

        try:
            existing = client.table("user_vocab_analysis").select("id").eq("user_id", user_id).limit(1).execute()
            if existing and existing.data:
                client.table("user_vocab_analysis").update(db_payload).eq("id", existing.data[0]["id"]).execute()
            else:
                db_payload["created_at"] = now_iso
                client.table("user_vocab_analysis").insert(db_payload).execute()
            logger.info(f"AIAnalysis: Đã lưu kết quả phân tích cho user {user_id}")
        except Exception as e:
            logger.error(f"AIAnalysis: Lỗi khi lưu user_vocab_analysis: {e}")

        analysis_data["analyzed_at"] = now_iso
        return analysis_data

    def get_cached_analysis(self, user_id: str, client: Client) -> Optional[Dict[str, Any]]:
        """Lấy kết quả phân tích AI đã lưu trước đó của user (dùng limit(1) an toàn)."""
        try:
            res = client.table("user_vocab_analysis").select("*").eq("user_id", user_id).limit(1).execute()
            if res and res.data:
                return res.data[0]
        except Exception as e:
            logger.debug(f"Lấy cached analysis (thông tin): {e}")
        return None


# Singleton instance
_vocab_assistant = None

def get_ai_vocab_assistant() -> AIVocabAssistant:
    global _vocab_assistant
    if _vocab_assistant is None:
        _vocab_assistant = AIVocabAssistant()
    return _vocab_assistant
