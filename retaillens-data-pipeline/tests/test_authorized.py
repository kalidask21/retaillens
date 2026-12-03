import copy
import json
import os
import tempfile
import unittest
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import patch

from retaillens.authorized import prepare_feed
from retaillens.catalog import products
from retaillens.indexing import ingest
from retaillens.refresh import import_authorized
from test_pipeline import FakeElastic


def fixture(directory):
    now = datetime.now(timezone.utc)
    policy = {
        "retailer": "walmart",
        "provider": "test-only fixture, not a real provider",
        "authorizationReference": "TEST ONLY: does not authorize real use",
        "displayAndIndexAllowed": True,
        "offerScope": "US test fixture",
        "productHosts": ["products.example.invalid"],
        "imageHosts": ["images.example.invalid"],
        "checkedAt": now.isoformat(),
        "expiresAt": (now + timedelta(hours=1)).isoformat(),
    }
    rows = []
    for i, product in enumerate(products(300, 42)):
        if product["retailer"] != "walmart":
            continue
        product.update(
            sourceType="authorized",
            sourceProductId=f"test-{i}",
            imageUrl=f"https://images.example.invalid/{i}.jpg",
            productUrl=f"https://products.example.invalid/{i}",
        )
        rows.append(product)
    feed = Path(directory) / "feed.ndjson"
    permission = Path(directory) / "permission.json"
    feed.write_text("".join(json.dumps(p) + "\n" for p in rows))
    permission.write_text(json.dumps(policy))
    return feed, permission, policy


@contextmanager
def fake_lock(retailer):
    yield object()


class AuthorizedTests(unittest.TestCase):
    def test_normalization_and_provenance(self):
        with tempfile.TemporaryDirectory() as d:
            feed, permission, _ = fixture(d)
            output = Path(d) / "output.ndjson"
            rows, policy = prepare_feed(feed, permission, output)
            self.assertEqual(len(rows), 100)
            self.assertTrue(all(p["popularity"] == 0 for p in rows))
            first_id = rows[0]["id"]
            self.assertEqual(policy["provider"], rows[0]["provider"])
            self.assertEqual(
                prepare_feed(feed, permission, output)[0][0]["id"], first_id
            )

    def test_expired_unapproved_duplicate_and_wrong_host_rejected(self):
        with tempfile.TemporaryDirectory() as d:
            feed, permission, original = fixture(d)
            for change in (
                {"displayAndIndexAllowed": False},
                {"imageHosts": ["evil.invalid"]},
                {"expiresAt": "2020-01-01T00:00:00Z"},
            ):
                policy = copy.deepcopy(original)
                policy.update(change)
                permission.write_text(json.dumps(policy))
                with self.assertRaises(ValueError):
                    prepare_feed(feed, permission, Path(d) / "out.ndjson")
            permission.write_text(json.dumps(original))
            with feed.open("a") as output:
                output.write(feed.read_text().splitlines()[0] + "\n")
            with self.assertRaisesRegex(ValueError, "duplicate"):
                prepare_feed(feed, permission, Path(d) / "out.ndjson")

    def test_canonical_commit_precedes_isolated_alias_publication(self):
        with tempfile.TemporaryDirectory() as d:
            feed, permission, _ = fixture(d)
            es = FakeElastic()
            before = es.aliases.copy()

            def persisted(connection, rows, policy):
                self.assertEqual(before, es.aliases)

            with (
                patch("retaillens.refresh.retailer_lock", fake_lock),
                patch(
                    "retaillens.refresh.replace_snapshot", side_effect=persisted
                ) as store,
            ):
                report = import_authorized(feed, permission, d, es)
            store.assert_called_once()
            self.assertEqual(report["status"], "complete")
            self.assertEqual(before["products-read"], es.aliases["products-read"])
            self.assertIn("live-walmart-products-read", es.aliases)

    def test_failure_never_moves_aliases(self):
        with tempfile.TemporaryDirectory() as d:
            feed, permission, _ = fixture(d)
            es = FakeElastic()
            before = es.aliases.copy()
            with (
                patch("retaillens.refresh.retailer_lock", fake_lock),
                patch(
                    "retaillens.refresh.replace_snapshot",
                    side_effect=ValueError("database failure"),
                ),
            ):
                with self.assertRaisesRegex(ValueError, "database failure"):
                    import_authorized(feed, permission, d, es)
            self.assertEqual(before, es.aliases)
            self.assertFalse(
                json.loads((Path(d) / "authorized-status.json").read_text())[
                    "canonicalCommitted"
                ]
            )
            es.fail = True
            with (
                patch("retaillens.refresh.retailer_lock", fake_lock),
                patch("retaillens.refresh.replace_snapshot") as store,
            ):
                with self.assertRaises(ValueError):
                    import_authorized(feed, permission, d, es)
                store.assert_not_called()

    def test_alias_failure_reports_committed_canonical_pending_projection(self):
        class AliasFailure(FakeElastic):
            def request(self, method, path, body=None, ndjson=False):
                if path == "/_aliases":
                    raise ValueError("alias publication unavailable")
                return super().request(method, path, body, ndjson)

        with tempfile.TemporaryDirectory() as directory:
            feed, permission, _ = fixture(directory)
            es = AliasFailure()
            before = es.aliases.copy()
            with (
                patch("retaillens.refresh.retailer_lock", fake_lock),
                patch("retaillens.refresh.replace_snapshot") as store,
            ):
                with self.assertRaisesRegex(ValueError, "alias publication"):
                    import_authorized(feed, permission, directory, es)
                store.assert_called_once()
            report = json.loads(
                (Path(directory) / "authorized-status.json").read_text()
            )
            self.assertEqual(report["status"], "projection_pending")
            self.assertTrue(report["canonicalCommitted"])
            self.assertEqual(before, es.aliases)

    def test_generic_ingest_cannot_overwrite_synthetic_with_authorized(self):
        with tempfile.TemporaryDirectory() as d:
            feed, permission, _ = fixture(d)
            output = Path(d) / "normalized.ndjson"
            prepare_feed(feed, permission, output)
            es = FakeElastic()
            with self.assertRaisesRegex(ValueError, "isolated"):
                ingest(output, es)
            self.assertEqual(es.docs, {})

    def test_unavailable_refresh_does_not_generate_synthetic(self):
        from retaillens.__main__ import main

        with (
            tempfile.TemporaryDirectory() as directory,
            patch.dict(os.environ, {"DATA_DIR": directory}),
            patch("sys.argv", ["retaillens", "refresh", "--source", "walmart"]),
            patch("retaillens.__main__.generate") as generate,
        ):
            with self.assertRaises(SystemExit) as error:
                main()
            self.assertEqual(error.exception.code, 1)
            generate.assert_not_called()


