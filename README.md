![White fox mask and red cherry blossoms on black](docs/cover.png)

# Vestigraf

*Vestige + graph. Follow the source behind a claim.*

Review a set of public documents without counting a reprint as a second source. The tool checks whether each quoted passage appears in the saved file, groups likely related publications, and keeps contradictory or missing evidence in a review queue.

[Architecture](#architecture) | [Releases](https://github.com/Madi007234/vestigraf/releases) | [Container package](docs/container-package.md) | [Python audit](#audit-a-report-with-python) | [Offline demo](#run-the-offline-demo) | [Example report](docs/example-report.md) | [Как запустить](docs/README.ru.md) | [Case format](docs/case-format.md)

## Architecture

![Mermaid architecture diagram of the private Telegram entry point, public source search, and offline evidence review](docs/architecture.svg)

The JavaScript gateway holds the bot token and n8n coordinates requests. The JavaScript CLI can run searches or build a case report. The independent Python auditor, [tools/audit_bundle.py](tools/audit_bundle.py), rechecks the saved JSON report against the original case and snapshots. Catalog search and Telegram messaging use the network, but analysis, report generation and auditing do not. [Open the diagram](docs/architecture.svg) | [Edit the Mermaid source](docs/architecture.mmd)

## Find public material by topic

```sh
node src/cli.js search "public transport" --limit 3
node src/cli.js search "общественный транспорт" --lang ru --limit 3 --out search.json
```

The search queries Wikipedia, Crossref and DataCite without API keys. It returns titles, links and DOI metadata where available. If one service fails, the other results remain in the output. These catalogs have their own coverage and rate limits. They are not a full web index.

To add posts from one public Telegram channel, export that channel only as JSON in Telegram Desktop. Pass the local file with `--telegram-archive` or try the fictional sample:

```sh
node src/cli.js search "public transport" --telegram-archive examples/telegram-public-demo.json --offline
```

Without `--offline`, this same command includes the three public catalogs. The archive is never sent to them. The tool does not connect to Telegram or search its global history. It rejects account-wide dumps and private chats, and does not return sender identities. Use public topics, not personal identifiers.

Search results are leads. Open the original publication yourself, save the material you can cite, then put it into a case for the quote, grouping and integrity checks below. For exact input limits and examples, see [Public search](docs/public-search.md).

## Use it from Telegram with n8n

Import the [n8n workflow](workflows/evidence-telegram.json) to run the same topic search from your private Telegram chat. The workflow checks for a new update, runs the search, then sends one reply. It doesn't search Telegram's global history. To include public posts, mount a local public channel export as described in the [Telegram and n8n setup guide](docs/telegram-n8n.md).

[@VestigrafBot](https://t.me/VestigrafBot) is the project owner's private instance, not a hosted demo. To run a copy for yourself, follow the setup guide with your own bot token.

The gateway keeps the bot token out of n8n and accepts one configured private chat. The stack starts locally, not as a hosted service. It needs a real bot token from [BotFather](https://core.telegram.org/bots/tutorial), a paired chat ID and Docker Compose. Do not paste the token into a workflow, commit it, or share it in chat.

## Check public professional publications

Use `/professional Full name | Institution` in the private bot, or use the CLI below. This checks Crossref and DataCite. A paper only appears if the exact normalized name and institution appear on the same author record. It does not show unverified same-name matches.

```sh
node src/cli.js professional "Aida Example" "Example University" university.example
```

The example name and domain are fictional. If provided, an official institution domain produces manual links to search that site for a profile and interviews. Those links are not verified results, and the bot does not open the sites or search social accounts. See the [professional search guide](docs/professional-search.md).

## Run the offline demo

Install Node.js 22 or later, then download the repository from **Code > Download ZIP** and open a terminal in the extracted folder. Python 3.10 or later is optional for the independent audit. No package install, API key, or Telegram account is needed.

```sh
node src/cli.js search "public transport" --telegram-archive examples/telegram-public-demo.json --offline --limit 2
node src/cli.js analyze examples/transit/case.json out/readme-demo
node src/cli.js verify examples/transit/case.json out/readme-demo/manifest.json
```

1. **Search** prints two matching posts from the fictional local archive. [See the example JSON](docs/demo/search.json).
2. **Analyze** reads a prepared case and its saved sources. Search does not create or populate the case. [Read the generated report on GitHub](docs/demo/report.md), or open `out/readme-demo/report.html` in your browser after running the commands.
3. **Verify** checks that the case and saved source files still match their manifest. Repeat the demo with a different output path if `out/readme-demo` already exists.

**Optional independent audit.** Run `python3 tools/audit_bundle.py examples/transit/case.json out/readme-demo` on Linux or macOS, or `py -3 tools/audit_bundle.py examples/transit/case.json out/readme-demo` in Windows PowerShell. A successful audit reports `"integrity": "ok"` and lists the independent checks. See [Audit a report with Python](#audit-a-report-with-python) for scope and limitations.

Want to preview the standalone HTML without running the CLI? [Download the generated HTML](docs/demo/report.html) using **Download raw file** on GitHub, then open it locally. It has no scripts or remote assets.

## What the demo shows

- An official notice and a newsletter reuse the same wording. The report counts them as one source group, not two. Separate meeting notes provide a second group for the platform claim.
- A station correction contradicts the claim that a ramp opens every day. That claim stays in the queue even though another saved notice supports it.
- The quote about evening staffing does not appear in the saved document. It is flagged and does not count as support.

## Use your own files

Copy `examples/transit` into a new local folder. Store public text snapshots inside its `sources/` directory, update `case.json`, then run the CLI with that case and a new output path. Record when you saved the document, who published it, and which public address it came from. The examples and [case format](docs/case-format.md) show how to link each claim to the exact words you reviewed.

The tool does not download the URLs, search for people, interrogate systems, or decide whether claims are true. The reviewer gives each quote its stance. A matching hash verifies bytes against an earlier manifest, not authorship or authenticity. Store the original manifest separately if you need a dependable comparison.

## Audit a report with Python

The JavaScript CLI generates the report. The independent Python 3.10+ tool checks the case and snapshot hashes, verifies the copied citations and their line numbers, and validates claim summaries against the groups recorded in the JSON report. It does not rerun the source grouping algorithm, judge truth, or verify the HTML and Markdown exports.

| Task | Windows PowerShell | Linux and macOS |
|---|---|---|
| Generate the demo with JavaScript | `npm.cmd run demo` | `npm run demo` |
| Audit the bundle with Python | `py -3 tools/audit_bundle.py examples/transit/case.json out/demo` | `python3 tools/audit_bundle.py examples/transit/case.json out/demo` |
| Run the Python integration tests | `py -3 -m unittest discover -s tests_python` | `python3 -m unittest discover -s tests_python` |

Python has no additional package dependencies. The integration tests need Node to produce the JavaScript report they audit.

## Reused from the existing projects

- [Source Integrity Review](https://github.com/Madi007234/source-integrity-review): the MIT-licensed phrase matcher is included in `src/vendor/`. This project uses reciprocal five-word overlap as one grouping signal. See [third-party notices](THIRD-PARTY-NOTICES.md).
- [IT Risk Register](https://github.com/Madi007234/it-risk-register): adapted its dated review-queue pattern so overdue claims surface before lower priority items.
- [Repository Readiness Agent](https://github.com/Madi007234/repository-readiness-agent): adapted its dependency-free test and CI setup, with Windows, Linux and macOS jobs.

Tests cover a real CLI run, reprints, conflicting and missing evidence, exact quote checks, malicious-looking text rendered as text, and integrity mismatches. The search tests use local fixtures and mocked public API responses. No network calls are made by the tests.

---

built with ❤️ by mjk
