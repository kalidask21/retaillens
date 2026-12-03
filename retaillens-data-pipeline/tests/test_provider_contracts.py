"""Offline contract fixtures, independent of network access or live import."""

import json
import unittest
from pathlib import Path

from jsonschema import Draft202012Validator, FormatChecker

ROOT = Path(__file__).resolve().parents[2]
SCHEMAS = ROOT / "docs" / "api" / "providers"
FIXTURES = Path(__file__).parent / "fixtures" / "providers"


class ProviderContractTests(unittest.TestCase):
    def test_provider_schemas_and_mock_cases(self):
        manifest = json.loads((FIXTURES / "manifest.json").read_text())
        self.assertIs(manifest["isMock"], True)
        self.assertEqual(
            {c["provider"] for c in manifest["cases"]}, {"walmart", "amazon", "target"}
        )
        for case in manifest["cases"]:
            with self.subTest(fixture=case["fixture"]):
                schema = json.loads((SCHEMAS / case["schema"]).read_text())
                bundled = (
                    ROOT
                    / "retaillens-data-pipeline"
                    / "retaillens"
                    / "contracts"
                    / case["schema"]
                )
                self.assertEqual(schema, json.loads(bundled.read_text()))
                Draft202012Validator.check_schema(schema)
                selected = {**schema, "$ref": "#/$defs/" + case["definition"]}
                validator = Draft202012Validator(
                    selected, format_checker=FormatChecker()
                )
                payload = json.loads((FIXTURES / case["fixture"]).read_text())
                errors = list(validator.iter_errors(payload))
                self.assertEqual(
                    not errors, case["valid"], [error.message for error in errors]
                )
