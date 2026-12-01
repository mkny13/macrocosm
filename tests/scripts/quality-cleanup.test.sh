#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."

test_tmp="$(mktemp -d)"
trap 'rm -rf "$test_tmp"' EXIT
mkdir "$test_tmp/bin" "$test_tmp/reports"
export TMPDIR="$test_tmp/reports"

# BSD mktemp ignores TMPDIR without an explicit template.
cat >"$test_tmp/bin/mktemp" <<'EOF'
#!/usr/bin/env bash
exec /usr/bin/mktemp "$@" "$TMPDIR/tmp.XXXXXXXXXX"
EOF
chmod +x "$test_tmp/bin/mktemp"
export PATH="$test_tmp/bin:$PATH"

for run in 1 2; do
  npm run --silent quality
  for report in "$TMPDIR"/tmp.*; do
    if [[ -d "$report" ]]; then
      echo "quality run $run left a temporary report directory: $report" >&2
      exit 1
    fi
  done
done
