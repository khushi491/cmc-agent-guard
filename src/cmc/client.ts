import { endpointPath, type EndpointName } from "./endpoints.js";
import {
  normalizeAssets,
  normalizeFearGreed,
  normalizeGlobal,
} from "./parse.js";
import { resolveTarget, type CmcTarget } from "./target.js";
import type { AssetQuote, FearGreed, GlobalMetrics, MarketData, QuoteQuery } from "./types.js";

export class CmcRequestError extends Error {
  constructor(
    message: string,
    readonly path: string,
    readonly httpStatus: number,
  ) {
    super(message);
    this.name = "CmcRequestError";
  }
}

export interface CmcCall {
  mode: CmcTarget["mode"];
  baseUrl: string;
  method: "GET";
  path: string;
  query: Record<string, string>;
  httpStatus: number;
  body: unknown;
}

function buildUrl(baseUrl: string, path: string, query: Record<string, string>): URL {
  const url = new URL(`${baseUrl.replace(/\/$/, "")}${path}`);
  for (const [key, value] of Object.entries(query)) {
    url.searchParams.set(key, value);
  }
  return url;
}

function errorMessage(body: unknown, fallback: string): string {
  if (typeof body === "object" && body !== null && "status" in body) {
    const status = (body as { status?: { error_message?: unknown } }).status;
    if (typeof status?.error_message === "string" && status.error_message.trim()) {
      return status.error_message.trim();
    }
  }
  return fallback;
}

export class CmcClient implements MarketData {
  constructor(
    readonly target: CmcTarget = resolveTarget(),
    private readonly fetchImpl: typeof fetch = globalThis.fetch,
  ) {}

  path(name: EndpointName): string {
    return endpointPath(this.target.mode, name);
  }

  async getQuotes(query: QuoteQuery): Promise<AssetQuote[]> {
    const convert = (query.convert ?? "USD").toUpperCase();
    const params: Record<string, string> = { convert };
    if (query.ids && query.ids.length > 0) {
      params.id = query.ids.join(",");
    } else if (query.symbols && query.symbols.length > 0) {
      params.symbol = query.symbols.join(",");
    } else {
      throw new Error("Provide at least one symbol or CoinMarketCap id.");
    }
    const call = await this.call(this.path("quotes"), params);
    return normalizeAssets(call.body, convert);
  }

  async getListings(limit: number, convert = "USD"): Promise<AssetQuote[]> {
    const currency = convert.toUpperCase();
    const call = await this.call(this.path("listings"), {
      start: "1",
      limit: String(limit),
      convert: currency,
    });
    return normalizeAssets(call.body, currency);
  }

  async getGlobalMetrics(convert = "USD"): Promise<GlobalMetrics> {
    const currency = convert.toUpperCase();
    const call = await this.call(this.path("globalMetrics"), { convert: currency });
    return normalizeGlobal(call.body, currency);
  }

  async getFearGreed(): Promise<FearGreed> {
    const call = await this.call(this.path("fearGreed"), {});
    return normalizeFearGreed(call.body);
  }

  async call(path: string, query: Record<string, string>): Promise<CmcCall> {
    const url = buildUrl(this.target.baseUrl, path, query);
    const headers: Record<string, string> = {
      Accept: "application/json",
      "User-Agent": "cmc-agent-guard/1.0",
    };
    if (this.target.apiKey) {
      headers["X-CMC_PRO_API_KEY"] = this.target.apiKey;
    }

    let response: Response;
    try {
      response = await this.fetchImpl(url, {
        method: "GET",
        headers,
        signal: AbortSignal.timeout(20_000),
      });
    } catch (error) {
      const detail = error instanceof Error ? error.message : "request failed";
      const sandboxHint =
        this.target.mode === "sandbox"
          ? " sandbox-api.coinmarketcap.com had no DNS record on 8 Dec 2026. Leave CMC_MODE unset to use the keyless public API."
          : "";
      throw new CmcRequestError(`CoinMarketCap request failed (${detail}).${sandboxHint}`, path, 0);
    }

    const text = await response.text();
    let body: unknown = null;
    if (text) {
      try {
        body = JSON.parse(text) as unknown;
      } catch {
        body = text.slice(0, 500);
      }
    }

    if (!response.ok) {
      let message = errorMessage(body, `CoinMarketCap returned HTTP ${response.status}.`);
      if (response.status === 429 && this.target.mode === "keyless") {
        message += " Set CMC_API_KEY to a free Basic key to leave the anonymous limit.";
      }
      throw new CmcRequestError(message, path, response.status);
    }

    return {
      mode: this.target.mode,
      baseUrl: this.target.baseUrl,
      method: "GET",
      path,
      query,
      httpStatus: response.status,
      body,
    };
  }
}
