export interface LedgerEntry {
  at: string;
  symbol: string;
  id: number;
  amount: number;
  usdValue: number;
}

export function utcDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * In-memory record of simulated payments. The daily cap uses the UTC date.
 * Nothing here is a real transfer.
 */
export class SpendLedger {
  private readonly entries: LedgerEntry[];

  constructor(
    entries: readonly LedgerEntry[] = [],
    private readonly now: () => Date = () => new Date(),
  ) {
    this.entries = entries.map((entry) => ({ ...entry }));
  }

  today(): string {
    return utcDay(this.now());
  }

  entriesOn(day = this.today()): LedgerEntry[] {
    return this.entries.filter((entry) => utcDay(new Date(entry.at)) === day).map((entry) => ({ ...entry }));
  }

  spentTodayUsd(): number {
    return this.entriesOn().reduce((sum, entry) => sum + entry.usdValue, 0);
  }

  record(entry: Omit<LedgerEntry, "at"> & { at?: string }): LedgerEntry {
    const stored: LedgerEntry = {
      at: entry.at ?? this.now().toISOString(),
      symbol: entry.symbol,
      id: entry.id,
      amount: entry.amount,
      usdValue: entry.usdValue,
    };
    this.entries.push(stored);
    return { ...stored };
  }
}
