import type { CmcClient } from "./cmc/client.js";
import { pickPricedAsset } from "./cmc/parse.js";
import type { AssetQuote } from "./cmc/types.js";
import { evaluateSpend, type SpendEvaluation } from "./guard/evaluate.js";
import type { SpendLedger } from "./guard/ledger.js";
import type { SpendPolicy } from "./guard/types.js";

export interface QuoteToolInput {
  symbols?: string[];
  ids?: number[];
  convert?: string;
}

export interface ListingsToolInput {
  limit?: number;
  convert?: string;
}

export interface GlobalToolInput {
  convert?: string;
}

export interface EvaluateToolInput {
  symbol?: string;
  id?: number;
  amount: number;
  policy: SpendPolicy;
  spentTodayUsd?: number;
  commit?: boolean;
}

export interface SelectedQuote extends AssetQuote {
  otherPricedMatches: number;
  note: string | null;
}

function cleanConvert(value: string | undefined): string {
  const convert = (value ?? "USD").trim().toUpperCase();
  if (!/^[A-Z0-9]{2,10}$/.test(convert)) {
    throw new Error("convert must be a short currency code such as USD.");
  }
  return convert;
}

function cleanSymbols(symbols: string[] | undefined): string[] | undefined {
  if (!symbols || symbols.length === 0) return undefined;
  if (symbols.length > 5) {
    throw new Error("Ask for at most 5 symbols per call.");
  }
  return symbols.map((value) => {
    const symbol = value.trim().toUpperCase();
    if (!symbol || symbol.includes(",") || symbol.length > 32) {
      throw new Error(`Symbol "${value}" is not usable.`);
    }
    return symbol;
  });
}

function cleanIds(ids: number[] | undefined): number[] | undefined {
  if (!ids || ids.length === 0) return undefined;
  if (ids.length > 5) throw new Error("Ask for at most 5 ids per call.");
  return ids.map((id) => {
    if (!Number.isInteger(id) || id <= 0) throw new Error(`Id ${id} is not a positive integer.`);
    return id;
  });
}

function publicAsset(asset: AssetQuote) {
  return {
    id: asset.id,
    name: asset.name,
    symbol: asset.symbol,
    slug: asset.slug,
    cmcRank: asset.cmcRank,
    convert: asset.convert,
    price: asset.price,
    percentChange24h: asset.percentChange24h,
    marketCap: asset.marketCap,
    volume24h: asset.volume24h,
    lastUpdated: asset.lastUpdated,
  };
}

export function createToolApi(client: CmcClient, ledger: SpendLedger) {
  return {
    async getQuotes(input: QuoteToolInput) {
      const symbols = cleanSymbols(input.symbols);
      const ids = cleanIds(input.ids);
      if (!symbols && !ids) throw new Error("Provide symbols or ids.");
      const convert = cleanConvert(input.convert);
      const assets = await client.getQuotes({
        ...(symbols ? { symbols } : {}),
        ...(ids ? { ids } : {}),
        convert,
      });
      const wanted: Array<{ id?: number; symbol?: string }> = ids
        ? ids.map((id) => ({ id }))
        : (symbols ?? []).map((symbol) => ({ symbol }));
      const quotes = wanted.map((query) => {
        const picked = pickPricedAsset(assets, query);
        const otherPricedMatches = Math.max(0, picked.pricedMatchCount - 1);
        const note =
          otherPricedMatches > 0
            ? `Symbol ${picked.selected.symbol} matched ${picked.pricedMatchCount} priced assets. Using ${picked.selected.name} (id ${picked.selected.id}, rank ${picked.selected.cmcRank ?? "n/a"}).`
            : null;
        return { ...publicAsset(picked.selected), otherPricedMatches, note };
      });
      return { convert, quotes };
    },

    async getListings(input: ListingsToolInput = {}) {
      const limit = input.limit ?? 10;
      if (!Number.isInteger(limit) || limit < 1 || limit > 25) {
        throw new Error("limit must be an integer from 1 to 25.");
      }
      const convert = cleanConvert(input.convert);
      const assets = await client.getListings(limit, convert);
      return {
        convert,
        listings: assets.slice(0, limit).map(publicAsset),
      };
    },

    async getGlobalMetrics(input: GlobalToolInput = {}) {
      const convert = cleanConvert(input.convert);
      return client.getGlobalMetrics(convert);
    },

    async getFearGreed() {
      return client.getFearGreed();
    },

    async evaluateSpend(input: EvaluateToolInput): Promise<SpendEvaluation> {
      return evaluateSpend(client, ledger, {
        ...(input.symbol !== undefined ? { symbol: input.symbol.trim() } : {}),
        ...(input.id !== undefined ? { id: input.id } : {}),
        amount: input.amount,
        policy: input.policy,
        ...(input.spentTodayUsd !== undefined ? { spentTodayUsd: input.spentTodayUsd } : {}),
        ...(input.commit !== undefined ? { commit: input.commit } : {}),
      });
    },

    async getSpendLedger() {
      const entries = ledger.entriesOn();
      return {
        utcDay: ledger.today(),
        spentTodayUsd: ledger.spentTodayUsd(),
        simulated: true,
        entries,
      };
    },
  };
}

export type ToolApi = ReturnType<typeof createToolApi>;
