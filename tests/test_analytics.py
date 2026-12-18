"""Тесты аналитики посещений: приём событий, отсев ботов, сводка, права доступа.

Боевой /data/bookings.db не трогаем: подменяем DB_FILE и SETTINGS_FILE
на временные файлы через monkeypatch.
"""
import json
import sqlite3

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from core import analytics
from core.auth import make_token
from routers import analytics as analytics_router


@pytest.fixture
def temp_db(tmp_path, monkeypatch):
    """Временная БД для аналитики (не трогаем боевой /data/bookings.db)."""
    db_file = tmp_path / "test_bookings.db"
    monkeypatch.setattr(analytics, "DB_FILE", str(db_file))
    analytics.ensure_table()
    yield str(db_file)


@pytest.fixture
def temp_settings(tmp_path, monkeypatch):
    """Временный settings.json для проверки analytics_enabled."""
    settings_file = tmp_path / "settings.json"
    monkeypatch.setattr(analytics, "SETTINGS_FILE", str(settings_file))
    return settings_file


@pytest.fixture
def client(temp_db, temp_settings):
    """Минимальное приложение с роутером аналитики."""
    app = FastAPI()
    app.include_router(analytics_router.router)
    return TestClient(app)


@pytest.fixture
def owner_token():
    """Токен владельца (старый формат, без login)."""
    return make_token()


# ===== Тесты core.analytics =====

def test_track_event_inserts_and_increments(temp_db):
    analytics.track_event("visit", "/", "", 0)
    analytics.track_event("visit", "/", "", 0)
    analytics.track_event("alive", "/", "", 0)
    analytics.track_event("page_view", "/", "", 0)
    analytics.track_event("click", "/", "booking", 0)

    conn = sqlite3.connect(temp_db)
    rows = conn.execute(
        "SELECT metric, SUM(count) FROM analytics_daily GROUP BY metric"
    ).fetchall()
    conn.close()

    result = dict(rows)
    assert result["visit"] == 2
    assert result["alive"] == 1
    assert result["page_view"] == 1
    assert result["click"] == 1


def test_track_event_ignores_unknown_metric(temp_db):
    analytics.track_event("unknown", "/", "", 0)
    conn = sqlite3.connect(temp_db)
    count = conn.execute("SELECT COUNT(*) FROM analytics_daily").fetchone()[0]
    conn.close()
    assert count == 0


def test_is_bot_detects_known_bots():
    assert analytics.is_bot("Mozilla/5.0 (compatible; Googlebot/2.1)")
    assert analytics.is_bot("YandexBot/3.0")
    assert analytics.is_bot("python-requests/2.31")
    assert analytics.is_bot("curl/7.68.0")


def test_is_bot_allows_browsers():
    assert not analytics.is_bot(
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"
    )
    assert not analytics.is_bot(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)"
    )
    assert not analytics.is_bot("")


def test_classify_property_root():
    assert analytics.classify_property("/") == 1
    assert analytics.classify_property("/?foo=bar") == 1


def test_classify_property_other():
    assert analytics.classify_property("/apartments") == 0
    assert analytics.classify_property("/static/index.html") == 0


def test_classify_property_object_slug(monkeypatch):
    def fake_slug(slug):
        if slug == "dom-u-opernogo":
            return {"id": 2, "active": True}
        return None

    import core.properties
    monkeypatch.setattr(core.properties, "get_property_by_slug", fake_slug)
    assert analytics.classify_property("/o/dom-u-opernogo") == 2
    assert analytics.classify_property("/o/unknown") == 0


def test_get_summary_empty(temp_db):
    result = analytics.get_summary(days=7)
    assert result["visits"] == 0
    assert result["alive_visits"] == 0
    assert result["alive_percent"] == 0.0
    assert result["page_views"] == 0
    assert result["clicks"] == 0
    assert len(result["by_day"]) == 7


def test_get_summary_with_events(temp_db):
    analytics.track_event("visit", "/", "", 0)
    analytics.track_event("visit", "/", "", 0)
    analytics.track_event("alive", "/", "", 0)
    analytics.track_event("page_view", "/", "", 0)
    analytics.track_event("click", "/", "booking", 0)
    analytics.track_event("click", "/", "gallery", 0)

    result = analytics.get_summary(days=7)
    assert result["visits"] == 2
    assert result["alive_visits"] == 1
    assert result["alive_percent"] == 50.0
    assert result["page_views"] == 1
    assert result["clicks"] == 2
    assert len(result["by_event_type"]) == 2


def test_analytics_enabled_default(temp_settings):
    assert analytics.analytics_enabled() is True


def test_analytics_enabled_false(temp_settings):
    temp_settings.write_text(json.dumps({"analytics_enabled": False}))
    assert analytics.analytics_enabled() is False


def test_analytics_enabled_true(temp_settings):
    temp_settings.write_text(json.dumps({"analytics_enabled": True}))
    assert analytics.analytics_enabled() is True


# ===== Тесты роутера =====

def test_api_track_ok(client, temp_settings):
    temp_settings.write_text(json.dumps({"analytics_enabled": True}))
    r = client.post(
        "/api/track",
        json={"metric": "visit", "page": "/", "event_type": "", "property_id": 0},
    )
    assert r.status_code == 200
    assert r.json()["ok"] is True


def test_api_track_disabled(client, temp_settings):
    temp_settings.write_text(json.dumps({"analytics_enabled": False}))
    r = client.post(
        "/api/track",
        json={"metric": "visit", "page": "/", "event_type": "", "property_id": 0},
    )
    assert r.status_code == 200
    assert r.json()["ok"] is False
    assert r.json()["reason"] == "disabled"


def test_api_track_bot_filtered(client, temp_settings):
    temp_settings.write_text(json.dumps({"analytics_enabled": True}))
    r = client.post(
        "/api/track",
        json={"metric": "visit", "page": "/", "event_type": "", "property_id": 0},
        headers={"User-Agent": "Googlebot/2.1"},
    )
    assert r.status_code == 200
    assert r.json()["ok"] is False
    assert r.json()["reason"] == "bot"


def test_api_track_unknown_metric(client, temp_settings):
    temp_settings.write_text(json.dumps({"analytics_enabled": True}))
    r = client.post(
        "/api/track",
        json={"metric": "invalid", "page": "/", "event_type": "", "property_id": 0},
    )
    assert r.status_code == 400


def test_api_admin_analytics_requires_token(client):
    r = client.get("/api/admin/analytics")
    assert r.status_code == 401


def test_api_admin_analytics_owner(client, owner_token, temp_settings):
    temp_settings.write_text(json.dumps({"analytics_enabled": True}))
    r = client.get(
        "/api/admin/analytics?days=7",
        headers={"Authorization": "Bearer " + owner_token},
    )
    assert r.status_code == 200
    data = r.json()
    assert "visits" in data
    assert "alive_visits" in data
    assert "by_day" in data