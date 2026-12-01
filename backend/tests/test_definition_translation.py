import asyncio
from types import SimpleNamespace
from unittest.mock import patch

import pytest

from src.flashcard.repositories.flashcard_repository import FlashcardRepository
from src.flashcard.services.flashcard_service import FlashcardService
from src.translate.models.vocab_db_models import SenseModel
from src.translate.models.vocab_model import VocabItem
from src.translate.repositories.supabase_vocab_repository import SupabaseVocabRepository
from src.translate.repositories.vocab_repository import VocabRepository
from src.translate.services.embedding_service import EmbeddingService
from src.translate.services.vocab_service import VocabService
from src.translate.services.word_enrich_service import WordEnrichService


class FakeEngineManager:
    def __init__(self, mapping=None):
        self.mapping = mapping or {}
        self.batch_calls = []
        self.single_calls = []

    async def translate_batch(self, source, texts, target_lang=None):
        self.batch_calls.append({"source": source, "texts": list(texts), "target_lang": target_lang})
        return [self.mapping.get(t, f"[VI] {t}") for t in texts]

    async def translate(self, source, text, target_lang=None):
        self.single_calls.append({"source": source, "text": text, "target_lang": target_lang})
        return self.mapping.get(text, f"[VI] {text}")


class InMemoryTable:
    def __init__(self, name, store):
        self.name = name
        self.store = store
        self._op = "select"
        self._filters = {}
        self._in_filters = {}
        self._payload = None
        self._updates = None
        self._single = False

    def select(self, *args, **kwargs):
        self._op = "select"
        return self

    def eq(self, field, value):
        self._filters[field] = value
        return self

    def in_(self, field, values):
        self._in_filters[field] = set(values)
        return self

    def order(self, *args, **kwargs):
        return self

    def limit(self, *args, **kwargs):
        return self

    def maybe_single(self):
        self._single = True
        return self

    def insert(self, payload):
        self._op = "insert"
        self._payload = payload
        return self

    def update(self, updates):
        self._op = "update"
        self._updates = updates
        return self

    def upsert(self, payload, on_conflict=None):
        self._op = "insert"
        self._payload = payload
        return self

    def execute(self):
        rows = self.store.setdefault(self.name, [])
        if self._op == "insert":
            items = self._payload if isinstance(self._payload, list) else [self._payload]
            inserted = []
            for item in items:
                copy_item = dict(item)
                if not copy_item.get("id"):
                    copy_item["id"] = f"{self.name}_{len(rows) + 1}"
                rows.append(copy_item)
                inserted.append(copy_item)
            return SimpleNamespace(data=inserted)

        if self._op == "update":
            updated = []
            for row in rows:
                if all(row.get(k) == v for k, v in self._filters.items()):
                    row.update(self._updates)
                    updated.append(row)
            return SimpleNamespace(data=updated)

        matched = []
        for row in rows:
            if not all(row.get(k) == v for k, v in self._filters.items()):
                continue
            if any(row.get(k) not in vals for k, vals in self._in_filters.items()):
                continue
            matched.append(row)

        if self._single:
            return SimpleNamespace(data=matched[0] if matched else None)
        return SimpleNamespace(data=matched)


class FakeSupabaseDB:
    def __init__(self):
        self.store = {}

    def table(self, name):
        return InMemoryTable(name, self.store)


@pytest.mark.asyncio
async def test_vocab_service_translates_and_persists_definition_vi_on_new_word():
    db = FakeSupabaseDB()
    supa_repo = SupabaseVocabRepository(client=db)
    vocab_repo = VocabRepository(supabase_repo=supa_repo)
    manager = FakeEngineManager(
        mapping={
            "bank": "ngân hàng",
            "a financial institution that accepts deposits and channels the money into lending activities": (
                "một tổ chức tài chính nhận tiền gửi và cho vay"
            ),
        }
    )
    service = VocabService(
        repo=vocab_repo,
        embedding_service=EmbeddingService(),
        engine_manager=manager,
    )

    bank_item = VocabItem(
        word="bank",
        context_sentence="She deposited money in the bank.",
        concept_definition="a financial institution that accepts deposits and channels the money into lending activities",
        sense_id="bank.n.09",
        context_id="ctx_wn_bank.n.09",
        pos="NOUN",
        is_trusted=True,
    )

    await service._populate_contextual_meanings(
        meaning_requests=[
            (bank_item, "bank", bank_item.concept_definition, "bank"),
        ],
        sentence_text="She deposited money in the bank.",
        translated_sentence="Cô ấy đã gửi tiền vào ngân hàng.",
    )

    assert bank_item.definition_vi == "một tổ chức tài chính nhận tiền gửi và cho vay"

    vocab_repo.save_vocab_item(bank_item, user_id=None)
    saved_senses = db.store.get("senses", [])
    assert len(saved_senses) == 1
    assert saved_senses[0]["definition_vi"] == "một tổ chức tài chính nhận tiền gửi và cho vay"


