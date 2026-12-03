import os
import time
import uuid
import math
from typing import Optional, List, Dict, Any
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Query, status
from pydantic import BaseModel, Field
from supabase import Client
from loguru import logger

from src.core.supabase import get_system_client, get_supabase
from src.middleware.auth import get_current_user
from src.translate.services.ipa_service import get_ipa_service
from src.translate.services.ai_vocab_assistant import get_ai_vocab_assistant


router = APIRouter(prefix="/user", tags=["user"])


# ── SCHEMAS ─────────────────────────────────────────────────────────────────

class UpdateProfileRequest(BaseModel):
    display_name: Optional[str] = None
    user_name: Optional[str] = None
    avatar_url: Optional[str] = None


class PersonalWordCreateRequest(BaseModel):
    word: str = Field(..., min_length=1, description="Từ tiếng Anh")
    personal_translation: Optional[str] = Field(None, description="Bản dịch / ghi chú cá nhân")
    personal_context: Optional[str] = Field(None, description="Câu ngữ cảnh ví dụ")
    ipa: Optional[str] = Field(None, description="Phiên âm IPA")
    encountered_count: Optional[int] = Field(1, ge=0)
    translated_count: Optional[int] = Field(1, ge=0)


class PersonalWordUpdateRequest(BaseModel):
    personal_translation: Optional[str] = None
    personal_context: Optional[str] = None
    encountered_count: Optional[int] = None
    translated_count: Optional[int] = None


class DeleteWordsOptionRequest(BaseModel):
    option: str = Field(..., description="Tùy chọn xóa: 'unverified' (Chưa xác thực), 'no_meaning' (Không có nghĩa), 'all' (Xóa hết)")


class AIVerifyRequest(BaseModel):
    batch_limit: Optional[int] = Field(30, ge=1, le=100)
    words: Optional[List[str]] = Field(None, description="Danh sách từ cụ thể nếu muốn xác thực lẻ")



# ── PROFILE ENDPOINTS ────────────────────────────────────────────────────────

@router.get("/profile")
async def get_user_profile(
    user: dict = Depends(get_current_user),
    client: Client = Depends(get_system_client)
):
    """
    Lấy toàn bộ thông tin profile của người dùng hiện tại:
    - Thông tin cá nhân (email, display_name, avatar, username)
    - Chỉ số Gamification: XP, level, chuỗi học tập (streak_days)
    - Tổng quan kho từ vựng đã gặp & đã dịch
    """
    user_id = user.get("sub") or user.get("id")
    if not user_id:
        raise HTTPException(status_code=401, detail="Xác thực người dùng không hợp lệ.")

    # 1. Truy vấn thông tin profile
    prof_res = client.table("profiles").select("*").eq("id", user_id).maybe_single().execute()
    prof_data = prof_res.data if prof_res else {}

    # 2. Đếm số từ đã gặp và đã dịch
    total_words_encountered = 0
    total_words_translated = 0
    unique_words_count = 0
    try:
        count_res = client.table("user_word_statistics").select("encountered_count, translated_count").eq("user_id", user_id).execute()
        if count_res and count_res.data:
            total_words_encountered = sum(r.get("encountered_count", 0) for r in count_res.data)
            total_words_translated = sum(r.get("translated_count", 0) for r in count_res.data)
            unique_words_count = len(count_res.data)
    except Exception as e:
        logger.debug(f"Count words notice: {e}")

    # 3. Thống kê các Leitner box (sử dụng cùng FlashcardService với flashcard bên ngoài để số liệu đồng nhất 100%)
    leitner_box_stats: Dict[str, int] = {}
    leitner_ready_boxes: Dict[str, int] = {}
    box_details: List[Dict[str, Any]] = []
    leitner_queues: List[Dict[str, Any]] = []
    total_leitner_words = 0
    try:
        from src.flashcard.services.flashcard_service import FlashcardService
        fc_svc = FlashcardService()
        l_stats = await fc_svc.get_user_leitner_stats(user_id=user_id)
        leitner_box_stats = l_stats.get("boxes", {})
        leitner_ready_boxes = l_stats.get("ready_boxes", {})
        box_details = l_stats.get("box_details", [])
        leitner_queues = l_stats.get("queues", [])
        total_leitner_words = l_stats.get("total_words", 0)
    except Exception as e:
        logger.debug(f"Count leitner boxes notice: {e}")

    return {
        "id": user_id,
        "username": prof_data.get("user_name") or user.get("email", "").split("@")[0],
        "full_name": prof_data.get("display_name") or user.get("email", "").split("@")[0],
        "email": prof_data.get("email") or user.get("email"),
        "avatar_url": prof_data.get("avatar_url"),
        "created_at": prof_data.get("created_at"),
        "total_words_encountered": total_words_encountered,
        "total_words_translated": total_words_translated,
        "unique_words_count": unique_words_count,
        "leitner_box_stats": leitner_box_stats,
        "leitner_ready_boxes": leitner_ready_boxes,
        "leitner_box_details": box_details,
        "leitner_queues": leitner_queues,
        "total_leitner_words": total_leitner_words
    }


