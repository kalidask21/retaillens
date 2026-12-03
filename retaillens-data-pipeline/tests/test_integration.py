"""Optional real Elasticsearch publication-failure check."""

import json
import os
import tempfile
import unittest
from pathlib import Path

from retaillens.catalog import generate
from retaillens.indexing import Elastic, ingest


@unittest.skipUnless(
    os.getenv("RUN_ES_INTEGRATION") == "true", "requires Elasticsearch"
)
class PublicationIntegrationTest(unittest.TestCase):
    def test_bulk_failure_keeps_current_aliases(self):
        es = Elastic()
        before = es.request("GET", "/_alias/products-read,suggestions-read")

        class FailingBulk(Elastic):
            def bulk(self, index, rows):
                raise ValueError("injected bulk failure: " + rows[0]["id"])

        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "products.ndjson"
            generate(path, 12, 42)
            with self.assertRaisesRegex(ValueError, "injected bulk failure"):
                ingest(path, FailingBulk())
            report = json.loads((path.parent / "status.json").read_text())
            try:
                self.assertEqual(report["status"], "failed")
                self.assertEqual(
                    before, es.request("GET", "/_alias/products-read,suggestions-read")
                )
            finally:
                es.request(
                    "DELETE",
                    "/" + report["catalogIndex"] + "," + report["suggestionIndex"],
                )
