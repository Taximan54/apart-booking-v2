"""Роутер аналитики: публичный приём событий и админская сводка."""
from fastapi import APIRouter, Depends, Header, HTTPException, Request
from pydantic import BaseModel

from core.analytics import (
    analytics_enabled,
    classify_property,
    ensure_table,
    get_summary,
    is_bot,
    rate_limit_exceeded,
    track_event,
)
from core.auth import require_admin
from core.logger import get_logger

logger = get_logger(__name__)
router = APIRouter()


class TrackEvent(BaseModel):
    metric: str = ""
    page: str = ""
    event_type: str = ""
    property_id: int = 0


@router.post("/api/track")
async def api_track(
    event: TrackEvent,
    request: Request,
    user_agent: str = Header(default="", alias="User-Agent"),
):
    """Публичный приём события аналитики.

    Отсев ботов по User-Agent (в памяти), лимит по IP (в памяти).
    Никакие персональные данные не сохраняются.
    """
    if not analytics_enabled():
        return {"ok": False, "reason": "disabled"}

    ua = user_agent or ""
    if is_bot(ua):
        return {"ok": False, "reason": "bot"}

    ip = ""
    try:
        ip = (request.client.host if request and request.client else "") or ""
    except Exception:
        pass
    if rate_limit_exceeded(ip):
        return {"ok": False, "reason": "rate_limit"}

    metric = (event.metric or "").strip()
    if metric not in ("visit", "alive", "page_view", "click"):
        raise HTTPException(status_code=400, detail="Неизвестный тип события")

    page = (event.page or "").strip() or "/"
    event_type = (event.event_type or "").strip()

    pid = int(event.property_id or 0)
    if not pid:
        pid = classify_property(page)

    track_event(metric, page, event_type, pid)
    return {"ok": True}


@router.get("/api/admin/analytics")
async def api_admin_analytics(days: int = 7, _admin=Depends(require_admin)):
    """Сводка аналитики за период. Только владелец."""
    ensure_table()
    return get_summary(days=days)