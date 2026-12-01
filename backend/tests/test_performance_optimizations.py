from unittest.mock import MagicMock
import numpy as np
import pytest

from src.translate.engines.envit5_translate import EnViT5Engine
from src.translate.models.vocab_model import VocabItem
from src.translate.repositories.stats_repository import StatsRepository
from src.translate.repositories.vocab_repository import VocabRepository
from src.translate.services.analys_service import AnalysService
from src.translate.services.embedding_service import EmbeddingService
from src.translate.services.stats_service import StatsService
from src.translate.services.vocab_service import VocabService


def test_vocab_repository_lru_cache_is_bounded():
    supa_mock = MagicMock()
    supa_mock.save_translation_vocab_item.return_value = None
    repo = VocabRepository(supabase_repo=supa_mock, max_cache_size=20)

    for i in range(30):
        repo.save_vocab_item(
            VocabItem(
                word=f"word{i}",
                context_sentence=f"Sentence {i}",
                context_id=f"ctx_{i}",
            )
        )

    assert len(repo._store) == 20
    assert repo.get_vocab_item("word0", "ctx_0") is None
    assert repo.get_vocab_item("word29", "ctx_29") is not None


def test_stats_repository_lru_cache_is_bounded():
    repo = StatsRepository(max_cache_size=20)

    for i in range(30):
        repo.update_word_occurrence(f"token{i}", user_id=None)

    assert len(repo._memory_store) == 20
    assert repo.get_word_stat("token0") is None
    assert repo.get_word_stat("token29") is not None


def test_nlp_and_embedding_models_are_shared_singletons():
    analys = AnalysService()
    stats = StatsService()
    vocab_a = VocabService()
    vocab_b = VocabService()

    assert analys.nlp if hasattr(analys, "nlp") else analys.model is stats.nlp
    assert stats.nlp is vocab_a.nlp
    assert vocab_a.embedding_service is vocab_b.embedding_service


def test_embedding_service_get_embeddings_batch_deduplicates_and_normalizes():
    svc = EmbeddingService.__new__(EmbeddingService)
    svc.spacy_nlp = None
    fake_st = MagicMock()
    fake_st.encode.return_value = np.array([[3.0, 4.0], [0.0, 5.0]], dtype=np.float32)
    svc.st_model = fake_st

    vecs = svc.get_embeddings_batch(["hello", "world", "hello", "   "])

    assert fake_st.encode.call_count == 1
    assert fake_st.encode.call_args[0][0] == ["hello", "world"]
    assert len(vecs) == 4
    assert np.allclose(vecs[0], np.array([0.6, 0.8], dtype=np.float32))
    assert np.allclose(vecs[2], vecs[0])
    assert np.allclose(vecs[1], np.array([0.0, 1.0], dtype=np.float32))
    assert np.allclose(vecs[3], np.zeros(384, dtype=np.float32))


@pytest.mark.asyncio
async def test_populate_contextual_meanings_merges_probes_into_single_batch():
    class FakeEngineManager:
        def __init__(self):
            self.batch_calls = []

        async def translate_batch(self, source, texts, target_lang=None):
            self.batch_calls.append(list(texts))
            mapping = {
                "bank": "ngân hàng",
                "branch": "chi nhánh",
                "a financial institution": "tổ chức tài chính",
                "a division of a larger organization": "một bộ phận của tổ chức lớn hơn",
                "bank: a financial institution": "ngân hàng: tổ chức tài chính",
                "branch: a division of a larger organization": "chi nhánh: bộ phận",
            }
            return [mapping.get(t, t) for t in texts]

        async def translate(self, source, text, target_lang=None):
            return text

    manager = FakeEngineManager()
    vocab = VocabService(embedding_service=EmbeddingService(), engine_manager=manager)

    bank = VocabItem(
        word="bank",
        context_sentence="The bank opened a new branch.",
        concept_definition="a financial institution",
        context_id="ctx_wn_bank.n.09",
        pos="NOUN",
    )
    branch = VocabItem(
        word="branch",
        context_sentence="The bank opened a new branch.",
        concept_definition="a division of a larger organization",
        context_id="ctx_wn_branch.n.01",
        pos="NOUN",
    )

    await vocab._populate_contextual_meanings(
        meaning_requests=[
            (bank, "bank", bank.concept_definition, "bank"),
            (branch, "branch", branch.concept_definition, "branch"),
        ],
        sentence_text="The bank opened a new branch.",
        translated_sentence="Ngân hàng đã mở một chi nhánh mới.",
    )

    assert len(manager.batch_calls) == 1
    assert bank.contextual_meaning == "ngân hàng"
    assert branch.contextual_meaning == "chi nhánh"
    assert bank.definition_vi == "tổ chức tài chính"
    assert branch.definition_vi == "một bộ phận của tổ chức lớn hơn"


def test_envit5_infer_sync_processes_in_mini_batches():
    engine = EnViT5Engine()

    class FakeTokenized:
        def __init__(self, n):
            self.input_ids = self
            self._n = n

        def to(self, device):
            return [f"tok_{i}" for i in range(self._n)]

    fake_tokenizer = MagicMock()
    fake_tokenizer.side_effect = lambda inputs, **kwargs: FakeTokenized(len(inputs))
    fake_tokenizer.batch_decode.side_effect = lambda outputs, **kwargs: [f"vi: out_{o}" for o in outputs]

    fake_model = MagicMock()
    fake_model.generate.side_effect = lambda input_ids, **kwargs: [f"gen_{i}" for i in range(len(input_ids))]

    engine.tokenizer = fake_tokenizer
    engine.model = fake_model
    engine.device = "cpu"

    texts = [f"sentence {i}" for i in range(10)]
    results = engine._infer_sync(texts, source_lang="en", target_lang="vi", batch_size=4)

    assert len(results) == 10
    assert fake_model.generate.call_count == 3  # 4 + 4 + 2 mini-batches

