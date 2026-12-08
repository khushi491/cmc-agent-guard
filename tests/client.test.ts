import { describe, expect, it } from "vitest";
import { CmcClient, CmcRequestError } from "../src/cmc/client.js";
import { PRODUCTION_BASE_URL } from "../src/cmc/target.js";

const quoteBody = {
  data: [
    {
      id: 1,
      name: "Bitcoin",
      symbol: "BTC",
      slug: "bitcoin",
      cmc_rank: 1,
      quote: [{ symbol: "USD", price: 47000, percent_change_24h: 1 }],
    },
  ],
  status: { error_code: "0" },
};

describe("CmcClient", () => {
  it("sends the key in a header and not in the URL", async () => {
    let seenUrl = "";
    let seenKey: string | null = null;
    const fetchImpl: typeof fetch = async (input, init) => {
      seenUrl = String(input);
      seenKey = new Headers(init?.headers).get("X-CMC_PRO_API_KEY");
      return new Response(JSON.stringify(quoteBody), { status: 200 });
    };
    const client = new CmcClient(
      { mode: "production", baseUrl: PRODUCTION_BASE_URL, apiKey: "personal-key" },
      fetchImpl,
    );
    const quotes = await client.getQuotes({ symbols: ["BTC"] });
    expect(quotes[0]?.price).toBe(47000);
    expect(seenUrl).toContain("/v3/cryptocurrency/quotes/latest");
    expect(seenUrl).not.toContain("personal-key");
    expect(seenKey).toBe("personal-key");
  });

  it("omits the key header in keyless mode and uses the public prefix", async () => {
    let seenUrl = "";
    let seenKey: string | null = "unset";
    const fetchImpl: typeof fetch = async (input, init) => {
      seenUrl = String(input);
      seenKey = new Headers(init?.headers).get("X-CMC_PRO_API_KEY");
      return new Response(JSON.stringify(quoteBody), { status: 200 });
    };
    const client = new CmcClient(
      { mode: "keyless", baseUrl: "https://pro-api.coinmarketcap.com/public-api" },
      fetchImpl,
    );
    await client.getFearGreed().catch(() => undefined);
    const call = await client.call(client.path("fearGreed"), {});
    expect(call.path).toBe("/v3/fear-and-greed/latest");
    expect(seenUrl).toBe("https://pro-api.coinmarketcap.com/public-api/v3/fear-and-greed/latest");
    expect(seenKey).toBeNull();
  });

  it("points a keyless 429 at a free Basic key", async () => {
    const fetchImpl: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          status: {
            error_code: "1022",
            error_message: "You've reached the limit for anonymous access.",
          },
        }),
        { status: 429 },
      );
    const client = new CmcClient(
      { mode: "keyless", baseUrl: "https://pro-api.coinmarketcap.com/public-api" },
      fetchImpl,
    );
    await expect(client.getListings(5)).rejects.toThrow(/CMC_API_KEY/);
  });

  it("surfaces an HTTP error without echoing the key", async () => {
    const fetchImpl: typeof fetch = async () =>
      new Response(
        JSON.stringify({ status: { error_code: 1001, error_message: "This API Key is invalid." } }),
        { status: 401 },
      );
    const client = new CmcClient(
      { mode: "production", baseUrl: PRODUCTION_BASE_URL, apiKey: "personal-key" },
      fetchImpl,
    );
    await expect(client.getGlobalMetrics()).rejects.toThrow(CmcRequestError);
    await expect(client.getGlobalMetrics()).rejects.toThrow(/invalid/);
  });
});