@router.put("/profile")
async def update_user_profile(
    payload: UpdateProfileRequest,
    user: dict = Depends(get_current_user),
    client: Client = Depends(get_system_client)
):
    """
    Cập nhật thông tin profile người dùng (tên hiển thị, username, avatar_url).
    """
    user_id = user.get("sub") or user.get("id")
    if not user_id:
        raise HTTPException(status_code=401, detail="Xác thực người dùng không hợp lệ.")

    updates: Dict[str, Any] = {
        "updated_at": datetime.now(timezone.utc).isoformat()
    }
    if payload.display_name is not None and payload.display_name.strip():
        updates["display_name"] = payload.display_name.strip()
    if payload.user_name is not None and payload.user_name.strip():
        updates["user_name"] = payload.user_name.strip().lower()
    if payload.avatar_url is not None:
        updates["avatar_url"] = payload.avatar_url.strip()

    try:
        res = client.table("profiles").update(updates).eq("id", user_id).execute()
        return {
            "success": True,
            "message": "Cập nhật thông tin trang cá nhân thành công.",
            "data": res.data[0] if (res and res.data) else updates
        }
    except Exception as e:
        logger.error(f"Error updating user profile: {e}")
        raise HTTPException(status_code=400, detail=f"Không thể cập nhật profile: {str(e)}")


@router.post("/avatar")
async def upload_user_avatar(
    file: UploadFile = File(...),
    user: dict = Depends(get_current_user),
    client: Client = Depends(get_system_client)
):
    """
    Tải lên ảnh đại diện cá nhân, lưu vào static/avatars và cập nhật profiles.avatar_url.
    """
    user_id = user.get("sub") or user.get("id")
    if not user_id:
        raise HTTPException(status_code=401, detail="Xác thực người dùng không hợp lệ.")

    filename = file.filename or "avatar.png"
    ext = os.path.splitext(filename)[1].lower()
    if ext not in [".jpg", ".jpeg", ".png", ".webp", ".gif"]:
        raise HTTPException(status_code=400, detail="Chỉ hỗ trợ file ảnh định dạng JPG, PNG, WEBP, GIF.")

    # Static folder path
    base_dir = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
    avatar_dir = os.path.join(base_dir, "static", "avatars")
    os.makedirs(avatar_dir, exist_ok=True)

    saved_filename = f"{user_id}_{int(time.time())}{ext}"
    saved_path = os.path.join(avatar_dir, saved_filename)

    contents = await file.read()
    if len(contents) > 5 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Dung lượng ảnh tối đa là 5MB.")

    with open(saved_path, "wb") as f:
        f.write(contents)

    avatar_url = f"/static/avatars/{saved_filename}"

    # Cập nhật DB
    try:
        client.table("profiles").update({
            "avatar_url": avatar_url,
            "updated_at": datetime.now(timezone.utc).isoformat()
        }).eq("id", user_id).execute()
    except Exception as e:
        logger.warning(f"Failed to update avatar in DB: {e}")

    return {
        "success": True,
        "avatar_url": avatar_url,
        "message": "Tải lên ảnh đại diện thành công."
    }


# ── PERSONAL VOCABULARY & TRANSLATIONS CRUD ─────────────────────────────────

