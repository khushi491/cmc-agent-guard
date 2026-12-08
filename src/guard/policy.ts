import { formatPct, formatUsd } from "../format.js";
import type { GuardDecision, PolicyCheck, PolicyInput, SentimentReading, SpendPolicy } from "./types.js";

export class PolicyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PolicyError";
  }
}

function finiteNonNegative(value: number | undefined): boolean {
  return value !== undefined && Number.isFinite(value) && value >= 0;
}

export function assertPolicy(policy: SpendPolicy): void {
  if (!finiteNonNegative(policy.maxUsdPerPayment)) {
    throw new PolicyError("maxUsdPerPayment must be a finite number of 0 or more.");
  }
  if (!finiteNonNegative(policy.maxUsdPerDay)) {
    throw new PolicyError("maxUsdPerDay must be a finite number of 0 or more.");
  }
  if (policy.maxAbsChange24hPct !== undefined && !finiteNonNegative(policy.maxAbsChange24hPct)) {
    throw new PolicyError("maxAbsChange24hPct must be a finite number of 0 or more.");
  }
}

export function isExtremeFear(reading: SentimentReading): boolean {
  const label = reading.classification.trim().toLowerCase().replace(/\s+/g, " ");
  if (label === "extreme fear") return true;
  return reading.value < 20;
}

function decisionFrom(input: PolicyInput, checks: PolicyCheck[], usd: Partial<GuardDecision>): GuardDecision {
  const failed = checks.filter((check) => !check.passed);
  const decision = failed.length === 0 ? "allow" : "deny";
  const reason = (decision === "allow" ? checks : failed).map((check) => check.detail).join(" ");
  return {
    decision,
    reason,
    checks,
    symbol: input.symbol,
    amount: input.amount,
    priceUsd: usd.priceUsd ?? null,
    usdValue: usd.usdValue ?? null,
    percentChange24h: usd.percentChange24h ?? null,
    fearGreed: input.sentiment ?? null,
    spentTodayUsd: input.spentTodayUsd,
    projectedDayUsd: usd.projectedDayUsd ?? null,
  };
}

/**
 * Pure spending decision. No network, no clock, no ledger writes.
 * A payment is allowed only when every check passes.
 */
export function evaluateSpendPolicy(input: PolicyInput): GuardDecision {
  assertPolicy(input.policy);
  if (!Number.isFinite(input.spentTodayUsd) || input.spentTodayUsd < 0) {
    throw new PolicyError("spentTodayUsd must be a finite number of 0 or more.");
  }

  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    return decisionFrom(input, [
      {
        id: "amount",
        passed: false,
        detail: "The coin amount must be a positive finite number.",
      },
    ], {});
  }

  if (input.priceUsd === null || !Number.isFinite(input.priceUsd) || input.priceUsd <= 0) {
    return decisionFrom(input, [
      {
        id: "price",
        passed: false,
        detail: "CoinMarketCap did not return a positive USD price, so the payment cannot be valued.",
      },
    ], { priceUsd: input.priceUsd });
  }

  const usdValue = input.amount * input.priceUsd;
  const projected = input.spentTodayUsd + usdValue;
  const checks: PolicyCheck[] = [];

  checks.push({
    id: "per_payment",
    passed: usdValue <= input.policy.maxUsdPerPayment,
    detail:
      usdValue <= input.policy.maxUsdPerPayment
        ? `This payment is worth ${formatUsd(usdValue)}, within the ${formatUsd(input.policy.maxUsdPerPayment)} per-payment limit.`
        : `This payment is worth ${formatUsd(usdValue)}, above the ${formatUsd(input.policy.maxUsdPerPayment)} per-payment limit.`,
  });

  checks.push({
    id: "daily_cap",
    passed: projected <= input.policy.maxUsdPerDay,
    detail:
      projected <= input.policy.maxUsdPerDay
        ? `Adding it would bring today to ${formatUsd(projected)}, within the ${formatUsd(input.policy.maxUsdPerDay)} daily limit.`
        : `Adding it would bring today to ${formatUsd(projected)}, above the ${formatUsd(input.policy.maxUsdPerDay)} daily limit.`,
  });

  if (input.policy.maxAbsChange24hPct === undefined) {
    checks.push({
      id: "volatility",
      passed: true,
      detail: "The 24h volatility rule is off.",
    });
  } else if (input.percentChange24h === null || !Number.isFinite(input.percentChange24h)) {
    checks.push({
      id: "volatility",
      passed: false,
      detail: "The quote had no 24h change, so the volatility rule blocked the payment.",
    });
  } else {
    const move = Math.abs(input.percentChange24h);
    const limit = input.policy.maxAbsChange24hPct;
    const inside = move <= limit;
    checks.push({
      id: "volatility",
      passed: inside,
      detail: inside
        ? `The 24h move is ${formatPct(input.percentChange24h)}, inside the ${limit}% limit.`
        : `The 24h move is ${formatPct(input.percentChange24h)}, past the ${limit}% limit in either direction.`,
    });
  }

  if (!input.policy.blockOnExtremeFear) {
    checks.push({
      id: "sentiment",
      passed: true,
      detail: "The extreme-fear rule is off.",
    });
  } else if (!input.sentiment) {
    const extra = input.sentimentError ? ` ${input.sentimentError}` : "";
    checks.push({
      id: "sentiment",
      passed: false,
      detail: `Fear & Greed did not load, so the extreme-fear rule blocked the payment.${extra}`,
    });
  } else if (isExtremeFear(input.sentiment)) {
    checks.push({
      id: "sentiment",
      passed: false,
      detail: `The Fear & Greed index is ${input.sentiment.value} (${input.sentiment.classification}). The policy blocks payments in extreme fear.`,
    });
  } else {
    checks.push({
      id: "sentiment",
      passed: true,
      detail: `The Fear & Greed index is ${input.sentiment.value} (${input.sentiment.classification}). That is not extreme fear.`,
    });
  }

  return decisionFrom(input, checks, {
    priceUsd: input.priceUsd,
    usdValue,
    percentChange24h: input.percentChange24h,
    projectedDayUsd: projected,
  });
}
