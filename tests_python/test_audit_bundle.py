import json
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest

from tools.audit_bundle import AuditError, audit


ROOT = Path(__file__).resolve().parents[1]


class BundleAuditTest(unittest.TestCase):
    def setUp(self):
        self.tmp = TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        base = Path(self.tmp.name)
        self.case = base / "case" / "case.json"
        self.bundle = base / "bundle"
        shutil.copytree(ROOT / "examples" / "transit", self.case.parent)
        subprocess.run(
            ["node", str(ROOT / "src" / "cli.js"), "analyze", str(self.case), str(self.bundle)],
            cwd=ROOT, check=True, capture_output=True, text=True,
        )

    def edit(self, name, operation):
        path = self.bundle / name
        record = json.loads(path.read_text(encoding="utf-8"))
        operation(record)
        path.write_text(json.dumps(record), encoding="utf-8")

    def test_audits_actual_javascript_report(self):
        result = audit(self.case, self.bundle)
        self.assertEqual(result, {
            "integrity": "ok", "case_id": "transit-brief", "sources": 4,
            "claims": 3, "citations_checked": 6, "quotes_present": 5, "quotes_not_present": 1,
        })

    def test_refuses_snapshot_changed_after_generation(self):
        target = self.case.parent / "sources" / "bulletin.txt"
        target.write_bytes(target.read_bytes() + b"\nAn edit after capture.")
        with self.assertRaisesRegex(AuditError, "Snapshot metadata mismatch"):
            audit(self.case, self.bundle)

    def test_case_mismatch_from_even_whitespace_change(self):
        self.case.write_bytes(self.case.read_bytes() + b" ")
        with self.assertRaisesRegex(AuditError, "Case SHA-256 mismatch"):
            audit(self.case, self.bundle)

    def test_missing_manifest_source_fails(self):
        self.edit("manifest.json", lambda m: m["sources"].pop())
        with self.assertRaisesRegex(AuditError, "Source inventory"):
            audit(self.case, self.bundle)

    def test_tampered_quote_line_fails(self):
        self.edit("report.json", lambda r: r["claims"][0]["evidence"][0].update(line=99))
        with self.assertRaisesRegex(AuditError, "Citation position mismatch"):
            audit(self.case, self.bundle)

    def test_fabricated_quote_cannot_become_evidence(self):
        self.edit("report.json", lambda r: r["claims"][-1]["evidence"][0].update(verified_in_snapshot=True,line=1))
        with self.assertRaisesRegex(AuditError, "Citation position mismatch"):
            audit(self.case, self.bundle)

    def test_tampered_claim_summary_fails(self):
        self.edit("report.json", lambda r: r["claims"][1].update(status="multi-source-support"))
        with self.assertRaisesRegex(AuditError, "Claim summary mismatch"):
            audit(self.case, self.bundle)

    def test_cli_reports_bad_bundle_with_exit_2(self):
        self.edit("report.json", lambda r: r.update(id="other-case"))
        result = subprocess.run(
            [sys.executable, str(ROOT / "tools" / "audit_bundle.py"), str(self.case), str(self.bundle)],
            cwd=ROOT, capture_output=True, text=True,
        )
        self.assertEqual(result.returncode, 2)
        self.assertIn("Case ID mismatch", result.stderr)


if __name__ == "__main__":
    unittest.main()
