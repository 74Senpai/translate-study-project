"""
Prestart / Build preparation script for the Translate-Study Backend.

Có thể chạy trong cả Build Command hoặc Start Command khi deploy:
    python scripts/prestart.py
    python scripts/prestart.py && uvicorn src.main:app --host 0.0.0.0 --port $PORT
"""

import sys
from pathlib import Path

# Đảm bảo thư mục gốc `backend/` luôn nằm trong sys.path bất kể CWD
BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from loguru import logger
from src.config import get_settings
from src.core.nlp_resources import (
    ensure_all_nltk_resources,
    ensure_spacy_model,
    get_nltk_download_dir,
)


def main() -> None:
    settings = get_settings()
    nltk_dir = get_nltk_download_dir()
    logger.info(f"Running prestart setup (SpaCy model={settings.spacy_model}, NLTK dir={nltk_dir or 'default'})...")

    # 1. SpaCy model
    spacy_ok = ensure_spacy_model(settings.spacy_model)
    logger.info(f"SpaCy '{settings.spacy_model}': {'OK' if spacy_ok else 'FAILED'}")

    # 2. NLTK corpora & tokenizers (wordnet, omw-1.4, punkt, punkt_tab, stopwords, cmudict)
    nltk_results = ensure_all_nltk_resources()
    logger.info(f"NLTK resources status: {nltk_results}")

    # 3. Smoke check các corpus thực tế để phát hiện sớm lỗi deploy
    from nltk.corpus import cmudict, stopwords, wordnet as wn
    from nltk.tokenize import PunktTokenizer, sent_tokenize

    synsets = wn.synsets("hello")
    assert len(synsets) > 0, "WordNet synsets check returned empty"
    sentences = sent_tokenize("Hello world. How are you? Everything is fine.")
    assert len(sentences) == 3, f"Unexpected sent_tokenize output: {sentences}"
    _ = PunktTokenizer().tokenize("Hello world. Everything is fine.")
    _ = stopwords.words("english")
    _ = cmudict.dict().get("hello")

    logger.info("Prestart verification completed successfully.")


if __name__ == "__main__":
    main()
