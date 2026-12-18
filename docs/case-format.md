# Case format

A case is a JSON file next to a `sources/` folder. Version 1 takes these fields:

| Field | Meaning |
|---|---|
| `schema` | Set to `1`. |
| `id`, `title`, `as_of` | Case identifier, report title and review date in YYYY-MM-DD. |
| `sources` | Up to 16 records with `id`, `title`, `publisher`, `captured`, `url` and `file`. |
| `claims` | Up to 80 records with `id`, `text`, optional `review_by` and an `evidence` array. |
| `evidence` | Each entry names a source, a stance and a quote of up to 500 characters. Stance is `supports`, `contradicts` or `context`. |

IDs are lower-case ASCII letters, numbers and hyphens. Dates are calendar dates. A snapshot must be UTF-8 TXT inside `sources/`, at most 16,000 characters. A quote is a verbatim single-line span. The report shows the line of its first exact match. If a quote is absent, it stays visible but does not count toward support or contradiction.

Documents are grouped if they share a host, a normalized declared publisher, an identical SHA-256, or at least 70 percent reciprocal overlap on five-word phrases. Links are transitive. This can overgroup documents and miss paraphrases or undisclosed syndication. Do not treat separate groups as proof of independence.

`multi-source-support` means at least two groups have manually labeled supporting quotes, and no matched contradicting quote. `conflicted` means a contradicting quote occurs in a snapshot, whether or not support was supplied. `single-source-group` and `needs-evidence` are gaps to review. The queue first sorts by review date, then by status and claim ID.

`verify` exits 0 for matching case and snapshots, 2 for a mismatch and 1 for input or filesystem errors. The manifest covers the raw case and snapshot contents, not derived HTML or the remote publication.
