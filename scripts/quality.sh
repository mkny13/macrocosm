#!/usr/bin/env bash
# Quality ratchet entry point (npm run quality [-- --write]).
# Runs the two external tools, then lets scripts/quality-ratchet.ts read their reports and compare.
set -euo pipefail
cd "$(dirname "$0")/.."
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
npx jscpd src -r json -o "$tmp" -i "**/*.generated.ts" --silent >/dev/null
# biome exits non-zero only on errors; warnings are what we count, and `npm run lint` owns errors.
npx biome lint --reporter=json --max-diagnostics=5000 . >"$tmp/biome.json" 2>/dev/null || true
exec node --experimental-strip-types scripts/quality-ratchet.ts "$tmp" "$@"
