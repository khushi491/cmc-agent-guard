/**
 * Market endpoints used by this project.
 * Each production path is listed on the free Basic plan in the CMC docs
 * (checked 8 Dec 2026). Sandbox mode uses the older v1 quote and listing
 * paths because that is what the sandbox host was built to serve.
 */
export const PRODUCTION_PATHS = {
  quotes: "/v3/cryptocurrency/quotes/latest",
  listings: "/v3/cryptocurrency/listings/latest",
  globalMetrics: "/v1/global-metrics/quotes/latest",
  fearGreed: "/v3/fear-and-greed/latest",
} as const;

export const SANDBOX_PATHS = {
  quotes: "/v1/cryptocurrency/quotes/latest",
  listings: "/v1/cryptocurrency/listings/latest",
  globalMetrics: "/v1/global-metrics/quotes/latest",
  fearGreed: "/v3/fear-and-greed/latest",
} as const;

export type EndpointName = keyof typeof PRODUCTION_PATHS;

export function endpointPath(mode: "production" | "keyless" | "sandbox", name: EndpointName): string {
  return mode === "sandbox" ? SANDBOX_PATHS[name] : PRODUCTION_PATHS[name];
}
