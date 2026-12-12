#!/usr/bin/env python3
"""Compute every RESULTS.md figure from the committed run files, and attach task outcomes to the traces.

  python3 scripts/collect_results.py            # reads HELDOUT.md and runs/{A,B,Best}/
Writes:
  results/results.json        every figure, per configuration and per task (the source of RESULTS.md)
  results/results_table.md    the RESULTS.md table, generated
  traces/<task>/decisions-*.jsonl   Best decision records with "outcome" filled in
Reference prices come from extension/routed-harness/policy.json (the same prices the plugin uses).
Actual spend is what Pi reported (usage.cost.total): $0 on the free tiers.

Written by Binyam Lemma (with an AI coding agent). Standard library only.
"""
from __future__ import annotations

import glob
import json
import os
import re
import statistics
import sys
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
POLICY = json.loads((ROOT / "extension/routed-harness/policy.json").read_text())
SPECS = {f"{m['provider']}/{m['id']}": m for m in POLICY["models"].values()}
CONFIGS = ["A", "B", "Best"]
ID_RE = re.compile(r"[A-Za-z0-9_.-]+__[A-Za-z0-9_.-]+")


def heldout_ids() -> list[str]:
    text = (ROOT / "HELDOUT.md").read_text()
    seen, ids = set(), []
    for m in ID_RE.findall(text):
        if m not in seen:
            seen.add(m)
            ids.append(m)
    return ids


def parse_ts(value) -> float | None:
    if value is None:
        return None
    if isinstance(value, (int, float)):
        return value / 1000.0 if value > 1e11 else float(value)
    try:
        return datetime.fromisoformat(str(value).replace("Z", "+00:00")).timestamp()
    except ValueError:
        return None


def ref_cost(key: str, u: dict) -> dict:
    spec = SPECS.get(key)
    if not spec:
        return {"cached": 0.0, "uncached": 0.0, "output": 0.0, "priced": False}
    p = spec["reference_price_usd_per_mtok"]
    return {
        "cached": u["cache_read"] * p["cache_read"] / 1e6,
        "uncached": (u["input"] * p["input"] + u["cache_write"] * p["input"] * p["cache_write_multiplier"]) / 1e6,
        "output": u["output"] * p["output"] / 1e6,
        "priced": True,
    }


def read_session_calls(trial: Path) -> list[dict]:
    calls = []
    for f in sorted(glob.glob(str(trial / "agent" / "pi" / "sessions" / "*.jsonl"))):
        for line in open(f, encoding="utf-8"):
            try:
                ev = json.loads(line)
            except json.JSONDecodeError:
                continue
            msg = ev.get("message") if ev.get("type") == "message" else None
            usage, key, latency, kind = None, None, None, None
            if msg and msg.get("role") == "assistant" and msg.get("stopReason") == "aborted":
                continue  # Pi stopped at max_turns: no request was answered, so it is not an LLM call
            if msg and msg.get("role") == "assistant" and isinstance(msg.get("usage"), dict):
                usage, key, kind = msg["usage"], f"{msg.get('provider')}/{msg.get('model')}", "call"
                start, end = parse_ts(msg.get("timestamp")), parse_ts(ev.get("timestamp"))
                if start is not None and end is not None and end >= start:
                    latency = end - start
                error = msg.get("stopReason") == "error"
            elif ev.get("type") == "compaction" and isinstance(ev.get("usage"), dict):
                usage, key, kind, error = ev["usage"], "compaction", "compaction", False
            if usage is None:
                continue
            u = {k: int(usage.get(src) or 0) for k, src in (("input", "input"), ("cache_read", "cacheRead"), ("cache_write", "cacheWrite"), ("output", "output"))}
            calls.append({"key": key, "kind": kind, "usage": u, "reported_usd": float((usage.get("cost") or {}).get("total") or 0), "latency_s": latency, "error": error})
    return calls


def trial_task_name(result: dict, trial: Path) -> str:
    return str(result.get("task_name") or trial.name)


def match_id(task_name: str, ids: list[str]) -> str | None:
    for i in ids:
        if task_name == i or task_name.endswith("/" + i):
            return i
    return None


