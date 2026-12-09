"""API: экран «Сегодня» для горничной, учёт уборки (фото до/после, время)."""
import os
from datetime import datetime, timezone, timedelta

from fastapi import APIRouter, Depends, HTTPException, UploadFile, File
from fastapi.responses import HTMLResponse, Response

from core.auth import require_permission, user_has_permission
from core.staff_repo import (
    get_cleaning,
    start_cleaning,
    finish_cleaning,
    save_cleaning_photo,
    get_cleaning_photo_path,
    get_today_bookings,
    init_cleaning_table,
)
from core.data_store import get_site_settings_dict
from core.properties import admin_property_id
from core.logger import get_logger

logger = get_logger(__name__)

router = APIRouter()

# Создаём таблицу cleaning и папку /data/cleaning при импорте (idempotent)
try:
    init_cleaning_table()
except Exception as e:
    logger.warning("Не удалось инициализировать таблицу cleaning: %s", e)


def _today_for_property(property_id: int) -> str:
    """«Сегодня» по часовому поясу объекта из настроек (timezone_offset, по умолчанию +7 Новосибирск).

    ВАЖНО: нельзя использовать date.today() — сервер в UTC, и в Новосибирске
    полночь наступает на 7 часов раньше, чем на сервере.
    """
    try:
        settings = get_site_settings_dict(property_id)
        offset = int(settings.get("timezone_offset", 7))
    except Exception:
        offset = 7
    tz = timezone(timedelta(hours=offset))
    return datetime.now(tz).strftime("%Y-%m-%d")


def _clean_public(c: dict) -> dict:
    """Публичное представление уборки для страницы — без служебных полей."""
    return {
        "started_at": c.get("started_at"),
        "finished_at": c.get("finished_at"),
        "has_start_photo": bool(c.get("start_photo")),
        "has_finish_photo": bool(c.get("finish_photo")),
    }


@router.get("/staff/today", response_class=HTMLResponse)
async def staff_today_page():
    """Простая страница для горничной. Отдаём static/staff-today.html.
    Заголовки Cache-Control отключают кэш, чтобы телефон всегда подтягивал свежую версию.
    """
    path = os.path.join("static", "staff-today.html")
    if os.path.exists(path):
        with open(path, "r", encoding="utf-8") as f:
            return HTMLResponse(
                f.read(),
                headers={
                    "Cache-Control": "no-cache, no-store, must-revalidate",
                    "Pragma": "no-cache",
                    "Expires": "0",
                },
            )
    return HTMLResponse("<h1>Страница в разработке</h1>", status_code=503)


@router.get("/api/staff/today")
async def get_staff_today(
    user=Depends(require_permission("today")),
    property_id: int = Depends(admin_property_id),
):
    """Список задач на сегодня: заезды и выезды. Имя гостя — только с правом today.guest_name."""
    can_see_name = user_has_permission(user, "today.guest_name")
    today = _today_for_property(property_id)
    bookings = get_today_bookings(property_id, today)
    result = []
    for b in bookings:
        is_checkout = (b["check_out"] == today)
        is_checkin = (b["check_in"] == today)
        kind = "both" if (is_checkout and is_checkin) else ("checkout" if is_checkout else "checkin")
        c = get_cleaning(b["id"]) or {}
        result.append({
            "booking_id": b["id"],
            "ref": b.get("username") or f"#{b['id']}",
            "kind": kind,
            "check_in": b["check_in"],
            "check_out": b["check_out"],
            "guests_count": b.get("guests_count") or 0,
            "guest_name": (b.get("guest_name") or "Гость") if can_see_name else "Гость",
            "cleaning": _clean_public(c),
        })
    return {"today": today, "property_id": property_id, "items": result}


@router.post("/api/staff/today/{booking_id}/start")
async def start_cleaning_api(
    booking_id: int,
    file: UploadFile = File(...),
    user=Depends(require_permission("today")),
    property_id: int = Depends(admin_property_id),
):
    """Фото «до уборки» + отметка времени. Повторная загрузка перезаписывает."""
    if not file.filename:
        raise HTTPException(400, "Файл не передан")
    content = await file.read()
    if len(content) > 15 * 1024 * 1024:
        raise HTTPException(400, "Фото больше 15 МБ")
    filename = save_cleaning_photo(content, booking_id, "start")
    result = start_cleaning(booking_id, property_id, filename)
    return {"ok": True, "cleaning": _clean_public(result)}


@router.post("/api/staff/today/{booking_id}/finish")
async def finish_cleaning_api(
    booking_id: int,
    file: UploadFile = File(...),
    user=Depends(require_permission("today")),
    property_id: int = Depends(admin_property_id),
):
    """Фото «после уборки» + отметка времени. Повторная загрузка перезаписывает."""
    if not file.filename:
        raise HTTPException(400, "Файл не передан")
    content = await file.read()
    if len(content) > 15 * 1024 * 1024:
        raise HTTPException(400, "Фото больше 15 МБ")
    filename = save_cleaning_photo(content, booking_id, "finish")
    result = finish_cleaning(booking_id, property_id, filename)
    return {"ok": True, "cleaning": _clean_public(result)}


@router.get("/api/admin/cleaning/{booking_id}")
async def get_cleaning_info(
    booking_id: int,
    user=Depends(require_permission("bookings.view")),
):
    """Данные уборки для модалки брони в админке: времена и наличие фото."""
    c = get_cleaning(booking_id)
    if not c:
        return {"booking_id": booking_id, "exists": False}
    return {
        "booking_id": booking_id,
        "exists": True,
        **_clean_public(c),
    }


@router.get("/api/admin/cleaning/{booking_id}/{slot}")
async def get_cleaning_photo(
    booking_id: int,
    slot: str,
    user=Depends(require_permission("bookings.view")),
):
    """Просмотр фото уборки из админки. slot = start | finish."""
    if slot not in ("start", "finish"):
        raise HTTPException(400, "slot = start | finish")
    c = get_cleaning(booking_id)
    if not c:
        raise HTTPException(404, "Уборка не найдена")
    filename = c.get("start_photo") if slot == "start" else c.get("finish_photo")
    if not filename:
        raise HTTPException(404, "Фото не загружено")
    path = get_cleaning_photo_path(filename)
    if not path:
        raise HTTPException(404, "Файл не найден")
    with open(path, "rb") as f:
        data = f.read()
    return Response(content=data, media_type="image/jpeg", headers={"Cache-Control": "no-store"})