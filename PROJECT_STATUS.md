PROJECT STATUS — Городская Пауза (CityPause)

Обновлено: 10 декабря 2026. Файл для переноса контекста в новый чат. Хранится локально у Max: C:\Users\HP\OneDrive\Desktop\IA\apart-project\PROJECT_STATUS.txt. Claude больше не используется как основной инструмент — вся работа идёт в текущем чате. Статус обновляется по просьбе Max: ассистент сам собирает новую версию целиком. Код НЕ грузить в статус: он часто меняется и лежит в git у Max. В чат прикладывать только файлы, нужные для текущей задачи (таблица «Какие файлы прикладывать» ниже). Чат нужно переносить в новый, когда он начинает тормозить: при переезде прикрепить этот файл первым сообщением.

Суть проекта (коротко)

Система бронирования и управления посуточной арендой: сайт для гостей + админка владельца. Гость выбирает даты на сайте, видит цену, вводит данные, платит по СБП (подтверждение оплаты вручную), онлайн подписывает договор по персональной ссылке (простая электронная подпись), загружает фото паспорта (с водяным знаком), получает инструкцию по заселению. Владелец управляет всем из админки: цены, фото, тексты, брони, договоры, календари площадок, акции, оформление. Календари Авито, Яндекс Путешествий и Суточно.ру синхронизируются по iCal, чтобы не было двойных броней. Несколько объектов (квартир) в одной системе, каталог /apartments. Долгосрочный план: white-label — продажа сервиса другим арендодателям.

Кто владелец и что это за проект

Max — самозанятый, сдаёт квартиру-студию посуточно в Новосибирске под брендом «Городская Пауза» (citypause.ru). Не профессиональный разработчик, работает через чат (часто диктует голосом), деплоит сам по SSH. Общение — на русском. Объекты: № 1 «Городская Пауза» (основной) и № 2 «Дом у Оперного». Max тестировал на объекте № 2 каталог и минимальный срок (работает). Площадки Max: Авито, Яндекс Путешествия и Суточно.ру — все подключены по iCal. Telegram-бот на паузе (сетевые блокировки), основной канал уведомлений — email.

Бизнес-модель white-label (решения Max)
Отдельная установка на каждого клиента: свой сервер (~400 ₽/мес) и свой домен, стоимость сервера закладывается в абонентскую плату (ориентир Max: 1–2 тыс. ₽/мес для небольшого числа квартир). Все квартиры одного клиента живут на одном домене: /apartments и /o/<адрес>. Два тарифа: (1) клиент настраивает сам по инструкции; (2) «под ключ»: Max настраивает всё за него (клиент сам задаёт пароль админа и пароль архивов).
Шаблон для клиента: пустая копия проекта без данных Max, с заглушками-памятками, общим шаблоном договора, инструкцией. Перед созданием пустой копии для тестов: заглушки-памятки, чек-лист (есть), кнопка «сбросить к заводским», og-image, список ключей .env.

Инфраструктура
VPS Ubuntu (хост Taximan54.com), nginx + certbot, systemd-сервис apart, проект в /app, venv /app/.venv, данные в /data (БД bookings.db, JSON-настройки, фото, договоры, копии). /data и config.py в git не входят.
Время файлов на сервере — UTC. Расписание и тексты — по Новосибирску (now_nsk). На сервере нельзя писать в /tmp, временные файлы — в ~/.
/app/.env (EnvironmentFile): MAIL_PASSWORD, MAIL_FROM, MAIL_ADMIN. Необязательные: MAIL_FROM_NAME, MAIL_SMTP_HOST, MAIL_SMTP_PORT. .env в тесты не попадает.
nginx: /etc/nginx/sites-enabled/apart (копия: /root/apart.nginx.bak). Раздаётся только /data/photos/. uvicorn слушает 127.0.0.1 (копия: /root/apart.service.bak). ufw выключен.
Деплой: Windows → git add … && git commit -m "…" && git push; на сервере cd /app && git pull && systemctl restart apart. Менялся .py — рестарт обязателен. Только статика — не обязателен.
Тесты: cd /app && .venv/bin/python -m pytest -q tests. Последний подтверждённый результат (10 декабря): 363 passed, 1 skipped, 19 warnings. В .venv есть pypdf, httpx, pyzipper.
conftest.py в корне: подмена contract_settings.json, блокировка отправки писем, подмена папки архивов и retention.json.
Резервные копии (core/backup.py): три вида, зашифрованы AES (pyzipper). Основная (ежедневно, 14 шт., ~43 КБ), Документы (раз в 14 дней, 3 шт., ~11 МБ), Фото квартир (раз в 30 дней, 2 шт., ~23 МБ). Интервалы и сроки настраиваются в админке. Создание в потоке (asyncio.to_thread).
Журнал: journalctl -u apart -n 60 --no-pager.
Staging нет: Max тестирует сразу на проде.
Откат: git revert HEAD или git reset --hard.
UptimeRobot: монитор на https://citypause.ru/health/deep каждые 5 минут (HEAD/GET).
VPN (Happ): через Францию зависает, через Швецию работает.

