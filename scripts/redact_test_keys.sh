#!/usr/bin/env bash
# Blank out key-shaped strings that come from the TASKS' OWN test suites (e.g. litellm's fake Google keys
# printed in verifier/test-stdout.txt). They are not our keys, but GitHub push protection blocks any
# key-shaped string. Only run output folders are touched (runs/, smoke/); our own code is not.
#   bash scripts/redact_test_keys.sh
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
n=0
for dir in "$ROOT/runs" "$ROOT/smoke" "$ROOT/demo"; do
  [ -d "$dir" ] || continue
  while IFS= read -r f; do
    sed -i -E 's/AIza[0-9A-Za-z_-]{20,}/AIza[REDACTED-test-fixture]/g; s/sk-or-v1-[A-Za-z0-9]{8,}/sk-or-v1-[REDACTED-test-fixture]/g; s/sk-[A-Za-z0-9]{32,}/sk-[REDACTED-test-fixture]/g' "$f"
    echo "redacted: ${f#$ROOT/}"; n=$((n+1))
  done < <(grep -rIlE 'AIza[0-9A-Za-z_-]{20,}|sk-or-v1-[A-Za-z0-9]{8,}|sk-[A-Za-z0-9]{32,}' "$dir" 2>/dev/null)
done
echo "Files redacted: $n"
