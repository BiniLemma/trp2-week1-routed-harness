/**
 * Switch-cost model. Prices are REFERENCE prices from policy.json (what the same tokens would cost on the
 * paid endpoint). Actual spend on the free tiers is $0; every figure here is labelled "reference".
 *
 * Written by Binyam Lemma (with an AI coding agent) for TRP2 Week 1. Not forked.
 */

export interface PriceSpec {
	input: number;
	output: number;
	cache_read: number;
	/** Cache-write price as a multiple of the input price (1.0 = no write premium). */
	cache_write_multiplier: number;
}

export interface ModelSpec {
	provider: string;
	id: string;
	label: string;
	tier: number;
	reference_price_usd_per_mtok: PriceSpec;
	cache_ttl_seconds: number;
	/** If > 0, the provider caches whole blocks of this many tokens only (observed for Nemotron :free). */
	cache_block_tokens?: number;
}

export interface TokenSplit {
	uncachedInput: number;
	cacheRead: number;
	cacheWrite: number;
	output: number;
}

/** Reference cost in USD of one call with this token split. */
export function callCostUsd(price: PriceSpec, t: TokenSplit): number {
	return (
		(t.uncachedInput * price.input +
			t.cacheWrite * price.input * price.cache_write_multiplier +
			t.cacheRead * price.cache_read +
			t.output * price.output) /
		1_000_000
	);
}

/** Reference cost split into parts, for receipts and RESULTS.md. */
export function costParts(price: PriceSpec, t: TokenSplit) {
	return {
		cached_input_usd: (t.cacheRead * price.cache_read) / 1_000_000,
		uncached_input_usd: (t.uncachedInput * price.input + t.cacheWrite * price.input * price.cache_write_multiplier) / 1_000_000,
		output_usd: (t.output * price.output) / 1_000_000,
	};
}

/**
 * Next call on `model`.
 * warm = this model answered the last call and the gap is shorter than its cache lifetime,
 *        so everything except the new tokens is a cache read.
 * cold = the whole prefix is written again (switch, idle gap, compaction, first call).
 */
export function nextCallCost(model: ModelSpec, prefixTokens: number, newTokens: number, outputTokens: number, warm: boolean): number {
	const p = model.reference_price_usd_per_mtok;
	if (warm) {
		const reusable = Math.max(0, prefixTokens - newTokens);
		const block = model.cache_block_tokens ?? 0;
		const cached = block > 0 ? Math.floor(reusable / block) * block : reusable;
		return callCostUsd(p, { uncachedInput: 0, cacheRead: cached, cacheWrite: prefixTokens - cached, output: outputTokens });
	}
	return callCostUsd(p, { uncachedInput: 0, cacheRead: 0, cacheWrite: prefixTokens, output: outputTokens });
}

export interface SwitchEstimate {
	current: string;
	target: string;
	prefix_tokens: number;
	new_tokens: number;
	expected_output_tokens: number;
	idle_seconds: number | null;
	cache_ttl_seconds: number;
	cache_warm: boolean;
	cache_cold_reason: string | null;
	stay_next_usd: number;
	switch_next_usd: number;
	switch_premium_ratio: number | null;
	horizon_calls: number;
	stay_horizon_usd: number;
	switch_horizon_usd: number;
	switch_pays_over_horizon: boolean;
}

/**
 * Price staying on `current` against switching to `target` for the next call and over `horizon` calls.
 * After the first call both options are assumed warm, so the horizon shows when a switch pays back.
 */
export function estimateSwitch(args: {
	current: ModelSpec;
	target: ModelSpec;
	prefixTokens: number;
	newTokens: number;
	expectedOutputTokens: number;
	idleSeconds: number | null;
	currentAnsweredLast: boolean;
	cacheResetReason: string | null;
	horizon: number;
}): SwitchEstimate {
	const { current, target, prefixTokens, newTokens, expectedOutputTokens, idleSeconds, horizon } = args;
	let coldReason: string | null = args.cacheResetReason;
	if (!coldReason && !args.currentAnsweredLast) coldReason = "current model did not answer the last call";
	if (!coldReason && current.cache_ttl_seconds <= 0) coldReason = `${current.label} reports no cache reads (lifetime 0 in policy)`;
	if (!coldReason && idleSeconds === null) coldReason = "first call of the session";
	if (!coldReason && idleSeconds !== null && idleSeconds > current.cache_ttl_seconds) coldReason = `idle ${Math.round(idleSeconds)} s > cache lifetime ${current.cache_ttl_seconds} s`;
	const warm = coldReason === null;

	const stayNext = nextCallCost(current, prefixTokens, newTokens, expectedOutputTokens, warm);
	const switchNext = current.id === target.id && current.provider === target.provider
		? stayNext
		: nextCallCost(target, prefixTokens, newTokens, expectedOutputTokens, false);
	const perCallNewTokens = Math.max(newTokens, 500);
	const stayWarm = nextCallCost(current, prefixTokens, perCallNewTokens, expectedOutputTokens, current.cache_ttl_seconds > 0);
	const targetWarm = nextCallCost(target, prefixTokens, perCallNewTokens, expectedOutputTokens, target.cache_ttl_seconds > 0);
	const stayHorizon = stayNext + Math.max(0, horizon - 1) * stayWarm;
	const switchHorizon = switchNext + Math.max(0, horizon - 1) * targetWarm;

	return {
		current: `${current.provider}/${current.id}`,
		target: `${target.provider}/${target.id}`,
		prefix_tokens: prefixTokens,
		new_tokens: newTokens,
		expected_output_tokens: expectedOutputTokens,
		idle_seconds: idleSeconds === null ? null : Math.round(idleSeconds * 10) / 10,
		cache_ttl_seconds: current.cache_ttl_seconds,
		cache_warm: warm,
		cache_cold_reason: coldReason,
		stay_next_usd: round6(stayNext),
		switch_next_usd: round6(switchNext),
		switch_premium_ratio: stayNext > 0 ? Math.round((switchNext / stayNext) * 100) / 100 : null,
		horizon_calls: horizon,
		stay_horizon_usd: round6(stayHorizon),
		switch_horizon_usd: round6(switchHorizon),
		switch_pays_over_horizon: switchHorizon < stayHorizon,
	};
}

export function round6(x: number): number {
	return Math.round(x * 1e6) / 1e6;
}