@router.get("/words")
async def get_user_words(
    search: Optional[str] = Query(None, description="Tìm kiếm từ vựng"),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    sort_by: str = Query("last_seen", description="Sắp xếp theo: last_seen, encountered, translated, word"),
    status_filter: Optional[str] = Query(None, description="Lọc theo trạng thái: all, verified, unverified, no_meaning"),
    user: dict = Depends(get_current_user),
    client: Client = Depends(get_system_client)
):
    """
    Lấy danh sách các từ đã gặp, số lần dịch và bản dịch cá nhân của người dùng kèm trạng thái xác thực.
    """
    user_id = user.get("sub") or user.get("id")
    if not user_id:
        raise HTTPException(status_code=401, detail="Xác thực người dùng không hợp lệ.")

    # 1. Truy vấn từ bảng user_word_statistics
    query = client.table("user_word_statistics").select("*").eq("user_id", user_id)

    if search and search.strip():
        clean_s = search.strip().lower()
        query = query.ilike("word", f"%{clean_s}%")

    if sort_by == "encountered":
        query = query.order("encountered_count", desc=True)
    elif sort_by == "translated":
        query = query.order("translated_count", desc=True)
    elif sort_by == "word":
        query = query.order("word", desc=False)
    else:
        query = query.order("last_seen", desc=True)

    # Count total matching rows
    count_query = client.table("user_word_statistics").select("id", count="exact").eq("user_id", user_id)
    if search and search.strip():
        count_query = count_query.ilike("word", f"%{search.strip().lower()}%")
    count_res = count_query.execute()
    total_count = count_res.count if count_res and count_res.count is not None else 0

    res = query.range(offset, offset + limit - 1).execute()
    items = res.data or []

    # 2. Lấy thông tin bản dịch cá nhân từ user_sense_notes & senses
    words_list = list(dict.fromkeys((item.get("word") or "").strip().lower() for item in items if item.get("word")))
    notes_by_sense: Dict[Any, Dict[str, Any]] = {}
    senses_by_word: Dict[str, List[Dict[str, Any]]] = {}
    senses_map: Dict[str, Dict[str, Any]] = {}
    words_info_map: Dict[str, Dict[str, Any]] = {}

    if words_list:
        try:
            # Lấy thông tin từ bảng words (xác thực, validation_status)
            w_res = client.table("words").select(
                "id, word_text, is_validated, validation_status, has_meaning"
            ).in_("word_text", words_list).execute()
            if w_res and w_res.data:
                for w in w_res.data:
                    words_info_map[w["word_text"].lower()] = w

            # Lấy toàn bộ senses của các từ để ưu tiên sense đã có nghĩa tiếng Việt & IPA
            s_res = client.table("senses").select(
                "id, meaning_vi, definition_en, ipa, words!inner(word_text)"
            ).in_("words.word_text", words_list).execute()
            all_sense_ids: List[Any] = []
            if s_res and s_res.data:
                for s in s_res.data:
                    w_obj = s.get("words") or {}
                    w_text = w_obj.get("word_text", "").lower()
                    if not w_text:
                        continue
                    senses_by_word.setdefault(w_text, []).append(s)
                    if s.get("id"):
                        all_sense_ids.append(s["id"])

            for w_text, s_list in senses_by_word.items():
                # Ưu tiên sense có meaning_vi, sau đó có ipa, sau đó có definition_en
                senses_map[w_text] = max(
                    s_list,
                    key=lambda s: (
                        1 if str(s.get("meaning_vi") or "").strip() else 0,
                        1 if str(s.get("ipa") or "").strip() else 0,
                        1 if str(s.get("definition_en") or "").strip() else 0,
                    ),
                )

            # Lấy user_sense_notes của user trên tất cả sense_ids của từ
            if all_sense_ids:
                n_res = client.table("user_sense_notes").select(
                    "id, sense_id, meaning_note, context"
                ).eq("user_id", user_id).in_("sense_id", all_sense_ids).execute()
                if n_res and n_res.data:
                    for n in n_res.data:
                        notes_by_sense[n["sense_id"]] = n
        except Exception as e:
            logger.debug(f"Fetch notes notice: {e}")

    # Ghép dữ liệu trả về cho frontend
    enriched_items = []
    for item in items:
        w_text = (item.get("word") or "").strip().lower()
        w_rec = words_info_map.get(w_text) or {}
        sense = senses_map.get(w_text, {})
        sense_id = sense.get("id")
        note = notes_by_sense.get(sense_id, {}) if sense_id else {}
        if not str(note.get("meaning_note") or "").strip():
            for alt_s in senses_by_word.get(w_text, []):
                alt_note = notes_by_sense.get(alt_s.get("id"))
                if alt_note and str(alt_note.get("meaning_note") or "").strip():
                    note = alt_note
                    break

        default_meaning = str(sense.get("meaning_vi") or "").strip()
        personal_translation = str(note.get("meaning_note") or "").strip()
        ipa_val = str(sense.get("ipa") or "").strip()
        if not ipa_val:
            for alt_s in senses_by_word.get(w_text, []):
                if str(alt_s.get("ipa") or "").strip():
                    ipa_val = str(alt_s.get("ipa")).strip()
                    break

        # Xác định trạng thái xác thực
        val_status = w_rec.get("validation_status")
        is_validated = bool(w_rec.get("is_validated", False))
        has_meaning = w_rec.get("has_meaning")
        has_any_meaning = bool(default_meaning or personal_translation)

        if val_status == "invalid":
            computed_status = "no_meaning"
        elif is_validated and val_status == "verified":
            computed_status = "verified"
        elif not has_any_meaning and (val_status == "no_meaning" or has_meaning is False or not is_validated):
            computed_status = "no_meaning"
        else:
            computed_status = "unverified"

        # Lọc theo status nếu có filter
        if status_filter and status_filter != "all" and computed_status != status_filter:
            continue

        enriched_items.append({
            "id": item.get("id"),
            "word": item.get("word"),
            "encountered_count": item.get("encountered_count", 0),
            "translated_count": item.get("translated_count", 0),
            "total_count": item.get("total_count", 0),
            "last_seen": item.get("last_seen"),
            "created_at": item.get("created_at"),
            "default_meaning": default_meaning,
            "ipa": ipa_val,
            "personal_translation": personal_translation,
            "personal_context": note.get("context") or "",
            "sense_id": sense_id,
            "note_id": note.get("id"),
            "is_validated": is_validated,
            "validation_status": computed_status,
            "has_meaning": has_any_meaning if has_any_meaning else (has_meaning if has_meaning is not None else (computed_status != "no_meaning"))
        })

    return {
        "items": enriched_items,
        "total": total_count,
        "limit": limit,
        "offset": offset
    }


