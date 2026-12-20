#!/usr/bin/env bash
# Executable KPI contract for offline-pipeline. Run from anywhere.
set -euo pipefail
cd "$(dirname "$0")/.."

echo "== build =="
mkdir -p bin
go build -o bin/pipeline ./cmd/pipeline

echo "== offline dependency scan =="
imports="$(go list -f '{{join .Imports "\n"}}' ./... | sort -u)"
if printf '%s\n' "$imports" | grep -Eiq '(^|/)(pgx|redis|go-redis|docker|podman|mongo|aws-sdk)'; then
  echo "FAIL K7: forbidden external runtime dependency" >&2
  printf '%s\n' "$imports" | grep -Ei '(pgx|redis|docker|podman|mongo|aws)' >&2
  exit 1
fi
echo "PASS K7 dependency scan"

echo "== go tests =="
go test ./... -count=1
go_count="$(grep -RhoE '^func Test[A-Za-z0-9_]+' --include='*_test.go' . | wc -l | tr -d ' ')"
echo "go test functions: $go_count"
if [ "$go_count" -lt 40 ]; then
  echo "FAIL K6: expected >= 40 Go tests, got $go_count" >&2
  exit 1
fi

echo "== python tests =="
py_count="$(grep -RhoE '^def test_[A-Za-z0-9_]+' --include='test_*.py' --include='*_test.py' . | wc -l | tr -d ' ')"
echo "pytest functions: $py_count"
if [ "$py_count" -lt 20 ]; then
  echo "FAIL K6: expected >= 20 pytest tests, got $py_count" >&2
  exit 1
fi
python3 -m pytest -q

echo "== black-box evals =="
python3 scripts/evals_blackbox.py

echo
echo "All offline-pipeline KPIs passed."