def collect(config: str, ids: list[str]) -> dict:
    tasks: dict[str, dict] = {}
    for result_file in sorted(glob.glob(str(ROOT / "runs" / config / "*" / "*" / "result.json"))):
        trial = Path(result_file).parent
        result = json.loads(Path(result_file).read_text())
        tid = match_id(trial_task_name(result, trial), ids)
        if tid is None:
            continue  # not a held-out task: never reported
        rewards = (result.get("verifier_result") or {}).get("rewards") or {}
        reward = rewards.get("reward", next(iter(rewards.values()), None)) if rewards else None
        calls = read_session_calls(trial)
        ex = result.get("exception_info")
        t0 = parse_ts((result.get("agent_execution") or {}).get("started_at"))
        t1 = parse_ts((result.get("agent_execution") or {}).get("finished_at"))
        switches = 0
        prev = None
        for c in calls:
            if c["kind"] != "call" or c["error"]:
                continue
            if prev is not None and c["key"] != prev:
                switches += 1
            prev = c["key"]
        entry = {
            "task_id": tid,
            "trial_dir": str(trial.relative_to(ROOT)),
            "reward": reward,
            "passed": reward is not None and float(reward) >= 1.0,
            "exception": (ex or {}).get("exception_type") if ex else None,
            "exception_message": ((ex or {}).get("exception_message") or "")[:300] if ex else None,
            "agent_wall_clock_s": (t1 - t0) if (t0 and t1) else None,
            "calls": len([c for c in calls if c["kind"] == "call"]),
            "failed_calls": len([c for c in calls if c["kind"] == "call" and c["error"]]),
            "switches": switches,
            "usage": {k: sum(c["usage"][k] for c in calls) for k in ("input", "cache_read", "cache_write", "output")},
            "calls_by_model": {},
            "latencies_s": [c["latency_s"] for c in calls if c["kind"] == "call" and c["latency_s"] is not None and not c["error"]],
            "actual_usd": sum(c["reported_usd"] for c in calls),
            "reference_usd": {"cached": 0.0, "uncached": 0.0, "output": 0.0},
        }
        for c in calls:
            entry["calls_by_model"][c["key"]] = entry["calls_by_model"].get(c["key"], 0) + 1
            rc = ref_cost(c["key"], c["usage"])
            for k in ("cached", "uncached", "output"):
                entry["reference_usd"][k] += rc[k]
        # Keep the latest trial per task id (a re-run replaces an earlier one; both stay in runs/).
        tasks[tid] = entry
    return tasks


def summarise(config: str, tasks: dict, ids: list[str]) -> dict:
    present = [tasks[i] for i in ids if i in tasks]
    passed = [t for t in present if t["passed"]]
    tot_ref = {k: sum(t["reference_usd"][k] for t in present) for k in ("cached", "uncached", "output")}
    prompt = sum(t["usage"]["input"] + t["usage"]["cache_read"] + t["usage"]["cache_write"] for t in present)
    lat = [x for t in present for x in t["latencies_s"]]
    walls = [t["agent_wall_clock_s"] for t in present if t["agent_wall_clock_s"] is not None]
    n_pass = len(passed)
    per_pass = (lambda v: v / n_pass if n_pass else None)
    return {
        "config": config,
        "held_out_total": len(ids),
        "tasks_run": len(present),
        "missing_ids": [i for i in ids if i not in tasks],
        "passed": n_pass,
        "actual_spend_usd": 0.0,  # free tiers, billing not set up on either provider (AI Studio: "Free tier"; OpenRouter :free)
        "pi_catalog_cost_usd": round(sum(t["actual_usd"] for t in present), 6),  # what Pi computed from its built-in price list
        "reference_spend_usd": {**{k: round(v, 6) for k, v in tot_ref.items()}, "total": round(sum(tot_ref.values()), 6)},
        "reference_cost_per_passed_task_usd": {k: (round(per_pass(v), 6) if n_pass else None) for k, v in {**tot_ref, "total": sum(tot_ref.values())}.items()},
        "cache_hit_rate": round(sum(t["usage"]["cache_read"] for t in present) / prompt, 4) if prompt else None,
        "median_latency_per_call_s": round(statistics.median(lat), 2) if lat else None,
        "median_wall_clock_per_task_s": round(statistics.median(walls), 1) if walls else None,
        "mean_wall_clock_per_task_s": round(statistics.mean(walls), 1) if walls else None,
        "switches": sum(t["switches"] for t in present),
        "calls": sum(t["calls"] for t in present),
        "failed_calls": sum(t["failed_calls"] for t in present),
        "tasks_with_exception": [t["task_id"] for t in present if t["exception"]],
    }


def attach_outcomes(best_tasks: dict) -> int:
    n = 0
    for tid, t in best_tasks.items():
        src = ROOT / t["trial_dir"] / "agent" / "routed"
        dst = ROOT / "traces" / tid
        files = sorted(glob.glob(str(src / "decisions-*.jsonl")))
        if not files:
            continue
        dst.mkdir(parents=True, exist_ok=True)
        for f in files:
            out = []
            for line in open(f, encoding="utf-8"):
                rec = json.loads(line)
                if rec.get("type") in ("decision", "call"):
                    rec["outcome"] = {"task_id": tid, "reward": t["reward"], "passed": t["passed"], "exception": t["exception"]}
                    n += 1
                out.append(json.dumps(rec))
            (dst / Path(f).name).write_text("\n".join(out) + "\n")
        for r in glob.glob(str(src / "receipt-*.json")):
            (dst / Path(r).name).write_text(Path(r).read_text())
    return n