@router.post("/words", status_code=status.HTTP_201_CREATED)
async def add_personal_word(
    payload: PersonalWordCreateRequest,
    user: dict = Depends(get_current_user),
    client: Client = Depends(get_system_client)
):
    """
    Thêm từ mới và/hoặc bản dịch cá nhân vào kho từ của người dùng.
    """
    user_id = user.get("sub") or user.get("id")
    if not user_id:
        raise HTTPException(status_code=401, detail="Xác thực người dùng không hợp lệ.")

    clean_w = payload.word.strip().lower()
    now_iso = datetime.now(timezone.utc).isoformat()

    # 1. Đảm bảo từ tồn tại trong bảng words
    word_rec = client.table("words").select("id").eq("word_text", clean_w).maybe_single().execute()
    word_id = None
    if word_rec and word_rec.data:
        word_id = word_rec.data["id"]
    else:
        new_w = client.table("words").insert({
            "word_text": clean_w,
            "is_validated": False,
            "created_at": now_iso,
            "updated_at": now_iso
        }).execute()
        if new_w and new_w.data:
            word_id = new_w.data[0]["id"]

    if not word_id:
        raise HTTPException(status_code=500, detail="Không thể tạo bản ghi từ vựng.")

    # 2. Upsert user_words
    uw_rec = client.table("user_words").select("id, translated_count").eq("user_id", user_id).eq("word_id", word_id).maybe_single().execute()
    if uw_rec and uw_rec.data:
        uw_id = uw_rec.data["id"]
        client.table("user_words").update({
            "translated_count": uw_rec.data.get("translated_count", 0) + (payload.translated_count or 1),
            "updated_at": now_iso
        }).eq("id", uw_id).execute()
    else:
        client.table("user_words").insert({
            "user_id": user_id,
            "word_id": word_id,
            "translated_count": payload.translated_count or 1,
            "created_at": now_iso,
            "updated_at": now_iso
        }).execute()

    # 3. Upsert user_word_statistics
    enc = payload.encountered_count or 1
    trans = payload.translated_count or 1
    stat_rec = client.table("user_word_statistics").select("id, encountered_count, translated_count").eq("user_id", user_id).eq("word", clean_w).maybe_single().execute()

    if stat_rec and stat_rec.data:
        s_id = stat_rec.data["id"]
        new_enc = stat_rec.data.get("encountered_count", 0) + enc
        new_trans = stat_rec.data.get("translated_count", 0) + trans
        client.table("user_word_statistics").update({
            "encountered_count": new_enc,
            "translated_count": new_trans,
            "total_count": new_enc + new_trans,
            "last_seen": now_iso,
            "updated_at": now_iso
        }).eq("id", s_id).execute()
    else:
        client.table("user_word_statistics").insert({
            "user_id": user_id,
            "word": clean_w,
            "encountered_count": enc,
            "translated_count": trans,
            "total_count": enc + trans,
            "last_seen": now_iso,
            "created_at": now_iso,
            "updated_at": now_iso
        }).execute()

    # 4. Lưu bản dịch cá nhân (user_sense_notes) nếu có
    sense_id = None
    ipa_val = payload.ipa or get_ipa_service().get_ipa(clean_w)
    if payload.personal_translation or payload.personal_context:
        # Tìm sense hoặc tạo sense mẫu cho từ này
        sense_rec = client.table("senses").select("id, ipa").eq("word_id", word_id).maybe_single().execute()
        if sense_rec and sense_rec.data:
            sense_id = sense_rec.data["id"]
            if ipa_val and (not sense_rec.data.get("ipa") or not str(sense_rec.data.get("ipa")).strip()):
                client.table("senses").update({"ipa": ipa_val, "updated_at": now_iso}).eq("id", sense_id).execute()
        else:
            sense_id = f"custom_{word_id[:8]}"
            client.table("senses").insert({
                "id": sense_id,
                "word_id": word_id,
                "meaning_vi": payload.personal_translation or "",
                "ipa": ipa_val,
                "created_at": now_iso,
                "updated_at": now_iso
            }).execute()

        # Upsert user_sense_notes
        note_rec = client.table("user_sense_notes").select("id").eq("user_id", user_id).eq("sense_id", sense_id).maybe_single().execute()
        if note_rec and note_rec.data:
            client.table("user_sense_notes").update({
                "meaning_note": payload.personal_translation,
                "context": payload.personal_context,
                "updated_at": now_iso
            }).eq("id", note_rec.data["id"]).execute()
        else:
            client.table("user_sense_notes").insert({
                "user_id": user_id,
                "sense_id": sense_id,
                "meaning_note": payload.personal_translation,
                "context": payload.personal_context,
                "created_at": now_iso,
                "updated_at": now_iso
            }).execute()

    return {
        "success": True,
        "message": f"Đã thêm từ '{clean_w}' vào kho từ cá nhân thành công.",
        "word": clean_w,
        "personal_translation": payload.personal_translation,
        "personal_context": payload.personal_context
    }


