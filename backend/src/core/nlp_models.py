from typing import Dict, Optional
from loguru import logger

_spacy_cache: Dict[str, object] = {}
_embedding_cache: Dict[str, object] = {}


def get_shared_spacy_model(model_name: str = "en_core_web_sm"):
    """
    Trả về singleton SpaCy model theo tên model để dùng chung giữa
    AnalysService, StatsService, VocabService và EmbeddingService (tránh load trùng nhiều bản trong RAM).
    """
    if model_name in _spacy_cache:
        return _spacy_cache[model_name]

    import spacy

    try:
        nlp = spacy.load(model_name)
        _spacy_cache[model_name] = nlp
        logger.info(f"Loaded shared SpaCy model '{model_name}'.")
        return nlp
    except Exception as e:
        logger.warning(f"Could not load shared SpaCy model '{model_name}': {e}")
        return None


def get_shared_embedding_service(
    model_name: str = "all-MiniLM-L6-v2",
    spacy_model: str = "en_core_web_sm",
):
    """Trả về singleton EmbeddingService để dùng chung SentenceTransformer trong RAM."""
    key = f"{model_name}:{spacy_model}"
    if key in _embedding_cache:
        return _embedding_cache[key]

    from src.translate.services.embedding_service import EmbeddingService

    svc = EmbeddingService(model_name=model_name, spacy_model=spacy_model)
    _embedding_cache[key] = svc
    return svc

