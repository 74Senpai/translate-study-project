import asyncio
from datetime import datetime, timezone, timedelta
from types import SimpleNamespace
from unittest.mock import patch

import pytest

from src.flashcard.models.flashcard_models import FlashcardSettings, SubmitAnswerRequest
from src.flashcard.repositories.flashcard_repository import FlashcardRepository
from src.flashcard.services.flashcard_service import FlashcardService


class _QueryRecorder:
    def __init__(self, table_name, store, query_log):
        self.table_name = table_name
        self.store = store
        self.query_log = query_log
        self._op = "select"
        self._cols = "*"
        self._filters = {}
        self._in_filters = {}
        self._single = False
        self._head = False
        self._count_mode = None
        self._payload = None
        self._updates = None

    def select(self, cols="*", count=None, head=False):
        self._op = "select"
        self._cols = cols
        self._count_mode = count
        self._head = head
        return self

    def eq(self, field, value):
        self._filters[field] = value
        return self

    def or_(self, *args, **kwargs):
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
        self._op = "upsert"
        self._payload = payload
        return self

    def delete(self):
        self._op = "delete"
        return self

    def execute(self):
        self.query_log.append((self.table_name, self._op, self._cols))
        rows = self.store.setdefault(self.table_name, [])

        if self._op in ("insert", "upsert"):
            items = self._payload if isinstance(self._payload, list) else [self._payload]
            out = []
            for item in items:
                copy_item = dict(item)
                if not copy_item.get("id"):
                    copy_item["id"] = f"{self.table_name}_{len(rows) + 1}"
                rows.append(copy_item)
                out.append(copy_item)
            return SimpleNamespace(data=out)

        if self._op == "update":
            updated = []
            for row in rows:
                if all(row.get(k) == v for k, v in self._filters.items()) and all(
                    row.get(k) in vals for k, vals in self._in_filters.items()
                ):
                    row.update(self._updates)
                    updated.append(row)
            return SimpleNamespace(data=updated)

        if self._op == "delete":
            kept = []
            deleted = []
            for row in rows:
                if all(row.get(k) == v for k, v in self._filters.items()):
                    deleted.append(row)
                else:
                    kept.append(row)
            self.store[self.table_name] = kept
            return SimpleNamespace(data=deleted)

        matched = []
        for row in rows:
            if not all(row.get(k) == v for k, v in self._filters.items()):
                continue
            if any(row.get(k) not in vals for k, vals in self._in_filters.items()):
                continue
            matched.append(dict(row))

        if self._head:
            return SimpleNamespace(data=[], count=len(matched))
        if self._single:
            return SimpleNamespace(data=matched[0] if matched else None)
        return SimpleNamespace(data=matched, count=len(matched))


class _FakeSupabaseClient:
    def __init__(self, store=None):
        self.store = store if store is not None else {}
        self.query_log = []
        self.rpc_calls = []

    def table(self, name):
        return _QueryRecorder(name, self.store, self.query_log)

    def rpc(self, fn_name, params):
        self.rpc_calls.append((fn_name, params))
        return SimpleNamespace(execute=lambda: SimpleNamespace(data=None))


@pytest.mark.asyncio
async def test_manual_set_start_session_respects_total_cards_limit():
    class ManualSetRepo(FlashcardRepository):
        def __init__(self):
            super().__init__()
            self._supabase = _FakeSupabaseClient(
                {
                    "flashcard_daily_usage": [],
                    "flashcard_sessions": [],
                    "words": [],
                    "senses": [],
                    "user_sense_progress": [],
                }
            )

        async def get_set_by_id(self, set_id):
            cards = [
                {
                    "id": f"c-{i}",
                    "word": f"word{i}",
                    "meaning": f"nghia {i}",
                    "tasks": {
                        "choice": {
                            "enabled": True,
                            "options": [{"text": f"nghia {i}", "is_correct": True}],
                        }
                    },
                }
                for i in range(25)
            ]
            return {
                "id": set_id,
                "title": "Manual 25",
                "description": "",
                "is_public": True,
                "set_type": "manual",
                "settings": {"total_cards": 10, "daily_limit": 5, "reset_time": "07:00"},
                "cards": cards,
            }

    repo = ManualSetRepo()
    service = FlashcardService(repo=repo)
    resp = await service.start_session("11111111-1111-1111-1111-111111111111", user_id="user-1")

    assert len(resp.cards) == 10
    assert resp.usage is not None
    assert resp.usage["used_today"] == 1
    assert resp.usage["remaining"] == 4
    assert resp.usage["remaining_attempts"] == 4


