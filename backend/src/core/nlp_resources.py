import os
import sys
from pathlib import Path
from typing import Dict, List, Optional, Tuple
from loguru import logger

NLTK_RESOURCES: List[Tuple[str, str]] = [
    ("corpora/wordnet", "wordnet"),
    ("corpora/omw-1.4", "omw-1.4"),
    ("tokenizers/punkt", "punkt"),
    ("tokenizers/punkt_tab", "punkt_tab"),
    ("corpora/stopwords", "stopwords"),
    ("corpora/cmudict", "cmudict"),
]


def get_nltk_download_dir() -> Optional[str]:
    """
    Xác định thư mục lưu trữ nltk_data ổn định qua bước build và runtime:
    - Ưu tiên biến môi trường NLTK_DATA nếu được cấu hình.
    - Nếu đang chạy trong virtualenv (ví dụ /app/.venv), ưu tiên <sys.prefix>/nltk_data
      để dữ liệu tải ở bước build luôn tồn tại trong runtime container.
    """
    env_dir = os.environ.get("NLTK_DATA", "").strip()
    if env_dir:
        first_dir = env_dir.split(os.pathsep)[0].strip()
        if first_dir:
            os.makedirs(first_dir, exist_ok=True)
            return first_dir

    if sys.prefix != sys.base_prefix:
        venv_nltk_dir = Path(sys.prefix) / "nltk_data"
        try:
            venv_nltk_dir.mkdir(parents=True, exist_ok=True)
            if os.access(venv_nltk_dir, os.W_OK):
                return str(venv_nltk_dir)
        except Exception:
            pass

    return None


def _register_nltk_path(download_dir: Optional[str]) -> None:
    if not download_dir:
        return
    import nltk

    if download_dir not in nltk.data.path:
        nltk.data.path.insert(0, download_dir)


def _is_nltk_resource_present(resource_path: str) -> bool:
    import nltk

    for candidate in (resource_path, f"{resource_path}.zip"):
        try:
            nltk.data.find(candidate)
            return True
        except LookupError:
            continue
    return False


def ensure_nltk_resource(resource_path: str, package_name: str) -> bool:
    """
    Kiểm tra resource NLTK đã tồn tại cục bộ chưa; chỉ tải về nếu thiếu.
    Hỗ trợ cả thư mục đã giải nén lẫn file `.zip` (như wordnet.zip, omw-1.4.zip).
    Trả về True nếu resource sẵn sàng.
    """
    import nltk

    download_dir = get_nltk_download_dir()
    _register_nltk_path(download_dir)

    if _is_nltk_resource_present(resource_path):
        return True

    try:
        logger.info(f"Downloading missing NLTK resource '{package_name}'...")
        if download_dir:
            nltk.download(package_name, download_dir=download_dir, quiet=True)
        else:
            nltk.download(package_name, quiet=True)
        return _is_nltk_resource_present(resource_path)
    except Exception as e:
        logger.warning(f"Failed to ensure NLTK resource '{package_name}': {e}")
        return False


def ensure_all_nltk_resources() -> Dict[str, bool]:
    """Đảm bảo toàn bộ tài nguyên NLTK cần thiết của hệ thống đã được tải sẵn."""
    results: Dict[str, bool] = {}
    for resource_path, package_name in NLTK_RESOURCES:
        results[package_name] = ensure_nltk_resource(resource_path, package_name)
    return results


def ensure_spacy_model(model_name: str = "en_core_web_sm") -> bool:
    """Kiểm tra và tự động tải model SpaCy nếu chưa có."""
    import spacy

    try:
        spacy.load(model_name)
        return True
    except OSError:
        pass
    except Exception as e:
        logger.warning(f"SpaCy load check failed for '{model_name}': {e}")

    try:
        from spacy.cli import download

        logger.info(f"Downloading SpaCy model '{model_name}'...")
        download(model_name)
        spacy.load(model_name)
        return True
    except Exception as e:
        logger.warning(f"Failed to download SpaCy model '{model_name}': {e}")
        return False
