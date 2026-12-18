# Run Vestigraf in a private Telegram chat

This Compose stack runs n8n and the search gateway on your computer. The import is inactive. n8n handles update IDs and readiness flags. The gateway handles bot messages and search. Only the local editor port is published.

## 1. Configure

Start Docker Desktop on Windows or macOS in Linux-container mode. On Linux, install Docker Engine with the Compose v2 plugin. Open a terminal in the repository. To create your configuration:

**Windows, PowerShell**

~~~
Copy-Item .env.n8n.example .env
notepad .env
~~~

**Linux or macOS**

~~~
cp .env.n8n.example .env
chmod 600 .env
nano .env
~~~

Set TELEGRAM_BOT_TOKEN from the official BotFather and create a separate EVIDENCE_GATEWAY_TOKEN with a local password manager, or run:

~~~
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
~~~

To obtain your private chat ID, run node --env-file=.env src/bot-setup.js before starting Compose. Send the displayed short-lived pairing command to your bot in a private chat, then put the returned value into TELEGRAM_CHAT_ID. Do not use a group or share your token, pairing code, or .env file. Leave the optional archive unset until base setup works.

## 2. Start and import

~~~
docker compose version
docker compose config --quiet
docker compose up -d --build
docker compose ps
~~~

Use --quiet for Compose validation, plain config prints resolved secrets. Open [http://127.0.0.1:5678](http://127.0.0.1:5678) and create your local owner account. In a new workflow, choose **Import from File** from the editor menu and import [evidence-telegram.json](../workflows/evidence-telegram.json). Save the draft and publish the workflow to start the schedule. It polls every 30 seconds and only replies after an allowed update produces a ready result. Use only one running poller for your bot token.

**Manual check is not a dry run.** Executing it with real secrets can reply to a pending private message. For tests that never send anything, use the static tests below. Do not allow other editors or import untrusted workflows. The n8n environment read is enabled so its HTTP nodes can use the shared gateway token. The Telegram token is not passed to n8n and is not in the workflow file. The gateway has no host port.

### Check the live connection

Open your bot's private chat and send `/start`. After the next poll, you should see a command list. Then send `/search public transport`. A result includes links to the public catalogs that responded. If nothing arrives after a minute, check that the workflow is published and has a successful scheduled run, and that the chat ID matches your pairing result. Keep the host awake while the bot is meant to answer.

### Commands

Use a topic such as `/search public transport` for general search. For publications, use `/professional Full name | Institution`, with an optional third part for the official institution domain. Two catalogs are checked, and the person's name and affiliation must appear in the same contributor record. That is not proof of current employment. The optional links are manual institution-site searches, not verified pages. See the [professional search guide](professional-search.md).

## 3. Stop or troubleshoot

Run docker compose down to stop both services and preserve their named data volumes. Do not add -v unless you intend to delete your local n8n data and gateway offset. Polling can be stopped independently by unpublishing the workflow. If port 5678 is busy, choose another host port but retain the 127.0.0.1 binding. If authentication fails, set the same EVIDENCE_GATEWAY_TOKEN in both services through .env and recreate the containers. This stack is intended for a local owner, not internet or cloud deployment.

For an optional authorized archive, bind your file read-only into gateway only using a local compose.override.yaml, then set EVIDENCE_TELEGRAM_ARCHIVE to its mounted path (for example /archive/messages.json). Do not mount the archive into n8n or commit it.

## По-русски: запуск

1. Установи Docker Desktop на Windows или macOS. На Linux установи Docker Engine и плагин Compose v2. Скопируй .env.n8n.example в .env командой для своей ОС выше.
2. Создай своего бота в официальном BotFather. Запиши токен в TELEGRAM_BOT_TOKEN и отдельно сгенерируй EVIDENCE_GATEWAY_TOKEN. Чтобы узнать ID чата, выполни node --env-file=.env src/bot-setup.js и отправь показанную команду только в своём приватном чате с ботом. Запиши полученный ID в TELEGRAM_CHAT_ID.
3. Выполни docker compose config --quiet и docker compose up -d --build. Открой [127.0.0.1:5678](http://127.0.0.1:5678) и создай локальную учётную запись владельца.
4. В новом сценарии выбери **Import from File** и укажи workflows/evidence-telegram.json. После проверки нажми **Publish**. Ручной запуск может ответить на настоящее ожидающее сообщение, это не тестовый режим.
5. Для остановки выполни docker compose down без -v, чтобы сохранить данные. Не публикуй токены, код привязки и .env и не открывай n8n в интернете.

## Offline checks

~~~
node --test test/n8n-workflow.test.js
~~~

Tests check the routing and Compose restrictions without tokens, Docker, or any outbound requests. Проверки выполняются локально и ничего не отправляют.

See [n8n Docker Compose](https://docs.n8n.io/deploy/host-n8n/install-options/install-using-docker-compose.md), [releases](https://github.com/n8n-io/n8n/releases), and [security configuration](https://docs.n8n.io/hosting/environment-variables/security/).