@router.put("/words/{word_text}")
async def update_personal_word(
    word_text: str,
    payload: PersonalWordUpdateRequest,
    user: dict = Depends(get_current_user),
    client: Client = Depends(get_system_client)
):
    """
    Sửa bản dịch cá nhân, ngữ cảnh hoặc số lần gặp/dịch của một từ.
    """
    user_id = user.get("sub") or user.get("id")
    if not user_id:
        raise HTTPException(status_code=401, detail="Xác thực người dùng không hợp lệ.")

    clean_w = word_text.strip().lower()
    now_iso = datetime.now(timezone.utc).isoformat()

    # 1. Cập nhật user_word_statistics nếu có thay đổi chỉ số
    if payload.encountered_count is not None or payload.translated_count is not None:
        stat_rec = client.table("user_word_statistics").select("id, encountered_count, translated_count").eq("user_id", user_id).eq("word", clean_w).maybe_single().execute()
        if stat_rec and stat_rec.data:
            enc = payload.encountered_count if payload.encountered_count is not None else stat_rec.data.get("encountered_count", 0)
            trans = payload.translated_count if payload.translated_count is not None else stat_rec.data.get("translated_count", 0)
            client.table("user_word_statistics").update({
                "encountered_count": enc,
                "translated_count": trans,
                "total_count": enc + trans,
                "updated_at": now_iso
            }).eq("id", stat_rec.data["id"]).execute()

    # 2. Cập nhật bản dịch cá nhân trong user_sense_notes
    if payload.personal_translation is not None or payload.personal_context is not None:
        # Tìm sense_id của từ
        w_rec = client.table("words").select("id").eq("word_text", clean_w).maybe_single().execute()
        if w_rec and w_rec.data:
            w_id = w_rec.data["id"]
            sense_rec = client.table("senses").select("id").eq("word_id", w_id).maybe_single().execute()
            sense_id = None
            if sense_rec and sense_rec.data:
                sense_id = sense_rec.data["id"]
            else:
                sense_id = f"custom_{w_id[:8]}"
                client.table("senses").insert({
                    "id": sense_id,
                    "word_id": w_id,
                    "meaning_vi": payload.personal_translation or "",
                    "created_at": now_iso,
                    "updated_at": now_iso
                }).execute()

            note_rec = client.table("user_sense_notes").select("id").eq("user_id", user_id).eq("sense_id", sense_id).maybe_single().execute()
            if note_rec and note_rec.data:
                updates = {"updated_at": now_iso}
                if payload.personal_translation is not None:
                    updates["meaning_note"] = payload.personal_translation
                if payload.personal_context is not None:
                    updates["context"] = payload.personal_context
                client.table("user_sense_notes").update(updates).eq("id", note_rec.data["id"]).execute()
            else:
                client.table("user_sense_notes").insert({
                    "user_id": user_id,
                    "sense_id": sense_id,
                    "meaning_note": payload.personal_translation or "",
                    "context": payload.personal_context or "",
                    "created_at": now_iso,
                    "updated_at": now_iso
                }).execute()

    return {
        "success": True,
        "message": f"Cập nhật bản dịch cá nhân cho '{clean_w}' thành công."
    }


@router.delete("/words/{word_text}")
async def delete_personal_word(
    word_text: str,
    user: dict = Depends(get_current_user),
    client: Client = Depends(get_system_client)
):
    """
    Xóa từ khỏi kho từ và ghi chú cá nhân của người dùng.
    """
    user_id = user.get("sub") or user.get("id")
    if not user_id:
        raise HTTPException(status_code=401, detail="Xác thực người dùng không hợp lệ.")

    clean_w = word_text.strip().lower()

    # 1. Xóa khỏi user_word_statistics
    client.table("user_word_statistics").delete().eq("user_id", user_id).eq("word", clean_w).execute()

    # 2. Xóa khỏi user_words
    w_rec = client.table("words").select("id").eq("word_text", clean_w).maybe_single().execute()
    if w_rec and w_rec.data:
        w_id = w_rec.data["id"]
        client.table("user_words").delete().eq("user_id", user_id).eq("word_id", w_id).execute()

        # Xóa khỏi user_sense_notes nếu có
        s_res = client.table("senses").select("id").eq("word_id", w_id).execute()
        if s_res and s_res.data:
            s_ids = [s["id"] for s in s_res.data]
            client.table("user_sense_notes").delete().eq("user_id", user_id).in_("sense_id", s_ids).execute()

    return {
        "success": True,
        "message": f"Đã xóa từ '{clean_w}' khỏi kho từ cá nhân."
    }


