"""Assertions on the trace written by tests/e2e.sh."""
import glob, json, sys
d = sys.argv[1]
files = glob.glob(f"{d}/decisions-*.jsonl")
assert files, f"no decision file in {d}"
recs = [json.loads(l) for f in files for l in open(f)]
types = [r["type"] for r in recs]
assert types[0] == "plugin_loaded", types[:3]
dec = [r for r in recs if r["type"] == "decision"]
assert dec, "no decisions"
for r in dec:
    assert r["usage"] is not None, f"decision without usage: {r['id']}"
    for k in ("stay_next_usd", "switch_next_usd", "cache_warm", "prefix_tokens"):
        assert k in r["estimate"], k
    assert r["policy"]["rule_fired"], r["id"]
for r in dec:
    chosen = r["policy"]["to"]["model"]
    answered = f'{r["usage"]["provider"]}/{r["usage"]["model"]}'
    assert chosen == answered, f"call {r['call_index']}: router chose {chosen} but {answered} answered"
print("every decision took effect on the same call:", len(dec), "decisions checked")
rungs = [r["policy"]["to"]["rung"] for r in dec]
fired = [r["policy"]["rule_fired"] for r in dec]
print("rungs :", rungs)
print("rules :", fired)
print("models:", [r["usage"]["model"] for r in dec])
engine = recs[0]["engine"]
if engine == "rules":
    assert max(rungs) >= 1, "expected a step-up after failing commands"
print("engine:", engine, "pi_version:", recs[0]["pi_version"])
receipts = glob.glob(f"{d}/receipt-*.json")
assert receipts, "no receipt"
rc = json.load(open(receipts[0]))
print("receipt:", json.dumps({k: rc[k] for k in ("calls", "switches", "cache_hit_rate", "reference_spend_usd", "estimated_cost_if_pinned_to_A_usd")}))
print("E2E OK")
