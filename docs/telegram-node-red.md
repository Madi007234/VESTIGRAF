# Telegram with Node-RED

Run one private bot on a computer you control. Node-RED polls every 30 seconds, the JavaScript gateway talks to Telegram, and only your paired private chat receives replies. No subscription is required. Keep the computer and Docker running for the bot to answer.

## Pair your bot

Install Node.js 22 or later and Docker Compose v2. Start Docker Desktop in Linux container mode on Windows or macOS, or Docker Engine on Linux. Run the commands from the repository root.

If you already have a valid `.env` and a paired chat, skip this section. Otherwise, create a bot in Telegram's [@BotFather](https://t.me/BotFather), then copy `.env.n8n.example` to `.env` (PowerShell: `Copy-Item .env.n8n.example .env`, Linux/macOS: `cp .env.n8n.example .env`). Restrict access to that file. Set `TELEGRAM_BOT_TOKEN` and generate a separate gateway token:

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
node --env-file=.env src/bot-setup.js
```

Put the generated value in `EVIDENCE_GATEWAY_TOKEN`. Send the short-lived pairing command printed by the second command to your new bot in a private chat. Put the returned chat ID in `TELEGRAM_CHAT_ID`. Stop any existing poller before pairing. Never share or commit `.env`.

## Start Node-RED

If you used n8n before, run `docker compose -p vestigraf stop n8n` **before** starting Node-RED. Keep your original Compose project name if it differs from `vestigraf`, so the gateway keeps its existing state volume. Set `VESTIGRAF_GATEWAY_NETWORK` in `.env` to the corresponding Docker network name (normally `<project>_default`) and use that original project name for the gateway commands below.

```sh
docker compose -p vestigraf config --quiet
docker compose -p vestigraf up -d --build gateway

docker compose -p vestigraf-red --env-file .env -f node-red/compose.yaml config --quiet
docker compose -p vestigraf-red --env-file .env -f node-red/compose.yaml up -d
```

Send `/start` and then `/search public transport` to your bot. If a command has not answered after a minute, check the service and its logs:

```sh
docker compose -p vestigraf-red --env-file .env -f node-red/compose.yaml ps
docker compose -p vestigraf-red --env-file .env -f node-red/compose.yaml logs --tail 30 red
```

`reply acknowledged` means Telegram accepted a reply. If the gateway reports an uncertain previous delivery, check the private chat before attempting any recovery. Do not clear the state volume to make a stalled bot advance. Node-RED only has the gateway credential, not the Telegram token or chat ID. Neither service publishes a port, and the Node-RED editor is disabled. Do not print resolved Compose settings with secrets.

## Stop or roll back

```sh
docker compose -p vestigraf-red --env-file .env -f node-red/compose.yaml stop red
docker compose -p vestigraf stop gateway
```

To return to the optional [n8n workflow](telegram-n8n.md), stop Node-RED first, then follow that guide using the original Compose project. Keep the volumes. Never run two pollers against the same bot.
