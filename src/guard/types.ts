export interface SpendPolicy {
  /** Maximum USD value of one payment. A value equal to the cap is allowed. */
  maxUsdPerPayment: number;
  /** Maximum simulated USD spend on the current UTC day, including this payment. */
  maxUsdPerDay: number;
  /** Block when the absolute 24h percent move is greater than this. Omit to skip. */
  maxAbsChange24hPct?: number;
  /** Block when the CMC Fear & Greed index is in extreme fear. */
  blockOnExtremeFear?: boolean;
}

export interface SentimentReading {
  value: number;
  classification: string;
}

export type CheckId = "amount" | "price" | "per_payment" | "daily_cap" | "volatility" | "sentiment";

export interface PolicyCheck {
  id: CheckId;
  passed: boolean;
  detail: string;
}

export interface GuardDecision {
  decision: "allow" | "deny";
  reason: string;
  checks: PolicyCheck[];
  symbol: string;
  amount: number;
  priceUsd: number | null;
  usdValue: number | null;
  percentChange24h: number | null;
  fearGreed: SentimentReading | null;
  spentTodayUsd: number;
  projectedDayUsd: number | null;
}

export interface PolicyInput {
  symbol: string;
  amount: number;
  priceUsd: number | null;
  percentChange24h: number | null;
  spentTodayUsd: number;
  policy: SpendPolicy;
  sentiment?: SentimentReading | null;
  /** Set when a required Fear & Greed request failed. */
  sentimentError?: string | null;
}
