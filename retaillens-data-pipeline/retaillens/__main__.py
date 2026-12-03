import argparse
import json
import os
from pathlib import Path
from .catalog import generate
from .indexing import ingest
from .adapters import ADAPTERS
from .refresh import import_authorized
from .mock_refresh import refresh_mocks


def main():
    parser = argparse.ArgumentParser(description="RetailLens catalog pipeline")
    sub = parser.add_subparsers(dest="command", required=True)
    for name in ("generate", "refresh"):
        p = sub.add_parser(name)
        p.add_argument(
            "--count", type=int, default=int(os.getenv("DATASET_SIZE", "10000"))
        )
        p.add_argument("--seed", type=int, default=int(os.getenv("DATASET_SEED", "42")))
        if name == "refresh":
            p.add_argument(
                "--source",
                choices=["synthetic", "mock-retailers", *ADAPTERS],
                default=os.getenv("SOURCE_MODE", "synthetic"),
            )
    authorized = sub.add_parser("import-authorized")
    authorized.add_argument("--feed", required=True, type=Path)
    authorized.add_argument("--permission", required=True, type=Path)
    sub.add_parser("ingest")
    status = sub.add_parser("status")
    mode = status.add_mutually_exclusive_group()
    mode.add_argument("--authorized", action="store_true")
    mode.add_argument("--mock", action="store_true")
    args = parser.parse_args()
    path = Path(os.getenv("DATA_DIR", "data")) / "products.ndjson"
    try:
        if args.command == "import-authorized":
            print(
                json.dumps(
                    import_authorized(args.feed, args.permission, path.parent), indent=2
                )
            )
            return
        if args.command == "status":
            filename = "authorized-status.json" if args.authorized else "status.json"
            folder = path.parent / "mock-retailers" if args.mock else path.parent
            print((folder / filename).read_text())
            return
        if args.command == "refresh" and args.source == "mock-retailers":
            print(
                json.dumps(refresh_mocks(path.parent, args.count, args.seed), indent=2)
            )
            return
        if args.command == "refresh" and args.source != "synthetic":
            # Missing source access is an error, never an implicit synthetic publication.
            ADAPTERS[args.source].fetch()
            raise RuntimeError("provider fetch must use the authorized import workflow")
        if args.command in ("generate", "refresh"):
            print(json.dumps(generate(path, args.count, args.seed), indent=2))
        if args.command in ("ingest", "refresh"):
            print(json.dumps(ingest(path), indent=2))
    except Exception as e:
        if args.command == "refresh" and args.source in ADAPTERS:
            path.parent.mkdir(parents=True, exist_ok=True)
            (path.parent / "authorized-status.json").write_text(
                json.dumps(
                    {
                        "status": "failed",
                        "retailer": args.source,
                        "canonicalCommitted": False,
                        "failures": [str(e)],
                    },
                    indent=2,
                )
                + "\n"
            )
        parser.exit(1, f"Pipeline failed: {e}\n")


if __name__ == "__main__":
    main()