def test_upsert_sense_backfills_missing_definition_vi():
    db = FakeSupabaseDB()
    db.store["words"] = [{"id": "w-1", "word_text": "bank"}]
    db.store["senses"] = [
        {
            "id": "bank.n.09",
            "word_id": "w-1",
            "meaning_vi": "ngân hàng",
            "definition_en": "a financial institution",
            "definition_vi": "",
            "match_count": 1,
            "confidence_score": 0.7,
            "is_trusted": True,
        }
    ]
    supa_repo = SupabaseVocabRepository(client=db)

    updated = supa_repo.upsert_sense(
        SenseModel(
            id="bank.n.09",
            word_id="w-1",
            meaning_vi="ngân hàng",
            definition_en="a financial institution",
            definition_vi="một tổ chức tài chính",
        )
    )

    assert updated is not None
    assert updated["definition_vi"] == "một tổ chức tài chính"


@pytest.mark.asyncio
async def test_word_enrich_service_translates_and_backfills_definition_vi():
    db = FakeSupabaseDB()
    db.store["words"] = [{"id": "w-1", "word_text": "bank", "is_validated": True}]
    db.store["senses"] = [
        {
            "id": "wn_bank_1",
            "word_id": "w-1",
            "meaning_vi": "ngân hàng",
            "definition_en": "a financial institution",
            "definition_vi": None,
            "ipa": "/bæŋk/",
            "match_count": 2,
        }
    ]
    manager = FakeEngineManager(
        mapping={"a financial institution": "một tổ chức tài chính"}
    )
    enricher = WordEnrichService(client=db, engine_manager=manager)

    details = await enricher.get_word_details("bank")

    assert details["senses"][0]["definition_vi"] == "một tổ chức tài chính"
    assert db.store["senses"][0]["definition_vi"] == "một tổ chức tài chính"


@pytest.mark.asyncio
async def test_flashcard_start_session_translates_missing_definition_vi_and_persists():
    db = FakeSupabaseDB()
    card_uuid = "11111111-1111-1111-1111-111111111111"
    db.store["senses"] = [
        {
            "id": "sense-bank",
            "word_id": "w-1",
            "meaning_vi": "ngân hàng",
            "definition_en": "a financial institution",
            "definition_vi": None,
        }
    ]
    db.store["flashcard_cards"] = [
        {
            "id": card_uuid,
            "set_id": "set-1",
            "word": "bank",
            "meaning": "ngân hàng",
            "definition_en": "a financial institution",
            "definition_vi": None,
            "sense_id": "sense-bank",
        }
    ]

    class FakeRepo(FlashcardRepository):
        def __init__(self, fake_db):
            self._supabase_client = fake_db

        @property
        def supabase(self):
            return self._supabase_client

        async def get_set_by_id(self, set_id):
            return {
                "id": set_id,
                "title": "Test Set",
                "description": "",
                "is_public": True,
                "set_type": "manual",
                "settings": {
                    "daily_limit": 0,
                    "allowed_task_types": ["def_choice", "context_def_vi"],
                },
                "cards": [
                    {
                        "id": card_uuid,
                        "word": "bank",
                        "meaning": "ngân hàng",
                        "definition_en": "a financial institution",
                        "definition_vi": None,
                        "sense_id": "sense-bank",
                        "tasks": {
                            "context_def_vi": {
                                "enabled": True,
                                "answers": ["ngân hàng"],
                            }
                        },
                    },
                    {
                        "id": "22222222-2222-2222-2222-222222222222",
                        "word": "river",
                        "meaning": "con sông",
                        "definition_en": "a large natural stream of water",
                        "definition_vi": "một dòng nước tự nhiên lớn",
                        "tasks": {},
                    },
                ],
            }

        async def get_user_usage(self, **kwargs):
            return {"can_play": True}

        async def increment_usage(self, **kwargs):
            return None

        async def get_batch_user_word_proficiency(self, user_id, words):
            return {w.lower(): {"proficiency": 75.0, "attempts": 1, "leitner_box": 2} for w in words}

        async def create_session(self, session_data):
            return None

        async def record_english_words_exposure(self, user_id, text, is_answer=False):
            return []

    fake_manager = FakeEngineManager(
        mapping={"a financial institution": "một tổ chức tài chính"}
    )
    service = FlashcardService(repo=FakeRepo(db))

    with patch("src.shared.translate.definition_translator.get_translate_engine_manager", return_value=fake_manager):
        resp = await service.start_session("set-1", user_id="user-1")
        for _ in range(50):
            if (
                db.store["senses"][0]["definition_vi"] is not None
                and db.store["flashcard_cards"][0]["definition_vi"] is not None
            ):
                break
            await asyncio.sleep(0.005)

    assert len(fake_manager.batch_calls) == 1
    assert fake_manager.batch_calls[0]["texts"] == ["a financial institution"]
    assert resp.cards[0].definition_vi == "một tổ chức tài chính"
    assert resp.cards[1].definition_vi == "một dòng nước tự nhiên lớn"
    assert "một tổ chức tài chính" in resp.cards[0].tasks["context_def_vi"]["answers"]
    assert db.store["senses"][0]["definition_vi"] == "một tổ chức tài chính"
    assert db.store["flashcard_cards"][0]["definition_vi"] == "một tổ chức tài chính"

