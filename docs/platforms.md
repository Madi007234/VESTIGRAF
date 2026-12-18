# Run Vestigraf on Windows, Linux and macOS

Use Node.js 22 or later. Add Python 3.10 or later if you want the independent audit. The offline demo does not need Docker, network access, npm dependencies, or a Telegram account.

| Platform | Demo | Python audit |
| --- | --- | --- |
| Windows (PowerShell) | `npm.cmd run demo` | `py -3 tools/audit_bundle.py examples/transit/case.json out/demo` |
| Linux | `npm run demo` | `python3 tools/audit_bundle.py examples/transit/case.json out/demo` |
| macOS | `npm run demo` | `python3 tools/audit_bundle.py examples/transit/case.json out/demo` |

Open `out/demo/report.html` after the demo. [The offline quickstart](../README.md#run-the-offline-demo) shows commands without npm, a sample report and how to verify the manifest.

For the private Telegram bot, install Docker Desktop on Windows or macOS with Linux containers, or Docker Engine with Compose v2 on Linux. Pick a matching release from [Releases](https://github.com/Madi007234/vestigraf/releases), then follow [the Node-RED guide](telegram-node-red.md). No platform-specific Git branch is needed. The gateway and Node-RED images run Linux containers for AMD64 and ARM64.

[GitHub Actions](https://github.com/Madi007234/vestigraf/actions/workflows/checks.yml) runs the JavaScript suite and offline demo with Node.js 22 and 24, and the Python audit suite with Python 3.11, on all three operating systems. Those checks do not contact the Telegram Bot API or run a live bot.
