import { describe, expect, it } from "vitest";
import type { AssetQuote, FearGreed, GlobalMetrics, MarketData, QuoteQuery } from "../src/cmc/types.js";
import { evaluateSpend } from "../src/guard/evaluate.js";
import { SpendLedger } from "../src/guard/ledger.js";

function asset(overrides: Partial<AssetQuote>): AssetQuote {
  return {
    id: 1,
    name: "Bitcoin",
    symbol: "BTC",
    slug: "bitcoin",
    cmcRank: 1,
    convert: "USD",
    price: 40_000,
    percentChange24h: 1,
    marketCap: 800_000_000_000,
    volume24h: 20_000_000_000,
    lastUpdated: "2026-12-08T12:00:00.000Z",
    ...overrides,
  };
}

function market(options: { fear?: FearGreed | Error; assets?: AssetQuote[] }): MarketData {
  const assets = options.assets ?? [asset({})];
  return {
    async getQuotes(_query: QuoteQuery) {
      return assets;
    },
    async getListings() {
      return assets;
    },
    async getGlobalMetrics(): Promise<GlobalMetrics> {
      throw new Error("not used");
    },
    async getFearGreed() {
      if (options.fear instanceof Error) throw options.fear;
      return options.fear ?? { value: 54, classification: "Neutral", updateTime: null };
    },
  };
}

const policy = {
  maxUsdPerPayment: 100,
  maxUsdPerDay: 150,
  maxAbsChange24hPct: 10,
  blockOnExtremeFear: true,
};

describe("evaluateSpend", () => {
  it("allows a small payment, records it, and ignores a shared ticker", async () => {
    const ledger = new SpendLedger([], () => new Date("2026-12-08T12:00:00.000Z"));
    const decision = await evaluateSpend(
      market({
        assets: [
          asset({ id: 99, name: "Not Bitcoin", cmcRank: 800, price: 0.01, marketCap: 100 }),
          asset({}),
        ],
      }),
      ledger,
      { symbol: "BTC", amount: 0.001, policy, commit: true },
    );
    expect(decision.decision).toBe("allow");
    expect(decision.assetId).toBe(1);
    expect(decision.committed).toBe(true);
    expect(decision.note).toContain("matched 2 priced assets");
    expect(ledger.spentTodayUsd()).toBe(40);
  });

  it("does not record a denied payment", async () => {
    const ledger = new SpendLedger();
    const decision = await evaluateSpend(market({}), ledger, {
      symbol: "BTC",
      amount: 1,
      policy,
      commit: true,
    });
    expect(decision.decision).toBe("deny");
    expect(decision.committed).toBe(false);
    expect(ledger.spentTodayUsd()).toBe(0);
  });

  it("blocks extreme fear with the live classification", async () => {
    const decision = await evaluateSpend(
      market({ fear: { value: 4, classification: "Extreme fear", updateTime: null } }),
      new SpendLedger(),
      { id: 1, amount: 0.001, policy, commit: false },
    );
    expect(decision.decision).toBe("deny");
    expect(decision.reason).toContain("Extreme fear");
    expect(decision.pricedMatchCount).toBe(1);
    expect(decision.note).toBeNull();
  });

  it("blocks when the fear request fails and the rule is on", async () => {
    const decision = await evaluateSpend(market({ fear: new Error("socket hang up") }), new SpendLedger(), {
      symbol: "BTC",
      amount: 0.001,
      policy,
    });
    expect(decision.decision).toBe("deny");
    expect(decision.reason).toContain("socket hang up");
  });
});