@router.post("/words/{word_text}/mark-invalid")
async def mark_user_word_as_invalid(
    word_text: str,
    user: dict = Depends(get_current_user),
    client: Client = Depends(get_system_client)
):
    """
    Đánh dấu một từ là không hợp lệ (sai nghĩa, lỗi chính tả, vô nghĩa).
    Từ này sẽ được gán trạng thái validation_status = 'invalid' và bị xóa khỏi kho từ của user.
    """
    user_id = user.get("sub") or user.get("id")
    if not user_id:
        raise HTTPException(status_code=401, detail="Xác thực người dùng không hợp lệ.")

    clean_w = word_text.strip().lower()
    now_iso = datetime.now(timezone.utc).isoformat()

    try:
        w_rec = client.table("words").select("id").eq("word_text", clean_w).maybe_single().execute()
        word_id = None
        if w_rec and w_rec.data:
            word_id = w_rec.data["id"]
            client.table("words").update({
                "is_validated": False,
                "validation_status": "invalid",
                "has_meaning": False,
                "updated_at": now_iso
            }).eq("id", word_id).execute()
        else:
            new_w = client.table("words").insert({
                "word_text": clean_w,
                "is_validated": False,
                "validation_status": "invalid",
                "has_meaning": False,
                "created_at": now_iso,
                "updated_at": now_iso
            }).execute()
            if new_w and new_w.data:
                word_id = new_w.data[0]["id"]

        if word_id:
            client.table("user_words").delete().eq("user_id", user_id).eq("word_id", word_id).execute()
        client.table("user_word_statistics").delete().eq("user_id", user_id).eq("word", clean_w).execute()

        s_res = client.table("senses").select("id").eq("word_id", word_id).execute() if word_id else None
        if s_res and s_res.data:
            s_ids = [s["id"] for s in s_res.data]
            client.table("user_sense_progress").delete().eq("user_id", user_id).in_("sense_id", s_ids).execute()
            client.table("user_sense_notes").delete().eq("user_id", user_id).in_("sense_id", s_ids).execute()
    except Exception as e:
        logger.error(f"Error marking word '{clean_w}' as invalid: {e}")
        raise HTTPException(status_code=500, detail=f"Không thể cập nhật trạng thái từ: {str(e)}")

    return {
        "success": True,
        "message": f"Đã đánh dấu từ '{clean_w}' là không hợp lệ.",
        "word": clean_w,
        "validation_status": "invalid"
    }


@router.get("/words/{word_text}/details")
async def get_word_full_details(
    word_text: str,
    user: dict = Depends(get_current_user),
    client: Client = Depends(get_system_client)
):
    """
    Lấy thông tin chi tiết đầy đủ của một từ trong kho cá nhân:
    - Phiên âm IPA
    - Thống kê (lần gặp, lần dịch, lần thấy gần nhất)
    - Ghi chú và ngữ cảnh cá nhân
    - Danh sách toàn bộ các nghĩa (senses), định nghĩa tiếng Anh, ví dụ, từ đồng nghĩa, từ trái nghĩa
    """
    user_id = user.get("sub") or user.get("id")
    if not user_id:
        raise HTTPException(status_code=401, detail="Xác thực người dùng không hợp lệ.")
    from src.translate.services.word_enrich_service import WordEnrichService
    enricher = WordEnrichService(client=client)
    return await enricher.get_word_details(word_text, user_id=user_id)


@router.post("/words/{word_text}/enrich")
async def enrich_word_info(
    word_text: str,
    user: dict = Depends(get_current_user),
    client: Client = Depends(get_system_client)
):
    """
    Cập nhật dữ liệu từ vựng bằng các phương thức có sẵn trong hệ thống:
    - Cập nhật IPA chuẩn (IpaService)
    - Cập nhật các nghĩa (senses), ví dụ, từ đồng nghĩa, từ trái nghĩa (WordNet)
    - Dịch nghĩa tiếng Việt (TranslateEngineManager)
    - Lưu và đồng bộ vào bảng words và senses
    """
    user_id = user.get("sub") or user.get("id")
    if not user_id:
        raise HTTPException(status_code=401, detail="Xác thực người dùng không hợp lệ.")
    from src.translate.services.word_enrich_service import WordEnrichService
    enricher = WordEnrichService(client=client)
    return await enricher.enrich_word(word_text, user_id=user_id)


# ── AI VERIFY & BULK CLEANUP ENDPOINTS ────────────────────────────────────────

