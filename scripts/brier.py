#!/usr/bin/env python3
"""Brier score of PREDICTIONS.md against the outcomes recorded in FAILURES.md.

PREDICTIONS.md: the table row for each scenario starts with "| S1 ...", "| S2 ...", "| S3 ..." and the
second column is the probability. FAILURES.md: a table under "## Prediction outcomes" whose rows start
with "| S1 |" and whose third column is 1 (happened) or 0 (did not happen).
Brier = mean over scenarios of (probability - outcome)^2.  Lower is better; 0.25 = always answering 0.5.
"""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
pred = {}
for line in (ROOT / "PREDICTIONS.md").read_text().splitlines():
    m = re.match(r"\|\s*(S\d)\b[^|]*\|\s*([01](?:\.\d+)?)\s*\|", line)
    if m:
        pred[m.group(1)] = float(m.group(2))
out = {}
text = (ROOT / "FAILURES.md").read_text()
section = text.split("## Prediction outcomes", 1)[1] if "## Prediction outcomes" in text else ""
for line in section.splitlines():
    m = re.match(r"\|\s*(S\d)\s*\|[^|]*\|\s*([01])\s*\|", line)
    if m:
        out[m.group(1)] = int(m.group(2))
if set(pred) != set(out):
    print(f"Mismatch: predictions {sorted(pred)} vs outcomes {sorted(out)}")
    sys.exit(1)
terms = {k: (pred[k] - out[k]) ** 2 for k in sorted(pred)}
score = sum(terms.values()) / len(terms)
for k in sorted(pred):
    print(f"{k}: p={pred[k]:.2f} outcome={out[k]} (p-o)^2={terms[k]:.4f}")
print(f"Brier score = {score:.4f}  (0.25 = answering 0.5 for everything)")
stated = re.search(r"Brier score[^0-9]*([0-9]\.[0-9]+)", section)
if stated and abs(float(stated.group(1)) - round(score, 4)) > 0.00005:
    print(f"WARNING: FAILURES.md states {stated.group(1)}, computed {score:.4f}")
    sys.exit(1)
