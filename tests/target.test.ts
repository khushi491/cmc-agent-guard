import { describe, expect, it } from "vitest";
import {
  CMC_PUBLISHED_SANDBOX_KEY,
  KEYLESS_BASE_URL,
  PRODUCTION_BASE_URL,
  SANDBOX_BASE_URL,
  resolveTarget,
} from "../src/cmc/target.js";

describe("resolveTarget", () => {
  it("uses production when a key is set", () => {
    const target = resolveTarget({ CMC_API_KEY: "  personal-key  " });
    expect(target).toEqual({
      mode: "production",
      baseUrl: PRODUCTION_BASE_URL,
      apiKey: "personal-key",
    });
  });

  it("uses the keyless public API when no key and no mode are set", () => {
    expect(resolveTarget({})).toEqual({ mode: "keyless", baseUrl: KEYLESS_BASE_URL });
    expect(resolveTarget({ CMC_API_KEY: "   " })).toEqual({ mode: "keyless", baseUrl: KEYLESS_BASE_URL });
  });

  it("uses the published sandbox key only in sandbox mode", () => {
    const target = resolveTarget({ CMC_MODE: "sandbox", CMC_API_KEY: "personal-key" });
    expect(target.mode).toBe("sandbox");
    expect(target.baseUrl).toBe(SANDBOX_BASE_URL);
    expect(target.apiKey).toBe(CMC_PUBLISHED_SANDBOX_KEY);
    expect(target.apiKey).not.toBe("personal-key");
  });

  it("lets an explicit keyless mode ignore a personal key", () => {
    expect(resolveTarget({ CMC_MODE: "public", CMC_API_KEY: "personal-key" }).mode).toBe("keyless");
  });

  it("rejects an unknown mode and production without a key", () => {
    expect(() => resolveTarget({ CMC_MODE: "test" })).toThrow(/CMC_MODE/);
    expect(() => resolveTarget({ CMC_MODE: "production" })).toThrow(/CMC_API_KEY/);
  });
});