@router.post("/words/add-ipa")
async def batch_add_ipa_to_words(
    user: dict = Depends(get_current_user),
    client: Client = Depends(get_system_client)
):
    """
    Tự động quét toàn bộ kho từ vựng của user và tạo/cập nhật phiên âm IPA
    cho các từ chưa có IPA từ IpaService.
    """
    user_id = user.get("sub") or user.get("id")
    if not user_id:
        raise HTTPException(status_code=401, detail="Xác thực người dùng không hợp lệ.")

    ipa_service = get_ipa_service()
    now_iso = datetime.now(timezone.utc).isoformat()

    # 1. Lấy tất cả từ trong kho của user từ user_word_statistics và user_words
    user_words: List[str] = []
    try:
        stats_res = client.table("user_word_statistics").select("word").eq("user_id", user_id).execute()
        for r in (stats_res.data or []):
            w_text = (r.get("word") or "").strip().lower()
            if w_text:
                user_words.append(w_text)
    except Exception as e:
        logger.debug(f"Fetch user_word_statistics for IPA notice: {e}")

    try:
        uw_res = client.table("user_words").select("words(word_text)").eq("user_id", user_id).execute()
        for r in (uw_res.data or []):
            w_obj = r.get("words") or {}
            w_text = (w_obj.get("word_text") or "").strip().lower()
            if w_text:
                user_words.append(w_text)
    except Exception as e:
        logger.debug(f"Fetch user_words for IPA notice: {e}")

    # Loại bỏ trùng lặp
    unique_words = list(dict.fromkeys(user_words))
    if not unique_words:
        return {
            "success": True,
            "total_words": 0,
            "updated_count": 0,
            "message": "Kho từ của bạn hiện chưa có từ vựng nào."
        }

    # 2. Lấy thông tin các từ trong bảng words
    words_map: Dict[str, str] = {}
    chunk_size = 100
    for i in range(0, len(unique_words), chunk_size):
        c_words = unique_words[i:i + chunk_size]
        w_res = client.table("words").select("id, word_text").in_("word_text", c_words).execute()
        if w_res and w_res.data:
            for w in w_res.data:
                if w.get("word_text"):
                    words_map[w["word_text"].lower()] = w["id"]

    # 3. Với các từ chưa có trong bảng words, chèn bản ghi mới
    for w_text in unique_words:
        if w_text not in words_map:
            try:
                new_w = client.table("words").insert({
                    "word_text": w_text,
                    "is_validated": False,
                    "created_at": now_iso,
                    "updated_at": now_iso
                }).execute()
                if new_w and new_w.data:
                    words_map[w_text] = new_w.data[0]["id"]
            except Exception as e:
                logger.debug(f"Insert missing word notice: {e}")

    # 4. Lấy tất cả senses của các từ này
    word_ids = list(words_map.values())
    senses_by_word_id: Dict[str, List[Dict[str, Any]]] = {}
    if word_ids:
        for i in range(0, len(word_ids), chunk_size):
            c_ids = word_ids[i:i + chunk_size]
            s_res = client.table("senses").select("id, word_id, ipa").in_("word_id", c_ids).execute()
            if s_res and s_res.data:
                for s in s_res.data:
                    wid = s.get("word_id")
                    if wid not in senses_by_word_id:
                        senses_by_word_id[wid] = []
                    senses_by_word_id[wid].append(s)

    # 5. Duyệt từng từ và cập nhật/thêm IPA
    updated_count = 0
    for w_text in unique_words:
        wid = words_map.get(w_text)
        if not wid:
            continue

        existing_senses = senses_by_word_id.get(wid, [])
        # Kiểm tra xem từ đã có IPA hay chưa
        has_valid_ipa = any(bool(s.get("ipa") and str(s.get("ipa")).strip()) for s in existing_senses)

        if not has_valid_ipa:
            ipa_val = ipa_service.get_ipa(w_text)
            if not ipa_val:
                continue

            if existing_senses:
                for s in existing_senses:
                    client.table("senses").update({
                        "ipa": ipa_val,
                        "updated_at": now_iso
                    }).eq("id", s["id"]).execute()
            else:
                sense_id = f"ipa_{wid[:8]}_{uuid.uuid4().hex[:6]}"
                client.table("senses").insert({
                    "id": sense_id,
                    "word_id": wid,
                    "ipa": ipa_val,
                    "meaning_vi": "",
                    "is_trusted": True,
                    "created_at": now_iso,
                    "updated_at": now_iso
                }).execute()
            updated_count += 1

    return {
        "success": True,
        "total_words": len(unique_words),
        "updated_count": updated_count,
        "message": f"Đã bổ sung phiên âm IPA cho {updated_count}/{len(unique_words)} từ vựng thành công!" if updated_count > 0 else f"Tất cả {len(unique_words)} từ vựng đều đã có phiên âm IPA đầy đủ."
    }


