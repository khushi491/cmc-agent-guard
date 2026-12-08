export interface AssetQuote {
  id: number;
  name: string;
  symbol: string;
  slug: string;
  cmcRank: number | null;
  convert: string;
  price: number | null;
  percentChange24h: number | null;
  marketCap: number | null;
  volume24h: number | null;
  lastUpdated: string | null;
}

export interface GlobalMetrics {
  convert: string;
  btcDominance: number | null;
  ethDominance: number | null;
  activeCryptocurrencies: number | null;
  activeExchanges: number | null;
  totalMarketCap: number | null;
  totalVolume24h: number | null;
  lastUpdated: string | null;
}

export interface FearGreed {
  value: number;
  classification: string;
  updateTime: string | null;
}

export interface QuoteQuery {
  symbols?: string[];
  ids?: number[];
  convert?: string;
}

export interface MarketData {
  getQuotes(query: QuoteQuery): Promise<AssetQuote[]>;
  getListings(limit: number, convert?: string): Promise<AssetQuote[]>;
  getGlobalMetrics(convert?: string): Promise<GlobalMetrics>;
  getFearGreed(): Promise<FearGreed>;
}
