# Run the published gateway container

The GitHub package contains only the private Telegram search gateway. n8n remains a separate Compose service. Releases publish a version tag, not a moving latest tag. Use the source files from the same release.

1. Install Docker Desktop on Windows or macOS, or Docker Engine with the Compose plugin on Linux.
2. Follow [the local setup guide](telegram-n8n.md) to configure your own private Telegram bot and chat ID. Keep TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID, and EVIDENCE_GATEWAY_TOKEN in your local .env file.
3. In a terminal from the extracted release folder, pull and start the packaged gateway:

~~~sh
docker compose -f compose.yaml -f compose.package.yaml pull gateway
docker compose -f compose.yaml -f compose.package.yaml up -d --no-build
~~~

The first command checks package availability. GitHub may require sign-in or an owner visibility change if the package is private. Do not put registry credentials in the project. Only the n8n editor is reachable from the host. Open http://127.0.0.1:5678 and import the supplied workflow. To use the local Dockerfile instead of the package, follow the original Compose instructions in the local setup guide.

## По-русски

Скачай исходники релиза, заполни локальный .env по инструкции и запусти две команды выше. Пакет содержит только шлюз Telegram, n8n запускается отдельно. Для работы бота нужны твой токен и ID приватного чата. Они не входят в образ. Если GitHub не разрешает скачать образ, проверь права доступа к пакету или используй локальную сборку из основной инструкции.

To stop and retain local state:

~~~sh
docker compose -f compose.yaml -f compose.package.yaml down
~~~

Do not add -v unless you intend to erase local state.