@router.post("/words/ai-verify")
async def ai_verify_user_words(
    payload: AIVerifyRequest = AIVerifyRequest(),
    user: dict = Depends(get_current_user),
    client: Client = Depends(get_system_client)
):
    """
    Chạy xác thực các từ vựng thu thập được của user bằng AI:
    - Quét các từ chưa xác thực (hoặc danh sách từ truyền lên).
    - AI kiểm tra tính hợp lệ, nghĩa tiếng Việt, IPA, cấp độ CEFR.
    - Cập nhật trạng thái xác thực và bổ sung senses nếu thiếu.
    """
    user_id = user.get("sub") or user.get("id")
    if not user_id:
        raise HTTPException(status_code=401, detail="Xác thực người dùng không hợp lệ.")

    assistant = get_ai_vocab_assistant()
    try:
        result = await assistant.verify_user_words(
            user_id=user_id,
            client=client,
            batch_limit=payload.batch_limit or 30,
            specific_words=payload.words
        )
        return result
    except Exception as e:
        logger.error(f"Error during AI word verification: {e}")
        raise HTTPException(status_code=500, detail=f"Lỗi khi chạy AI xác thực từ vựng: {str(e)}")


@router.get("/words/delete-options-count")
async def get_delete_options_count(
    user: dict = Depends(get_current_user),
    client: Client = Depends(get_system_client)
):
    """
    Thống kê số lượng từ theo từng tùy chọn xóa:
    - unverified: số từ chưa được xác thực
    - no_meaning: số từ không có nghĩa hoặc lỗi
    - all: toàn bộ số từ trong kho
    """
    user_id = user.get("sub") or user.get("id")
    if not user_id:
        raise HTTPException(status_code=401, detail="Xác thực người dùng không hợp lệ.")

    assistant = get_ai_vocab_assistant()
    try:
        counts = assistant.get_delete_options_count(user_id=user_id, client=client)
        return counts
    except Exception as e:
        logger.error(f"Error fetching delete counts: {e}")
        raise HTTPException(status_code=500, detail="Không thể lấy thống kê tùy chọn xóa.")


@router.post("/words/delete-by-option")
async def delete_words_by_option(
    payload: DeleteWordsOptionRequest,
    user: dict = Depends(get_current_user),
    client: Client = Depends(get_system_client)
):
    """
    Xóa từ vựng cá nhân theo tùy chọn:
    - 'unverified': Xóa các từ chưa xác thực
    - 'no_meaning': Xóa các từ không có nghĩa / từ lỗi
    - 'all': Xóa hết toàn bộ kho từ vựng
    """
    user_id = user.get("sub") or user.get("id")
    if not user_id:
        raise HTTPException(status_code=401, detail="Xác thực người dùng không hợp lệ.")

    opt = payload.option.strip().lower()
    if opt not in ["unverified", "no_meaning", "all"]:
        raise HTTPException(
            status_code=400,
            detail="Tùy chọn không hợp lệ. Chọn một trong các mục: 'unverified', 'no_meaning', 'all'."
        )

    assistant = get_ai_vocab_assistant()
    try:
        res = assistant.delete_words_by_option(user_id=user_id, option=opt, client=client)
        return res
    except Exception as e:
        logger.error(f"Error deleting words by option '{opt}': {e}")
        raise HTTPException(status_code=500, detail=f"Lỗi khi xóa từ: {str(e)}")


# ── AI PERSONALIZED VOCABULARY PROFICIENCY ANALYSIS ──────────────────────────

@router.get("/profile/ai-analysis")
async def get_user_ai_analysis(
    user: dict = Depends(get_current_user),
    client: Client = Depends(get_system_client)
):
    """
    Lấy kết quả phân tích trình độ từ vựng cá nhân hóa bằng AI đã lưu gần nhất.
    """
    user_id = user.get("sub") or user.get("id")
    if not user_id:
        raise HTTPException(status_code=401, detail="Xác thực người dùng không hợp lệ.")

    assistant = get_ai_vocab_assistant()
    analysis = assistant.get_cached_analysis(user_id=user_id, client=client)
    if not analysis:
        return {"analyzed": False, "data": None}

    return {"analyzed": True, "data": analysis}


@router.post("/profile/ai-analysis")
async def trigger_user_ai_analysis(
    user: dict = Depends(get_current_user),
    client: Client = Depends(get_system_client)
):
    """
    Kích hoạt phân tích AI cá nhân hóa mới:
    - Thu thập toàn bộ dữ liệu từ vựng trong kho
    - Lấy dữ liệu học đúng/sai từ Leitner box và lịch sử làm bài Flashcard
    - Dự đoán trình độ CEFR, vốn từ ước tính, điểm mạnh, điểm yếu
    - Đưa ra đề xuất lộ trình và chủ đề học tập phù hợp
    """
    user_id = user.get("sub") or user.get("id")
    if not user_id:
        raise HTTPException(status_code=401, detail="Xác thực người dùng không hợp lệ.")

    assistant = get_ai_vocab_assistant()
    try:
        analysis = await assistant.analyze_user_proficiency(user_id=user_id, client=client)
        return {"analyzed": True, "data": analysis}
    except Exception as e:
        logger.error(f"Error generating AI profile analysis: {e}")
        raise HTTPException(status_code=500, detail=f"Lỗi khi phân tích AI cá nhân hóa: {str(e)}")





