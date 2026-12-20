#!/usr/bin/env bash
# Executable MVP contract for outpost. Run from anywhere.
set -euo pipefail
cd "$(dirname "$0")/.."

echo "== workspace build =="
pnpm -r build

echo "== workspace tests =="
pnpm -r test

echo "== local API contract =="
node --test apps/api/test/*.test.mjs

echo "== offline scan =="
node scripts/check-offline.mjs

echo "== end-to-end browser eval =="
node tests/e2e/run.mjs

echo
echo "All outpost MVP KPIs passed."
