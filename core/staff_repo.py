"""Экран «Сегодня» для горничной: таблица cleaning (фото до/после + время) и выборка задач на сегодня."""
import os
import sqlite3
import time
from typing import Optional

from services.booking_service import get_connection, db_lock

CLEANING_DIR = "/data/cleaning"


def init_cleaning_table() -> None:
    """Создаёт папку и таблицу cleaning, если их нет. Idempotent — можно вызывать при каждом импорте."""
    os.makedirs(CLEANING_DIR, exist_ok=True)
    with get_connection() as conn:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS cleaning (
                booking_id INTEGER PRIMARY KEY,
                property_id INTEGER,
                started_at TEXT,
                start_photo TEXT,
                finished_at TEXT,
                finish_photo TEXT
            )
        """)
        conn.commit()


def get_cleaning(booking_id: int) -> Optional[dict]:
    with get_connection() as conn:
        row = conn.execute("SELECT * FROM cleaning WHERE booking_id = ?", (booking_id,)).fetchone()
        return dict(row) if row else None


def _ensure_row(booking_id: int, property_id: int) -> None:
    with get_connection() as conn:
        conn.execute(
            "INSERT OR IGNORE INTO cleaning (booking_id, property_id) VALUES (?, ?)",
            (booking_id, property_id),
        )
        conn.commit()


def start_cleaning(booking_id: int, property_id: int, photo_filename: str) -> dict:
    """Записывает время и фото начала уборки. Повторный вызов перезаписывает (горничная может переснять)."""
    _ensure_row(booking_id, property_id)
    with db_lock:
        with get_connection() as conn:
            now = time.strftime("%Y-%m-%d %H:%M:%S")
            conn.execute(
                "UPDATE cleaning SET started_at = ?, start_photo = ? WHERE booking_id = ?",
                (now, photo_filename, booking_id),
            )
            conn.commit()
    return get_cleaning(booking_id)


def finish_cleaning(booking_id: int, property_id: int, photo_filename: str) -> dict:
    """Записывает время и фото окончания уборки. Повторный вызов перезаписывает."""
    _ensure_row(booking_id, property_id)
    with db_lock:
        with get_connection() as conn:
            now = time.strftime("%Y-%m-%d %H:%M:%S")
            conn.execute(
                "UPDATE cleaning SET finished_at = ?, finish_photo = ? WHERE booking_id = ?",
                (now, photo_filename, booking_id),
            )
            conn.commit()
    return get_cleaning(booking_id)


def save_cleaning_photo(content: bytes, booking_id: int, slot: str) -> str:
    """Сохраняет фото уборки. slot = 'start' | 'finish'. Возвращает имя файла.

    Фото приходят уже сжатыми с телефона (клиентская сторона уменьшает до 1200px JPEG).
    """
    os.makedirs(CLEANING_DIR, exist_ok=True)
    filename = f"clean_{booking_id}_{slot}_{int(time.time())}.jpg"
    path = os.path.join(CLEANING_DIR, filename)
    with open(path, "wb") as f:
        f.write(content)
    return filename


def get_cleaning_photo_path(filename: str) -> Optional[str]:
    """Возвращает полный путь к фото уборки или None.

    Защита от path traversal: разрешены только basename, без слэшей и '..'.
    """
    if not filename or "/" in filename or "\\" in filename or ".." in filename:
        return None
    path = os.path.join(CLEANING_DIR, filename)
    return path if os.path.exists(path) else None


def get_today_bookings(property_id: int, today_iso: str) -> list:
    """Заезды и выезды на указанную дату для объекта. Только подтверждённые брони.

    Отменённые и «ждут оплаты» не показываем — горничной нет смысла мыть под гостя,
    который не приедет.
    """
    with get_connection() as conn:
        rows = conn.execute("""
            SELECT id, property_id, username,
                   COALESCE(guests_count, guests, 0) AS guests_count,
                   guest_name,
                   check_in, check_out, status
            FROM bookings
            WHERE property_id = ?
              AND status IN ('confirmed', 'fully_paid')
              AND (check_in = ? OR check_out = ?)
            ORDER BY check_out DESC, check_in ASC
        """, (property_id, today_iso, today_iso)).fetchall()
        return [dict(r) for r in rows]