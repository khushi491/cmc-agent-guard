import { describe, expect, it } from "vitest";
import { SpendLedger, utcDay } from "../src/guard/ledger.js";

describe("SpendLedger", () => {
  it("sums only the current UTC day", () => {
    let now = new Date("2026-12-08T23:30:00.000Z");
    const ledger = new SpendLedger([], () => now);
    ledger.record({ symbol: "BTC", id: 1, amount: 0.001, usdValue: 40, at: "2026-12-07T23:00:00.000Z" });
    ledger.record({ symbol: "BTC", id: 1, amount: 0.001, usdValue: 25 });
    expect(ledger.today()).toBe("2026-12-08");
    expect(ledger.spentTodayUsd()).toBe(25);
    expect(ledger.entriesOn()).toHaveLength(1);

    now = new Date("2026-12-09T00:00:00.000Z");
    expect(utcDay(now)).toBe("2026-12-09");
    expect(ledger.spentTodayUsd()).toBe(0);
  });

  it("returns copies so callers cannot edit the stored entry", () => {
    const ledger = new SpendLedger([], () => new Date("2026-12-08T12:00:00.000Z"));
    const stored = ledger.record({ symbol: "ETH", id: 1027, amount: 0.2, usdValue: 300 });
    stored.usdValue = 1;
    expect(ledger.spentTodayUsd()).toBe(300);
  });
});
