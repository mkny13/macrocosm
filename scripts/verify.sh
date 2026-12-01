#!/usr/bin/env bash
# The one command that says "this change is good". CI runs exactly this.
#   npm run verify            typecheck, lint, unit+property+balance tests, build, e2e smoke
#   SKIP_E2E=1 npm run verify skip the browser smoke test (no browser available)
set -euo pipefail
cd "$(dirname "$0")/.."

step() { printf '\n\033[1m== %s\033[0m\n' "$1"; }

step "typecheck";  npx tsc --noEmit
step "lint";       npx biome check .
step "quality ratchet"; npm run --silent quality
step "unit, property and balance tests"; npx vitest run
step "build (PWA)"; npx vite build
step "build (single-file playtest)"; npx vite build --mode single
if [[ "${SKIP_E2E:-0}" != "1" ]]; then
  step "e2e smoke (Playwright)"; npx playwright test --trace off
fi
printf '\n\033[32mverify: all green\033[0m\n'
