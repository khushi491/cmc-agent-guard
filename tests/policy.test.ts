import { describe, expect, it } from "vitest";
import { evaluateSpendPolicy, isExtremeFear, PolicyError } from "../src/guard/policy.js";
import type { PolicyInput, SpendPolicy } from "../src/guard/types.js";

const policy: SpendPolicy = {
  maxUsdPerPayment: 100,
  maxUsdPerDay: 150,
  maxAbsChange24hPct: 10,
  blockOnExtremeFear: true,
};

function input(overrides: Partial<PolicyInput> = {}): PolicyInput {
  return {
    symbol: "BTC",
    amount: 0.001,
    priceUsd: 40_000,
    percentChange24h: 1.5,
    spentTodayUsd: 0,
    policy,
    sentiment: { value: 54, classification: "Neutral" },
    ...overrides,
  };
}

describe("evaluateSpendPolicy", () => {
  it("allows a payment inside every limit", () => {
    const decision = evaluateSpendPolicy(input());
    expect(decision.decision).toBe("allow");
    expect(decision.usdValue).toBe(40);
    expect(decision.projectedDayUsd).toBe(40);
    expect(decision.checks.every((check) => check.passed)).toBe(true);
    expect(decision.reason).toContain("within the $100.00 per-payment limit");
  });

  it("allows a payment that lands exactly on both caps", () => {
    const decision = evaluateSpendPolicy(
      input({
        amount: 1,
        priceUsd: 100,
        spentTodayUsd: 50,
        percentChange24h: 10,
        policy: { ...policy, maxUsdPerDay: 150 },
      }),
    );
    expect(decision.usdValue).toBe(100);
    expect(decision.decision).toBe("allow");
    expect(decision.checks.find((check) => check.id === "volatility")?.passed).toBe(true);
  });

  it("denies a payment above the per-payment cap", () => {
    const decision = evaluateSpendPolicy(input({ amount: 0.01, priceUsd: 40_000 }));
    expect(decision.decision).toBe("deny");
    expect(decision.usdValue).toBe(400);
    expect(decision.reason).toContain("above the $100.00 per-payment limit");
  });

  it("denies a payment that would break the daily cap", () => {
    const decision = evaluateSpendPolicy(input({ amount: 0.002, priceUsd: 40_000, spentTodayUsd: 80 }));
    expect(decision.decision).toBe("deny");
    expect(decision.projectedDayUsd).toBe(160);
    expect(decision.reason).toContain("above the $150.00 daily limit");
    expect(decision.checks.find((check) => check.id === "per_payment")?.passed).toBe(true);
  });

  it("denies when the absolute 24h move is past the limit", () => {
    const down = evaluateSpendPolicy(input({ percentChange24h: -10.01 }));
    const up = evaluateSpendPolicy(input({ percentChange24h: 25 }));
    expect(down.decision).toBe("deny");
    expect(up.decision).toBe("deny");
    expect(down.reason).toContain("past the 10% limit");
  });

  it("blocks extreme fear from the classification or from a value under 20", () => {
    expect(isExtremeFear({ value: 4, classification: "Extreme fear" })).toBe(true);
    expect(isExtremeFear({ value: 4, classification: "Extreme Fear" })).toBe(true);
    expect(isExtremeFear({ value: 19, classification: "Fear" })).toBe(true);
    expect(isExtremeFear({ value: 25, classification: "Fear" })).toBe(false);
    expect(isExtremeFear({ value: 90, classification: "Extreme greed" })).toBe(false);

    const decision = evaluateSpendPolicy(
      input({ sentiment: { value: 4, classification: "Extreme fear" } }),
    );
    expect(decision.decision).toBe("deny");
    expect(decision.reason).toContain("extreme fear");
  });

  it("does not apply volatility or fear rules when they are off", () => {
    const decision = evaluateSpendPolicy(
      input({
        percentChange24h: 80,
        sentiment: { value: 4, classification: "Extreme fear" },
        policy: { maxUsdPerPayment: 100, maxUsdPerDay: 150 },
      }),
    );
    expect(decision.decision).toBe("allow");
    expect(decision.reason).toContain("volatility rule is off");
    expect(decision.reason).toContain("extreme-fear rule is off");
  });

  it("denies when a required market field is missing", () => {
    const noChange = evaluateSpendPolicy(input({ percentChange24h: null }));
    const noFear = evaluateSpendPolicy(input({ sentiment: null, sentimentError: "timeout" }));
    expect(noChange.decision).toBe("deny");
    expect(noChange.reason).toContain("no 24h change");
    expect(noFear.decision).toBe("deny");
    expect(noFear.reason).toContain("did not load");
    expect(noFear.reason).toContain("timeout");
  });

  it("denies a non-positive amount or price before the caps", () => {
    expect(evaluateSpendPolicy(input({ amount: 0 })).decision).toBe("deny");
    expect(evaluateSpendPolicy(input({ amount: -1 })).reason).toContain("positive finite number");
    expect(evaluateSpendPolicy(input({ priceUsd: null })).reason).toContain("positive USD price");
    expect(evaluateSpendPolicy(input({ priceUsd: 0 })).checks).toHaveLength(1);
  });

  it("reports every failed rule, not only the first", () => {
    const decision = evaluateSpendPolicy(
      input({
        amount: 1,
        priceUsd: 500,
        spentTodayUsd: 0,
        percentChange24h: 40,
        sentiment: { value: 4, classification: "Extreme fear" },
      }),
    );
    const failed = decision.checks.filter((check) => !check.passed).map((check) => check.id);
    expect(failed).toEqual(["per_payment", "daily_cap", "volatility", "sentiment"]);
  });

  it("rejects a policy or a spend total that is not a usable number", () => {
    expect(() => evaluateSpendPolicy(input({ policy: { ...policy, maxUsdPerPayment: -1 } }))).toThrow(
      PolicyError,
    );
    expect(() => evaluateSpendPolicy(input({ spentTodayUsd: Number.NaN }))).toThrow(PolicyError);
    expect(() =>
      evaluateSpendPolicy(input({ policy: { ...policy, maxAbsChange24hPct: Number.POSITIVE_INFINITY } })),
    ).toThrow(PolicyError);
  });
});
