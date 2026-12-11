/**
 * Second routing level: a sub-task runs in a FRESH Pi process that receives only a written spec, not the
 * parent's history. Its cache starts cold anyway, so it is the cheap moment to pick a different model.
 *
 * Process handling follows the shape of Pi 1.8.0's examples/extensions/subagent/index.ts (MIT, Earendil):
 * spawn `pi --mode json -p --no-session` and read `message_end` events for usage. The spec format, model
 * choice and trace record are my own (Binyam Lemma, with an AI coding agent).
 */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import type { ModelSpec } from "./costs.ts";

export interface SubtaskSpec {
	goal: string;
	known_facts: string;
	files: string[];
	done_when: string;
}

export function renderSpec(spec: SubtaskSpec): string {
	return [
		"You are a sub-agent working on one well-defined piece of a larger coding task.",
		"You do NOT see the parent conversation. Everything you need is below.",
		"",
		`GOAL:\n${spec.goal}`,
		"",
		`WHAT THE PARENT ALREADY KNOWS (do not rediscover it):\n${spec.known_facts || "(nothing)"}`,
		"",
		`FILES THAT MATTER:\n${spec.files.length ? spec.files.map((f) => `- ${f}`).join("\n") : "(none named)"}`,
		"",
		`DONE WHEN:\n${spec.done_when}`,
		"",
		"Finish with a short report: what you found or changed, file paths and line numbers, and anything uncertain.",
	].join("\n");
}

function piInvocation(args: string[]): { command: string; args: string[] } {
	const script = process.argv[1];
	if (script && existsSync(script)) return { command: process.execPath, args: [script, ...args] };
	return { command: "pi", args };
}

export interface SubtaskResult {
	text: string;
	calls: { provider: string; model: string; usage: any; latency_ms: number | null }[];
	exitCode: number | null;
	error: string | null;
}

export function runSubtask(model: ModelSpec, effort: string, prompt: string, cwd: string, signal?: AbortSignal): Promise<SubtaskResult> {
	const args = ["--mode", "json", "-p", "--no-session", "--provider", model.provider, "--model", model.id, "--thinking", effort, prompt];
	const inv = piInvocation(args);
	return new Promise((resolve) => {
		const result: SubtaskResult = { text: "", calls: [], exitCode: null, error: null };
		let buffer = "";
		const proc = spawn(inv.command, inv.args, { cwd, shell: false, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, ROUTED_CHILD: "1" } });
		const onLine = (line: string) => {
			if (!line.trim()) return;
			let ev: any;
			try { ev = JSON.parse(line); } catch { return; }
			if (ev?.type !== "message_end" || ev.message?.role !== "assistant") return;
			const m = ev.message;
			result.calls.push({ provider: m.provider, model: m.model, usage: m.usage, latency_ms: m.timestamp ? Date.now() - m.timestamp : null });
			const text = (Array.isArray(m.content) ? m.content : []).filter((b: any) => b.type === "text").map((b: any) => b.text).join("\n");
			if (text.trim()) result.text = text;
			if (m.stopReason === "error") result.error = m.errorMessage ?? "error";
		};
		proc.stdout.on("data", (d) => {
			const lines = (buffer + d.toString()).split("\n");
			buffer = lines.pop() ?? "";
			lines.forEach(onLine);
		});
		let stderr = "";
		proc.stderr.on("data", (d) => { stderr += d.toString(); });
		proc.on("close", (code) => {
			if (buffer) onLine(buffer);
			result.exitCode = code;
			if (code !== 0 && !result.error) result.error = stderr.slice(-500) || `exit ${code}`;
			resolve(result);
		});
		proc.on("error", (e) => { result.error = String(e); resolve(result); });
		signal?.addEventListener("abort", () => proc.kill("SIGTERM"), { once: true });
	});
}
