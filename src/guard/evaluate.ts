import type { MarketData } from "../cmc/types.js";
import { pickPricedAsset } from "../cmc/parse.js";
import { SpendLedger } from "./ledger.js";
import { evaluateSpendPolicy } from "./policy.js";
import type { GuardDecision, SpendPolicy } from "./types.js";

export interface SpendRequest {
  symbol?: string;
  id?: number;
  amount: number;
  policy: SpendPolicy;
  /** Override the ledger total. Used when the caller tracks spend elsewhere. */
  spentTodayUsd?: number;
  /** When true, an allow is appended to the ledger as a simulated payment. */
  commit?: boolean;
}

export interface SpendEvaluation extends GuardDecision {
  assetId: number | null;
  assetName: string | null;
  cmcRank: number | null;
  pricedMatchCount: number;
  note: string | null;
  committed: boolean;
}

export async function evaluateSpend(
  market: MarketData,
  ledger: SpendLedger,
  request: SpendRequest,
): Promise<SpendEvaluation> {
  if (request.symbol === undefined && request.id === undefined) {
    throw new Error("Provide a symbol or a CoinMarketCap id.");
  }

  const assets = await market.getQuotes(
    request.id !== undefined
      ? { ids: [request.id], convert: "USD" }
      : { symbols: [request.symbol ?? ""], convert: "USD" },
  );
  const picked = pickPricedAsset(assets, {
    ...(request.id !== undefined ? { id: request.id } : {}),
    ...(request.symbol !== undefined ? { symbol: request.symbol } : {}),
  });

  let sentiment: { value: number; classification: string } | null = null;
  let sentimentError: string | null = null;
  if (request.policy.blockOnExtremeFear) {
    try {
      const fear = await market.getFearGreed();
      sentiment = { value: fear.value, classification: fear.classification };
    } catch (error) {
      sentimentError = error instanceof Error ? error.message : "Fear & Greed request failed.";
    }
  }

  const decision = evaluateSpendPolicy({
    symbol: picked.selected.symbol,
    amount: request.amount,
    priceUsd: picked.selected.price,
    percentChange24h: picked.selected.percentChange24h,
    spentTodayUsd: request.spentTodayUsd ?? ledger.spentTodayUsd(),
    policy: request.policy,
    sentiment,
    sentimentError,
  });

  let committed = false;
  if (decision.decision === "allow" && request.commit && decision.usdValue !== null) {
    ledger.record({
      symbol: picked.selected.symbol,
      id: picked.selected.id,
      amount: request.amount,
      usdValue: decision.usdValue,
    });
    committed = true;
  }

  const note =
    picked.pricedMatchCount > 1
      ? `Symbol ${picked.selected.symbol} matched ${picked.pricedMatchCount} priced assets. Using ${picked.selected.name} (id ${picked.selected.id}, rank ${picked.selected.cmcRank ?? "n/a"}).`
      : null;

  return {
    ...decision,
    assetId: picked.selected.id,
    assetName: picked.selected.name,
    cmcRank: picked.selected.cmcRank,
    pricedMatchCount: picked.pricedMatchCount,
    note,
    committed,
  };
}
