from typing import Dict, Iterable, List, Optional
from loguru import logger

from src.translate.manager.translate_engine_manager import (
    TranslateEngineManager,
    get_translate_engine_manager,
)


def clean_translated_definition(
    translated: Optional[str],
    original: Optional[str] = None,
) -> str:
    """Chuẩn hóa kết quả dịch định nghĩa và loại bỏ hậu tố cảnh báo hoặc kết quả trùng bản gốc."""
    if not translated:
        return ""
    clean = str(translated).strip()
    if "(NOTICE:" in clean:
        clean = clean[: clean.index("(NOTICE:")].strip()
    if not clean:
        return ""
    if original and clean.lower() == str(original).strip().lower():
        return ""
    return clean


async def translate_definitions_batch(
    definitions: Iterable[Optional[str]],
    engine_manager: Optional[TranslateEngineManager] = None,
) -> Dict[str, str]:
    """
    Dịch hàng loạt các định nghĩa tiếng Anh sang tiếng Việt (đã loại trùng và giữ ánh xạ theo văn bản gốc).
    Trả về dict: {definition_en: definition_vi}.
    """
    unique_defs: List[str] = []
    seen = set()
    for raw_def in definitions:
        if not raw_def:
            continue
        cleaned_src = str(raw_def).strip()
        if not cleaned_src or cleaned_src in seen:
            continue
        seen.add(cleaned_src)
        unique_defs.append(cleaned_src)

    if not unique_defs:
        return {}

    manager = engine_manager or get_translate_engine_manager()
    result_map: Dict[str, str] = {}

    try:
        translated_list = await manager.translate_batch(
            source="en",
            texts=unique_defs,
            target_lang="vi",
        )
        for src_def, trans_def in zip(unique_defs, translated_list or []):
            vi_def = clean_translated_definition(trans_def, src_def)
            if vi_def:
                result_map[src_def] = vi_def
    except Exception as e:
        logger.debug(f"translate_definitions_batch failed: {e}")

    return result_map

