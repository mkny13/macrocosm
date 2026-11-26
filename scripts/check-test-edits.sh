#!/usr/bin/env bash
# Flags edits to existing tests in a PR so a reviewer sees them (see docs/agents/BEST_PRACTICES.md rule 2).
# Adding new test files is fine; modifying or deleting existing ones must be explained in the PR body.
# Usage: scripts/check-test-edits.sh <base-ref>
set -euo pipefail
base="${1:-origin/main}"
changed=$(git diff --name-status "$base"...HEAD -- tests/ | awk '$1 != "A" {print $2}')
if [[ -n "$changed" ]]; then
  echo "::warning::This PR modifies or deletes existing tests. Explain why in the PR body:"
  echo "$changed"
  if [[ -n "${GITHUB_STEP_SUMMARY:-}" ]]; then
    { echo "### Existing tests changed"; echo; echo '```'; echo "$changed"; echo '```'; echo "Explain each in the PR body."; } >> "$GITHUB_STEP_SUMMARY"
  fi
fi
