#!/usr/bin/env bash
# Install the pinned Pi version and the routed-harness plugin (inside your Pi Docker container).
#   bash scripts/install_plugin.sh
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
npm install -g --ignore-scripts @earendil-works/pi-coding-agent@1.8.0
mkdir -p "$HOME/.pi/agent/extensions/routed-harness"
cp "$ROOT"/extension/routed-harness/* "$HOME/.pi/agent/extensions/routed-harness/"
echo "Installed Pi $(pi --version) + routed-harness. Start it with: pi --provider routed --model auto"
