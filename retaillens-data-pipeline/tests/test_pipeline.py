import json
import tempfile
import unittest
from pathlib import Path
from retaillens.catalog import generate, products, validate
from retaillens.indexing import ingest, mapping


class FakeElastic:
    def __init__(self):
        self.docs = {}
        self.aliases = {"products-read": "old", "suggestions-read": "old-suggestions"}
        self.fail = False

    def request(self, method, path, body=None, ndjson=False):
        if method == "PUT":
            self.docs[path[1:]] = {}
            return {}
        if path.endswith("/_count"):
            return {"count": len(self.docs[path.split("/")[1]])}
        if path == "/_aliases":
            for a in body["actions"]:
                if "add" in a:
                    self.aliases[a["add"]["alias"]] = a["add"]["index"]
        return {}

    def bulk(self, index, rows):
        if self.fail:
            raise ValueError("simulated bulk failure for item")
        for p in rows:
            self.docs[index][p["id"]] = p


class PipelineTests(unittest.TestCase):
    def test_reproducible_10k_and_distribution(self):
        with tempfile.TemporaryDirectory() as d:
            a = Path(d) / "a.ndjson"
            b = Path(d) / "b.ndjson"
            ma = generate(a, 10000, 42)
            mb = generate(b, 10000, 42)
            self.assertEqual(a.read_bytes(), b.read_bytes())
            self.assertEqual(ma, mb)
            self.assertEqual(
                ma["retailers"], {"walmart": 3334, "amazon": 3333, "target": 3333}
            )
            rows = [json.loads(line) for line in a.read_text().splitlines()]
            self.assertEqual(len({p["id"] for p in rows}), 10000)

    def test_validation_rejects_fake_offer_and_negative_price(self):
        p = next(products(1, 42))
        p["productUrl"] = "https://example.com/product"
        self.assertRaises(ValueError, validate, p)
        p["productUrl"] = None
        p["priceCents"] = -1
        self.assertRaises(ValueError, validate, p)

    def test_refresh_is_idempotent_and_failure_preserves_alias(self):
        with tempfile.TemporaryDirectory() as d:
            path = Path(d) / "products.ndjson"
            generate(path, 100, 42)
            es = FakeElastic()
            ingest(path, es)
            first = es.aliases.copy()
            ingest(path, es)
            self.assertNotEqual(first, es.aliases)
            self.assertEqual(
                sorted(es.docs[first["products-read"]]),
                sorted(es.docs[es.aliases["products-read"]]),
            )
            before = es.aliases.copy()
            es.fail = True
            self.assertRaises(ValueError, ingest, path, es)
            self.assertEqual(before, es.aliases)
            self.assertEqual(
                json.loads((path.parent / "status.json").read_text())["status"],
                "failed",
            )

    def test_duplicate_source_rejected_before_publication(self):
        with tempfile.TemporaryDirectory() as d:
            path = Path(d) / "products.ndjson"
            generate(path, 2, 42)
            line = path.read_text().splitlines()[0]
            path.write_text(line + "\n" + line + "\n")
            es = FakeElastic()
            self.assertRaises(ValueError, ingest, path, es)
            self.assertEqual(es.docs, {})

    def test_mapping_is_explicit(self):
        m = mapping()
        self.assertEqual(m["mappings"]["dynamic"], "strict")
        self.assertEqual(m["mappings"]["properties"]["priceCents"]["type"], "integer")
        self.assertEqual(m["settings"]["number_of_replicas"], 0)


if __name__ == "__main__":
    unittest.main()
