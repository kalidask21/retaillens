import copy
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from retaillens.catalog import products, validate
from retaillens.indexing import ingest
from retaillens.mock_retailers import (
    cents,
    generate_mock_catalog,
    normalize,
    payload_for,
)
from retaillens.mock_refresh import refresh_mocks
from test_authorized import fake_lock
from test_pipeline import FakeElastic


class MockRetailerTests(unittest.TestCase):
    def test_reproducible_schema_v2_catalog_and_provider_roundtrip(self):
        with tempfile.TemporaryDirectory() as directory:
            a = Path(directory) / "a" / "products.ndjson"
            b = Path(directory) / "b" / "products.ndjson"
            self.assertEqual(
                generate_mock_catalog(a, 120, 42), generate_mock_catalog(b, 120, 42)
            )
            self.assertEqual(a.read_bytes(), b.read_bytes())
            self.assertEqual(
                (a.parent / "provider-mocks.ndjson").read_bytes(),
                (b.parent / "provider-mocks.ndjson").read_bytes(),
            )
            rows = [json.loads(line) for line in a.read_text().splitlines()]
            expected = list(products(120, 42))
            self.assertEqual(len({p["id"] for p in rows}), 120)
            self.assertEqual(
                {p["retailer"] for p in rows}, {"walmart", "amazon", "target"}
            )
            for row, original in zip(rows, expected, strict=True):
                validate(row)
                for field in (
                    "name",
                    "priceCents",
                    "inStock",
                    "imageUrl",
                    "brand",
                    "department",
                    "popularity",
                ):
                    self.assertEqual(row[field], original[field])
                self.assertEqual(row["schemaVersion"], 2)
                self.assertEqual(row["sourceType"], "synthetic")
                self.assertIsNone(row["productUrl"])

    def test_exact_money_and_invalid_values(self):
        self.assertEqual(cents("49.99"), 4999)
        self.assertEqual(cents(0.29), 29)
        for value in ("1.001", "NaN", "Infinity", -1, True, "bad", 21474836.48):
            with self.subTest(value=value), self.assertRaises(ValueError):
                cents(value)

    def test_missing_ambiguous_restricted_or_partial_offers_are_rejected(self):
        p = list(products(2, 42))[1]
        payload = payload_for(p, 1)
        for change in (
            "missing_price",
            "unknown_stock",
            "multiple",
            "restricted",
            "missing_image",
            "partial",
        ):
            data = copy.deepcopy(payload)
            item = data["searchResult"]["items"][0]
            listing = item["offersV2"]["listings"][0]
            if change == "missing_price":
                listing.pop("price")
            if change == "unknown_stock":
                listing["availability"]["type"] = "UNKNOWN"
            if change == "multiple":
                item["offersV2"]["listings"].append(copy.deepcopy(listing))
            if change == "restricted":
                listing["violatesMAP"] = True
            if change == "missing_image":
                item["images"] = None
            if change == "partial":
                data["errors"] = [
                    {"code": "MockError", "message": "Mock partial failure"}
                ]
            with self.subTest(change=change), self.assertRaises(ValueError):
                normalize("amazon", data, p)
        target = list(products(3, 42))[2]
        data = payload_for(target, 2)
        data["complete"] = False
        with self.assertRaises(ValueError):
            normalize("target", data, target)

    def test_v2_provenance_is_not_authorization(self):
        p = next(products(1, 42))
        row = normalize("walmart", payload_for(p, 0), p)
        row["sourceAdapter"] = "mock-amazon-creators"
        with self.assertRaises(ValueError):
            validate(row)
        row["sourceType"] = "authorized"
        with self.assertRaises(ValueError):
            validate(row)

    def test_normalizer_uses_provider_fields_not_original_template_values(self):
        p = next(products(1, 42))
        payload = payload_for(p, 0)
        payload.update(
            name="Updated synthetic title", salePrice=29.99, stock="NotAvailable"
        )
        normalized = normalize("walmart", payload, p)
        self.assertEqual(normalized["name"], "Updated synthetic title")
        self.assertEqual(normalized["priceCents"], 2999)
        self.assertFalse(normalized["inStock"])

    def test_mock_indexing_and_database_failure_preserve_active_aliases(self):
        with tempfile.TemporaryDirectory() as directory:
            es = FakeElastic()
            before = es.aliases.copy()
            with (
                patch("retaillens.mock_refresh.retailer_lock", fake_lock),
                patch(
                    "retaillens.mock_refresh.replace_synthetic_snapshot",
                    side_effect=ValueError("test database failure"),
                ),
            ):
                with self.assertRaises(ValueError):
                    refresh_mocks(directory, 12, 42, es)
            self.assertEqual(before, es.aliases)
            report = json.loads(
                (Path(directory) / "mock-retailers" / "status.json").read_text()
            )
            self.assertFalse(report["canonicalCommitted"])
            with (
                patch("retaillens.mock_refresh.retailer_lock", fake_lock),
                patch("retaillens.mock_refresh.replace_synthetic_snapshot") as persist,
            ):
                refresh_mocks(directory, 12, 42, es)
                persist.assert_called_once()
            self.assertNotEqual(before, es.aliases)
            self.assertEqual(len(es.docs[es.aliases["products-read"]]), 12)
            self.assertFalse(any(alias.startswith("live-") for alias in es.aliases))

    def test_mock_products_cannot_enter_live_aliases(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "products.ndjson"
            generate_mock_catalog(path, 12, 42)
            es = FakeElastic()
            with self.assertRaisesRegex(ValueError, "synthetic data"):
                ingest(
                    path,
                    es,
                    catalog_alias="live-walmart-products-read",
                    suggest_alias="live-walmart-suggestions-read",
                )
            self.assertEqual(es.docs, {})


class MockPublicationRecoveryTests(unittest.TestCase):
    def test_database_committed_alias_failure_is_projection_pending(self):
        class AliasFailure(FakeElastic):
            def request(self, method, path, body=None, ndjson=False):
                if path == "/_aliases":
                    raise ValueError("test alias failure")
                return super().request(method, path, body, ndjson)

        with tempfile.TemporaryDirectory() as directory:
            es = AliasFailure()
            before = es.aliases.copy()
            with (
                patch("retaillens.mock_refresh.retailer_lock", fake_lock),
                patch("retaillens.mock_refresh.replace_synthetic_snapshot"),
            ):
                with self.assertRaises(ValueError):
                    refresh_mocks(directory, 12, 42, es)
            report = json.loads(
                (Path(directory) / "mock-retailers" / "status.json").read_text()
            )
            self.assertEqual(report["status"], "projection_pending")
            self.assertTrue(report["canonicalCommitted"])
            self.assertEqual(before, es.aliases)


@unittest.skipUnless(
    os.getenv("RUN_PG_INTEGRATION") == "true",
    "requires dedicated PostgreSQL test database",
)
class MockStorageIntegrationTests(unittest.TestCase):
    def test_synthetic_upsert_and_rollback(self):
        from retaillens.storage import retailer_lock, replace_synthetic_snapshot

        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "products.ndjson"
            generate_mock_catalog(path, 60, 42)
            with retailer_lock("synthetic-snapshot") as connection:
                for snapshot in ("mock-test-1", "mock-test-2"):
                    replace_synthetic_snapshot(connection, path, snapshot, 60)
                    self.assertEqual(
                        connection.execute(
                            "SELECT count(*) FROM synthetic_catalog"
                        ).fetchone()[0],
                        60,
                    )
                    connection.commit()
                with self.assertRaisesRegex(ValueError, "count mismatch"):
                    replace_synthetic_snapshot(connection, path, "mock-invalid", 61)
                self.assertEqual(
                    connection.execute(
                        "SELECT count(*) FROM synthetic_catalog WHERE snapshot_id='mock-test-2'"
                    ).fetchone()[0],
                    60,
                )
                connection.commit()
