#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
retaillens-web/node_modules/.bin/prettier --check '**/*.{ts,tsx,css,json,yaml,md}'
ruff check retaillens-data-pipeline scripts
ruff format --check retaillens-data-pipeline scripts
(cd retaillens-data-pipeline && python3 -m unittest discover -s tests -v)
(cd retaillens-search-service && npm run build && npm test)
(cd retaillens-web && npm run build && npm test)
