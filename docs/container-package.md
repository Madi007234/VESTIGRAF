# Use the published gateway image

The image contains the private Telegram gateway, not Node-RED or bot credentials. It runs on Linux AMD64 and ARM64, including Linux containers on Windows and macOS. Download the source archive and use the Compose files from the same [release](https://github.com/Madi007234/vestigraf/releases).

Configure the bot and pair your private chat as shown in the [Node-RED guide](telegram-node-red.md). In that guide, replace the gateway build step with these commands:

```sh
docker compose -p vestigraf -f compose.yaml -f compose.package.yaml pull gateway
docker compose -p vestigraf -f compose.yaml -f compose.package.yaml up -d --no-build gateway
```

Then start Node-RED as described in the guide. The package is versioned and there is no moving `latest` tag. If you cannot pull it, use the local build instructions instead. Do not save registry credentials or Telegram secrets in the project.

The older [n8n workflow](telegram-n8n.md) is optional. Never run it at the same time as Node-RED for the same bot.
