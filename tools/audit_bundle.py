"""Check a Workbench bundle against its local case and snapshots, without Node or network access."""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
import re
import stat
import sys
from typing import Any


class AuditError(ValueError):
    """An expected input or integrity failure."""


def require(condition: bool, message: str) -> None:
    if not condition:
        raise AuditError(message)


def digest(raw: bytes) -> str:
    return hashlib.sha256(raw).hexdigest()


def read_bounded(path: Path, limit: int) -> bytes:
    require(stat.S_ISREG(path.stat().st_mode), f"Not a regular file: {path.name}")
    with path.open("rb") as stream:
        contents = stream.read(limit + 1)
    require(len(contents) <= limit, f"File exceeds the audit limit: {path.name}")
    return contents


def json_file(path: Path, limit: int) -> tuple[dict[str, Any], bytes]:
    def unique(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
        out: dict[str, Any] = {}
        for key, value in pairs:
            require(key not in out, "JSON contains a duplicate key: " + key)
            out[key] = value
        return out

    raw = read_bounded(path, limit)
    obj = json.loads(raw.decode("utf-8-sig"), object_pairs_hook=unique)
    require(isinstance(obj, dict), f"Expected a JSON object in {path.name}")
    return obj, raw


def map_rows(data: Any, field: str, limit: int) -> dict[str, dict[str, Any]]:
    require(isinstance(data, list) and 1 <= len(data) <= limit, f"Invalid {field}")
    out: dict[str, dict[str, Any]] = {}
    for row in data:
        require(isinstance(row, dict), f"Invalid row in {field}")
        key = row.get("id")
        require(isinstance(key, str) and re.fullmatch(r"[a-z][a-z0-9-]{0,31}", key) is not None, f"Invalid ID in {field}")
        require(key not in out, f"Duplicate ID in {field}: {key}")
        out[key] = row
    return out


def child_file(root: Path, name: str) -> Path:
    file = (root / name).resolve(strict=True)
    require(file.is_relative_to(root), f"File resolves outside its folder: {name}")
    return file


def review_group(source: dict[str, Any], sources: dict[str, dict[str, Any]]) -> str:
    group = source.get("group")
    require(isinstance(group, str) and group in sources, "Invalid source group")
    return group


def audit(case_path: Path, bundle_path: Path) -> dict[str, Any]:
    case_path = case_path.resolve(strict=True)
    bundle_path = bundle_path.resolve(strict=True)
    require(bundle_path.is_dir(), "Bundle path must be a directory")
    case, case_bytes = json_file(case_path, 128 * 1024)
    manifest, _ = json_file(child_file(bundle_path, "manifest.json"), 128 * 1024)
    report, _ = json_file(child_file(bundle_path, "report.json"), 8 * 1024 * 1024)
    require(all(type(x.get("schema")) is int and x["schema"] == 1 for x in (case, manifest, report)), "Unsupported schema")
    require(manifest.get("case_sha256") == digest(case_bytes), "Case SHA-256 mismatch")
    require(isinstance(case.get("id"), str) and case["id"] == manifest.get("case_id") == report.get("id"), "Case ID mismatch")
    require(isinstance(case.get("title"), str) and case["title"].strip() == report.get("title"), "Case title mismatch")
    require(isinstance(case.get("as_of"), str) and case["as_of"] == report.get("as_of"), "Case date mismatch")

    originals = map_rows(case.get("sources"), "case sources", 16)
    snapshots = map_rows(manifest.get("sources"), "manifest sources", 16)
    sources = map_rows(report.get("sources"), "report sources", 16)
    require(originals.keys() == snapshots.keys() == sources.keys(), "Source inventory does not match")
    source_text: dict[str, str] = {}
    used_paths: set[str] = set()
    for key, original in originals.items():
        path = original.get("file")
        require(isinstance(path, str) and len(path) <= 160 and re.fullmatch(r"sources/(?:[a-zA-Z0-9_-]+/)*[a-zA-Z0-9_.-]+\.txt", path) is not None, f"Invalid source path for {key}")
        require(path not in used_paths, f"Duplicate snapshot path for {key}")
        used_paths.add(path)
        raw = read_bounded(child_file(case_path.parent, path), 64 * 1024)
        snapshot = snapshots[key]
        result = sources[key]
        for row in (snapshot, result):
            require(row.get("file") == path and type(row.get("bytes")) is int and row["bytes"] == len(raw) and row.get("sha256") == digest(raw), f"Snapshot metadata mismatch: {key}")
        source_text[key] = raw.decode("utf-8-sig")
        group = review_group(result, sources)
        require(sources[group].get("group") == group, f"Unstable group reference: {key}")

    claims = map_rows(case.get("claims"), "case claims", 80)
    reviewed = map_rows(report.get("claims"), "report claims", 80)
    require(claims.keys() == reviewed.keys(), "Claim inventory does not match")
    checked, present = 0, 0
    for key, original in claims.items():
        item = reviewed[key]
        require(isinstance(original.get("text"), str) and original["text"].strip() == item.get("text"), f"Claim text mismatch: {key}")
        before, after = original.get("evidence"), item.get("evidence")
        require(isinstance(before, list) and isinstance(after, list) and len(before) == len(after) <= 32, f"Evidence inventory mismatch: {key}")
        supports: set[str] = set()
        contradicts: set[str] = set()
        missing = 0
        for given, result in zip(before, after):
            require(isinstance(given, dict) and isinstance(result, dict), f"Invalid evidence row: {key}")
            who, quote, stance = given.get("source"), given.get("quote"), given.get("stance")
            require(isinstance(who, str) and who in source_text and isinstance(quote, str) and quote.strip() and stance in ("supports", "contradicts", "context"), f"Invalid evidence reference: {key}")
            quote = quote.strip()
            group = review_group(sources[who], sources)
            offset = source_text[who].find(quote)
            found = offset >= 0
            line = source_text[who].count("\n", 0, offset) + 1 if found else None
            require(result.get("source") == who and result.get("stance") == stance and result.get("quote") == quote and result.get("group") == group, f"Citation text or metadata mismatch: {key}")
            require(result.get("verified_in_snapshot") is found and (result.get("line") is None if line is None else type(result.get("line")) is int and result["line"] == line), f"Citation position mismatch: {key}")
            checked += 1
            present += int(found)
            missing += int(not found)
            if found and stance == "supports":
                supports.add(group)
            if found and stance == "contradicts":
                contradicts.add(group)
        status = "conflicted" if contradicts else "multi-source-support" if len(supports) >= 2 else "single-source-group" if supports else "needs-evidence"
        require(item.get("status") == status and item.get("support_groups") == sorted(supports) and item.get("contradiction_groups") == sorted(contradicts) and item.get("unverified_quotes") == missing, f"Claim summary mismatch: {key}")

    return {"integrity": "ok", "case_id": case["id"], "sources": len(sources), "claims": len(claims), "citations_checked": checked, "quotes_present": present, "quotes_not_present": checked - present}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("case", type=Path, help="case.json used to generate the report")
    parser.add_argument("bundle", type=Path, help="directory containing manifest.json and report.json")
    args = parser.parse_args()
    try:
        result = audit(args.case, args.bundle)
    except (OSError, ValueError, TypeError) as error:
        print(f"Audit failed: {error}", file=sys.stderr)
        return 2
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
