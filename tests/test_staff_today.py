"""Экран «Сегодня» для горничной: таблица cleaning, фото до/после, выборка задач на сегодня."""
import sqlite3
from datetime import date

import pytest

from core import staff_repo


@pytest.fixture
def temp_db(tmp_path, monkeypatch):
    """Подменяет get_connection и CLEANING_DIR на временные; создаёт таблицы bookings и cleaning."""
    db_path = tmp_path / "test.db"
    clean_dir = tmp_path / "cleaning"
    clean_dir.mkdir()

    def fake_get_connection():
        conn = sqlite3.connect(str(db_path))
        conn.row_factory = sqlite3.Row
        return conn

    monkeypatch.setattr(staff_repo, "get_connection", fake_get_connection)
    monkeypatch.setattr(staff_repo, "CLEANING_DIR", str(clean_dir))

    # Таблица bookings — минимально нужные поля
    with fake_get_connection() as conn:
        conn.execute("""
            CREATE TABLE bookings (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                property_id INTEGER DEFAULT 1,
                username TEXT,
                check_in TEXT,
                check_out TEXT,
                guests INTEGER,
                guests_count INTEGER,
                guest_name TEXT,
                status TEXT DEFAULT 'confirmed'
            )
        """)
        conn.commit()

    staff_repo.init_cleaning_table()
    return db_path, clean_dir, fake_get_connection


def _insert_booking(db_path, ref, check_in, check_out, status="confirmed", guest_name="Гость", guests=2, property_id=1):
    conn = sqlite3.connect(str(db_path))
    conn.execute(
        "INSERT INTO bookings (property_id, username, check_in, check_out, guests, guests_count, guest_name, status) "
        "VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        (property_id, ref, check_in, check_out, guests, guests, guest_name, status),
    )
    conn.commit()
    conn.close()


def test_init_cleaning_table_creates(temp_db):
    db_path, _, fake_conn = temp_db
    with fake_conn() as conn:
        row = conn.execute("SELECT name FROM sqlite_master WHERE type='table' AND name='cleaning'").fetchone()
        assert row is not None


def test_start_and_finish_cleaning(temp_db):
    db_path, _, _ = temp_db
    _insert_booking(db_path, "GP-AAA111", "2026-12-02", "2026-12-03")

    result = staff_repo.start_cleaning(1, 1, "start.jpg")
    assert result["started_at"]
    assert result["start_photo"] == "start.jpg"
    assert result["finished_at"] is None

    result = staff_repo.finish_cleaning(1, 1, "finish.jpg")
    assert result["finished_at"]
    assert result["finish_photo"] == "finish.jpg"


def test_get_cleaning_returns_none_for_unknown(temp_db):
    assert staff_repo.get_cleaning(999) is None


def test_save_cleaning_photo(temp_db):
    _, clean_dir, _ = temp_db
    filename = staff_repo.save_cleaning_photo(b"data", 5, "start")
    assert "5" in filename and "start" in filename
    assert (clean_dir / filename).exists()


def test_get_cleaning_photo_path_rejects_traversal(temp_db):
    _, clean_dir, _ = temp_db
    assert staff_repo.get_cleaning_photo_path("../etc/passwd") is None
    assert staff_repo.get_cleaning_photo_path("a/b.jpg") is None
    assert staff_repo.get_cleaning_photo_path("") is None
    (clean_dir / "ok.jpg").write_bytes(b"fake")
    assert staff_repo.get_cleaning_photo_path("ok.jpg") is not None


def test_get_today_bookings_only_confirmed_and_fully_paid(temp_db):
    db_path, _, _ = temp_db
    today = date.today().strftime("%Y-%m-%d")
    _insert_booking(db_path, "GP-CONF", today, today, status="confirmed")
    _insert_booking(db_path, "GP-CANC", today, today, status="cancelled")
    _insert_booking(db_path, "GP-WAIT", today, today, status="waiting_payment")
    _insert_booking(db_path, "GP-PAID", today, today, status="fully_paid")

    refs = [b["username"] for b in staff_repo.get_today_bookings(1, today)]
    assert "GP-CONF" in refs and "GP-PAID" in refs
    assert "GP-CANC" not in refs and "GP-WAIT" not in refs


def test_get_today_bookings_filtered_by_property(temp_db):
    db_path, _, _ = temp_db
    today = date.today().strftime("%Y-%m-%d")
    _insert_booking(db_path, "GP-P1", today, today, property_id=1)
    _insert_booking(db_path, "GP-P2", today, today, property_id=2)

    p1 = [b["username"] for b in staff_repo.get_today_bookings(1, today)]
    p2 = [b["username"] for b in staff_repo.get_today_bookings(2, today)]
    assert "GP-P1" in p1 and "GP-P2" not in p1
    assert "GP-P2" in p2 and "GP-P1" not in p2


def test_cleaning_is_idempotent_on_repeat_start(temp_db):
    db_path, _, _ = temp_db
    _insert_booking(db_path, "GP-AAA111", "2026-12-02", "2026-12-03")

    staff_repo.start_cleaning(1, 1, "first.jpg")
    staff_repo.start_cleaning(1, 1, "second.jpg")
    result = staff_repo.get_cleaning(1)
    assert result["start_photo"] == "second.jpg"  # повторная загрузка перезаписала