def estimate_vs_actual(best_tasks: dict) -> dict:
    """Compare each decision's pre-call estimate with the usage the provider reported for that call."""
    rows = []
    for tid, t in best_tasks.items():
        for f in sorted(glob.glob(str(ROOT / t["trial_dir"] / "agent" / "routed" / "decisions-*.jsonl"))):
            for line in open(f, encoding="utf-8"):
                rec = json.loads(line)
                if rec.get("type") != "decision" or rec.get("level") != "call" or not rec.get("usage"):
                    continue
                u, e = rec["usage"], rec["estimate"]
                if u.get("stop_reason") in ("error", "aborted"):
                    continue
                prompt = u["uncached_input"] + u["cache_read"] + u["cache_write"]
                rows.append({
                    "task_id": tid, "id": rec["id"], "switched": rec["switched"], "rule": rec["policy"]["rule_fired"],
                    "model": u["provider"] + "/" + u["model"],
                    "estimated_usd": rec.get("estimate_for_chosen_usd"), "actual_reference_usd": u["reference_cost_usd"],
                    "estimated_prefix_tokens": e["prefix_tokens"], "reported_prompt_tokens": prompt,
                    "predicted_warm": e["cache_warm"] if not rec["switched"] else False,
                    "reported_cache_read": u["cache_read"],
                })
    if not rows:
        return {"n": 0}
    est = sum(r["estimated_usd"] or 0 for r in rows)
    act = sum(r["actual_reference_usd"] for r in rows)
    abs_err = [abs((r["estimated_usd"] or 0) - r["actual_reference_usd"]) for r in rows]
    tok_ratio = [r["reported_prompt_tokens"] / r["estimated_prefix_tokens"] for r in rows if r["estimated_prefix_tokens"]]
    warm = [r for r in rows if r["predicted_warm"] and r["reported_prompt_tokens"] > 0]
    warm_hit = [r for r in warm if r["reported_cache_read"] > 0]
    cold = [r for r in rows if not r["predicted_warm"] and r["reported_prompt_tokens"] > 0]
    cold_hit = [r for r in cold if r["reported_cache_read"] > 0]
    by_model = {}
    for r in rows:
        m = by_model.setdefault(r["model"], {"calls": 0, "calls_with_cache_read": 0, "cache_read": 0, "prompt": 0})
        m["calls"] += 1
        m["calls_with_cache_read"] += 1 if r["reported_cache_read"] > 0 else 0
        m["cache_read"] += r["reported_cache_read"]
        m["prompt"] += r["reported_prompt_tokens"]
    return {
        "n": len(rows),
        "sum_estimated_usd": round(est, 6), "sum_actual_reference_usd": round(act, 6),
        "total_drift_pct": round((est - act) / act * 100, 1) if act else None,
        "mean_abs_error_usd": round(sum(abs_err) / len(abs_err), 6),
        "median_reported_over_estimated_prompt_tokens": round(statistics.median(tok_ratio), 3) if tok_ratio else None,
        "predicted_warm_calls": len(warm), "predicted_warm_with_cache_read": len(warm_hit),
        "predicted_cold_calls": len(cold), "predicted_cold_with_cache_read": len(cold_hit),
        "by_model": by_model,
        "switch_rows": [r for r in rows if r["switched"]],
    }


def fmt(v, kind="usd"):
    if v is None:
        return "n/a"
    if kind == "usd":
        return f"${v:.4f}"
    if kind == "pct":
        return f"{v * 100:.1f}%"
    return str(v)


