import type { AssetQuote, FearGreed, GlobalMetrics } from "./types.js";

export class CmcResponseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CmcResponseError";
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

export function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value : null;
}

export function assertOkStatus(payload: unknown): Record<string, unknown> {
  if (!isRecord(payload)) {
    throw new CmcResponseError("CoinMarketCap response was not a JSON object.");
  }
  const status = isRecord(payload.status) ? payload.status : null;
  if (!status) return payload;
  const code = status.error_code;
  const ok = code === undefined || code === null || code === 0 || code === "0";
  if (!ok) {
    const message = asString(status.error_message) ?? `CoinMarketCap error ${String(code)}.`;
    throw new CmcResponseError(message);
  }
  return payload;
}

interface ConvertFields {
  price: number | null;
  percentChange24h: number | null;
  marketCap: number | null;
  volume24h: number | null;
  totalMarketCap: number | null;
  totalVolume24h: number | null;
  lastUpdated: string | null;
}

function readFields(row: Record<string, unknown>): ConvertFields {
  return {
    price: asNumber(row.price),
    percentChange24h: asNumber(row.percent_change_24h),
    marketCap: asNumber(row.market_cap),
    volume24h: asNumber(row.volume_24h),
    totalMarketCap: asNumber(row.total_market_cap),
    totalVolume24h: asNumber(row.total_volume_24h),
    lastUpdated: asString(row.last_updated),
  };
}

/** v3 returns `quote` as an array. Older v1 responses use a currency map. */
export function readConvert(quote: unknown, convert: string): ConvertFields | null {
  const wanted = convert.toUpperCase();
  if (Array.isArray(quote)) {
    const match = quote.find(
      (item) => isRecord(item) && asString(item.symbol)?.toUpperCase() === wanted,
    );
    return isRecord(match) ? readFields(match) : null;
  }
  if (!isRecord(quote)) return null;
  const keyed = quote[wanted] ?? quote[wanted.toLowerCase()];
  if (isRecord(keyed)) return readFields(keyed);
  if (asNumber(quote.price) !== null || asNumber(quote.total_market_cap) !== null) {
    return readFields(quote);
  }
  return null;
}

export function normalizeAssets(payload: unknown, convert: string): AssetQuote[] {
  const body = assertOkStatus(payload);
  const data = body.data;
  const rows = Array.isArray(data) ? data : isRecord(data) ? Object.values(data) : [];
  const assets: AssetQuote[] = [];
  for (const row of rows) {
    const asset = normalizeAsset(row, convert);
    if (asset) assets.push(asset);
  }
  return assets;
}

function normalizeAsset(row: unknown, convert: string): AssetQuote | null {
  if (!isRecord(row)) return null;
  const id = asNumber(row.id);
  const symbol = asString(row.symbol);
  const name = asString(row.name);
  if (id === null || !symbol || !name) return null;
  const quote = readConvert(row.quote, convert);
  return {
    id,
    name,
    symbol,
    slug: asString(row.slug) ?? "",
    cmcRank: asNumber(row.cmc_rank),
    convert: convert.toUpperCase(),
    price: quote?.price ?? null,
    percentChange24h: quote?.percentChange24h ?? null,
    marketCap: quote?.marketCap ?? null,
    volume24h: quote?.volume24h ?? null,
    lastUpdated: quote?.lastUpdated ?? asString(row.last_updated),
  };
}

export function normalizeGlobal(payload: unknown, convert: string): GlobalMetrics {
  const body = assertOkStatus(payload);
  if (!isRecord(body.data)) {
    throw new CmcResponseError("Global metrics response did not include a data object.");
  }
  const data = body.data;
  const quote = readConvert(data.quote, convert);
  return {
    convert: convert.toUpperCase(),
    btcDominance: asNumber(data.btc_dominance),
    ethDominance: asNumber(data.eth_dominance),
    activeCryptocurrencies: asNumber(data.active_cryptocurrencies),
    activeExchanges: asNumber(data.active_exchanges),
    totalMarketCap: quote?.totalMarketCap ?? null,
    totalVolume24h: quote?.totalVolume24h ?? null,
    lastUpdated: quote?.lastUpdated ?? asString(data.last_updated),
  };
}

export function normalizeFearGreed(payload: unknown): FearGreed {
  const body = assertOkStatus(payload);
  if (!isRecord(body.data)) {
    throw new CmcResponseError("Fear & Greed response did not include a data object.");
  }
  const value = asNumber(body.data.value);
  const classification = asString(body.data.value_classification);
  if (value === null || !classification) {
    throw new CmcResponseError("Fear & Greed response was missing a value.");
  }
  return {
    value,
    classification,
    updateTime: asString(body.data.update_time),
  };
}

export interface PickedAsset {
  selected: AssetQuote;
  pricedMatchCount: number;
}

function compareAssets(a: AssetQuote, b: AssetQuote): number {
  const rankA = a.cmcRank ?? Number.POSITIVE_INFINITY;
  const rankB = b.cmcRank ?? Number.POSITIVE_INFINITY;
  if (rankA !== rankB) return rankA - rankB;
  const capA = a.marketCap ?? -1;
  const capB = b.marketCap ?? -1;
  if (capA !== capB) return capB - capA;
  return a.id - b.id;
}

/**
 * `symbol=BTC` returns every asset that uses that ticker. Keep the priced
 * asset with the best CoinMarketCap rank, then the largest market cap.
 */
export function pickPricedAsset(
  assets: AssetQuote[],
  query: { symbol?: string; id?: number },
): PickedAsset {
  const priced = assets.filter((asset) => asset.price !== null && asset.price > 0);
  let pool = priced;
  if (query.id !== undefined) {
    pool = priced.filter((asset) => asset.id === query.id);
  } else if (query.symbol) {
    const symbol = query.symbol.trim().toUpperCase();
    pool = priced.filter((asset) => asset.symbol.toUpperCase() === symbol);
  }
  const label = query.id !== undefined ? `id ${query.id}` : (query.symbol ?? "that asset");
  if (pool.length === 0) {
    throw new CmcResponseError(`CoinMarketCap returned no priced asset for ${label}.`);
  }
  const ranked = [...pool].sort(compareAssets);
  const selected = ranked[0];
  if (!selected) {
    throw new CmcResponseError(`CoinMarketCap returned no priced asset for ${label}.`);
  }
  return { selected, pricedMatchCount: pool.length };
}
