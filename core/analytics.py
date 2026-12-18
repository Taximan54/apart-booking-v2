"""Аналитика посещений: обезличенные счётчики по дням.

Хранит только агрегированные числа (визиты, живые визиты, просмотры,
клики) в разрезе дня, страницы, объекта и типа действия. Никаких
персональных данных (IP, cookie, имена) не сохраняется.
"""
import sqlite3
import threading
import time
from datetime import datetime, timedelta, timezone

from core.constants import DB_FILE, SETTINGS_FILE
from core.logger import get_logger

logger = get_logger(__name__)

NSK_TZ = timezone(timedelta(hours=7))

# Подстроки User-Agent, по которым считаем, что это бот/краулер/скрипт.
# Проверяем в памяти, никуда не сохраняем.
_BOT_MARKERS = (
    "bot", "crawler", "spider", "yandex", "googlebot", "bingbot", "duckduckbot",
    "baiduspider", "yandexbot", "mail.ru", "uptimerobot", "curl", "wget",
    "python-requests", "python-urllib", "httpx", "go-http-client", "java/",
    "headlesschrome", "phantomjs", "slurp", "facebookexternalhit",
    "telegrambot", "whatsapp", "vkshare", "applebot", "petalbot",
)

# Простая in-memory защита от спама: не более 60 событий в минуту с одного IP
_rate_lock = threading.Lock()
_rate_buckets = {}
_RATE_LIMIT_PER_MIN = 60


def _now_nsk():
    """Текущее время по Новосибирску (UTC+7)."""
    return datetime.now(NSK_TZ)


def _today_nsk() -> str:
    return _now_nsk().strftime("%Y-%m-%d")


def is_bot(user_agent: str) -> bool:
    """True, если User-Agent похож на бота/краулер/скрипт."""
    if not user_agent:
        return False
    ua = user_agent.lower()
    return any(m in ua for m in _BOT_MARKERS)


def rate_limit_exceeded(ip: str) -> bool:
    """In-memory лимит: не более 60 событий в минуту с одного IP. IP не сохраняется."""
    if not ip:
        return False
    now = time.time()
    with _rate_lock:
        bucket = _rate_buckets.get(ip)
        if not bucket or now - bucket[0] > 60:
            _rate_buckets[ip] = (now, 1)
            if len(_rate_buckets) > 5000:
                cutoff = now - 120
                for key in [k for k, v in _rate_buckets.items() if v[0] < cutoff]:
                    _rate_buckets.pop(key, None)
            return False
        window_start, count = bucket
        if count >= _RATE_LIMIT_PER_MIN:
            return True
        _rate_buckets[ip] = (window_start, count + 1)
        return False


def analytics_enabled() -> bool:
    """Включён ли сбор аналитики в настройках сайта (глобально, по основному объекту)."""
    try:
        import json
        with open(SETTINGS_FILE, "r", encoding="utf-8") as f:
            data = json.load(f)
        return data.get("analytics_enabled", True) is not False
    except Exception:
        return True


def _get_conn():
    conn = sqlite3.connect(DB_FILE)
    conn.row_factory = sqlite3.Row
    return conn


_TABLE_SQL = """
CREATE TABLE IF NOT EXISTS analytics_daily (
    date        TEXT NOT NULL,
    metric      TEXT NOT NULL,
    page        TEXT NOT NULL DEFAULT '',
    property_id INTEGER NOT NULL DEFAULT 0,
    event_type  TEXT NOT NULL DEFAULT '',
    count       INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (date, metric, page, property_id, event_type)
)
"""


def ensure_table():
    """Создаёт таблицу аналитики, если её нет."""
    conn = _get_conn()
    try:
        conn.execute(_TABLE_SQL)
        conn.commit()
    finally:
        conn.close()


def classify_property(path: str) -> int:
    """property_id по пути страницы.

    '/'          -> 1 (основной объект)
    '/o/<slug>'  -> id объекта из реестра, иначе 0
    остальное    -> 0
    """
    if not path:
        return 0
    clean = path.split("?", 1)[0].rstrip("/") or "/"
    if clean == "/":
        return 1
    if clean.startswith("/o/"):
        slug = clean[3:].split("/", 1)[0]
        if slug:
            try:
                from core.properties import get_property_by_slug
                prop = get_property_by_slug(slug)
                if prop:
                    return int(prop.get("id", 0) or 0)
            except Exception:
                pass
    return 0