def main() -> int:
    ids = heldout_ids()
    if not ids:
        print("HELDOUT.md has no task ids yet.")
        return 1
    per_task = {c: collect(c, ids) for c in CONFIGS}
    summary = {c: summarise(c, per_task[c], ids) for c in CONFIGS}
    n_traced = attach_outcomes(per_task["Best"])
    out = ROOT / "results"
    out.mkdir(exist_ok=True)
    eva = estimate_vs_actual(per_task["Best"])
    (out / "estimate_vs_actual.json").write_text(json.dumps(eva, indent=2) + "\n")
    if eva.get("n"):
        lines = ["| Measure | Value |", "|---|---|",
                 f"| Routed calls compared | {eva['n']} |",
                 f"| Sum of pre-call estimates (reference $) | {eva['sum_estimated_usd']:.4f} |",
                 f"| Sum of costs from reported usage (reference $) | {eva['sum_actual_reference_usd']:.4f} |",
                 f"| Total drift (estimate vs reported) | {eva['total_drift_pct']}% |",
                 f"| Mean absolute error per call ($) | {eva['mean_abs_error_usd']:.6f} |",
                 f"| Median reported prompt tokens / estimated prefix | {eva['median_reported_over_estimated_prompt_tokens']} |",
                 f"| Calls predicted warm that reported cache reads | {eva['predicted_warm_with_cache_read']} of {eva['predicted_warm_calls']} |",
                 f"| Calls predicted cold that reported cache reads | {eva['predicted_cold_with_cache_read']} of {eva['predicted_cold_calls']} |"]
        lines += ["", "| Model | Calls | Calls with cache reads | Cache reads / prompt tokens |", "|---|---|---|---|"]
        for k, m in eva["by_model"].items():
            lines.append(f"| {k} | {m['calls']} | {m['calls_with_cache_read']} | {(m['cache_read'] / m['prompt'] * 100 if m['prompt'] else 0):.1f}% |")
        (out / "estimate_vs_actual.md").write_text("\n".join(lines) + "\n")
        print("\n".join(lines))
    (out / "results.json").write_text(json.dumps({"held_out_ids": ids, "summary": summary, "per_task": per_task, "reference_prices": {k: v["reference_price_usd_per_mtok"] for k, v in SPECS.items()}, "policy_version": POLICY["version"]}, indent=2) + "\n")
    rows = [
        ("Tasks passed / held-out total", lambda s: f"{s['passed']} / {s['held_out_total']}"),
        ("Tasks actually run", lambda s: f"{s['tasks_run']}" + (f" (missing: {', '.join(s['missing_ids'])})" if s["missing_ids"] else "")),
        ("Actual spend (free tiers, no billing)", lambda s: fmt(s["actual_spend_usd"])),
        ("Pi's own cost figure (its built-in price list; not money spent)", lambda s: fmt(s["pi_catalog_cost_usd"])),
        ("Reference spend: cached input", lambda s: fmt(s["reference_spend_usd"]["cached"])),
        ("Reference spend: uncached input", lambda s: fmt(s["reference_spend_usd"]["uncached"])),
        ("Reference spend: output", lambda s: fmt(s["reference_spend_usd"]["output"])),
        ("Reference spend, total", lambda s: fmt(s["reference_spend_usd"]["total"])),
        ("Reference cost per passed task: cached input", lambda s: fmt(s["reference_cost_per_passed_task_usd"]["cached"]) if s["passed"] else "undefined (0 passed)"),
        ("Reference cost per passed task: uncached input", lambda s: fmt(s["reference_cost_per_passed_task_usd"]["uncached"]) if s["passed"] else "undefined (0 passed)"),
        ("Reference cost per passed task: output", lambda s: fmt(s["reference_cost_per_passed_task_usd"]["output"]) if s["passed"] else "undefined (0 passed)"),
        ("Reference cost per passed task: total", lambda s: fmt(s["reference_cost_per_passed_task_usd"]["total"]) if s["passed"] else "undefined (0 passed)"),
        ("Cache hit rate (cache reads / prompt tokens)", lambda s: fmt(s["cache_hit_rate"], "pct")),
        ("Median latency per LLM call (s)", lambda s: fmt(s["median_latency_per_call_s"], "n")),
        ("Wall-clock per task, median (s)", lambda s: fmt(s["median_wall_clock_per_task_s"], "n")),
        ("Model switches", lambda s: str(s["switches"])),
        ("LLM calls (failed calls)", lambda s: f"{s['calls']} ({s['failed_calls']})"),
    ]
    table = ["| Figure | A (Hydrogen pinned) | B (Nemotron :free pinned) | Best (routed, rules engine) |", "|---|---|---|---|"]
    for label, f in rows:
        table.append(f"| {label} | " + " | ".join(f(summary[c]) for c in CONFIGS) + " |")
    table.append("")
    table.append("| Task | A | B | Best |")
    table.append("|---|---|---|---|")
    for i in ids:
        cells = []
        for c in CONFIGS:
            t = per_task[c].get(i)
            cells.append("not run" if t is None else ("pass" if t["passed"] else ("fail" + (f" ({t['exception']})" if t["exception"] else ""))))
        table.append(f"| {i} | " + " | ".join(cells) + " |")
    (out / "results_table.md").write_text("\n".join(table) + "\n")
    print("\n".join(table))
    print(f"\nDecision records with outcomes: {n_traced}  -> traces/")
    for c in CONFIGS:
        if summary[c]["missing_ids"]:
            print(f"WARNING: {c} is missing {len(summary[c]['missing_ids'])} held-out id(s): {summary[c]['missing_ids']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
