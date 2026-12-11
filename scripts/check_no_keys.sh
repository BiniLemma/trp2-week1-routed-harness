#!/usr/bin/env bash
# Fail if an API key appears anywhere in the repository (run before every commit).
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PATTERNS=('sk-or-v1-[A-Za-z0-9]{8,}' 'AQ\.Ab[A-Za-z0-9_-]{8,}' 'AIza[0-9A-Za-z_-]{20,}')
[ -n "${GEMINI_API_KEY:-}" ] && PATTERNS+=("$(printf '%s' "$GEMINI_API_KEY" | sed 's/[.[\*^$]/\\&/g')")
[ -n "${OPENROUTER_API_KEY:-}" ] && PATTERNS+=("$(printf '%s' "$OPENROUTER_API_KEY" | sed 's/[.[\*^$]/\\&/g')")
found=0
for p in "${PATTERNS[@]}"; do
  if grep -rIlE --exclude-dir=.git --exclude-dir=node_modules "$p" "$ROOT" >/dev/null 2>&1; then
    echo "KEY FOUND (pattern ${p:0:12}...) in:"; grep -rIlE --exclude-dir=.git --exclude-dir=node_modules "$p" "$ROOT"; found=1
  fi
done
[ $found -eq 0 ] && echo "Key check: no API keys found." || { echo "Remove the keys above before committing."; exit 1; }