def track_event(metric: str, page: str, event_type: str = "", property_id: int = 0) -> None:
    """Инкремент счётчика за сегодня.

    metric: visit | alive | page_view | click
    page: путь страницы ('/', '/apartments', '/o/dom-u-opernogo')
    event_type: категория действия для click (booking, gallery, nav, ...) или ''
    property_id: 0 если не привязано к объекту
    """
    if metric not in ("visit", "alive", "page_view", "click"):
        return
    date = _today_nsk()
    pid = int(property_id or 0)
    page = (page or "")[:200]
    event_type = (event_type or "")[:80]
    conn = _get_conn()
    try:
        conn.execute(_TABLE_SQL)
        conn.execute(
            """
            INSERT INTO analytics_daily (date, metric, page, property_id, event_type, count)
            VALUES (?, ?, ?, ?, ?, 1)
            ON CONFLICT(date, metric, page, property_id, event_type)
            DO UPDATE SET count = count + 1
            """,
            (date, metric, page, pid, event_type),
        )
        conn.commit()
    except Exception as e:
        logger.warning("analytics track_event error: %s", e)
    finally:
        conn.close()


def get_summary(days: int = 7) -> dict:
    """Сводка за период.

    Возвращает словарь:
      days, visits, alive_visits, alive_percent, page_views, clicks,
      by_day:        [{date, visits, alive}, ...]  (все дни периода, даже с нулями)
      by_property:   [{property_id, visits, alive}, ...]
      by_event_type: [{event_type, count}, ...]
    """
    days = max(1, min(int(days or 7), 365))
    today = _now_nsk().date()
    start = (today - timedelta(days=days - 1)).strftime("%Y-%m-%d")
    end = today.strftime("%Y-%m-%d")

    conn = _get_conn()
    try:
        conn.execute(_TABLE_SQL)
        rows = conn.execute(
            """
            SELECT date, metric, property_id, event_type, SUM(count) AS c
            FROM analytics_daily
            WHERE date >= ? AND date <= ?
            GROUP BY date, metric, property_id, event_type
            """,
            (start, end),
        ).fetchall()
    finally:
        conn.close()

    visits = 0
    alive = 0
    page_views = 0
    clicks = 0
    by_day = {}
    by_prop = {}
    by_event = {}

    for row in rows:
        d = row["date"]
        m = row["metric"]
        c = int(row["c"] or 0)
        pid = int(row["property_id"] or 0)
        ev = row["event_type"] or ""

        if m == "visit":
            visits += c
            by_day.setdefault(d, {"date": d, "visits": 0, "alive": 0})["visits"] += c
            by_prop.setdefault(pid, {"property_id": pid, "visits": 0, "alive": 0})["visits"] += c
        elif m == "alive":
            alive += c
            by_day.setdefault(d, {"date": d, "visits": 0, "alive": 0})["alive"] += c
            by_prop.setdefault(pid, {"property_id": pid, "visits": 0, "alive": 0})["alive"] += c
        elif m == "page_view":
            page_views += c
        elif m == "click":
            clicks += c
            if ev:
                by_event[ev] = by_event.get(ev, 0) + c

    day_list = []
    for i in range(days):
        d = (today - timedelta(days=days - 1 - i)).strftime("%Y-%m-%d")
        day_list.append(by_day.get(d, {"date": d, "visits": 0, "alive": 0}))

    return {
        "days": days,
        "visits": visits,
        "alive_visits": alive,
        "alive_percent": round(alive * 100.0 / visits, 1) if visits else 0.0,
        "page_views": page_views,
        "clicks": clicks,
        "by_day": day_list,
        "by_property": sorted(by_prop.values(), key=lambda x: (-x["visits"], x["property_id"])),
        "by_event_type": sorted(
            [{"event_type": k, "count": v} for k, v in by_event.items()],
            key=lambda x: -x["count"],
        ),
    }