import numpy as np
from typing import List, Tuple, Dict, Optional
import hashlib
from loguru import logger
import spacy

try:
    from sentence_transformers import SentenceTransformer
    _HAS_SENTENCE_TRANSFORMERS = True
except ImportError:
    _HAS_SENTENCE_TRANSFORMERS = False


class EmbeddingService:
    """
    High-precision Sentence Embedding Service.
    Uses SentenceTransformers (all-MiniLM-L6-v2) when available for 384D dense semantic embeddings,
    with automatic fallback to SpaCy or TF-IDF dense representations.
    """

    def __init__(self, model_name: str = "all-MiniLM-L6-v2", spacy_model: str = "en_core_web_sm"):
        self.st_model = None
        self.spacy_nlp = None

        if _HAS_SENTENCE_TRANSFORMERS:
            try:
                self.st_model = SentenceTransformer(model_name)
                logger.info(f"Loaded SentenceTransformer model '{model_name}' successfully.")
            except Exception as e:
                logger.warning(f"SentenceTransformer '{model_name}' could not be loaded: {e}")

        if self.st_model is None:
            from src.core.nlp_models import get_shared_spacy_model
            self.spacy_nlp = get_shared_spacy_model(spacy_model)

    def _zero_vector(self) -> np.ndarray:
        return np.zeros(384 if self.st_model else 128, dtype=np.float32)

    def _normalize_vector(self, vec: np.ndarray) -> np.ndarray:
        norm = np.linalg.norm(vec)
        return (vec / (norm + 1e-9)).astype(np.float32) if norm > 0 else vec.astype(np.float32)

    def get_embedding(self, text: str) -> np.ndarray:
        """Compute normalized vector embedding for input text."""
        if not text or not text.strip():
            return self._zero_vector()

        if self.st_model is not None:
            try:
                vec = self.st_model.encode(text, convert_to_numpy=True)
                return self._normalize_vector(vec)
            except Exception as e:
                logger.warning(f"SentenceTransformer encode failed: {e}")

        if self.spacy_nlp is not None:
            doc = self.spacy_nlp(text)
            if doc.has_vector and np.any(doc.vector):
                return self._normalize_vector(doc.vector)

        # Hash-based n-gram dense vector fallback
        words = text.lower().split()
        vec = np.zeros(128, dtype=np.float32)
        for idx, word in enumerate(words):
            h = int(hashlib.md5(word.encode()).hexdigest(), 16)
            vec[h % 128] += 1.0 / (idx + 1)
        return self._normalize_vector(vec)

    def get_embeddings_batch(self, texts: List[str], batch_size: int = 32) -> List[np.ndarray]:
        """
        Compute normalized vector embeddings for multiple texts in a single batched pass.
        Deduplicates identical strings so repeated context/sentence texts are encoded once.
        """
        if not texts:
            return []

        unique_texts: List[str] = []
        seen: Dict[str, int] = {}
        for t in texts:
            if not t or not t.strip():
                continue
            if t not in seen:
                seen[t] = len(unique_texts)
                unique_texts.append(t)

        unique_vecs: List[np.ndarray] = []
        if unique_texts:
            if self.st_model is not None:
                try:
                    raw_vecs = self.st_model.encode(
                        unique_texts,
                        batch_size=batch_size,
                        convert_to_numpy=True,
                        show_progress_bar=False,
                    )
                    unique_vecs = [self._normalize_vector(np.asarray(v)) for v in raw_vecs]
                except Exception as e:
                    logger.warning(f"SentenceTransformer batch encode failed, falling back: {e}")
                    unique_vecs = []

            if not unique_vecs:
                unique_vecs = [self.get_embedding(t) for t in unique_texts]

        return [
            unique_vecs[seen[t]] if (t and t.strip() and t in seen) else self._zero_vector()
            for t in texts
        ]

    def compute_cosine_similarity(self, text1: str, text2: str) -> float:
        """Compute cosine similarity between two texts."""
        v1 = self.get_embedding(text1)
        v2 = self.get_embedding(text2)
        sim = float(np.dot(v1, v2))
        return max(0.0, min(1.0, sim))

    def compute_vector_similarity(self, vec1: np.ndarray, vec2: np.ndarray) -> float:
        """Compute cosine similarity between two pre-computed vector embeddings."""
        norm1 = np.linalg.norm(vec1)
        norm2 = np.linalg.norm(vec2)
        if norm1 == 0 or norm2 == 0:
            return 0.0
        sim = float(np.dot(vec1, vec2) / (norm1 * norm2))
        return max(0.0, min(1.0, sim))
