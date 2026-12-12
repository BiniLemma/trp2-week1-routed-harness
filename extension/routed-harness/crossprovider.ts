/**
 * Cross-provider switch fix for Gemini 3/4 (found in the demo run, 12 Dec 2026).
 *
 * After a switch from another provider (Nemotron) to Gemini 4 Hydrogen, Pi re-sends the earlier tool calls
 * WITHOUT a thought signature (the original model's signature is not valid for Gemini). Gemini 4 then rejects
 * the whole request: HTTP 400 "Function call is missing a thought_signature in functionCall parts", and Pi does
 * not retry a 400, so the task ends (demo/ run, call 6).
 *
 * Google's documented remedy for function calls that the API did not generate (e.g. history transferred from
 * a model without thought signatures): set thought_signature to "skip_thought_signature_validator", as a last
 * resort, because it can lower the model's performance.
 * Source: https://docs.cloud.google.com/vertex-ai/generative-ai/docs/thought-signatures (and the Gemini API
 * "Thought signatures" page), checked 12 Dec 2026.
 *
 * What this changes in the outgoing request: ONLY a `thoughtSignature` field on functionCall parts that have
 * none, and only in Google `generateContent` payloads. Message text, the system instruction and the tool list
 * are untouched. Calls that already carry a signature (Gemini's own earlier calls) are left as they are.
 */
export const SKIP_SIGNATURE = "skip_thought_signature_validator";

export function addMissingGeminiSignatures(payload: any): { payload: any; patched: number } {
	if (!payload || !Array.isArray(payload.contents)) return { payload, patched: 0 };
	let patched = 0;
	const contents = payload.contents.map((content: any) => {
		if (!content || content.role !== "model" || !Array.isArray(content.parts)) return content;
		const parts = content.parts.map((part: any) => {
			if (part && part.functionCall && !part.thoughtSignature) {
				patched++;
				return { ...part, thoughtSignature: SKIP_SIGNATURE };
			}
			return part;
		});
		return { ...content, parts };
	});
	return patched ? { payload: { ...payload, contents }, patched } : { payload, patched: 0 };
}
