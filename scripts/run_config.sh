#!/usr/bin/env bash
# Run one configuration through Harbor on every task id in a list (default HELDOUT.md).
#   bash scripts/run_config.sh A    [ids-file]   # Pi pinned to the strong model (gemini-4-hydrogen)
#   bash scripts/run_config.sh B    [ids-file]   # Pi pinned to the cheap model (nemotron-3-ultra :free)
#   bash scripts/run_config.sh Best [ids-file]   # Pi + routed-harness (rules engine)
# Needs GEMINI_API_KEY and OPENROUTER_API_KEY in the environment. Run from Ubuntu (WSL) with Docker.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
CONFIG="${1:?usage: run_config.sh A|B|Best [ids-file]}"
IDS_FILE="${2:-HELDOUT.md}"
: "${GEMINI_API_KEY:?export GEMINI_API_KEY first}"
: "${OPENROUTER_API_KEY:?export OPENROUTER_API_KEY first}"
DATASET="${DATASET:-swe-rebench/swe-rebench-leaderboard}"
PI_VERSION="1.8.0"
MAX_TURNS="${MAX_TURNS:-40}"

mapfile -t IDS < <(grep -oE '[A-Za-z0-9_.-]+__[A-Za-z0-9_.-]+' "$IDS_FILE" | awk '!seen[$0]++')
[ "${#IDS[@]}" -gt 0 ] || { echo "No task ids found in $IDS_FILE"; exit 1; }
INCLUDE=()
# Harbor names tasks "swe-rebench/<id>" and matches -i patterns exactly (fnmatch), so match "*<id>".
for id in "${IDS[@]}"; do INCLUDE+=(-i "*$id"); done

case "$CONFIG" in
  A)    AGENT=(-a pi -m google/gemini-4-hydrogen) ;;
  B)    AGENT=(-a pi -m "openrouter/nvidia/nemotron-3-ultra-550b-a55b:free") ;;
  Best) AGENT=(-a harbor_agent.routed_pi:RoutedPi -m routed/auto --ae "ROUTED_ENGINE=${ROUTED_ENGINE:-rules}") ;;
  *) echo "CONFIG must be A, B or Best"; exit 1 ;;
esac

export PYTHONPATH="$ROOT:${PYTHONPATH:-}"
echo "Running $CONFIG on ${#IDS[@]} task(s) from $IDS_FILE with dataset $DATASET"
harbor run -d "$DATASET" "${INCLUDE[@]}" "${AGENT[@]}" \
  --ak "version=$PI_VERSION" --ak "max_turns=$MAX_TURNS" \
  --ae "GEMINI_API_KEY=$GEMINI_API_KEY" --ae "OPENROUTER_API_KEY=$OPENROUTER_API_KEY" \
  --skip-credential-checks -n 1 -o "runs/$CONFIG" --job-name "$CONFIG-$(date +%Y%m%d-%H%M%S)" --yes
bash "$ROOT/scripts/redact_test_keys.sh"
bash "$ROOT/scripts/check_no_keys.sh"