@pytest.mark.asyncio
async def test_get_usage_returns_remaining_attempts_and_require_login_for_guest():
    future_start = (datetime.now(timezone.utc) + timedelta(days=1)).isoformat()

    class UsageRepo(FlashcardRepository):
        def __init__(self, settings):
            super().__init__()
            self._settings = settings
            self._supabase = _FakeSupabaseClient(
                {
                    "flashcard_sets": [
                        {
                            "id": "set-1",
                            "is_public": True,
                            "set_type": "manual",
                            "creator_id": None,
                            "settings": settings,
                        }
                    ],
                    "flashcard_daily_usage": [
                        {
                            "user_id": "user-1",
                            "set_id": "set-1",
                            "date_key": self._get_current_day_window("07:00"),
                            "play_count": 2,
                        }
                    ],
                }
            )

    repo = UsageRepo({"daily_limit": 5, "reset_time": "07:00"})
    service = FlashcardService(repo=repo)

    guest_usage = await service.get_usage("set-1", user_id=None)
    assert guest_usage["require_login"] is True
    assert guest_usage["can_play"] is False
    assert guest_usage["remaining"] == 5
    assert guest_usage["remaining_attempts"] == 5
    assert guest_usage["reset_at"]

    user_usage = await service.get_usage("set-1", user_id="user-1")
    assert user_usage["require_login"] is False
    assert user_usage["can_play"] is True
    assert user_usage["used_today"] == 2
    assert user_usage["remaining"] == 3
    assert user_usage["remaining_attempts"] == 3
    assert user_usage["event_status"] == "active"

    upcoming_repo = UsageRepo({"daily_limit": 5, "reset_time": "07:00", "event_start_at": future_start})
    upcoming_service = FlashcardService(repo=upcoming_repo)
    upcoming_usage = await upcoming_service.get_usage("set-1", user_id=None)
    assert upcoming_usage["event_status"] == "not_started"
    assert upcoming_usage["can_play"] is False
    assert upcoming_usage["require_login"] is False


@pytest.mark.asyncio
async def test_get_all_sets_uses_embedded_card_count_without_n_plus_one():
    fake_db = _FakeSupabaseClient(
        {
            "flashcard_sets": [
                {
                    "id": "s1",
                    "title": "Set 1",
                    "description": "",
                    "is_public": True,
                    "set_type": "manual",
                    "creator_id": None,
                    "invite_code": "ABC123",
                    "settings": {"total_cards": 10},
                    "created_at": "2026-01-01T00:00:00Z",
                    "updated_at": "2026-01-01T00:00:00Z",
                    "flashcard_cards": [{"count": 12}],
                },
                {
                    "id": "s2",
                    "title": "Dynamic Set",
                    "description": "",
                    "is_public": True,
                    "set_type": "user_dynamic",
                    "creator_id": None,
                    "invite_code": "XYZ789",
                    "settings": {"total_cards": 20},
                    "created_at": "2026-01-02T00:00:00Z",
                    "updated_at": "2026-01-02T00:00:00Z",
                    "flashcard_cards": [{"count": 0}],
                },
            ]
        }
    )
    repo = FlashcardRepository()
    repo._supabase = fake_db

    sets = await repo.get_all_sets(user_id=None)
    assert len(sets) == 2
    assert sets[0]["card_count"] == 12
    assert len(sets[0]["cards"]) == 12
    assert sets[0]["is_dynamic"] is False
    assert sets[1]["is_dynamic"] is True
    assert sets[1]["card_count"] == 0
    # Ensure NO per-set flashcard_cards queries were executed
    card_queries = [q for q in fake_db.query_log if q[0] == "flashcard_cards"]
    assert card_queries == []


@pytest.mark.asyncio
async def test_repetition_loops_cache_hits_and_invalidates_on_update():
    fake_db = _FakeSupabaseClient(
        {
            "repetition_loops": [
                {"id": 1, "loop_order": 1, "day_repetition": 1},
                {"id": 2, "loop_order": 2, "day_repetition": 2},
            ]
        }
    )
    repo = FlashcardRepository()
    repo._supabase = fake_db

    loops1 = await repo.get_repetition_loops()
    loops2 = await repo.get_repetition_loops()
    assert len(loops1) == 2
    assert len(loops2) == 2
    assert len([q for q in fake_db.query_log if q[0] == "repetition_loops" and q[1] == "select"]) == 1

    await repo.update_repetition_loops([1, 3, 7])
    assert repo._loops_cache is not None
    assert len([q for q in fake_db.query_log if q[0] == "repetition_loops" and q[1] == "upsert"]) == 1


@pytest.mark.asyncio
async def test_submit_answer_updates_proficiency_and_runs_exposure_in_background():
    fake_db = _FakeSupabaseClient(
        {
            "repetition_loops": [
                {"id": 1, "loop_order": 1, "day_repetition": 1},
                {"id": 2, "loop_order": 2, "day_repetition": 2},
            ],
            "words": [{"id": "w1", "word_text": "adapt"}],
            "senses": [{"id": "s1", "word_id": "w1", "meaning_vi": "thích nghi"}],
            "user_sense_progress": [],
            "user_words": [],
            "user_word_statistics": [],
            "flashcard_sessions": [
                {"session_id": "sess-1", "score": 0, "streak": 2}
            ],
        }
    )
    repo = FlashcardRepository()
    repo._supabase = fake_db
    service = FlashcardService(repo=repo)

    res = await service.submit_answer(
        SubmitAnswerRequest(
            session_id="sess-1",
            set_id="set-1",
            card_id="c1",
            word="adapt",
            sense_id="s1",
            user_answer="thích nghi",
            is_correct=True,
            task_type="choice",
            time_spent=1.5,
            time_limit=15.0,
        ),
        user_id="user-1",
    )

    assert res.is_correct is True
    assert res.points_earned >= 1
    assert res.streak == 3
    assert res.leitner_box == 2
    assert res.word_stats["new_proficiency"] == res.new_proficiency

    await asyncio.sleep(0.05)
    assert len(fake_db.store["user_sense_progress"]) == 1
    stats_words = {s["word"] for s in fake_db.store["user_word_statistics"]}
    assert "adapt" in stats_words
    assert ("increment_sense_match", {"p_word": "adapt"}) in fake_db.rpc_calls
