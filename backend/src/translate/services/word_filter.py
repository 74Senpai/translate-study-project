import re
from typing import Optional, Set
from loguru import logger

# ──────────────────────────────────────────────────────────────────────────────
# Danh mục lọc Typo / Rác / Tiếng Việt / Mảnh cắt cụt
# ──────────────────────────────────────────────────────────────────────────────

# Tập hợp các từ tiếng Anh 2 chữ cái hợp lệ phổ biến
VALID_2LETTER_WORDS: Set[str] = {
    "am", "an", "as", "at", "be", "by", "do", "eu", "go", "he", "hi",
    "if", "in", "is", "it", "me", "my", "no", "of", "ok", "on", "or",
    "so", "to", "up", "us", "we", "tv", "id", "ai", "ex", "ox", "mr", "ms"
}

# Các chuỗi gõ phím ngẫu nhiên (keyboard smash) phổ biến
KEYBOARD_SMASH_PATTERNS = [
    "asdf", "sdfg", "dfgh", "fghj", "ghjk", "hjkl",
    "qwerty", "werty", "ertyu", "rtyui",
    "zxcv", "xcvb", "cvbn"
]

# Tên riêng tiếng Việt hoặc từ tiếng Việt không phải từ vựng tiếng Anh
COMMON_VN_NON_ENGLISH: Set[str] = {
    "anh", "cao", "phu", "tho", "nguyen", "tran", "pham", "hoang",
    "huynh", "phan", "dang", "bui", "ngo", "duong", "khong",
    "toi", "ban", "hoc", "truong", "vao", "ra", "di", "den",
    "xem", "lam", "cho", "cua", "nay", "kia", "do", "ta", "minh",
    "tinh", "em", "me", "ba", "chu", "bac", "co", "gi", "giang",
    "hai", "ba", "bon", "nam", "sau", "bay", "tam", "chin", "muoi",
    "viet", "nam", "ha", "noi", "sai", "gon", "da", "nang", "hue"
}

# Các mảnh từ bị cắt cụt do thao tác bôi đen chọn từ dở dang
COMMON_TRUNCATED_FRAGMENTS: Set[str] = {
    "aftern", "afterno", "afternon", "befor", "becaus", "differen", "importan",
    "somewha", "sometim", "everi", "mornin", "tonigh", "computr", "definatly"
}

ENGLISH_VOWELS = set("aeiouy")

_shared_spell = None
_spell_initialized = False


def get_shared_spell_checker():
    """Lazy singleton để nạp SpellChecker một lần duy nhất."""
    global _shared_spell, _spell_initialized
    if not _spell_initialized:
        _spell_initialized = True
        try:
            from spellchecker import SpellChecker
            _shared_spell = SpellChecker()
        except Exception as e:
            logger.warning(f"Không thể khởi tạo SpellChecker trong word_filter: {e}")
            _shared_spell = None
    return _shared_spell


def is_single_token_typo(tok: str) -> bool:
    """Kiểm tra một token đơn lẻ có phải là typo / rác / mảnh cắt cụt / từ tiếng Việt hay không."""
    t = tok.strip().lower()
    if not t:
        return True
    t_letters = re.sub(r"[^a-z]", "", t)
    if not t_letters:
        return True
    # 1 ký tự (trừ 'a', 'i')
    if len(t_letters) == 1 and t_letters not in {"a", "i"}:
        return True
    # 3 ký tự liên tiếp giống nhau (vd: 'aaa', 'hellooo', 'zzz')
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
    # Mảnh cắt cụt dở dang hoặc từ/tên riêng tiếng Việt
    if t_letters in COMMON_TRUNCATED_FRAGMENTS or t_letters in COMMON_VN_NON_ENGLISH:
        return True
    return False


def is_obvious_typo_or_noise(phrase: str) -> bool:
    """
    Lớp filter Typo / rác cục bộ:
    - Loại bỏ từ có chứa chữ số, ký tự đặc biệt lạ
    - Hỗ trợ cụm từ ghép (vd: 'turning point', 'good morning')
    - Trả về True nếu từ/cụm từ rõ ràng là rác / lỗi chính tả / mảnh cắt cụt
    """
    p = phrase.strip().lower()
    if not p:
        return True
    # Chứa số hoặc ký tự đặc biệt lạ
    if re.search(r"[0-9_@#$%^&*+=/\\|~<>{}[\\]:;!?\.,]", p):
        return True
    # Phải là chuỗi chữ cái tiếng Anh hợp lệ (chấp nhận dấu cách, dấu gạch ngang, dấu nháy đơn)
    if not re.match(r"^[a-z]+([ -][a-z]+)*(\'[a-z]+)?$", p):
        return True
    tokens = p.replace("-", " ").split()
    for tok in tokens:
        if is_single_token_typo(tok):
            return True
    return False


def is_valid_english_word(
    word: str,
    allow_proper_noun: bool = False,
    spell_checker=None
) -> bool:
    """
    Kiểm tra toàn diện xem một từ / cụm từ có phải là từ tiếng Anh chuẩn xác hay không:
    1. Kiểm tra typo / rác / pattern bàn phím / tiếng Việt / cắt cụt.
    2. Nếu allow_proper_noun và từ viết hoa: chấp nhận tên riêng hợp lệ.
    3. Tra cứu WordNet: Nếu có synset -> Hợp lệ.
    4. Nếu không có WordNet: Tra cứu qua SpellChecker. Nếu SpellChecker coi là unknown -> Không hợp lệ.
    """
    if not word or not word.strip():
        return False

    w_strip = word.strip()
    w_lower = w_strip.lower()

    # 1. Lọc typo / rác rõ ràng
    if is_obvious_typo_or_noise(w_lower):
        return False

    # 2. Xử lý tên riêng nếu được phép
    if allow_proper_noun and w_strip[0].isupper() and w_lower not in COMMON_VN_NON_ENGLISH:
        return True

    # 3. Tra cứu WordNet
    try:
        from nltk.corpus import wordnet as wn
        try:
            if wn.synsets(w_lower) or wn.synsets(w_lower.replace(" ", "_").replace("-", "_")):
                return True
        except LookupError:
            from src.core.nlp_resources import ensure_nltk_resource
            if ensure_nltk_resource("corpora/wordnet", "wordnet"):
                if wn.synsets(w_lower) or wn.synsets(w_lower.replace(" ", "_").replace("-", "_")):
                    return True
    except Exception:
        pass

    # 4. Tra cứu SpellChecker nếu WordNet không có
    sp = spell_checker or get_shared_spell_checker()
    if sp:
        # Nếu từ chứa khoảng trắng (cụm từ)
        if " " in w_lower or "-" in w_lower:
            parts = w_lower.replace("-", " ").split()
            # Mọi từ trong cụm từ đều phải là từ tiếng Anh hợp lệ trong spellchecker
            unknown_parts = sp.unknown(parts)
            if not unknown_parts:
                return True
            return False
        else:
            # Từ đơn
            if w_lower in sp.unknown([w_lower]):
                return False
            # Nếu có trong từ điển spellchecker
            if w_lower in sp:
                return True

    # Nếu WordNet không có synset và không được xác nhận bởi spellchecker
    return False