@unittest.skipUnless(
    os.getenv("RUN_PG_INTEGRATION") == "true",
    "requires dedicated PostgreSQL test database",
)
class StorageIntegrationTests(unittest.TestCase):
    def test_idempotent_upsert_update_and_rollback(self):
        from retaillens.storage import retailer_lock, replace_snapshot

        with tempfile.TemporaryDirectory() as d:
            feed, permission, _ = fixture(d)
            rows, policy = prepare_feed(feed, permission, Path(d) / "output.ndjson")
            with retailer_lock("walmart") as connection:
                replace_snapshot(connection, rows, policy)
                replace_snapshot(connection, rows, policy)
                self.assertEqual(
                    connection.execute(
                        "SELECT count(*) FROM authorized_catalog"
                    ).fetchone()[0],
                    100,
                )
                connection.commit()
                rows[0]["priceCents"] = 12345
                replace_snapshot(connection, rows, policy)
                stored = connection.execute(
                    "SELECT product FROM authorized_catalog WHERE source_product_id=%s",
                    (rows[0]["sourceProductId"],),
                ).fetchone()[0]
                self.assertEqual(stored["priceCents"], 12345)
                connection.commit()
                invalid = copy.deepcopy(rows)
                invalid[0]["sourceProductId"] = None
                with self.assertRaises(Exception):
                    replace_snapshot(connection, invalid, policy)
                self.assertEqual(
                    connection.execute(
                        "SELECT count(*) FROM authorized_catalog"
                    ).fetchone()[0],
                    100,
                )
                connection.commit()


@unittest.skipUnless(
    os.getenv("RUN_AUTH_INTEGRATION") == "true",
    "requires isolated PostgreSQL and unused live Walmart aliases",
)
class AuthorizedEndToEndTests(unittest.TestCase):
    def test_feed_to_database_and_real_elasticsearch(self):
        import urllib.error
        from retaillens.indexing import Elastic
        from retaillens.storage import connect

        es = Elastic()
        baseline = es.request("GET", "/_alias/products-read,suggestions-read")
        try:
            es.request(
                "GET",
                "/_alias/live-walmart-products-read,live-walmart-suggestions-read",
            )
        except urllib.error.HTTPError as error:
            if error.code != 404:
                raise
            error.close()
        else:
            self.skipTest("live Walmart aliases already exist; refusing to modify them")
        created = []
        try:
            with tempfile.TemporaryDirectory() as d:
                feed, permission, _ = fixture(d)
                for _ in range(2):
                    result = import_authorized(feed, permission, d, es)
                    created.extend([result["catalogIndex"], result["suggestionIndex"]])
                    self.assertEqual(result["status"], "complete")
                    self.assertEqual(
                        es.request("GET", "/live-walmart-products-read/_count")[
                            "count"
                        ],
                        100,
                    )
                with connect() as connection:
                    self.assertEqual(
                        connection.execute(
                            "SELECT count(*) FROM authorized_catalog"
                        ).fetchone()[0],
                        100,
                    )
                self.assertEqual(
                    baseline,
                    es.request("GET", "/_alias/products-read,suggestions-read"),
                )
        finally:
            if created:
                es.request("DELETE", "/" + ",".join(created))
