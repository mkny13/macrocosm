#!/usr/bin/env bash
# Blocks unexplained test edits and newly skipped tests in a PR (docs/agents/BEST_PRACTICES.md rule 2).
#  1. Existing files under tests/ that are modified, deleted or renamed need an explanation in the
#     PR body section "## Existing tests changed (and why)" that names each changed file's basename.
#  2. Added lines under tests/ that skip, focus or todo a test always fail.
# Usage: PR_BODY="..." scripts/check-test-edits.sh <base-ref>
# PR_BODY is read from the environment only and is never evaluated. If unset (local run), check 1
# prints the changed-file list and passes; check 2 still runs.
set -euo pipefail
base="${1:-origin/main}"
fail=0

changed=$(git diff --no-renames --name-status "$base"...HEAD -- tests/ | awk '$1 != "A" {print $2}')

if [[ -n "$changed" ]]; then
  echo "Existing tests changed:"
  echo "$changed"
  if [[ -n "${GITHUB_STEP_SUMMARY:-}" ]]; then
    { echo "### Existing tests changed"; echo; echo '```'; echo "$changed"; echo '```'; } >> "$GITHUB_STEP_SUMMARY"
  fi
  if [[ -z "${PR_BODY+x}" ]]; then
    echo "PR_BODY is not set (local run); skipping the explanation check."
  else
    section=$(printf '%s\n' "$PR_BODY" | tr -d '\r' | awk '
      /^##[[:space:]]+Existing tests changed \(and why\)[[:space:]]*$/ { in_s = 1; next }
      in_s && /^##[[:space:]]/ { exit }
      in_s { print }')
    # Drop HTML comments on single lines, then judge what is left.
    stripped=$(printf '%s\n' "$section" | sed -E 's/<!--.*-->//g')
    norm=$(printf '%s' "$stripped" | tr '[:upper:]' '[:lower:]' | tr -d '[:space:][:punct:]')
    problem=""
    if [[ -z "$norm" || "$norm" == "none" || "$norm" == "na" ]]; then
      problem=1
    else
      while IFS= read -r f; do
        [[ -z "$f" ]] && continue
        if ! printf '%s\n' "$stripped" | grep -qF -- "$(basename "$f")"; then problem=1; fi
      done <<< "$changed"
    fi
    if [[ -n "$problem" ]]; then
      echo "::error::Existing tests changed without an explanation naming each file."
      echo "Explain each changed test under 'Existing tests changed (and why)' in the PR body, or revert the test change."
      fail=1
    fi
  fi
fi

skip_re='\.(skip|only|todo)\(|\b(it|test|describe)\.(skip|only|todo)\b|\b(xit|xdescribe|xtest)\('
skipped=$(git diff -U0 --no-renames "$base"...HEAD -- tests/ | grep -E '^\+' | grep -vE '^\+\+\+' | grep -E "$skip_re" || true)
if [[ -n "$skipped" ]]; then
  echo "::error::This PR adds skipped, focused or todo tests:"
  echo "$skipped"
  echo "A skipped test needs Mike's sign-off and belongs in a separate PR."
  fail=1
fi

exit "$fail"