Стиль работы с Max (ВАЖНО)
Простыми словами, коротко, по-русски; не разработчик. После выдачи файлов всегда сразу команды деплоя, с ожидаемым числом тестов.
Файлы выдавать ВСЕГДА ЦЕЛИКОМ. Max не любит «найди-замени». В каждом ответе первой строкой писать: "Файл: путь/имя.py — заменить целиком".
Правило (с 10 декабря): СНАЧАЛА ПЛАН И СОГЛАСОВАНИЕ, ПОТОМ КОД. Никаких «вот файлы, замени». Сначала ассистент описывает, что и как будет меняться, задаёт вопросы, получает «да» от Max — и только тогда выдаёт код. (Max строго следит за этим).
При обновлении PROJECT_STATUS — ассистент САМ собирает новую версию ЦЕЛИКОМ. Если обрезается — присылать хвост.
.js в чате не скачивается: выдавать копию .js.txt, напомнить переименовать и в git add писать .js.
Крупные визуальные изменения: сначала предпросмотр, потом внедрение.
Всё новое оформление и новые функции должны включаться/выключаться в админке. Любое необратимое удаление — выключено по умолчанию.
Юридические вопросы: ассистент не юрист, писать честно.
Принцип Max по данным: чем быстрее удаляем персональные данные гостей, тем лучше.
Платежи (ЮKassa), карта города, внешние копии, Telegram-бот: на паузе, не предлагать.
Тесты не должны читать боевой /data.
Перед правкой роутера — grep по tests/ на "inspect.signature" и "require_admin". Если тест требует require_admin — оставлять.
При правке не удалять импорты (verify_token, require_admin), к которым могут обращаться тесты через monkeypatch.
Git на Windows: core.autocrlf=true может скрывать изменения. Если git show HEAD:файл показывает новый код, а git status — нет, файл уже в HEAD.
«Кракозябры» в cmd (╨Э╨╡╤В) — это UTF-8 в CP866, не проблема файла.
При правке admin.html через Ctrl+H — всегда проверять результат (Find старое → 0; Find новое → нужное количество).

Устройство кода
main.py            — FastAPI: роутеры, startup, shutdown, compat-шим.
core/
  constants.py       пути к данным, константы, дефолты.
  models.py          Pydantic-модели.
  auth.py            ЕДИНЫЙ ЦЕНТР РОЛЕЙ: require_admin, require_permission, current_user, DEFAULT_ROLES, ALL_PERMISSIONS (21), OWNER_ONLY (5).
  db.py, bookings_repo.py  БД и SQL.
  properties.py      реестр объектов.
  catalog.py         каталог апартаментов.
  booking_rules.py   минимальный срок.
  chat_faq.py        чат-помощник.
  monitoring.py      мониторинг сбоев.
  payment_timeout.py автоотмена неоплаченных.
  retention.py       упаковка данных брони.
  staff_repo.py      НОВЫЙ (декабрь): таблица cleaning (фото до/после уборки, время), функции start_cleaning, finish_cleaning, save_cleaning_photo, get_today_bookings.
  contract_settings.py, contract_docs.py, signing.py, passports.py, backup.py, ical.py, ical_sync.py, landlord.py, data_store.py, emails.py, mailer.py, review_promo.py, scheduler.py, runtime.py, page_meta.py
routers/             pages, admin_auth, admin_users (роли), pricing, content, photos, contracts, bookings, signing_api, ical, properties, monitoring, chat, setup.
                     staff.py (НОВЫЙ): /staff/today, /api/staff/today, /api/staff/today/{id}/start, /finish, /api/admin/cleaning/{id}.
