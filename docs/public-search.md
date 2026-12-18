# Public search

The tool searches a topic. It does not look up individuals by contact details, enumerate accounts, scrape Telegram or download linked pages.

| Source | Returned data | Coverage |
|---|---|---|
| [Wikipedia](https://www.mediawiki.org/wiki/API:REST_API/Reference) | Page title and link | Select English, Russian or Kazakh with `--lang`. |
| [Crossref](https://www.crossref.org/documentation/retrieve-metadata/rest-api/) | Publication title, DOI and year when supplied | Metadata, not necessarily full text. |
| [DataCite](https://support.datacite.org/docs/how-do-i-query-the-rest-api-and-whats-in-the-response) | Research record title, DOI and year when supplied | Includes data and other publications. |
| [Telegram Desktop JSON](https://core.telegram.org/import-export) | Public channel name, post number, date and bounded excerpt | One locally supplied public channel export. No accounts, private groups or contact lists. |

A DOI found twice is listed once, with both catalogs recorded. Adding a Telegram file does not publish or upload its contents. Search in the local archive is case-insensitive and requires every query word. It does not stem words, fetch messages, resolve profile details or fetch media. The JSON contains a short excerpt and the archive's SHA-256, but it does not guess post links or reveal sender IDs.

The three online requests have a seven-second deadline, a bounded response size and no automatic retries. Providers can enforce stricter limits. Use `--limit 1` to `--limit 10` for each source. A remote source with no matches reports `ok` with zero records. A blocked, timed-out or invalid response reports `unavailable`. Exit code 3 means all selected sources failed. Offline search requires `--telegram-archive`, caps files at 4 MiB and rejects exports with over 15,000 posts.

## From search to case review

1. Search using a public topic such as a transit timetable or municipal budget.
2. Pick the relevant results and check their original publication. A title or Telegram excerpt alone may not answer the question.
3. Save the public passages you need as local TXT files. Copy the demo case, record the actual URL and date, and mark support or contradictions only after reading the material.
4. Run `node src/cli.js analyze CASE.json OUTPUT-DIRECTORY`. The case report and manifest can be regenerated without internet access.
