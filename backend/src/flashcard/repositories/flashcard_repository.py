import asyncio
import time
import uuid
from datetime import datetime, timezone, timedelta
from typing import List, Dict, Any, Optional, Tuple
from loguru import logger

from src.core.datetime import VIETNAM_TZ, parse_reset_time_to_utc
from src.core.supabase import get_pooled_system_client, get_supabase
from src.flashcard.engines.scoring_engine import ScoringEngine


class FlashcardRepository:
    """
    Quản lý lưu trữ Flashcard Sets, Cards, Sessions, Daily Usage và Space Repetition (Leitner SRS).
    Hoạt động 100% trên cơ sở dữ liệu Supabase PostgreSQL (schema.sql).
    """

    _LOOPS_CACHE_TTL = 300.0

    def __init__(self):
        self._supabase = None
        self._loops_cache: Optional[Tuple[List[Dict[str, Any]], float]] = None

    @property
    def supabase(self):
        if self._supabase is None:
            try:
                self._supabase = get_pooled_system_client()
            except Exception:
                self._supabase = get_supabase()
        return self._supabase

    async def _run(self, fn, *args, **kwargs):
        return await asyncio.to_thread(fn, *args, **kwargs)

    # ── SPACE REPETITION CONFIG (REPETITION LOOPS) ───────────────────────────

    async def get_repetition_loops(self) -> List[Dict[str, Any]]:
        """
        Lấy cấu hình các loop / box của thuật toán Space Repetition từ bảng repetition_loops trong Supabase.
        Mỗi row tương ứng 1 Leitner box với khoảng cách ngày ôn tập (day_repetition).
        """
        default_loops = [
            {"id": 1, "loop_order": 1, "day_repetition": 1, "pre_loop_id": None, "next_loop_id": 2},
            {"id": 2, "loop_order": 2, "day_repetition": 2, "pre_loop_id": 1, "next_loop_id": 3},
            {"id": 3, "loop_order": 3, "day_repetition": 5, "pre_loop_id": 1, "next_loop_id": 4},
            {"id": 4, "loop_order": 4, "day_repetition": 8, "pre_loop_id": 1, "next_loop_id": 5},
            {"id": 5, "loop_order": 5, "day_repetition": 14, "pre_loop_id": 1, "next_loop_id": None},
        ]

        if not self.supabase:
            return default_loops

        if self._loops_cache is not None:
            cached_loops, expires_at = self._loops_cache
            if time.monotonic() < expires_at:
                return [dict(item) for item in cached_loops]

        try:
            res = await self._run(
                lambda: self.supabase.table("repetition_loops").select("*").order("loop_order").execute()
            )
            if res and res.data and len(res.data) > 0:
                self._loops_cache = ([dict(item) for item in res.data], time.monotonic() + self._LOOPS_CACHE_TTL)
                return res.data
        except Exception as e:
            logger.warning(f"Could not load repetition_loops from Supabase ({e}). Using default Leitner intervals.")

        return default_loops

    async def update_repetition_loops(self, boxes: List[int]) -> List[Dict[str, Any]]:
        """
        Cập nhật cấu hình khoảng cách ngày ôn tập (day_repetition) của các box trong Supabase.
        Chỉ Admin mới có quyền gọi cập nhật này. Áp dụng cho toàn bộ hệ thống.
        """
        if not boxes:
            return await self.get_repetition_loops()

        self._loops_cache = None

        if self.supabase:
            try:
                # 1. Xóa các loop có loop_order > len(boxes) nếu Admin giảm bớt số lượng box
                existing = await self.get_repetition_loops()
                excess_deletes = [
                    self._run(
                        lambda lid=old_loop.get("id"): self.supabase.table("repetition_loops").delete().eq("id", lid).execute()
                    )
                    for old_loop in existing
                    if old_loop.get("loop_order", 0) > len(boxes)
                ]
                if excess_deletes:
                    await asyncio.gather(*excess_deletes, return_exceptions=True)

                # 2. Upsert từng box theo thứ tự
                now_iso = datetime.now(timezone.utc).isoformat()
                upsert_rows = [
                    {
                        "loop_order": idx + 1,
                        "day_repetition": max(1, int(days)),
                        "updated_at": now_iso,
                    }
                    for idx, days in enumerate(boxes)
                ]
                await self._run(
                    lambda: self.supabase.table("repetition_loops").upsert(
                        upsert_rows, on_conflict="loop_order"
                    ).execute()
                )

                # 3. Làm mới các con trỏ pre_loop_id và next_loop_id
                self._loops_cache = None
                all_loops = await self.get_repetition_loops()
                pointer_updates = []
                for i, loop in enumerate(all_loops):
                    pre_id = all_loops[i - 1]["id"] if i > 0 else None
                    next_id = all_loops[i + 1]["id"] if i < len(all_loops) - 1 else None
                    lid = loop["id"]
                    pointer_updates.append(
                        self._run(
                            lambda _lid=lid, _pre=pre_id, _nxt=next_id: self.supabase.table("repetition_loops").update({
                                "pre_loop_id": _pre,
                                "next_loop_id": _nxt,
                            }).eq("id", _lid).execute()
                        )
                    )
                if pointer_updates:
                    await asyncio.gather(*pointer_updates, return_exceptions=True)

                self._loops_cache = None
                return await self.get_repetition_loops()
            except Exception as e:
                logger.error(f"Error updating repetition_loops in Supabase: {e}")

        return await self.get_repetition_loops()

    # ── FLASHCARD SETS ───────────────────────────────────────────────────────

    @staticmethod
    def _extract_embedded_card_count(row: Dict[str, Any]) -> Optional[int]:
        embedded = row.pop("flashcard_cards", None)
        if isinstance(embedded, list) and embedded and isinstance(embedded[0], dict) and "count" in embedded[0]:
            return int(embedded[0]["count"] or 0)
        if isinstance(embedded, dict) and "count" in embedded:
            return int(embedded["count"] or 0)
        return None

    def _finalize_list_set(self, row: Dict[str, Any], card_count: int) -> Dict[str, Any]:
        s_id = str(row["id"])
        row["id"] = s_id
        row["allowed_user_ids"] = []
        set_type = row.get("set_type", "manual")
        is_dynamic = set_type in ("user_dynamic", "system_dynamic")
        row["is_dynamic"] = is_dynamic
        row["card_count"] = card_count
        row["cards"] = [] if is_dynamic else [{"id": f"{s_id}_{i}"} for i in range(card_count)]
        return row

    async def _fetch_card_counts_parallel(self, set_ids: List[str]) -> Dict[str, int]:
        if not set_ids or not self.supabase:
            return {}

        def _count_one(sid: str) -> Tuple[str, int]:
            try:
                cnt = self.supabase.table("flashcard_cards").select("id", count="exact", head=True).eq("set_id", sid).execute()
                return sid, int(cnt.count or 0)
            except Exception:
                return sid, 0

        pairs = await asyncio.gather(*[self._run(_count_one, sid) for sid in set_ids])
        return dict(pairs)

    async def get_all_sets(self, user_id: Optional[str] = None) -> List[Dict[str, Any]]:
        """Lấy tất cả các bộ flashcard công khai hoặc bộ private mà user có quyền truy cập từ Supabase."""
        sets_map: Dict[str, Dict[str, Any]] = {}

        if not self.supabase:
            return []

        base_cols = "id, title, description, is_public, set_type, creator_id, invite_code, settings, created_at, updated_at"

        def _query_sets(with_count: bool):
            cols = f"{base_cols}, flashcard_cards(count)" if with_count else base_cols
            query = self.supabase.table("flashcard_sets").select(cols)
            if user_id:
                query = query.or_(f"is_public.eq.true,creator_id.eq.{user_id}")
            else:
                query = query.eq("is_public", True)
            return query.order("created_at", desc=True).limit(100).execute()

        def _query_members(with_count: bool):
            cols = f"{base_cols}, flashcard_cards(count)" if with_count else "*"
            return self.supabase.table("flashcard_set_members").select(
                f"set_id, flashcard_sets({cols})"
            ).eq("user_id", user_id).execute()

        try:
            try:
                if user_id:
                    res, mem_res = await asyncio.gather(
                        self._run(_query_sets, True),
                        self._run(_query_members, True),
                    )
                else:
                    res = await self._run(_query_sets, True)
                    mem_res = None
            except Exception:
                if user_id:
                    res, mem_res = await asyncio.gather(
                        self._run(_query_sets, False),
                        self._run(_query_members, False),
                    )
                else:
                    res = await self._run(_query_sets, False)
                    mem_res = None

            pending_count_rows: List[Dict[str, Any]] = []

            if res and res.data:
                for raw in res.data:
                    s = dict(raw)
                    s_id = str(s["id"])
                    embedded_cnt = self._extract_embedded_card_count(s)
                    if embedded_cnt is not None:
                        sets_map[s_id] = self._finalize_list_set(s, embedded_cnt)
                    else:
                        sets_map[s_id] = s
                        pending_count_rows.append(s)

            if user_id and mem_res and mem_res.data:
                for row in mem_res.data:
                    set_obj = row.get("flashcard_sets")
                    if set_obj:
                        s = dict(set_obj)
                        sid = str(s["id"])
                        if sid not in sets_map:
                            embedded_cnt = self._extract_embedded_card_count(s)
                            if embedded_cnt is not None:
                                sets_map[sid] = self._finalize_list_set(s, embedded_cnt)
                            else:
                                sets_map[sid] = s
                                pending_count_rows.append(s)

            if pending_count_rows:
                missing_ids = [
                    str(r["id"]) for r in pending_count_rows
                    if r.get("set_type") not in ("user_dynamic", "system_dynamic")
                ]
                counts_map = await self._fetch_card_counts_parallel(missing_ids)
                for r in pending_count_rows:
                    sid = str(r["id"])
                    sets_map[sid] = self._finalize_list_set(r, counts_map.get(sid, 0))

        except Exception as e:
            logger.warning(f"Supabase get_all_sets notice: {e}")

        return list(sets_map.values())

    async def get_set_settings(self, set_id: str) -> Optional[Dict[str, Any]]:
        """Lấy nhanh thông tin cài đặt (không tải cards) của bộ flashcard để kiểm tra usage."""
        if not self.supabase:
            return None
        try:
            res = await self._run(
                lambda: self.supabase.table("flashcard_sets").select(
                    "id, is_public, set_type, creator_id, settings"
                ).eq("id", set_id).maybe_single().execute()
            )
            if res and res.data:
                doc = dict(res.data)
                doc["id"] = str(doc["id"])
                doc["is_dynamic"] = doc.get("set_type") in ("user_dynamic", "system_dynamic")
                return doc
        except Exception as e:
            logger.debug(f"Supabase get_set_settings notice for {set_id}: {e}")
        return None

    async def get_set_by_id(self, set_id: str) -> Optional[Dict[str, Any]]:
        """Tìm bộ flashcard theo ID từ Supabase (truy vấn song song)."""
        if not self.supabase:
            return None

        try:
            res, cards_res, m_res = await asyncio.gather(
                self._run(lambda: self.supabase.table("flashcard_sets").select("*").eq("id", set_id).maybe_single().execute()),
                self._run(lambda: self.supabase.table("flashcard_cards").select("*").eq("set_id", set_id).order("card_order").limit(5000).execute()),
                self._run(lambda: self.supabase.table("flashcard_set_members").select("user_id").eq("set_id", set_id).execute()),
            )
            if res and res.data:
                doc = dict(res.data)
                doc["id"] = str(doc["id"])
                set_type = doc.get("set_type", "manual")
                doc["is_dynamic"] = set_type in ("user_dynamic", "system_dynamic")
                cards = []
                if cards_res and cards_res.data:
                    for c in cards_res.data:
                        c["id"] = str(c["id"])
                        cards.append(c)
                doc["cards"] = cards
                doc["card_count"] = len(cards)
                doc["allowed_user_ids"] = [str(m["user_id"]) for m in (m_res.data or [])] if m_res else []
                return doc
        except Exception as e:
            logger.debug(f"Supabase get_set_by_id notice for {set_id}: {e}")

        return None

    async def _validate_sense_ids_batch(self, raw_sense_ids: List[str]) -> set[str]:
        """Kiểm tra hàng loạt sense_id hợp lệ trong bảng senses."""
        unique_ids = list(dict.fromkeys(str(s).strip() for s in raw_sense_ids if s and str(s).strip()))
        if not unique_ids or not self.supabase:
            return set()

        async def _check_chunk(chunk: List[str]) -> List[str]:
            try:
                res = await self._run(
                    lambda: self.supabase.table("senses").select("id").in_("id", chunk).execute()
                )
                return [str(r["id"]) for r in (res.data or []) if r.get("id")]
            except Exception:
                return []

        chunks = [unique_ids[i:i + 200] for i in range(0, len(unique_ids), 200)]
        results = await asyncio.gather(*[_check_chunk(ch) for ch in chunks])
        valid: set[str] = set()
        for r in results:
            valid.update(r)
        return valid

    async def _build_card_rows(self, set_id: str, raw_cards: List[Any], now: str) -> List[Dict[str, Any]]:
        """Chuẩn hóa danh sách card dicts để upsert/insert hàng loạt vào flashcard_cards."""
        card_dicts = [c if isinstance(c, dict) else c.model_dump() for c in raw_cards]
        valid_senses = await self._validate_sense_ids_batch(
            [c.get("sense_id") for c in card_dicts if c.get("sense_id")]
        )

        card_rows: List[Dict[str, Any]] = []
        for idx, card_dict in enumerate(card_dicts):
            raw_c_id = card_dict.get("id")
            try:
                uuid.UUID(str(raw_c_id))
                c_id = str(raw_c_id)
            except Exception:
                c_id = str(uuid.uuid4())

            raw_sense = str(card_dict.get("sense_id")).strip() if card_dict.get("sense_id") else None
            valid_sense_id = raw_sense if (raw_sense and raw_sense in valid_senses) else None

            diff = (card_dict.get("difficulty") or "medium").lower()
            if diff not in ("easy", "medium", "hard"):
                diff = "medium"

            card_rows.append({
                "id": c_id,
                "set_id": set_id,
                "word": str(card_dict.get("word") or ""),
                "meaning": str(card_dict.get("meaning") or ""),
                "ipa": card_dict.get("ipa"),
                "audio_url": card_dict.get("audio_url"),
                "question": card_dict.get("question") or "",
                "hint": card_dict.get("hint") or "",
                "context": card_dict.get("context"),
                "definition_en": card_dict.get("definition_en"),
                "definition_vi": card_dict.get("definition_vi"),
                "difficulty": diff,
                "timer": max(1, int(card_dict.get("timer") or 15)),
                "points": max(0, int(card_dict.get("points") or 10)),
                "card_order": idx,
                "tasks": card_dict.get("tasks") or {},
                "sense_id": valid_sense_id,
                "created_at": now,
                "updated_at": now,
            })
        return card_rows

    async def create_set(self, data: Dict[str, Any], creator_id: Optional[str] = None) -> Dict[str, Any]:
        """Tạo mới một bộ flashcard và lưu trữ vào Supabase PostgreSQL."""
        raw_id = data.get("id")
        try:
            if raw_id and str(raw_id).lower() != "new":
                uuid.UUID(str(raw_id))
                set_id = str(raw_id)
            else:
                set_id = str(uuid.uuid4())
        except Exception:
            set_id = str(uuid.uuid4())

        now = datetime.now(timezone.utc).isoformat()

        # Validate creator_id
        raw_creator = creator_id or data.get("creator_id")
        valid_creator_id = None
        if raw_creator:
            try:
                uuid.UUID(str(raw_creator))
                valid_creator_id = str(raw_creator)
            except Exception:
                valid_creator_id = None

        if valid_creator_id and self.supabase:
            try:
                chk = await self._run(
                    lambda: self.supabase.table("profiles").select("id").eq("id", valid_creator_id).maybe_single().execute()
                )
                if not chk or not chk.data:
                    valid_creator_id = None
            except Exception:
                valid_creator_id = None

        set_type = data.get("set_type", "manual")
        doc = {
            "id": set_id,
            "title": data.get("title", "Untitled Flashcard Set"),
            "description": data.get("description", ""),
            "is_public": data.get("is_public", False),
            "set_type": set_type,
            "is_dynamic": set_type in ("user_dynamic", "system_dynamic"),
            "creator_id": valid_creator_id,
            "invite_code": data.get("invite_code") or uuid.uuid4().hex[:6].upper(),
            "allowed_user_ids": data.get("allowed_user_ids", []),
            "settings": data.get("settings") or {},
            "cards": data.get("cards") or [],
            "created_at": now,
            "updated_at": now,
        }

        # Lưu vào Supabase PostgreSQL
        if self.supabase:
            try:
                set_payload = {
                    "id": set_id,
                    "title": doc["title"],
                    "description": doc["description"],
                    "is_public": doc["is_public"],
                    "set_type": doc["set_type"],
                    "creator_id": doc["creator_id"],
                    "invite_code": doc["invite_code"],
                    "settings": doc["settings"],
                    "created_at": now,
                    "updated_at": now,
                }
                await self._run(lambda: self.supabase.table("flashcard_sets").upsert(set_payload).execute())

                raw_cards = doc.get("cards") or []
                tasks = []
                if raw_cards:
                    card_rows = await self._build_card_rows(set_id, raw_cards, now)
                    for b_start in range(0, len(card_rows), 100):
                        chunk = card_rows[b_start:b_start + 100]
                        tasks.append(self._run(lambda ch=chunk: self.supabase.table("flashcard_cards").upsert(ch).execute()))

                if valid_creator_id:
                    tasks.append(
                        self._run(
                            lambda: self.supabase.table("flashcard_set_members").upsert({
                                "set_id": set_id,
                                "user_id": valid_creator_id,
                                "role": "owner",
                                "joined_at": now,
                            }, on_conflict="set_id,user_id").execute()
                        )
                    )
                if tasks:
                    await asyncio.gather(*tasks)
            except Exception as e:
                logger.warning(f"Error persisting flashcard set to Supabase: {e}")

        return doc

    async def update_set(self, set_id: str, data: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        """Cập nhật thông tin bộ flashcard trong Supabase."""
        now = datetime.now(timezone.utc).isoformat()
        updates = {k: v for k, v in data.items() if v is not None and k not in ("id", "_id")}
        updates["updated_at"] = now

        if self.supabase:
            try:
                async def _update_base():
                    base_updates = {k: v for k, v in updates.items() if k in (
                        "title", "description", "is_public", "set_type", "invite_code", "settings", "updated_at"
                    )}
                    if base_updates:
                        await self._run(lambda: self.supabase.table("flashcard_sets").update(base_updates).eq("id", set_id).execute())

                async def _update_cards():
                    if "cards" not in updates:
                        return
                    raw_cards = updates["cards"]
                    await self._run(lambda: self.supabase.table("flashcard_cards").delete().eq("set_id", set_id).execute())
                    if raw_cards:
                        card_rows = await self._build_card_rows(set_id, raw_cards, now)
                        if card_rows:
                            await asyncio.gather(*[
                                self._run(lambda ch=card_rows[b_start:b_start + 100]: self.supabase.table("flashcard_cards").insert(ch).execute())
                                for b_start in range(0, len(card_rows), 100)
                            ])

                async def _update_members():
                    if "allowed_user_ids" in updates and isinstance(updates["allowed_user_ids"], list):
                        member_rows = []
                        for u_id in updates["allowed_user_ids"]:
                            try:
                                uuid.UUID(str(u_id))
                                member_rows.append({
                                    "set_id": set_id,
                                    "user_id": str(u_id),
                                    "role": "member",
                                    "joined_at": now,
                                })
                            except Exception:
                                pass
                        if member_rows:
                            await self._run(
                                lambda: self.supabase.table("flashcard_set_members").upsert(
                                    member_rows, on_conflict="set_id,user_id"
                                ).execute()
                            )

                await asyncio.gather(_update_base(), _update_cards(), _update_members())
            except Exception as e:
                logger.warning(f"Error updating flashcard set in Supabase: {e}")

        return await self.get_set_by_id(set_id)

    async def delete_set(self, set_id: str) -> bool:
        """Xóa bộ flashcard khỏi Supabase."""
        deleted = False
        if self.supabase:
            try:
                await self._run(lambda: self.supabase.table("flashcard_sets").delete().eq("id", set_id).execute())
                deleted = True
            except Exception as e:
                logger.warning(f"Error deleting flashcard set in Supabase: {e}")

        return deleted

    async def find_by_invite_code(self, code: str) -> Optional[Dict[str, Any]]:
        """Tìm bộ flashcard private theo mã mời từ Supabase."""
        clean_code = (code or "").strip().upper()
        if not clean_code or not self.supabase:
            return None

        try:
            res = await self._run(
                lambda: self.supabase.table("flashcard_sets").select("id").eq("invite_code", clean_code).maybe_single().execute()
            )
            if res and res.data:
                return await self.get_set_by_id(str(res.data["id"]))
        except Exception as e:
            logger.debug(f"Supabase find_by_invite_code notice: {e}")

        return None

    async def add_allowed_user(self, set_id: str, user_id: str) -> bool:
        """Thêm user vào danh sách được phép tham gia bộ private trong Supabase."""
        now = datetime.now(timezone.utc).isoformat()
        if self.supabase:
            try:
                await self._run(
                    lambda: self.supabase.table("flashcard_set_members").upsert({
                        "set_id": set_id,
                        "user_id": user_id,
                        "role": "member",
                        "joined_at": now,
                    }, on_conflict="set_id,user_id").execute()
                )
                return True
            except Exception as e:
                logger.warning(f"Error adding allowed user to Supabase: {e}")

        return False

    # ── DAILY USAGE & LIMITS ────────────────────────────────────────────────

    def _get_day_window_info(self, reset_time_str: str = "07:00") -> Tuple[str, str]:
        """
        Xác định khung ngày làm việc (date_key) theo giờ Việt Nam (UTC+7)
        và mốc reset kế tiếp (reset_at UTC ISO) dựa trên reset_time.
        """
        threshold_utc, reset_at_utc = parse_reset_time_to_utc(reset_time_str or "07:00")
        active_date = threshold_utc.astimezone(VIETNAM_TZ).strftime("%Y-%m-%d")
        return active_date, reset_at_utc.isoformat()

    def _get_current_day_window(self, reset_time_str: str = "07:00") -> str:
        """
        Xác định khung ngày làm việc dựa trên mốc reset_time (mặc định 07:00 giờ VN).
        Nếu hiện tại < reset_time thì tính thuộc về ngày hôm trước.
        """
        active_date, _ = self._get_day_window_info(reset_time_str)
        return active_date

    @staticmethod
    def evaluate_event_status(
        event_start_at: Optional[str] = None,
        event_end_at: Optional[str] = None,
    ) -> str:
        """Kiểm tra trạng thái mở/đóng của bộ thẻ theo UTC."""
        now = datetime.now(timezone.utc)
        if event_start_at:
            try:
                dt_start = datetime.fromisoformat(str(event_start_at).replace("Z", "+00:00"))
                if dt_start.tzinfo is None:
                    dt_start = dt_start.replace(tzinfo=timezone.utc)
                if now < dt_start:
                    return "not_started"
            except Exception:
                if now.isoformat() < str(event_start_at):
                    return "not_started"
        if event_end_at:
            try:
                dt_end = datetime.fromisoformat(str(event_end_at).replace("Z", "+00:00"))
                if dt_end.tzinfo is None:
                    dt_end = dt_end.replace(tzinfo=timezone.utc)
                if now > dt_end:
                    return "ended"
            except Exception:
                if now.isoformat() > str(event_end_at):
                    return "ended"
        return "active"

    async def get_user_usage(
        self,
        user_id: str,
        set_id: str,
        daily_limit: int,
        reset_time_str: str = "07:00",
        event_start_at: Optional[str] = None,
        event_end_at: Optional[str] = None
    ) -> Dict[str, Any]:
        """
        Kiểm tra số lượt đã chơi trong ngày từ Supabase và tính toán xem user có được phép chơi tiếp không.
        Kiểm tra thời gian mở/đóng bộ thẻ (event_start_at, event_end_at).
        """
        event_status = self.evaluate_event_status(event_start_at, event_end_at)
        active_day, reset_at_iso = self._get_day_window_info(reset_time_str)
        used_today = 0

        if self.supabase:
            try:
                u_res = await self._run(
                    lambda: self.supabase.table("flashcard_daily_usage").select(
                        "play_count"
                    ).eq("user_id", user_id).eq("set_id", set_id).eq("date_key", active_day).maybe_single().execute()
                )
                if u_res and u_res.data:
                    used_today = int(u_res.data.get("play_count", 0) or 0)
            except Exception as e:
                logger.debug(f"Supabase get_user_usage notice: {e}")

        is_unlimited = (daily_limit <= 0)
        remaining = 999999 if is_unlimited else max(0, daily_limit - used_today)
        can_play = (event_status == "active") and (is_unlimited or remaining > 0)

        return {
            "can_play": can_play,
            "require_login": False,
            "daily_limit": daily_limit,
            "used_today": used_today,
            "remaining": remaining,
            "remaining_attempts": remaining,
            "event_status": event_status,
            "event_start_at": event_start_at,
            "event_end_at": event_end_at,
            "active_day": active_day,
            "reset_time": reset_time_str,
            "reset_at": reset_at_iso,
        }

    async def increment_usage(self, user_id: str, set_id: str, reset_time_str: str = "07:00") -> None:
        """Tăng số lượt chơi trong ngày của user lên 1 trong Supabase."""
        active_day = self._get_current_day_window(reset_time_str)
        now_iso = datetime.now(timezone.utc).isoformat()

        if self.supabase:
            try:
                cur = await self._run(
                    lambda: self.supabase.table("flashcard_daily_usage").select(
                        "id, play_count"
                    ).eq("user_id", user_id).eq("set_id", set_id).eq("date_key", active_day).maybe_single().execute()
                )
                if cur and cur.data:
                    row_id = cur.data["id"]
                    next_cnt = int(cur.data.get("play_count", 0) or 0) + 1
                    await self._run(
                        lambda: self.supabase.table("flashcard_daily_usage").update({
                            "play_count": next_cnt,
                            "last_played_at": now_iso,
                            "updated_at": now_iso,
                        }).eq("id", row_id).execute()
                    )
                else:
                    await self._run(
                        lambda: self.supabase.table("flashcard_daily_usage").insert({
                            "user_id": user_id,
                            "set_id": set_id,
                            "date_key": active_day,
                            "play_count": 1,
                            "last_played_at": now_iso,
                            "created_at": now_iso,
                            "updated_at": now_iso,
                        }).execute()
                    )
            except Exception as e:
                logger.debug(f"Supabase increment_usage notice: {e}")

    # ── SESSIONS ─────────────────────────────────────────────────────────────

    async def create_session(self, session_data: Dict[str, Any]) -> None:
        """Lưu phiên học vào bảng flashcard_sessions trong Supabase."""
        now_iso = datetime.now(timezone.utc).isoformat()
        if self.supabase:
            try:
                set_id = session_data.get("set_id")
                try:
                    uuid.UUID(str(set_id))
                except Exception:
                    set_id = None

                if set_id:
                    await self._run(
                        lambda: self.supabase.table("flashcard_sessions").insert({
                            "session_id": session_data.get("session_id"),
                            "set_id": set_id,
                            "user_id": session_data.get("user_id"),
                            "is_guest": session_data.get("is_guest", False),
                            "score": session_data.get("score", 0),
                            "streak": session_data.get("streak", 0),
                            "total_cards": session_data.get("cards_count", 0),
                            "started_at": session_data.get("started_at") or now_iso,
                        }).execute()
                    )
            except Exception as e:
                logger.debug(f"Supabase create_session notice: {e}")

    async def get_session(self, session_id: str) -> Optional[Dict[str, Any]]:
        """Lấy thông tin phiên học từ Supabase."""
        if self.supabase:
            try:
                res = await self._run(
                    lambda: self.supabase.table("flashcard_sessions").select("*").eq("session_id", session_id).maybe_single().execute()
                )
                if res and res.data:
                    return dict(res.data)
            except Exception as e:
                logger.debug(f"Supabase get_session notice: {e}")

        return None

    async def update_session(self, session_id: str, updates: Dict[str, Any]) -> None:
        """Cập nhật tiến độ của phiên học vào Supabase."""
        if self.supabase:
            try:
                allowed_cols = {
                    k: v for k, v in updates.items()
                    if k in ("score", "streak", "cards_reviewed", "correct_count", "accuracy_rate", "is_completed", "completed_at", "results")
                }
                if allowed_cols:
                    await self._run(
                        lambda: self.supabase.table("flashcard_sessions").update(allowed_cols).eq("session_id", session_id).execute()
                    )
            except Exception as e:
                logger.debug(f"Supabase update_session notice: {e}")

    async def delete_session(self, session_id: str) -> None:
        """Đánh dấu hoàn thành phiên học trong Supabase."""
        if self.supabase and session_id:
            try:
                await self._run(
                    lambda: self.supabase.table("flashcard_sessions").update({
                        "is_completed": True,
                        "completed_at": datetime.now(timezone.utc).isoformat()
                    }).eq("session_id", session_id).execute()
                )
            except Exception as e:
                logger.debug(f"Supabase delete_session notice: {e}")

    async def cleanup_old_sessions(self) -> Dict[str, Any]:
        """Dọn dẹp các session flashcard cũ (hơn 7 ngày) trong Supabase."""
        deleted_count = 0
        cutoff = (datetime.now(timezone.utc) - timedelta(days=7)).isoformat()

        if self.supabase:
            try:
                res = await self._run(
                    lambda: self.supabase.table("flashcard_sessions").delete().lt("started_at", cutoff).execute()
                )
                if res and res.data:
                    deleted_count += len(res.data)
            except Exception as e:
                logger.debug(f"Supabase cleanup_old_sessions error: {e}")

        return {"checked": True, "deleted": deleted_count}

    # ── PROFICIENCY & LEITNER SRS ────────────────────────────────────────────

    async def _resolve_sense_id(self, clean_word: str, sense_id: Optional[str] = None) -> Optional[str]:
        if sense_id:
            return sense_id
        if not self.supabase or not clean_word:
            return None
        w_rec = await self._run(
            lambda: self.supabase.table("words").select("id").eq("word_text", clean_word).maybe_single().execute()
        )
        if w_rec and w_rec.data:
            w_id = w_rec.data["id"]
            s_rec = await self._run(
                lambda: self.supabase.table("senses").select("id").eq("word_id", w_id).limit(1).execute()
            )
            if s_rec and s_rec.data:
                return s_rec.data[0]["id"]
        return None

    async def get_user_word_proficiency(self, user_id: str, word: str, sense_id: Optional[str] = None) -> Dict[str, Any]:
        """Lấy điểm thông thạo và tiến trình Leitner của từ đối với user từ Supabase."""
        clean_word = word.strip().lower()

        if self.supabase:
            try:
                target_sense_id = await self._resolve_sense_id(clean_word, sense_id=sense_id)
                if target_sense_id:
                    p_rec = await self._run(
                        lambda: self.supabase.table("user_sense_progress").select(
                            "mastery_score, current_repetition_id, wrong_count, translated_count"
                        ).eq("user_id", user_id).eq("sense_id", target_sense_id).maybe_single().execute()
                    )
                    if p_rec and p_rec.data:
                        return {
                            "proficiency": p_rec.data.get("mastery_score", 0.0),
                            "leitner_box": p_rec.data.get("current_repetition_id") or 1,
                            "attempts": p_rec.data.get("translated_count", 0) + p_rec.data.get("wrong_count", 0),
                            "correct_count": p_rec.data.get("translated_count", 0),
                            "wrong_count": p_rec.data.get("wrong_count", 0),
                        }
            except Exception as e:
                logger.debug(f"Supabase get_user_word_proficiency notice: {e}")

        return {"proficiency": 0.0, "leitner_box": 1, "attempts": 0, "correct_count": 0, "wrong_count": 0}

    async def get_batch_user_word_proficiency(self, user_id: str, words: List[str]) -> Dict[str, Dict[str, Any]]:
        """
        Truy vấn hàng loạt điểm thông thạo và Leitner box của danh sách từ để tối ưu tốc độ tải.
        Chunked + song song hóa để tránh giới hạn URL và giảm độ trễ.
        """
        result: Dict[str, Dict[str, Any]] = {}
        if not words or not self.supabase or not user_id:
            return result

        clean_words = list(dict.fromkeys(w.strip().lower() for w in words if w and w.strip()))
        if not clean_words:
            return result

        default_entry = {"proficiency": 0.0, "leitner_box": 1, "attempts": 0, "correct_count": 0}

        try:
            # 1. Batch fetch word IDs concurrently in chunks of 150
            w_chunks = [clean_words[i:i + 150] for i in range(0, len(clean_words), 150)]
            w_results = await asyncio.gather(*[
                self._run(lambda ch=ch: self.supabase.table("words").select("id, word_text").in_("word_text", ch).execute())
                for ch in w_chunks
            ])
            word_id_to_text: Dict[str, str] = {}
            for w_res in w_results:
                if w_res and w_res.data:
                    for row in w_res.data:
                        wid = str(row["id"])
                        wtxt = str(row["word_text"]).strip().lower()
                        word_id_to_text[wid] = wtxt

            word_ids = list(word_id_to_text.keys())
            if not word_ids:
                return {w: dict(default_entry) for w in clean_words}

            # 2. Batch fetch senses concurrently in chunks of 150
            wid_chunks = [word_ids[i:i + 150] for i in range(0, len(word_ids), 150)]
            s_results = await asyncio.gather(*[
                self._run(lambda ch=ch: self.supabase.table("senses").select("id, word_id").in_("word_id", ch).execute())
                for ch in wid_chunks
            ])
            sense_id_to_word: Dict[str, str] = {}
            seen_words: set[str] = set()
            sense_ids: List[str] = []
            for s_res in s_results:
                if s_res and s_res.data:
                    for row in s_res.data:
                        sid = str(row["id"])
                        wid = str(row.get("word_id"))
                        wtxt = word_id_to_text.get(wid)
                        if wtxt and wtxt not in seen_words:
                            seen_words.add(wtxt)
                            sense_id_to_word[sid] = wtxt
                            sense_ids.append(sid)

            # 3. Batch fetch progress concurrently in chunks of 150
            if sense_ids:
                sid_chunks = [sense_ids[i:i + 150] for i in range(0, len(sense_ids), 150)]
                p_results = await asyncio.gather(*[
                    self._run(
                        lambda ch=ch: self.supabase.table("user_sense_progress").select(
                            "sense_id, mastery_score, current_repetition_id, wrong_count, translated_count"
                        ).eq("user_id", user_id).in_("sense_id", ch).execute()
                    )
                    for ch in sid_chunks
                ])

                for p_res in p_results:
                    if p_res and p_res.data:
                        for p in p_res.data:
                            sid = str(p.get("sense_id"))
                            wtxt = sense_id_to_word.get(sid)
                            if wtxt:
                                result[wtxt] = {
                                    "proficiency": p.get("mastery_score", 0.0),
                                    "leitner_box": p.get("current_repetition_id") or 1,
                                    "attempts": p.get("translated_count", 0) + p.get("wrong_count", 0),
                                    "correct_count": p.get("translated_count", 0),
                                }
        except Exception as e:
            logger.debug(f"get_batch_user_word_proficiency notice: {e}")

        # Điền giá trị mặc định cho các từ chưa có tiến trình
        for w in clean_words:
            if w not in result:
                result[w] = dict(default_entry)

        return result

    async def get_user_leitner_box_stats(self, user_id: str) -> Dict[str, Any]:
        """
        Thống kê các Leitner box, số lượng từ trong mỗi box, và các hàng đợi chuyển giao giữa các box.
        """
        if self.supabase and user_id:
            loops, res = await asyncio.gather(
                self.get_repetition_loops(),
                self._run(
                    lambda: self.supabase.table("user_sense_progress").select(
                        "id, sense_id, current_repetition_id, last_review, next_review"
                    ).eq("user_id", user_id).execute()
                ),
                return_exceptions=True,
            )
            if isinstance(loops, Exception):
                loops = await self.get_repetition_loops()
            if isinstance(res, Exception):
                logger.debug(f"get_user_leitner_box_stats notice: {res}")
                res = None
        else:
            loops = await self.get_repetition_loops()
            res = None

        configured_boxes = {l.get("loop_order", idx + 1): l.get("day_repetition", 1) for idx, l in enumerate(loops)}
        loop_id_to_order = {l.get("id"): l.get("loop_order", idx + 1) for idx, l in enumerate(loops) if l.get("id")}
        if not configured_boxes:
            configured_boxes = {1: 1, 2: 2, 3: 5, 4: 8, 5: 14}

        sorted_box_nums = sorted(configured_boxes.keys())
        now = datetime.now(timezone.utc)

        box_stats: Dict[int, Dict[str, Any]] = {
            b: {
                "box": b,
                "day_repetition": configured_boxes[b],
                "total_count": 0,
                "ready_count": 0,
                "in_queue_count": 0,
            }
            for b in sorted_box_nums
        }

        queues = []
        queue_map = {}
        for i in range(len(sorted_box_nums) - 1):
            from_b = sorted_box_nums[i]
            to_b = sorted_box_nums[i + 1]
            q_obj = {
                "id": f"q_{from_b}_{to_b}",
                "from_box": from_b,
                "to_box": to_b,
                "interval_days": configured_boxes.get(to_b, 1),
                "count": 0,
            }
            queues.append(q_obj)
            queue_map[to_b] = q_obj

        box1_cooldown_queue = {
            "id": "q_cooldown_1",
            "from_box": 0,
            "to_box": 1,
            "interval_days": configured_boxes.get(1, 1),
            "count": 0,
        }

        total_words = 0

        if res and getattr(res, "data", None):
            for row in res.data:
                raw_rep_id = row.get("current_repetition_id") or 1
                box_num = loop_id_to_order.get(raw_rep_id, raw_rep_id)
                if box_num not in box_stats:
                    box_num = sorted_box_nums[-1] if sorted_box_nums else 1

                total_words += 1
                box_stats[box_num]["total_count"] += 1

                next_review_str = row.get("next_review")
                is_due = True

                if next_review_str:
                    try:
                        clean_dt_str = str(next_review_str).replace("Z", "+00:00")
                        nr_dt = datetime.fromisoformat(clean_dt_str)
                        if nr_dt.tzinfo is None:
                            nr_dt = nr_dt.replace(tzinfo=timezone.utc)
                        if (nr_dt - now).total_seconds() > 0:
                            is_due = False
                    except Exception:
                        is_due = True

                if is_due:
                    box_stats[box_num]["ready_count"] += 1
                else:
                    box_stats[box_num]["in_queue_count"] += 1
                    if box_num in queue_map:
                        queue_map[box_num]["count"] += 1
                    elif box_num == 1:
                        box1_cooldown_queue["count"] += 1

        final_queues = []
        if box1_cooldown_queue["count"] > 0:
            final_queues.append(box1_cooldown_queue)
        final_queues.extend(queues)

        box_counts = {str(b): box_stats[b]["total_count"] for b in sorted_box_nums}
        box_ready_counts = {str(b): box_stats[b]["ready_count"] for b in sorted_box_nums}

        box_details = [
            {
                "box": b,
                "day_repetition": box_stats[b]["day_repetition"],
                "count": box_stats[b]["total_count"],
                "ready_count": box_stats[b]["ready_count"],
                "in_queue_count": box_stats[b]["in_queue_count"],
            }
            for b in sorted_box_nums
        ]

        return {
            "total_words": total_words,
            "boxes": box_counts,
            "ready_boxes": box_ready_counts,
            "box_details": box_details,
            "queues": final_queues
        }

    async def get_system_leitner_stats(self) -> Dict[str, Any]:
        """
        Thống kê Spaced Repetition toàn hệ thống dành cho Admin (song song hóa truy vấn).
        """
        if self.supabase:
            loops, res = await asyncio.gather(
                self.get_repetition_loops(),
                self._run(
                    lambda: self.supabase.table("user_sense_progress").select(
                        "id, sense_id, mastery_score, current_repetition_id, last_review, next_review"
                    ).limit(500).execute()
                ),
                return_exceptions=True,
            )
            if isinstance(loops, Exception):
                loops = await self.get_repetition_loops()
            if isinstance(res, Exception):
                logger.debug(f"get_system_leitner_stats notice: {res}")
                res = None
        else:
            loops = await self.get_repetition_loops()
            res = None

        configured_boxes = {l.get("loop_order", idx + 1): l.get("day_repetition", 1) for idx, l in enumerate(loops)}
        loop_id_to_order = {l.get("id"): l.get("loop_order", idx + 1) for idx, l in enumerate(loops) if l.get("id")}
        if not configured_boxes:
            configured_boxes = {1: 1, 2: 2, 3: 5, 4: 8, 5: 14}

        sorted_box_nums = sorted(configured_boxes.keys())
        now = datetime.now(timezone.utc)

        box_stats = {
            b: {
                "box": b,
                "day_repetition": configured_boxes[b],
                "total_count": 0,
                "ready_count": 0,
                "in_queue_count": 0
            }
            for b in sorted_box_nums
        }

        queues = []
        queue_map = {}
        for i in range(len(sorted_box_nums) - 1):
            from_b = sorted_box_nums[i]
            to_b = sorted_box_nums[i + 1]
            q_obj = {
                "id": f"q_{from_b}_{to_b}",
                "from_box": from_b,
                "to_box": to_b,
                "interval_days": configured_boxes.get(to_b, 1),
                "count": 0,
                "words": []
            }
            queues.append(q_obj)
            queue_map[to_b] = q_obj

        total_system_words = 0
        recent_transitions = []

        if res and getattr(res, "data", None):
            try:
                progress_items = res.data
                sense_ids = [p["sense_id"] for p in progress_items if p.get("sense_id")]

                senses_map = {}
                word_ids = []
                if sense_ids:
                    s_chunks = [sense_ids[i:i + 100] for i in range(0, min(len(sense_ids), 300), 100)]
                    s_results = await asyncio.gather(*[
                        self._run(lambda ch=ch: self.supabase.table("senses").select("id, word_id, meaning_vi").in_("id", ch).execute())
                        for ch in s_chunks
                    ], return_exceptions=True)
                    for s_res in s_results:
                        if not isinstance(s_res, Exception) and s_res and s_res.data:
                            for s in s_res.data:
                                senses_map[s["id"]] = s
                                if s.get("word_id"):
                                    word_ids.append(s["word_id"])

                words_map = {}
                if word_ids:
                    unique_wids = list(set(word_ids))
                    w_chunks = [unique_wids[i:i + 100] for i in range(0, min(len(unique_wids), 300), 100)]
                    w_results = await asyncio.gather(*[
                        self._run(lambda ch=ch: self.supabase.table("words").select("id, word_text").in_("id", ch).execute())
                        for ch in w_chunks
                    ], return_exceptions=True)
                    for w_res in w_results:
                        if not isinstance(w_res, Exception) and w_res and w_res.data:
                            for w in w_res.data:
                                words_map[w["id"]] = w.get("word_text")

                for row in progress_items:
                    raw_rep_id = row.get("current_repetition_id") or 1
                    box_num = loop_id_to_order.get(raw_rep_id, raw_rep_id)
                    if box_num not in box_stats:
                        box_num = sorted_box_nums[-1] if sorted_box_nums else 1

                    total_system_words += 1
                    box_stats[box_num]["total_count"] += 1

                    next_review_str = row.get("next_review")
                    is_due = True
                    seconds_left = 0.0

                    if next_review_str:
                        try:
                            clean_dt_str = str(next_review_str).replace("Z", "+00:00")
                            nr_dt = datetime.fromisoformat(clean_dt_str)
                            if nr_dt.tzinfo is None:
                                nr_dt = nr_dt.replace(tzinfo=timezone.utc)
                            seconds_left = (nr_dt - now).total_seconds()
                            if seconds_left > 0:
                                is_due = False
                        except Exception:
                            is_due = True

                    sense_id = row.get("sense_id")
                    sense_info = senses_map.get(sense_id, {})
                    word_text = words_map.get(sense_info.get("word_id"), "") or "Vocabulary"
                    meaning_vi = sense_info.get("meaning_vi") or ""

                    if is_due:
                        box_stats[box_num]["ready_count"] += 1
                    else:
                        box_stats[box_num]["in_queue_count"] += 1
                        item_data = {
                            "word": word_text,
                            "meaning": meaning_vi,
                            "from_box": box_num - 1 if box_num > 1 else 1,
                            "to_box": box_num,
                            "next_review": next_review_str,
                            "seconds_left": max(0, int(seconds_left)),
                        }
                        if box_num in queue_map:
                            queue_map[box_num]["count"] += 1
                            if len(queue_map[box_num]["words"]) < 20:
                                queue_map[box_num]["words"].append(item_data)
                        if len(recent_transitions) < 25:
                            recent_transitions.append(item_data)

            except Exception as e:
                logger.debug(f"get_system_leitner_stats notice: {e}")

        return {
            "total_system_words": total_system_words,
            "boxes": box_stats,
            "queues": queues,
            "recent_transitions": recent_transitions
        }

    async def update_user_word_proficiency(
        self,
        user_id: str,
        word: str,
        delta: float,
        is_correct: bool,
        max_boxes: int = 5,
        sense_id: Optional[str] = None
    ) -> Dict[str, Any]:
        """
        Cập nhật độ thông thạo của từ và chuyển đổi Leitner box vào Supabase trong 1 lượt đọc/ghi duy nhất.
        """
        clean_word = word.strip().lower()
        now = datetime.now(timezone.utc)
        now_iso = now.isoformat()

        loops, actual_sense_id = await asyncio.gather(
            self.get_repetition_loops(),
            self._resolve_sense_id(clean_word, sense_id=sense_id),
        )

        max_boxes = max(len(loops), max_boxes)
        loop_id_to_order = {l.get("id"): l.get("loop_order", idx + 1) for idx, l in enumerate(loops) if l.get("id")}

        current_proficiency = 0.0
        current_box = 1
        current_attempts = 0
        current_correct = 0
        current_wrong = 0

        if self.supabase and actual_sense_id:
            try:
                prog_rec = await self._run(
                    lambda: self.supabase.table("user_sense_progress").select(
                        "id, mastery_score, current_repetition_id, wrong_count, translated_count"
                    ).eq("user_id", user_id).eq("sense_id", actual_sense_id).maybe_single().execute()
                )
                if prog_rec and prog_rec.data:
                    p = prog_rec.data
                    current_proficiency = float(p.get("mastery_score") or 0.0)
                    raw_rep = p.get("current_repetition_id") or 1
                    current_box = loop_id_to_order.get(raw_rep, raw_rep)
                    current_wrong = int(p.get("wrong_count") or 0)
                    current_correct = int(p.get("translated_count") or 0)
                    current_attempts = current_correct + current_wrong
            except Exception as e:
                logger.debug(f"Supabase read user_sense_progress notice: {e}")

        new_proficiency = round(current_proficiency + delta, 1)
        new_attempts = current_attempts + 1
        new_correct = current_correct + (1 if is_correct else 0)

        new_box = min(max_boxes, current_box + 1) if is_correct else 1

        target_loop = next((l for l in loops if l.get("loop_order") == new_box), None)
        day_interval = target_loop.get("day_repetition", 1) if target_loop else 1
        target_loop_id = target_loop.get("id") if target_loop else new_box
        next_review_time = (now + timedelta(days=day_interval)).isoformat()

        if self.supabase and actual_sense_id:
            try:
                prog_payload = {
                    "user_id": user_id,
                    "sense_id": actual_sense_id,
                    "mastery_score": max(0.0, new_proficiency),
                    "current_repetition_id": target_loop_id,
                    "last_review": now_iso,
                    "next_review": next_review_time,
                    "updated_at": now_iso,
                }
                if not is_correct:
                    prog_payload["wrong_count"] = current_wrong + 1

                await self._run(
                    lambda: self.supabase.table("user_sense_progress").upsert(
                        prog_payload, on_conflict="user_id,sense_id"
                    ).execute()
                )
            except Exception as e:
                logger.debug(f"Supabase update_user_sense_progress notice: {e}")

        return {
            "proficiency": new_proficiency,
            "leitner_box": new_box,
            "repetition_loop_id": target_loop_id,
            "next_review": next_review_time,
            "attempts": new_attempts,
            "correct_count": new_correct
        }

    # ── ENGLISH WORDS REGISTRATION & MATCH COUNT (MỤC 4 SPECIFICATION) ─────────

    async def save_word_meanings_from_flashcard(
        self,
        items: List[Dict[str, Any]],
        user_id: Optional[str] = None,
        ensure_user_exposure: bool = False,
    ) -> None:
        """
        Đảm bảo các từ thu thập được khi học/làm flashcard đều được lưu kèm nghĩa tiếng Việt,
        IPA, định nghĩa và ví dụ vào `words`, `senses` và `user_sense_notes` (nếu user chưa có ghi chú).
        """
        if not items or self.supabase is None:
            return

        deduped: Dict[str, Dict[str, Any]] = {}
        for raw in items:
            clean_w = str(raw.get("word") or "").strip().lower()
            meaning_vi = str(raw.get("meaning") or raw.get("definition_vi") or "").strip()
            if not clean_w or not meaning_vi or clean_w.isnumeric():
                continue

            entry = {
                "word": clean_w,
                "meaning_vi": meaning_vi[:255],
                "ipa": str(raw.get("ipa") or "").strip() or None,
                "definition_en": str(raw.get("definition_en") or "").strip() or None,
                "definition_vi": str(raw.get("definition_vi") or "").strip() or None,
                "example_en": str(raw.get("example_en") or raw.get("context") or "").strip() or None,
                "sense_id": str(raw.get("sense_id") or "").strip() or None,
            }
            existing = deduped.get(clean_w)
            if not existing or (entry["ipa"] and not existing.get("ipa")) or (
                entry["definition_en"] and not existing.get("definition_en")
            ):
                deduped[clean_w] = entry

        if not deduped:
            return

        clean_words = list(deduped.keys())
        now_iso = datetime.now(timezone.utc).isoformat()

        try:
            # 1. Batch lookup words & insert/update has_meaning
            word_map: Dict[str, Dict[str, Any]] = {}
            for i in range(0, len(clean_words), 150):
                chunk = clean_words[i:i + 150]
                w_res = await self._run(
                    lambda ch=chunk: self.supabase.table("words")
                    .select("id, word_text, has_meaning, validation_status, is_validated")
                    .in_("word_text", ch)
                    .execute()
                )
                if w_res and w_res.data:
                    for row in w_res.data:
                        wt = str(row.get("word_text") or "").strip().lower()
                        if wt:
                            word_map[wt] = row

            missing_words = [w for w in clean_words if w not in word_map]
            if missing_words:
                for i in range(0, len(missing_words), 150):
                    chunk = missing_words[i:i + 150]
                    new_rows = [
                        {
                            "word_text": w,
                            "has_meaning": True,
                            "is_validated": False,
                            "validation_status": "unverified",
                            "created_at": now_iso,
                            "updated_at": now_iso,
                        }
                        for w in chunk
                    ]
                    try:
                        ins_res = await self._run(
                            lambda rows=new_rows: self.supabase.table("words")
                            .upsert(rows, on_conflict="word_text")
                            .execute()
                        )
                        if ins_res and ins_res.data:
                            for row in ins_res.data:
                                wt = str(row.get("word_text") or "").strip().lower()
                                if wt:
                                    word_map[wt] = row
                    except Exception as e:
                        logger.debug(f"save_word_meanings upsert words notice: {e}")

                # Fallback query in case upsert didn't return all inserted rows
                unresolved = [w for w in missing_words if w not in word_map]
                if unresolved:
                    for i in range(0, len(unresolved), 150):
                        chunk = unresolved[i:i + 150]
                        w_res2 = await self._run(
                            lambda ch=chunk: self.supabase.table("words")
                            .select("id, word_text, has_meaning, validation_status, is_validated")
                            .in_("word_text", ch)
                            .execute()
                        )
                        if w_res2 and w_res2.data:
                            for row in w_res2.data:
                                wt = str(row.get("word_text") or "").strip().lower()
                                if wt:
                                    word_map[wt] = row

            # Ensure existing non-invalid words with meaning are marked has_meaning=True
            words_to_mark_meaning: List[Any] = []
            words_to_clear_no_meaning: List[Any] = []
            for wt, row in word_map.items():
                wid = row.get("id")
                val_status = row.get("validation_status")
                if not wid or val_status == "invalid":
                    continue
                if val_status == "no_meaning":
                    words_to_clear_no_meaning.append(wid)
                elif row.get("has_meaning") is not True:
                    words_to_mark_meaning.append(wid)

            update_word_tasks = []
            if words_to_clear_no_meaning:
                update_word_tasks.append(
                    self._run(
                        lambda ids=words_to_clear_no_meaning: self.supabase.table("words")
                        .update({
                            "has_meaning": True,
                            "validation_status": "unverified",
                            "updated_at": now_iso,
                        })
                        .in_("id", ids)
                        .execute()
                    )
                )
            if words_to_mark_meaning:
                update_word_tasks.append(
                    self._run(
                        lambda ids=words_to_mark_meaning: self.supabase.table("words")
                        .update({"has_meaning": True, "updated_at": now_iso})
                        .in_("id", ids)
                        .execute()
                    )
                )
            if update_word_tasks:
                await asyncio.gather(*update_word_tasks, return_exceptions=True)

            # 2. Batch lookup senses for all word_ids
            word_ids = [row["id"] for row in word_map.values() if row.get("id")]
            if not word_ids:
                return

            senses_by_wid: Dict[Any, List[Dict[str, Any]]] = {}
            for i in range(0, len(word_ids), 150):
                chunk = word_ids[i:i + 150]
                s_res = await self._run(
                    lambda ch=chunk: self.supabase.table("senses")
                    .select("id, word_id, meaning_vi, ipa, definition_en, definition_vi, example_en")
                    .in_("word_id", ch)
                    .execute()
                )
                if s_res and s_res.data:
                    for s in s_res.data:
                        senses_by_wid.setdefault(s.get("word_id"), []).append(s)

            sense_writes = []
            new_sense_rows: List[Dict[str, Any]] = []
            target_sense_by_word: Dict[str, Tuple[Any, Dict[str, Any]]] = {}

            for clean_w, entry in deduped.items():
                w_row = word_map.get(clean_w)
                if not w_row or not w_row.get("id"):
                    continue
                wid = w_row["id"]
                existing_senses = senses_by_wid.get(wid, [])

                matched_sense = None
                if entry["sense_id"]:
                    matched_sense = next(
                        (s for s in existing_senses if str(s.get("id")) == entry["sense_id"]),
                        None,
                    )
                if not matched_sense:
                    m_low = entry["meaning_vi"].lower()
                    matched_sense = next(
                        (s for s in existing_senses if str(s.get("meaning_vi") or "").strip().lower() == m_low),
                        None,
                    )
                if not matched_sense:
                    # Prefer filling an existing empty-meaning sense before creating a new one
                    matched_sense = next(
                        (s for s in existing_senses if not str(s.get("meaning_vi") or "").strip()),
                        None,
                    )

                if matched_sense:
                    sid = matched_sense["id"]
                    updates: Dict[str, Any] = {}
                    if not str(matched_sense.get("meaning_vi") or "").strip():
                        updates["meaning_vi"] = entry["meaning_vi"]
                    if entry["ipa"] and not str(matched_sense.get("ipa") or "").strip():
                        updates["ipa"] = entry["ipa"]
                    if entry["definition_en"] and not str(matched_sense.get("definition_en") or "").strip():
                        updates["definition_en"] = entry["definition_en"]
                    if entry["definition_vi"] and not str(matched_sense.get("definition_vi") or "").strip():
                        updates["definition_vi"] = entry["definition_vi"]
                    if entry["example_en"] and not str(matched_sense.get("example_en") or "").strip():
                        updates["example_en"] = entry["example_en"]

                    if updates:
                        updates["updated_at"] = now_iso
                        sense_writes.append(
                            self._run(
                                lambda _sid=sid, _upd=updates: self.supabase.table("senses")
                                .update(_upd)
                                .eq("id", _sid)
                                .execute()
                            )
                        )
                    target_sense_by_word[clean_w] = (sid, entry)
                else:
                    # Check if word already has at least one sense with non-empty meaning_vi
                    valid_sense = next(
                        (s for s in existing_senses if str(s.get("meaning_vi") or "").strip()),
                        None,
                    )
                    if valid_sense:
                        sid = valid_sense["id"]
                        updates = {}
                        if entry["ipa"] and not str(valid_sense.get("ipa") or "").strip():
                            updates["ipa"] = entry["ipa"]
                        if entry["definition_en"] and not str(valid_sense.get("definition_en") or "").strip():
                            updates["definition_en"] = entry["definition_en"]
                        if entry["definition_vi"] and not str(valid_sense.get("definition_vi") or "").strip():
                            updates["definition_vi"] = entry["definition_vi"]
                        if entry["example_en"] and not str(valid_sense.get("example_en") or "").strip():
                            updates["example_en"] = entry["example_en"]
                        if updates:
                            updates["updated_at"] = now_iso
                            sense_writes.append(
                                self._run(
                                    lambda _sid=sid, _upd=updates: self.supabase.table("senses")
                                    .update(_upd)
                                    .eq("id", _sid)
                                    .execute()
                                )
                            )
                        target_sense_by_word[clean_w] = (sid, entry)
                    else:
                        new_sid = entry["sense_id"] or f"fc_{str(wid)[:8]}_{uuid.uuid4().hex[:6]}"
                        new_sense_rows.append(
                            {
                                "id": new_sid,
                                "word_id": wid,
                                "meaning_vi": entry["meaning_vi"],
                                "definition_en": entry["definition_en"],
                                "definition_vi": entry["definition_vi"],
                                "example_en": entry["example_en"],
                                "ipa": entry["ipa"],
                                "match_count": 1,
                                "is_trusted": False,
                                "created_at": now_iso,
                                "updated_at": now_iso,
                            }
                        )
                        target_sense_by_word[clean_w] = (new_sid, entry)

            if new_sense_rows:
                for i in range(0, len(new_sense_rows), 100):
                    chunk = new_sense_rows[i:i + 100]
                    sense_writes.append(
                        self._run(
                            lambda rows=chunk: self.supabase.table("senses")
                            .upsert(rows, on_conflict="id")
                            .execute()
                        )
                    )

            if sense_writes:
                await asyncio.gather(*sense_writes, return_exceptions=True)

            # 3. For authenticated users, ensure user_sense_notes has meaning_note when missing
            if user_id and target_sense_by_word:
                try:
                    all_sids = list({sid for sid, _ in target_sense_by_word.values() if sid})
                    existing_notes: Dict[Any, Dict[str, Any]] = {}
                    for i in range(0, len(all_sids), 150):
                        chunk = all_sids[i:i + 150]
                        n_res = await self._run(
                            lambda ch=chunk: self.supabase.table("user_sense_notes")
                            .select("id, sense_id, meaning_note, context")
                            .eq("user_id", user_id)
                            .in_("sense_id", ch)
                            .execute()
                        )
                        if n_res and n_res.data:
                            for n in n_res.data:
                                existing_notes[n.get("sense_id")] = n

                    note_writes = []
                    new_notes: List[Dict[str, Any]] = []
                    seen_note_sids = set()
                    for sid, entry in target_sense_by_word.values():
                        if not sid or sid in seen_note_sids:
                            continue
                        seen_note_sids.add(sid)
                        ex_note = existing_notes.get(sid)
                        if ex_note:
                            upd_note: Dict[str, Any] = {}
                            if not str(ex_note.get("meaning_note") or "").strip():
                                upd_note["meaning_note"] = entry["meaning_vi"]
                            if entry["example_en"] and not str(ex_note.get("context") or "").strip():
                                upd_note["context"] = entry["example_en"]
                            if upd_note and ex_note.get("id"):
                                upd_note["updated_at"] = now_iso
                                note_writes.append(
                                    self._run(
                                        lambda _nid=ex_note["id"], _upd=upd_note: self.supabase.table("user_sense_notes")
                                        .update(_upd)
                                        .eq("id", _nid)
                                        .execute()
                                    )
                                )
                        else:
                            new_notes.append(
                                {
                                    "user_id": user_id,
                                    "sense_id": sid,
                                    "meaning_note": entry["meaning_vi"],
                                    "context": entry["example_en"] or "",
                                    "created_at": now_iso,
                                    "updated_at": now_iso,
                                }
                            )

                    if new_notes:
                        for i in range(0, len(new_notes), 100):
                            chunk = new_notes[i:i + 100]
                            note_writes.append(
                                self._run(
                                    lambda rows=chunk: self.supabase.table("user_sense_notes")
                                    .insert(rows)
                                    .execute()
                                )
                            )
                    if note_writes:
                        await asyncio.gather(*note_writes, return_exceptions=True)
                except Exception as e:
                    logger.debug(f"save_word_meanings user_sense_notes notice: {e}")

            # 4. If ensure_user_exposure=True (e.g., multi-word phrases), record in user_words & user_word_statistics
            if user_id and ensure_user_exposure:
                try:
                    uw_res = await self._run(
                        lambda: self.supabase.table("user_words")
                        .select("id, word_id")
                        .eq("user_id", user_id)
                        .in_("word_id", word_ids)
                        .execute()
                    )
                    existing_wids = {r.get("word_id") for r in (uw_res.data or [])} if uw_res and uw_res.data else set()
                    missing_uw = [
                        {
                            "user_id": user_id,
                            "word_id": wid,
                            "translated_count": 1,
                            "created_at": now_iso,
                            "updated_at": now_iso,
                        }
                        for wid in word_ids
                        if wid not in existing_wids
                    ]
                    if missing_uw:
                        await self._run(
                            lambda rows=missing_uw: self.supabase.table("user_words").insert(rows).execute()
                        )

                    stat_res = await self._run(
                        lambda: self.supabase.table("user_word_statistics")
                        .select("id, word, encountered_count, translated_count")
                        .eq("user_id", user_id)
                        .in_("word", clean_words)
                        .execute()
                    )
                    ex_stats = {
                        str(r.get("word") or "").strip().lower(): r
                        for r in (stat_res.data or [])
                    } if stat_res and stat_res.data else {}
                    new_stat_rows = []
                    stat_updates = []
                    for cw in clean_words:
                        st = ex_stats.get(cw)
                        if st and st.get("id"):
                            enc = int(st.get("encountered_count", 0) or 0) + 1
                            trans = int(st.get("translated_count", 0) or 0) + 1
                            stat_updates.append(
                                self._run(
                                    lambda _sid=st["id"], _e=enc, _t=trans: self.supabase.table("user_word_statistics")
                                    .update({
                                        "encountered_count": _e,
                                        "translated_count": _t,
                                        "total_count": _e + _t,
                                        "last_seen": now_iso,
                                        "updated_at": now_iso,
                                    })
                                    .eq("id", _sid)
                                    .execute()
                                )
                            )
                        else:
                            new_stat_rows.append(
                                {
                                    "user_id": user_id,
                                    "word": cw,
                                    "encountered_count": 1,
                                    "translated_count": 1,
                                    "total_count": 2,
                                    "last_seen": now_iso,
                                    "created_at": now_iso,
                                    "updated_at": now_iso,
                                }
                            )
                    if new_stat_rows:
                        stat_updates.append(
                            self._run(
                                lambda rows=new_stat_rows: self.supabase.table("user_word_statistics").insert(rows).execute()
                            )
                        )
                    if stat_updates:
                        await asyncio.gather(*stat_updates, return_exceptions=True)
                except Exception as e:
                    logger.debug(f"save_word_meanings ensure_user_exposure notice: {e}")

        except Exception as e:
            logger.debug(f"save_word_meanings_from_flashcard notice: {e}")

    async def record_english_words_exposure(
        self,
        user_id: Optional[str],
        text: str,
        is_answer: bool = False
    ) -> List[str]:
        """
        Ghi nhận hàng loạt các từ tiếng Anh xuất hiện trong flashcard (batched queries).
        """
        words = ScoringEngine.extract_english_words(text)
        if not words or self.supabase is None:
            return words

        clean_words = list(dict.fromkeys(w.lower() for w in words if w))
        now_iso = datetime.now(timezone.utc).isoformat()

        try:
            # 1. Batch lookup words & insert any missing words
            w_res = await self._run(
                lambda: self.supabase.table("words").select("id, word_text").in_("word_text", clean_words).execute()
            )
            word_id_map: Dict[str, Any] = {}
            if w_res and w_res.data:
                for row in w_res.data:
                    word_id_map[str(row["word_text"]).strip().lower()] = row.get("id")

            missing_words = [w for w in clean_words if w not in word_id_map]
            if missing_words:
                try:
                    new_rows = [
                        {"word_text": w, "created_at": now_iso, "updated_at": now_iso}
                        for w in missing_words
                    ]
                    ins_res = await self._run(
                        lambda: self.supabase.table("words").upsert(new_rows, on_conflict="word_text").execute()
                    )
                    if ins_res and ins_res.data:
                        for row in ins_res.data:
                            word_id_map[str(row["word_text"]).strip().lower()] = row.get("id")
                except Exception as e:
                    logger.debug(f"Batch insert missing words notice: {e}")

            # 2. If user_id, batch lookup & update user_words and user_word_statistics concurrently
            if user_id:
                word_ids = [wid for wid in word_id_map.values() if wid]
                uw_task = (
                    self._run(
                        lambda: self.supabase.table("user_words").select("id, word_id, translated_count")
                        .eq("user_id", user_id).in_("word_id", word_ids).execute()
                    )
                    if word_ids else None
                )
                stat_task = self._run(
                    lambda: self.supabase.table("user_word_statistics").select(
                        "id, word, encountered_count, translated_count, total_count"
                    ).eq("user_id", user_id).in_("word", clean_words).execute()
                )

                if uw_task is not None:
                    uw_res, stat_res = await asyncio.gather(uw_task, stat_task, return_exceptions=True)
                else:
                    uw_res = None
                    stat_res = await stat_task

                write_tasks = []

                if word_ids and not isinstance(uw_res, Exception):
                    existing_uw_by_wid = {
                        row.get("word_id"): row for row in (uw_res.data or [])
                    } if uw_res and uw_res.data else {}
                    existing_uw_ids = [r["id"] for r in existing_uw_by_wid.values() if r.get("id")]
                    missing_uw_rows = [
                        {
                            "user_id": user_id,
                            "word_id": wid,
                            "translated_count": 0,
                            "created_at": now_iso,
                            "updated_at": now_iso,
                        }
                        for wid in word_ids
                        if wid not in existing_uw_by_wid
                    ]
                    if existing_uw_ids:
                        write_tasks.append(
                            self._run(
                                lambda ids=existing_uw_ids: self.supabase.table("user_words").update(
                                    {"updated_at": now_iso}
                                ).in_("id", ids).execute()
                            )
                        )
                    if missing_uw_rows:
                        write_tasks.append(
                            self._run(
                                lambda rows=missing_uw_rows: self.supabase.table("user_words").insert(rows).execute()
                            )
                        )

                if not isinstance(stat_res, Exception):
                    existing_stats_by_word = {
                        str(row.get("word")).strip().lower(): row
                        for row in (stat_res.data or [])
                    } if stat_res and stat_res.data else {}
                    new_stat_rows = []
                    for clean_w in clean_words:
                        st = existing_stats_by_word.get(clean_w)
                        if st and st.get("id"):
                            s_id = st["id"]
                            enc = int(st.get("encountered_count", 0) or 0) + 1
                            trans = int(st.get("translated_count", 0) or 0) + (1 if is_answer else 0)
                            tot = enc + trans
                            write_tasks.append(
                                self._run(
                                    lambda _sid=s_id, _e=enc, _t=trans, _tot=tot: self.supabase.table("user_word_statistics").update({
                                        "encountered_count": _e,
                                        "translated_count": _t,
                                        "total_count": _tot,
                                        "last_seen": now_iso,
                                        "updated_at": now_iso,
                                    }).eq("id", _sid).execute()
                                )
                            )
                        else:
                            new_stat_rows.append({
                                "user_id": user_id,
                                "word": clean_w,
                                "encountered_count": 1,
                                "translated_count": 1 if is_answer else 0,
                                "total_count": 1,
                                "last_seen": now_iso,
                                "created_at": now_iso,
                                "updated_at": now_iso,
                            })
                    if new_stat_rows:
                        write_tasks.append(
                            self._run(
                                lambda rows=new_stat_rows: self.supabase.table("user_word_statistics").insert(rows).execute()
                            )
                        )

                # 3. Increment match_count via RPC concurrently
                for clean_w in clean_words:
                    write_tasks.append(
                        self._run(
                            lambda _w=clean_w: self.supabase.rpc("increment_sense_match", {"p_word": _w}).execute()
                        )
                    )

                if write_tasks:
                    await asyncio.gather(*write_tasks, return_exceptions=True)
            else:
                await asyncio.gather(*[
                    self._run(lambda _w=clean_w: self.supabase.rpc("increment_sense_match", {"p_word": _w}).execute())
                    for clean_w in clean_words
                ], return_exceptions=True)

        except Exception as e:
            logger.debug(f"record_english_words_exposure notice: {e}")

        return words

    async def increment_word_translate_count(self, user_id: str, word: str) -> None:
        """
        Tăng số lần dịch (translated_count) của từ trong kho của user khi trả lời đúng (theo spec mục 4).
        """
        if not user_id or not word or self.supabase is None:
            return
        clean_w = word.strip().lower()
        now_iso = datetime.now(timezone.utc).isoformat()
        try:
            stat_rec, word_rec = await asyncio.gather(
                self._run(
                    lambda: self.supabase.table("user_word_statistics").select(
                        "id, translated_count, total_count"
                    ).eq("user_id", user_id).eq("word", clean_w).maybe_single().execute()
                ),
                self._run(
                    lambda: self.supabase.table("words").select("id").eq("word_text", clean_w).maybe_single().execute()
                ),
                return_exceptions=True,
            )

            updates = []
            if not isinstance(stat_rec, Exception) and stat_rec and stat_rec.data:
                s_id = stat_rec.data["id"]
                trans = int(stat_rec.data.get("translated_count", 0) or 0) + 1
                tot = int(stat_rec.data.get("total_count", 0) or 0) + 1
                updates.append(
                    self._run(
                        lambda: self.supabase.table("user_word_statistics").update({
                            "translated_count": trans,
                            "total_count": tot,
                            "last_seen": now_iso,
                            "updated_at": now_iso
                        }).eq("id", s_id).execute()
                    )
                )

            if not isinstance(word_rec, Exception) and word_rec and word_rec.data:
                w_id = word_rec.data.get("id")
                uw_rec = await self._run(
                    lambda: self.supabase.table("user_words").select("id, translated_count").eq("user_id", user_id).eq("word_id", w_id).maybe_single().execute()
                )
                if uw_rec and uw_rec.data:
                    uw_id = uw_rec.data["id"]
                    curr_trans = int(uw_rec.data.get("translated_count", 0) or 0) + 1
                    updates.append(
                        self._run(
                            lambda: self.supabase.table("user_words").update({
                                "translated_count": curr_trans,
                                "updated_at": now_iso
                            }).eq("id", uw_id).execute()
                        )
                    )

            if updates:
                await asyncio.gather(*updates, return_exceptions=True)
        except Exception as e:
            logger.debug(f"increment_word_translate_count notice for '{clean_w}': {e}")

    # ── DICTIONARY CACHE FOR FLASHCARD IMPORT ─────────────────────────────────

    async def get_dictionary_cache(
        self,
        limit: int = 200,
        src: Optional[str] = None,
        dest: Optional[str] = None,
        offset: int = 0,
        search: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        """
        Truy vấn kho senses & words từ database để làm từ điển tham khảo khởi tạo thẻ flashcard.
        - Lọc bỏ các từ không hợp lệ (invalid / no_meaning / has_meaning=False) và các sense thiếu meaning_vi
        - Khử trùng lặp theo word_text (ưu tiên từ đã xác thực và có example_en)
        - Hỗ trợ tìm kiếm (search), phân trang (offset) và giới hạn lớn (> 1000)
        """
        target_limit = max(1, min(5000, int(limit or 200)))
        start_offset = max(0, int(offset or 0))
        clean_search = (search or "").strip()

        by_word: Dict[str, Dict[str, Any]] = {}

        def _ingest_sense_rows(rows: List[Dict[str, Any]]) -> None:
            for row in rows:
                word_obj = row.get("words") or {}
                word_text = str(word_obj.get("word_text") or "").strip()
                meaning_vi = str(row.get("meaning_vi") or "").strip()
                if not word_text or not meaning_vi:
                    continue

                val_status = str(word_obj.get("validation_status") or "unverified").lower()
                has_m = word_obj.get("has_meaning")
                is_val = bool(word_obj.get("is_validated", False))
                if val_status in ("no_meaning", "invalid") or has_m is False:
                    continue

                w_key = word_text.lower()
                candidate = {
                    "id": str(row.get("id") or f"sense_{w_key}"),
                    "word": word_text,
                    "meaning_vi": meaning_vi,
                    "ipa": row.get("ipa"),
                    "part_of_speech": row.get("part_of_speech"),
                    "definition_en": row.get("definition_en"),
                    "definition_vi": row.get("definition_vi"),
                    "example_en": row.get("example_en"),
                    "audio_url": row.get("audio_url"),
                    "is_validated": is_val,
                    "_score": (2 if is_val else 0) + (1 if str(row.get("example_en") or "").strip() else 0),
                }
                existing = by_word.get(w_key)
                if not existing or candidate["_score"] > existing["_score"]:
                    by_word[w_key] = candidate

        if self.supabase:
            try:
                cols = (
                    "id, meaning_vi, ipa, part_of_speech, definition_en, definition_vi, example_en, audio_url, "
                    "words(word_text, is_validated, validation_status, has_meaning)"
                )

                if clean_search:
                    # Tìm theo cả word_text lẫn meaning_vi
                    matched_word_ids: List[Any] = []
                    try:
                        w_q = self.supabase.table("words").select("id")
                        if hasattr(w_q, "ilike"):
                            w_res = await self._run(
                                lambda: w_q.ilike("word_text", f"%{clean_search}%").limit(target_limit).execute()
                            )
                            if w_res and w_res.data:
                                matched_word_ids = [r["id"] for r in w_res.data if r.get("id")]
                    except Exception as we:
                        logger.debug(f"Dictionary cache word search notice: {we}")

                    if matched_word_ids:
                        s_by_word_q = self.supabase.table("senses").select(cols).in_("word_id", matched_word_ids[:200])
                        if hasattr(s_by_word_q, "not_"):
                            s_by_word_q = s_by_word_q.not_.is_("meaning_vi", "null")
                        s_w_res = await self._run(lambda: s_by_word_q.limit(target_limit * 2).execute())
                        if s_w_res and s_w_res.data:
                            _ingest_sense_rows(s_w_res.data)

                    if len(by_word) < target_limit:
                        s_by_m_q = self.supabase.table("senses").select(cols)
                        if hasattr(s_by_m_q, "ilike"):
                            s_by_m_q = s_by_m_q.ilike("meaning_vi", f"%{clean_search}%")
                        s_m_res = await self._run(lambda: s_by_m_q.limit(target_limit * 2).execute())
                        if s_m_res and s_m_res.data:
                            _ingest_sense_rows(s_m_res.data)
                else:
                    # Phân trang để tránh giới hạn 1000 dòng/query của PostgREST và đủ sau khi khử trùng lặp
                    cur_offset = start_offset
                    page_size = min(1000, max(200, target_limit * 2))
                    max_pages = 6
                    for _ in range(max_pages):
                        def _fetch_page(_off=cur_offset, _sz=page_size):
                            q = self.supabase.table("senses").select(cols)
                            if hasattr(q, "not_"):
                                q = q.not_.is_("meaning_vi", "null")
                            if hasattr(q, "range"):
                                return q.range(_off, _off + _sz - 1).execute()
                            return q.limit(_sz).execute()

                        res = await self._run(_fetch_page)
                        rows = (res.data if res else None) or []
                        if not rows:
                            break
                        _ingest_sense_rows(rows)
                        if len(by_word) >= target_limit or len(rows) < page_size:
                            break
                        cur_offset += len(rows)
            except Exception as e:
                logger.warning(f"Error fetching dictionary cache from Supabase: {e}")

        items: List[Dict[str, Any]] = []
        for entry in by_word.values():
            entry.pop("_score", None)
            if clean_search:
                s_low = clean_search.lower()
                if s_low not in entry["word"].lower() and s_low not in entry["meaning_vi"].lower():
                    continue
            items.append(entry)

        # Fallback mẫu nếu DB chưa có từ (không áp dụng nếu đang tìm kiếm không khớp)
        if not items and not clean_search and start_offset == 0:
            sample_words = [
                ("abandon", "từ bỏ", "/əˈbændən/", "to leave a place, thing, or person forever"),
                ("achieve", "đạt được", "/əˈtʃiːv/", "to succeed in finishing something or reaching an aim"),
                ("analyze", "phân tích", "/ˈænəlaɪz/", "to study or examine something in detail"),
                ("benefit", "lợi ích", "/ˈbenɪfɪt/", "a helpful or good effect"),
                ("capable", "có khả năng", "/ˈkeɪpəbl/", "having the ability, power, or qualities to do something"),
                ("clarify", "làm rõ", "/ˈklærəfaɪ/", "to make something clearer or easier to understand"),
                ("coherent", "mạch lạc, chặt chẽ", "/koʊˈhɪrənt/", "clear and carefully considered"),
                ("collaborate", "hợp tác", "/kəˈlæbəreɪt/", "to work with someone else for a special purpose"),
                ("demonstrate", "chứng minh, minh họa", "/ˈdemənstreɪt/", "to show or make something clear"),
                ("diversity", "sự đa dạng", "/daɪˈvɜːrsəti/", "a range of different things or people"),
                ("efficient", "hiệu quả", "/ɪˈfɪʃnt/", "working well and not wasting time or energy"),
                ("evaluate", "đánh giá", "/ɪˈvæljueɪt/", "to judge or calculate the quality or value of something"),
                ("expand", "mở rộng", "/ɪkˈspænd/", "to increase in size, number, or importance"),
                ("flexible", "linh hoạt", "/ˈfleksəbl/", "able to change or be changed easily"),
                ("focus", "tập trung", "/ˈfoʊkəs/", "to give a lot of attention to one particular person or thing"),
                ("generate", "tạo ra, sinh ra", "/ˈdʒenəreɪt/", "to produce or cause something to exist"),
                ("highlight", "làm nổi bật", "/ˈhaɪlaɪt/", "to attract attention to or emphasize something"),
                ("implement", "thực thi, áp dụng", "/ˈɪmplɪment/", "to start using a plan or system"),
                ("improve", "cải thiện", "/ɪmˈpruːv/", "to get better, or to make something better"),
                ("innovate", "đổi mới", "/ˈɪnəveɪt/", "to introduce changes and new ideas"),
                ("justify", "biện minh, chứng minh", "/ˈdʒʌstɪfaɪ/", "to give or to be a good reason for"),
                ("knowledge", "kiến thức", "/ˈnɒlɪdʒ/", "understanding of or information about a subject"),
                ("maintain", "duy trì", "/meɪnˈteɪn/", "to continue to have or keep in good condition"),
                ("optimize", "tối ưu hóa", "/ˈɑːptɪmaɪz/", "to make something as good as possible"),
                ("priority", "sự ưu tiên", "/praɪˈɔːrəti/", "something that is very important and must be dealt with first"),
                ("reliable", "đáng tin cậy", "/rɪˈlaɪəbl/", "that can be trusted to do something well"),
                ("resolve", "giải quyết", "/rɪˈzɑːlv/", "to solve or end a problem or difficulty"),
                ("significant", "đáng kể, quan trọng", "/sɪɡˈnɪfɪkənt/", "important or noticeable"),
                ("strategy", "chiến lược", "/ˈstrætədʒi/", "a detailed plan for achieving success"),
                ("sustainable", "bền vững", "/səˈsteɪnəbl/", "able to continue over a period of time"),
            ]
            for w, m, ipa, def_en in sample_words[:target_limit]:
                items.append({
                    "id": f"sample_{w}",
                    "word": w,
                    "meaning_vi": m,
                    "ipa": ipa,
                    "definition_en": def_en,
                    "definition_vi": m,
                    "example_en": f"Example sentence with {w}.",
                    "audio_url": None,
                })

        return items[:target_limit]

    async def persist_card_definitions_vi(self, updates: List[Dict[str, Any]]) -> None:
        """
        Lưu bù definition_vi đã dịch vào bảng senses và flashcard_cards (song song trong background).
        """
        if not updates or not self.supabase:
            return
        now_iso = datetime.now(timezone.utc).isoformat()
        tasks = []
        for upd in updates:
            def_vi = (upd.get("definition_vi") or "").strip()
            if not def_vi:
                continue
            sense_id = upd.get("sense_id")
            card_id = upd.get("card_id")
            is_static = bool(upd.get("is_static_card"))

            if sense_id:
                tasks.append(
                    self._run(
                        lambda _sid=str(sense_id), _d=def_vi: self.supabase.table("senses").update({
                            "definition_vi": _d,
                            "updated_at": now_iso,
                        }).eq("id", _sid).execute()
                    )
                )

            if is_static and card_id:
                try:
                    uuid.UUID(str(card_id))
                    tasks.append(
                        self._run(
                            lambda _cid=str(card_id), _d=def_vi: self.supabase.table("flashcard_cards").update({
                                "definition_vi": _d,
                                "updated_at": now_iso,
                            }).eq("id", _cid).execute()
                        )
                    )
                except Exception:
                    pass

        if tasks:
            await asyncio.gather(*tasks, return_exceptions=True)
