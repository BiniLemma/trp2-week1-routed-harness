#!/usr/bin/env bash
# DEMO (not part of RESULTS.md): one Best run on a task that is NOT in HELDOUT.md, with the demo policy
# (extension/routed-harness/policy-demo.json: step-up triggers fire sooner) to show a real-provider switch.
# Output goes to demo/, which scripts/collect_results.py never reads.
#   bash scripts/run_demo.sh
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
: "${GEMINI_API_KEY:?export GEMINI_API_KEY first}"
: "${OPENROUTER_API_KEY:?export OPENROUTER_API_KEY first}"
TASK="${DEMO_TASK:-BerriAI__litellm-14715}"
if grep -q "$TASK" HELDOUT.md; then echo "$TASK is a held-out task: pick another one"; exit 1; fi
export PYTHONPATH="$ROOT:${PYTHONPATH:-}"
harbor run -d swe-rebench/swe-rebench-leaderboard -i "*$TASK" \
  -a harbor_agent.routed_pi:RoutedPi -m routed/auto \
  --ae ROUTED_ENGINE=rules --ae ROUTED_POLICY_FILE=policy-demo.json \
  --ak version=1.8.0 --ak "max_turns=${MAX_TURNS:-12}" \
  --ae "GEMINI_API_KEY=$GEMINI_API_KEY" --ae "OPENROUTER_API_KEY=$OPENROUTER_API_KEY" \
  --skip-credential-checks -n 1 -o demo --job-name "demo-best-$(date +%Y%m%d-%H%M%S)" --yes
bash "$ROOT/scripts/redact_test_keys.sh"
bash "$ROOT/scripts/check_no_keys.sh"
