"""Точка входа: приложение FastAPI, подключение роутеров, запуск и остановка."""
import asyncio
from aiogram.exceptions import TelegramNetworkError
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from core.runtime import bot, dp, BOT_ENABLED
from core.noindex import setup_noindex
from config import BASE_URL
from core.ical_sync import ical_sync_loop
from core.scheduler import send_notifications
from core.payment_timeout import expire_unpaid_loop
from core.retention import retention_loop
from core.monitoring import watchdog_loop
from routers import pages, admin_auth, pricing, content, photos, contracts, bookings, signing_api, ical, properties, monitoring, chat, setup, admin_users, staff, analytics
from services.booking_service import init_db
from core.logger import get_logger
import core.telegram_callbacks  # noqa: F401  (регистрирует обработчики кнопок Telegram на dp)

logger = get_logger(__name__)

try:
    import pillow_heif
    pillow_heif.register_heif_opener()  # чтобы Image.open() понимал .heic/.heif с iPhone
except ImportError:
    logger.warning("pillow-heif не установлен — фото паспорта в формате HEIC (iPhone) "
          "не будут прикрепляться. Установите: pip install pillow-heif --break-system-packages")

init_db()

app = FastAPI()
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])
app.mount("/static", StaticFiles(directory="static"), name="static")
setup_noindex(app)   # только если в .env задано NOINDEX=1 (тестовые копии)



app.include_router(pages.router)
app.include_router(admin_auth.router)
app.include_router(admin_users.router)   # роли и сотрудники (вход сотрудников, /api/admin/users, /roles, /me)
app.include_router(pricing.router)
app.include_router(content.router)
app.include_router(photos.router)
app.include_router(contracts.router)
app.include_router(bookings.router)
app.include_router(signing_api.router)
app.include_router(ical.router)
app.include_router(properties.router)
app.include_router(monitoring.router)
app.include_router(chat.router)
app.include_router(setup.router)
app.include_router(staff.router)   # экран «Сегодня» для горничной + учёт уборки
app.include_router(analytics.router)   # аналитика посещений: /api/track (публичный) + /api/admin/analytics (владелец)

# =====================================================
# STARTUP / SHUTDOWN
# =====================================================

@app.on_event("startup")
async def startup():
    logger.info("APPLICATION STARTED")
    async def safe_polling():
        while True:
            try:
                # handle_signals=False: иначе aiogram перехватывает SIGTERM у uvicorn, и сервис при остановке
                # не завершается, пока systemd не убьёт его через 90 секунд (так было при каждом перезапуске)
                await dp.start_polling(bot, handle_signals=False)
            except TelegramNetworkError as e:
                # Telegram с сервера часто недоступен (сетевые блокировки): это ожидаемо,
                # поэтому одна короткая строка без длинного трейсбека.
                logger.warning("Telegram недоступен, повтор через 30 сек: %s", e)
                await asyncio.sleep(30)
            except Exception as e:
                logger.error("Bot polling error: " + str(e), exc_info=True)
                await asyncio.sleep(30)
    if BOT_ENABLED:
        asyncio.create_task(safe_polling())
    else:
        logger.info("BOT_TOKEN не задан — Telegram-бот не запускается (сайт работает как обычно)")
    if not BASE_URL:
        logger.warning("BASE_URL не задан в .env — ссылки на подписание договора в письмах будут без адреса сайта!")
    asyncio.create_task(send_notifications())
    asyncio.create_task(ical_sync_loop())
    asyncio.create_task(expire_unpaid_loop())   # автоотмена броней, за которые не подтверждена оплата
    asyncio.create_task(retention_loop())       # упаковка/удаление данных броней по срокам хранения (по умолчанию выключено)
    asyncio.create_task(watchdog_loop())       # мониторинг сбоев: письма админу, если что-то перестало работать
    logger.info("SCHEDULER STARTED")

@app.on_event("shutdown")
async def shutdown():
    logger.info("APPLICATION STOPPED")
    await bot.session.close()


# --- Совместимость -------------------------------------------------------
# Раньше весь код жил в main.py. Если где-то (например, в handlers/ или services/)
# встречается `from main import имя`, оно по-прежнему работает: имя ищется в новых модулях.
import importlib as _importlib
_COMPAT_MODULES = ['core.runtime', 'core.models', 'core.constants', 'core.auth', 'core.mailer', 'core.contract_docs', 'core.signing', 'core.emails', 'core.ical', 'core.ical_sync', 'core.properties', 'core.data_store', 'core.db', 'routers.pages', 'routers.admin_auth', 'routers.pricing', 'routers.content', 'routers.photos', 'core.backup', 'core.passports', 'routers.contracts', 'routers.bookings', 'core.validators', 'routers.signing_api', 'core.telegram_callbacks', 'core.scheduler', 'routers.staff', 'core.staff_repo', 'routers.analytics', 'core.analytics']
def __getattr__(name):
    for _m in _COMPAT_MODULES:
        _mod = _importlib.import_module(_m)
        if hasattr(_mod, name):
            return getattr(_mod, name)
    raise AttributeError(f"module 'main' has no attribute {name!r}")