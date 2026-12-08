import { describe, expect, it } from "vitest";
import {
  CmcResponseError,
  normalizeAssets,
  normalizeFearGreed,
  normalizeGlobal,
  pickPricedAsset,
} from "../src/cmc/parse.js";

const v3Quotes = {
  data: [
    {
      id: 1,
      name: "Bitcoin",
      symbol: "BTC",
      slug: "bitcoin",
      cmc_rank: 1,
      quote: [
        {
          symbol: "USD",
          price: 47000,
          percent_change_24h: 1.5,
          market_cap: 900_000_000_000,
          volume_24h: 30_000_000_000,
          last_updated: "2026-12-08T12:00:00.000Z",
        },
      ],
    },
    {
      id: 38692,
      name: "Bitcoin Second Chance",
      symbol: "BTC",
      slug: "bitcoin-second-chance",
      cmc_rank: 4000,
      quote: [{ symbol: "USD", price: 0.0005, percent_change_24h: -11, market_cap: 10 }],
    },
    {
      id: 30938,
      name: "Satoshi Pumpomoto",
      symbol: "BTC",
      slug: "satoshi-pumpomoto",
      cmc_rank: null,
      quote: [{ symbol: "USD", price: null, percent_change_24h: 0 }],
    },
  ],
  status: { error_code: "0", error_message: "" },
};

describe("CMC response parsing", () => {
  it("reads a v3 quote array and a v1 quote map", () => {
    const fromV3 = normalizeAssets(v3Quotes, "USD");
    expect(fromV3).toHaveLength(3);
    expect(fromV3[0]?.price).toBe(47000);
    expect(fromV3[0]?.percentChange24h).toBe(1.5);

    const fromV1 = normalizeAssets(
      {
        data: {
          BTC: {
            id: 1,
            name: "Bitcoin",
            symbol: "BTC",
            slug: "bitcoin",
            cmc_rank: 1,
            quote: { USD: { price: 100, percent_change_24h: -2, market_cap: 1000, volume_24h: 5 } },
          },
        },
        status: { error_code: 0 },
      },
      "usd",
    );
    expect(fromV1[0]?.price).toBe(100);
    expect(fromV1[0]?.convert).toBe("USD");
    expect(fromV1[0]?.percentChange24h).toBe(-2);
  });

  it("picks the best-ranked priced asset when a ticker is shared", () => {
    const assets = normalizeAssets(v3Quotes, "USD");
    const picked = pickPricedAsset(assets, { symbol: "btc" });
    expect(picked.selected.id).toBe(1);
    expect(picked.selected.name).toBe("Bitcoin");
    expect(picked.pricedMatchCount).toBe(2);
  });

  it("prefers the larger market cap when ranks tie", () => {
    const assets = normalizeAssets(
      {
        data: [
          { id: 2, name: "Small", symbol: "ABC", cmc_rank: 5, quote: [{ symbol: "USD", price: 2, market_cap: 10 }] },
          { id: 3, name: "Large", symbol: "ABC", cmc_rank: 5, quote: [{ symbol: "USD", price: 3, market_cap: 90 }] },
        ],
        status: { error_code: "0" },
      },
      "USD",
    );
    expect(pickPricedAsset(assets, { symbol: "ABC" }).selected.name).toBe("Large");
  });

  it("reads global metrics and fear and greed", () => {
    const global = normalizeGlobal(
      {
        data: {
          btc_dominance: 55.4,
          eth_dominance: 10.2,
          active_cryptocurrencies: 100,
          active_exchanges: 20,
          last_updated: "2026-12-08T12:00:00.000Z",
          quote: {
            USD: {
              total_market_cap: 1_700_000_000_000,
              total_volume_24h: 70_000_000_000,
              last_updated: "2026-12-08T12:00:00.000Z",
            },
          },
        },
        status: { error_code: 0, error_message: null },
      },
      "USD",
    );
    expect(global.totalMarketCap).toBe(1_700_000_000_000);
    expect(global.btcDominance).toBe(55.4);

    const fear = normalizeFearGreed({
      data: { value: 4, value_classification: "Extreme fear", update_time: "2026-12-08T12:38:10.025Z" },
      status: { error_code: "0" },
    });
    expect(fear.value).toBe(4);
    expect(fear.classification).toBe("Extreme fear");
  });

  it("throws on a non-zero error code and on an empty priced set", () => {
    expect(() =>
      normalizeAssets({ data: [], status: { error_code: 400, error_message: "Invalid value" } }, "USD"),
    ).toThrow(CmcResponseError);
    expect(() => pickPricedAsset(normalizeAssets(v3Quotes, "USD"), { symbol: "ETH" })).toThrow(
      /no priced asset/,
    );
  });
});
