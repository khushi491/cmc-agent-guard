export function formatUsd(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatPrice(value: number): string {
  const maximumFractionDigits = Math.abs(value) >= 1 ? 2 : 8;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits,
  }).format(value);
}

export function formatUsdCompact(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    notation: "compact",
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatPct(value: number): string {
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(2)}%`;
}

export function formatCoin(amount: number, symbol: string): string {
  const digits = Math.abs(amount) >= 1 ? 4 : 8;
  const text = amount.toFixed(digits).replace(/\.?0+$/, "");
  return `${text} ${symbol}`;
}

export function amountForUsd(price: number, usd: number): number {
  if (!(price > 0) || !Number.isFinite(price)) {
    throw new Error("Price must be a positive number.");
  }
  return Math.round((usd / price) * 1e8) / 1e8;
}
