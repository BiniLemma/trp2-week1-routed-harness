#!/usr/bin/env bash
# Offline end-to-end test: real Pi CLI + routed-harness + two fake providers. No network, no API keys.
# Usage: bash tests/e2e.sh   (needs Pi 1.8.0 installed: npm install -g --ignore-scripts @earendil-works/pi-coding-agent@1.8.0)
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(dirname "$HERE")"
WORK="$(mktemp -d)"
export ROUTED_POLICY="${ROUTED_POLICY:-$HERE/faux-policy.json}"
export ROUTED_TRACE_DIR="$WORK/routed"
export ROUTED_TASK_ID="e2e-faux"
# Use an empty Pi config folder, so a globally installed copy of the plugin is not loaded twice.
export PI_CODING_AGENT_DIR="$WORK/pi-agent"
mkdir -p "$PI_CODING_AGENT_DIR"
cd "$WORK"
echo "Do the task." | pi --print --mode json --session-dir "$WORK/sessions" \
  --extension "$ROOT/extension/routed-harness/index.ts" --extension "$HERE/faux-provider.ts" \
  --provider routed --model auto > "$WORK/pi.jsonl" 2> "$WORK/pi.stderr" || { echo "pi failed"; tail -20 "$WORK/pi.stderr"; exit 1; }
echo "work dir: $WORK"
python3 "$HERE/check_e2e.py" "$ROUTED_TRACE_DIR"
