/**
 * Offline test harness: two fake providers (no network, no keys) that script a coding session.
 * Used only by tests/e2e.sh. Usage is filled in to imitate a provider cache: if the same model answered
 * the previous call, everything except the new tokens is reported as cache read.
 */
import { fauxAssistantMessage, fauxProvider, fauxText, fauxToolCall } from "@earendil-works/pi-ai";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

export default function (pi: ExtensionAPI) {
	let call = 0;
	let lastModel = "";
	let lastPrompt = 0;
	// Script: two failing commands (step-up signals), a third failure, then edits and a passing check.
	const script = [
		() => fauxToolCall("bash", { command: "ls" }),
		() => fauxToolCall("bash", { command: "cat does-not-exist.txt" }),
		() => fauxToolCall("bash", { command: "cat also-missing.txt" }),
		() => fauxToolCall("bash", { command: "false" }),
		() => fauxToolCall("write", { path: "hello.txt", content: "hello\n" }),
		() => fauxToolCall("bash", { command: "cat hello.txt" }),
		() => fauxToolCall("bash", { command: "echo ok" }),
		() => fauxToolCall("bash", { command: "echo ok2" }),
		() => fauxToolCall("bash", { command: "echo ok3" }),
		() => fauxToolCall("bash", { command: "echo ok4" }),
		() => fauxText("Done: hello.txt written."),
	];
	const factory = (context: any, _opts: any, _state: any, model: any) => {
		const step = script[Math.min(call, script.length - 1)];
		call++;
		const block = step();
		const msg = fauxAssistantMessage(block, { stopReason: block.type === "toolCall" ? "toolUse" : "stop" });
		const promptTokens = Math.ceil(JSON.stringify(context.messages ?? []).length / 4) + 30_000; // + a 30K system/tool prefix
		const warm = lastModel === model.id;
		const cacheRead = warm ? Math.min(lastPrompt, promptTokens) : 0;
		msg.usage = { input: promptTokens - cacheRead, output: 300, cacheRead, cacheWrite: 0, totalTokens: promptTokens + 300, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } } as any;
		lastModel = model.id;
		lastPrompt = promptTokens;
		return msg;
	};
	const strong = fauxProvider({ provider: "fauxstrong", models: [{ id: "strong-1", reasoning: true, contextWindow: 1_000_000, maxTokens: 8000 }] });
	const cheap = fauxProvider({ provider: "fauxcheap", models: [{ id: "cheap-1", reasoning: true, contextWindow: 1_000_000, maxTokens: 8000 }] });
	strong.setResponses(Array.from({ length: 40 }, () => factory));
	cheap.setResponses(Array.from({ length: 40 }, () => factory));
	pi.registerProvider(strong.provider);
	pi.registerProvider(cheap.provider);
}
