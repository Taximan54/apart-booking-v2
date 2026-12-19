#!/bin/bash
# Watchdog: проверяет, что сайт отвечает; если нет — пробует перезапустить
# сервис и присылает уведомление в Telegram. Работает независимо от
# основного приложения (curl'ом напрямую в Telegram Bot API).
# Токен и chat_id берутся из /app/.env — вписывать вручную не нужно.

cd /app || exit 1

BOT_TOKEN=$(grep -oP '(?<=^BOT_TOKEN=).*' .env | tr -d '"'"'"' \r')
CHAT_ID=$(grep -oP '(?<=^WATCHDOG_CHAT_ID=).*' .env | tr -d '"'"'"' \r')

SITE_URL="https://citypause.ru/api/prices"
SERVICE_NAME="apart"

send_alert() {
  [ -z "$BOT_TOKEN" ] || [ -z "$CHAT_ID" ] && return
  curl -s -X POST "https://api.telegram.org/bot${BOT_TOKEN}/sendMessage" \
    -d chat_id="${CHAT_ID}" \
    -d text="$1" > /dev/null
}

HTTP_CODE=$(curl -s -o /dev/null -w "%{http_code}" --max-time 10 "$SITE_URL")

if [ "$HTTP_CODE" != "200" ]; then
  echo "$(date): сайт не отвечает (код: $HTTP_CODE) — пробую перезапустить"
  send_alert "⚠️ Городская Пауза: сайт не отвечает (код $HTTP_CODE). Перезапускаю сервис..."
  systemctl restart "$SERVICE_NAME"
  sleep 15
  HTTP_CODE_AFTER=$(curl -s -o /dev/null -w "%{http_code}" --max-time 10 "$SITE_URL")
  if [ "$HTTP_CODE_AFTER" == "200" ]; then
    send_alert "✅ Городская Пауза: сайт снова работает после перезапуска."
  else
    send_alert "🛑 Городская Пауза: сайт всё ещё не отвечает после перезапуска (код $HTTP_CODE_AFTER). Нужна ручная проверка сервера!"
  fi
else
  echo "$(date): всё ок"
fi
