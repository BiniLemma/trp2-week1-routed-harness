/**
 * Session features read from the conversation Pi is about to send.
 * Everything here is computed from `request.messages`, so the same input always gives the same features
 * (a decision can be replayed from its trace record).
 *
 * Written by Binyam Lemma (with an AI coding agent) for TRP2 Week 1. Not forked.
 */
import type { Message } from "@earendil-works/pi-ai";

export interface Features {
	/** Why Pi is making this request: user | continuation | retry | direct */
	reason: string;
	/** Number of assistant responses already in the conversation. */
	callIndex: number;
	/** Estimated tokens Pi will send (the prefix). */
	prefixTokens: number;
	/** Estimated tokens added since the last response (not yet in any cache). */
	newTokens: number;
	/** Output tokens of the last response (used to guess the next one). */
	lastOutputTokens: number | null;
	/** Seconds since the last response started; null if there is none. */
	idleSeconds: number | null;
	/** provider/id of the model that produced the last successful response. */
	lastModelKey: string | null;
	/** Tool results marked as errors among the most recent `window` tool results. */
	failedToolResultsRecent: number;
	/** Tool results whose output looks like a failing test run, across the task. */
	failingTestRuns: number;
	/** Highest number of edit/write calls aimed at one file. */
	maxSameFileEdits: number;
	/** The file with the most edits. */
	mostEditedFile: string | null;
	/** Assistant calls since the last successful edit or write (or since the start). */
	callsWithoutProgress: number;
	/** First sensitive pattern found in the task text or in tool-call arguments, if any. */
	sensitivePathHit: string | null;
	/** Error text of the failed request, for retries. */
	lastError: string | null;
}

const EDIT_TOOLS = new Set(["edit", "write"]);
const TEST_FAILURE = /(\b\d+ failed\b|\bFAILED\b|AssertionError|Traceback \(most recent call last\)|\bERROR collecting\b|npm ERR! Test failed|Tests?:\s+\d+ failed)/;

function textOf(content: unknown): string {
	if (typeof content === "string") return content;
	if (!Array.isArray(content)) return "";
	return content
		.map((block: any) => {
			if (block?.type === "text") return block.text ?? "";
			if (block?.type === "toolCall") return JSON.stringify(block.arguments ?? {});
			if (block?.type === "thinking") return block.thinking ?? "";
			return "";
		})
		.join("\n");
}

/** Rough token count: 4 characters per token. Only used when the provider has not reported usage yet. */
export function approxTokens(text: string): number {
	return Math.ceil(text.length / 4);
}

function messageChars(message: Message): number {
	const anyMsg = message as any;
	if (anyMsg.role === "system") {
		// Pi 1.8 system messages may carry their text in `sections` (preamble, tools, rules, docs, cwd).
		const text = typeof anyMsg.content === "string" ? anyMsg.content : "";
		return text.length + (anyMsg.sections ? JSON.stringify(anyMsg.sections).length : 0);
	}
	return textOf(anyMsg.content).length;
}

export function extractFeatures(
	messages: readonly Message[],
	reason: string,
	opts: { window: number; sensitivePatterns: string[]; now: number; failedMessage?: any; firstCallOverheadTokens?: number },
): Features {
	let callIndex = 0;
	let lastAssistantIdx = -1;
	let lastAssistant: any = null;
	for (let i = 0; i < messages.length; i++) {
		const m: any = messages[i];
		if (m.role === "assistant") {
			callIndex++;
			if (m.stopReason !== "error" && m.stopReason !== "aborted") {
				lastAssistantIdx = i;
				lastAssistant = m;
			}
		}
	}

	// Prefix estimate: what the provider reported for the last call, plus everything added after it.
	let prefixTokens = 0;
	let newTokens = 0;
	let lastOutputTokens: number | null = null;
	if (lastAssistant?.usage) {
		const u = lastAssistant.usage;
		prefixTokens = (u.input ?? 0) + (u.cacheRead ?? 0) + (u.cacheWrite ?? 0) + (u.output ?? 0);
		lastOutputTokens = u.output ?? null;
		newTokens = u.output ?? 0; // the last answer itself is new to the cache
		for (let i = lastAssistantIdx + 1; i < messages.length; i++) {
			const t = Math.ceil(messageChars(messages[i]) / 4);
			prefixTokens += t;
			newTokens += t;
		}
	} else {
		for (const m of messages) prefixTokens += Math.ceil(messageChars(m) / 4);
		// Tool definitions are sent by Pi but are not in `messages`; add the observed overhead.
		prefixTokens += opts.firstCallOverheadTokens ?? 0;
		newTokens = prefixTokens;
	}

	const idleSeconds = lastAssistant?.timestamp ? Math.max(0, (opts.now - lastAssistant.timestamp) / 1000) : null;
	const lastModelKey = lastAssistant ? `${lastAssistant.provider}/${lastAssistant.model}` : null;

	// Tool results.
	const toolResults = messages.filter((m: any) => m.role === "toolResult") as any[];
	const recent = toolResults.slice(-opts.window);
	const failedToolResultsRecent = recent.filter((r) => r.isError).length;
	const failingTestRuns = toolResults.filter((r) => r.toolName === "bash" && TEST_FAILURE.test(textOf(r.content))).length;

	// Edits per file and progress.
	const editsPerFile = new Map<string, number>();
	const callIdToPath = new Map<string, string>();
	let callsWithoutProgress = 0;
	let sensitivePathHit: string | null = null;
	const checkSensitive = (text: string) => {
		if (sensitivePathHit) return;
		for (const p of opts.sensitivePatterns) if (text.includes(p)) { sensitivePathHit = p; return; }
	};

	for (const m of messages as any[]) {
		if (m.role === "user") checkSensitive(textOf(m.content));
		if (m.role === "assistant") {
			callsWithoutProgress++;
			for (const block of Array.isArray(m.content) ? m.content : []) {
				if (block?.type !== "toolCall") continue;
				const args = block.arguments ?? {};
				const path = typeof args.path === "string" ? args.path : typeof args.file_path === "string" ? args.file_path : null;
				checkSensitive(JSON.stringify(args));
				if (EDIT_TOOLS.has(block.name) && path) {
					editsPerFile.set(path, (editsPerFile.get(path) ?? 0) + 1);
					callIdToPath.set(block.id, path);
				}
			}
		}
		if (m.role === "toolResult" && EDIT_TOOLS.has(m.toolName) && !m.isError) callsWithoutProgress = 0;
	}

	let maxSameFileEdits = 0;
	let mostEditedFile: string | null = null;
	for (const [path, n] of editsPerFile) if (n > maxSameFileEdits) { maxSameFileEdits = n; mostEditedFile = path; }

	const lastError = opts.failedMessage?.errorMessage ? String(opts.failedMessage.errorMessage).slice(0, 300) : null;

	return {
		reason,
		callIndex,
		prefixTokens,
		newTokens,
		lastOutputTokens,
		idleSeconds,
		lastModelKey,
		failedToolResultsRecent,
		failingTestRuns,
		maxSameFileEdits,
		mostEditedFile,
		callsWithoutProgress,
		sensitivePathHit,
		lastError,
	};
}