static/
  index.html, apartments.html, discounts.html, house_rules.html, places.html, privacy.html, sign.html, complete.html, calendar.html
  contract_template.txt, consent_template.txt, chat-widget.js
  staff-today.html   НОВЫЙ: простая страница горничной (крупные кнопки, оверлей предпросмотра фото, кнопки «Переснять»).
  admin.html (~2500 строк, 23 панели, 22 подключения admin-js/*.js с ?v=20261117i), admin.css, admin-round.css.
  page-theme.js, buttons.*, premium.*
  admin-js/          core, theme, prices-promo, bookings-dashboard, ui-contract, archive-photos, content, site-settings, properties, catalog, integrations, monitoring, chat-faq, booking-rules, backup-settings, setup-checklist, staff, init.
tools/migrate_contract_template.py, tools/migrate_consent_template.py
tests/               test_roles, test_properties, test_review_promo, test_catalog, test_health_head, test_payment_timeout, test_landlord, test_ical, test_ical_router_properties, test_setup_checklist, test_backup, test_retention, test_monitoring, test_booking_rules, test_chat_faq, test_white_label_stage1, test_page_meta, test_staff_today (НОВЫЙ).
services/booking_service.py, handlers/, webapp/, config.py.

Роли и права сотрудников (19 ноября — 10 декабря 2026)

Задача: дать владельцу возможность заводить сотрудников с ограниченными правами.
Шаги 1–3 (задеплоены): 21 право, вход сотрудника, обрыв сессии, ограничение по квартирам, права на эндпоинтах (bookings, pricing, content, photos, properties, chat, contracts, monitoring). Где тесты требовали require_admin — оставлен require_admin. На фронте: скрытие сайдбара и кнопок по правам (isOwner, hasPermission). Экран «Сотрудники» в админке (staff.js) — CRUD сотрудников и ролей.

Экран «Сегодня» для горничной (задеплоен 8–10 декабря)
- Отдельная страница /staff/today, куда горничную редиректит после входа (если у неё только права today / today.guest_name).
- Горничная видит карточки заездов и выездов на сегодня (по часовому поясу объекта!).
- Уборка: кнопки «📷 Начало уборки» и «📷 Окончание уборки». Перед отправкой — оверлей предпросмотра с кнопками «Переснять» и «Отправить». Уже отправленное фото можно переснять (кнопка «↻» рядом со временем).
- Фото сжимаются на телефоне до 1200px (JPEG 0.8) и сохраняются в /data/cleaning/ (не раздаются напрямую, только через API).
- Время уборки конвертируется из UTC в местное (Новосибирск) на фронте.
- Кэш для страницы отключен (Cache-Control: no-cache).
- В модалке брони в админке появился блок «Уборка» (время начала/окончания, кликабельные ссылки на фото, затраченное время).

Что осталось по уборке (в очереди):
- Управление уборкой из админки (кнопки статусов: Ожидает, В процессе, Одобрено, Плохо, Не требуется).
- Бэкап /data/cleaning/ (добавить в архив фото в core/backup.py).
- Доработка staff-today.html: группировка по объектам, комментарии, миниатюры фото прямо в карточке.
- «Гость выехал сейчас» (кнопка в админке для сдвига check_out на сегодня).

Важные технические правила
Кэш (версии ?v=): в admin.html параметры 20261117i. При ЛЮБОЙ правке JS/CSS админки — поднимать до 20261117j.
Белый список: в коде нет данных Max (DEFAULT_LANDLORD, site_name и т.д. нейтральные). Реальные данные в /data.
Объекты: админка шлёт X-Property-Id. Данные основного объекта по прежним путям, у остальных — /data/properties/<id>/….
Договор: подстановки {{АРЕНДОДАТЕЛЬ}}, {{ОПИСАНИЕ}} и т.д. Сайт показывает договор кодом (buildContract), PDF генерит core/contract_docs.py.
Автоотмена неоплаченных броней: /data/payment_confirm.json (по умолчанию 2 часа).
Хранение данных брони: /data/retention.json (по умолчанию выключено).
Календари площадок: /data/ical.json. last_sync.
Каталог: /data/catalog.json.
Мониторинг: /data/monitoring.json. /health/deep.
Чат-помощник: /data/chat_faq.json.
Уборка: /data/cleaning/ (фото), таблица cleaning в bookings.db (booking_id, property_id, started_at, start_photo, finished_at, finish_photo). Защита от path traversal в get_cleaning_photo_path.
Тесты через inspect.signature: test_review_promo.py, test_properties.py, test_catalog.py. Перед правкой — grep.
Тесты через dependency_overrides: test_ical_router_properties.py (ical.py не трогаем).
SQL-схема bookings: id, property_id, user_id, username, check_in/out, guests, guests_count, status, guest_*, passport, source, sign_token, signed_at, deposit, deposit_returned, review_sent, checklist_sent, created_at, waiting_since.

Что сделано (ВСЁ задеплоено и проверено Max'ом)
Последний подтверждённый прогон тестов: 363 passed, 1 skipped, 19 warnings (10 декабря 2026).

1–35 (до 10 ноября): админка модулями, сайт, многообъектность, iCal, промокоды, Instagram, каталог, защита входа, мобильная версия, оформление, автоотмена, интеграции, договоры, тесты, hero-стрелки, скруглённая админка, хранение данных, календари.
36–59 (ноябрь): поиск по датам в каталоге, мониторинг, минимальный срок, чат-помощник, white-label этапы 1–4, стирание паспорта, резервные копии (вся папка, три вида), health/deep, остановка сервиса за секунды, настройки копий, чек-лист, установка на новом сервере.
60–74 (ноябрь–декабрь): Роли (шаги 1–3, бэкенд и фронт, экран «Сотрудники»), защита прав в панелях, фикс reviewText, экран «Сегодня» для горничной, учёт уборки (фото до/после), фикс часового пояса, предпросмотр фото и переснятие, ?v=20261117i.

Что осталось / открытые вопросы (НА ОБСУЖДЕНИЕ)
1. Управление уборкой в админке: статусы, кнопки подтверждения/отклонения, сдвиг даты выезда.
2. Доработка staff-today.html: группировка, комментарии, миниатюры.
3. Бэкап /data/cleaning/.
4. Продуктовые вопросы по ролям: должно ли право «Отменять брони» быть у менеджера? Объединять ли guest.mail и prices.edit?
5. White-label этап 5 (og-image, настройки картинок).
6. Показать юристу документы.
7. Включить хранение данных брони (сроки).
8. Тесты на втором объекте.

На паузе по решению Max: Карта города, ЮKassa, Внешние копии, Telegram-бот.

Файлы, которых ассистент не видел целиком (запрашивать перед правкой): routers/pricing.py, content.py, properties.py, chat.py, contracts.py, monitoring.py, tests/test_landlord.py, test_ical.py, test_setup_checklist.py, test_backup.py, static/admin-js/backup-settings.js, setup-checklist.js, core/db.py, passports.py, contract_docs.py, routers/photos.py, signing_api.py, bookings.py, static/admin-js/integrations.js, properties.js, theme.js, core.js (частично), premium.css/js, sign.html, complete.html, apartments.html.

Какие файлы прикладывать к задаче
Задача	Что приложить
Оформление сайта	static/index.html, premium.css, premium.js
Оформление страниц	static/premium-pages.css, page-theme.js, нужная страница
Настройки оформления	static/admin.html, site-settings.js, models.py, constants.py, content.py
Любая правка админки	static/admin.html + нужный admin-js/*.js
Экран горничной	static/staff-today.html, routers/staff.py, core/staff_repo.py
Уборка в админке	static/admin-js/bookings-dashboard.js, routers/staff.py, core/staff_repo.py
Бэкап core/backup.py, core/staff_repo.py
Договор, PDF	core/contract_docs.py, contract_settings.py, contracts.py, ui-contract.js
Оплата, автоотмена	core/payment_timeout.py, bookings_repo.py, content.py, prices-promo.js, site-settings.js
Хранение данных	core/retention.py, passports.py, backup.py, contracts.py, bookings.py, photos.py, archive-photos.js
Каталог	core/catalog.py, bookings_repo.py, pages.py, properties.py, apartments.html, catalog.js
Чат-помощник	core/chat_faq.py, chat.py, chat-widget.js, chat-faq.js
Мониторинг	core/monitoring.py, monitoring.py, mailer.py, monitoring.js, main.py
Объекты	core/properties.py, properties.py, booking_service.py, properties.js
Календари	core/ical.py, ical_sync.py, ical.py, bookings_repo.py, properties.py, integrations.js
Планировщик, копии	scheduler.py, backup.py, monitoring.py, content.py (Копия сейчас)
Почта	mailer.py, emails.py, signing.py, backup.py, monitoring.py, payment_timeout.py, bookings.py
Всегда достаточно	этот файл; config.py НЕ присылать

Как проверять (для ассистента)
Перед выдачей: ast.parse для .py, node --check для JS, сверка правок.
Перед правкой роутера — grep по tests/. Если тест требует require_admin — оставить.
Не удалять «ненужные» импорты (тесты используют monkeypatch).
JS-логику проверять через jsdom, PDF — через reportlab.
Реального сервера/телефона у ассистента нет — писать честно.
Не присылать «короткие» правки без команд деплоя.