export const PRODUCTION_BASE_URL = "https://pro-api.coinmarketcap.com";
export const KEYLESS_BASE_URL = "https://pro-api.coinmarketcap.com/public-api";
export const SANDBOX_BASE_URL = "https://sandbox-api.coinmarketcap.com";

/**
 * Test key printed in CoinMarketCap's older quick-start samples.
 * It is not an account credential. It only applies to the sandbox host.
 */
export const CMC_PUBLISHED_SANDBOX_KEY = "b54bcf4d-1bca-4e8e-9a24-22ff2c3d462c";

export type CmcMode = "production" | "keyless" | "sandbox";

export interface CmcTarget {
  mode: CmcMode;
  baseUrl: string;
  /** Sent as X-CMC_PRO_API_KEY. Absent for the keyless public API. */
  apiKey?: string;
}

export function resolveTarget(env: Record<string, string | undefined> = process.env): CmcTarget {
  const requested = env.CMC_MODE?.trim().toLowerCase() ?? "";
  const apiKey = env.CMC_API_KEY?.trim() ?? "";

  if (
    requested &&
    requested !== "production" &&
    requested !== "sandbox" &&
    requested !== "keyless" &&
    requested !== "public"
  ) {
    throw new Error(`CMC_MODE must be production, keyless, or sandbox. Received "${requested}".`);
  }

  const mode = requested === "public" ? "keyless" : requested;

  if (mode === "sandbox") {
    return {
      mode: "sandbox",
      baseUrl: SANDBOX_BASE_URL,
      apiKey: CMC_PUBLISHED_SANDBOX_KEY,
    };
  }

  if (mode === "keyless") {
    return { mode: "keyless", baseUrl: KEYLESS_BASE_URL };
  }

  if (mode === "production") {
    if (!apiKey) {
      throw new Error("CMC_MODE=production requires CMC_API_KEY.");
    }
    return { mode: "production", baseUrl: PRODUCTION_BASE_URL, apiKey };
  }

  if (apiKey) {
    return { mode: "production", baseUrl: PRODUCTION_BASE_URL, apiKey };
  }

  return { mode: "keyless", baseUrl: KEYLESS_BASE_URL };
}
