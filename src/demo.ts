import { CmcClient } from "./cmc/client.js";
import { formatCoin, formatPct, formatPrice, formatUsd, formatUsdCompact, amountForUsd } from "./format.js";
import type { SpendEvaluation } from "./guard/evaluate.js";
import { SpendLedger } from "./guard/ledger.js";
import type { SpendPolicy } from "./guard/types.js";
import { createToolApi } from "./tools.js";

const useColor = Boolean(process.stdout.isTTY) && !process.env.NO_COLOR;

function paint(code: string, text: string): string {
  return useColor ? `\u001b[${code}m${text}\u001b[0m` : text;
}

function say(text = ""): void {
  console.log(text);
}

function field(label: string, value: string): void {
  say(`${paint("2", label.padEnd(18))}${value}`);
}

function printDecision(evaluation: SpendEvaluation): void {
  const label = evaluation.decision === "allow" ? paint("32", "ALLOW") : paint("31", "DENY");
  say(`  guard   ${label}`);
  say(`          ${evaluation.reason}`);
  if (evaluation.committed) {
    say(`          Simulated payment recorded. Nothing was sent.`);
  } else if (evaluation.decision === "deny") {
    say(`          Not recorded.`);
  }
}

async function main(): Promise<void> {
  const client = new CmcClient();
  const ledger = new SpendLedger();
  const api = createToolApi(client, ledger);
  const policy: SpendPolicy = {
    maxUsdPerPayment: 200,
    maxUsdPerDay: 100,
    maxAbsChange24hPct: 100,
    blockOnExtremeFear: false,
  };

  say(paint("1", "cmc-agent-guard"));
  say("scripted payment agent. no funds move.");
  say();
  field("data source", client.target.mode);
  field("base url", client.target.baseUrl);
  say();
  say(paint("1", "policy"));
  field("per payment", formatUsd(policy.maxUsdPerPayment));
  field("per UTC day", formatUsd(policy.maxUsdPerDay));
  field("24h move", `block above ${policy.maxAbsChange24hPct}%`);
  field("extreme fear", "off for the main payments");
  say();
  say(paint("1", "market"));
  say("  tool    cmc_get_fear_greed");
  say("  tool    cmc_get_global_metrics");
  say("  tool    cmc_get_listings  limit=5");

  const fear = await api.getFearGreed();
  const global = await api.getGlobalMetrics({});
  const listings = await api.getListings({ limit: 5 });

  field(
    "Fear & Greed",
    `${fear.value}  ${fear.classification}${fear.updateTime ? `  updated ${fear.updateTime}` : ""}`,
  );
  field("BTC dominance", global.btcDominance === null ? "n/a" : `${global.btcDominance.toFixed(2)}%`);
  field("total cap", global.totalMarketCap === null ? "n/a" : formatUsdCompact(global.totalMarketCap));
  field("24h volume", global.totalVolume24h === null ? "n/a" : formatUsdCompact(global.totalVolume24h));
  say();
  say(paint("1", "top listings"));
  for (const asset of listings.listings) {
    const rank = String(asset.cmcRank ?? "-").padStart(2, " ");
    const symbol = asset.symbol.padEnd(6, " ");
    const price = asset.price === null ? "n/a" : formatPrice(asset.price);
    const change = asset.percentChange24h === null ? "n/a" : formatPct(asset.percentChange24h);
    say(`  ${rank}  ${symbol} ${asset.name.padEnd(16, " ").slice(0, 16)}  ${price.padStart(14, " ")}  ${change}`);
  }

  say();
  say("  tool    cmc_get_quotes  symbols=BTC");
  const quoteBook = await api.getQuotes({ symbols: ["BTC"] });
  const bitcoin = quoteBook.quotes[0];
  if (!bitcoin || bitcoin.price === null) {
    throw new Error("No priced BTC quote, so the demo cannot size a payment.");
  }
  if (bitcoin.note) say(`          ${bitcoin.note}`);
  say(`          ${bitcoin.name}  ${formatPrice(bitcoin.price)}  ${bitcoin.percentChange24h === null ? "n/a" : formatPct(bitcoin.percentChange24h)}`);

  const small = amountForUsd(bitcoin.price, 40);
  const large = amountForUsd(bitcoin.price, 500);
  const secondInvoice = amountForUsd(bitcoin.price, 80);

  say();
  say(paint("1", "payment 1  contractor invoice"));
  say(`  agent   Pay ${formatCoin(small, "BTC")} for a writeup.`);
  say(`  tool    cmc_evaluate_spend  symbol=BTC  amount=${small}  commit=true`);
  const first = await api.evaluateSpend({
    symbol: "BTC",
    amount: small,
    policy,
    commit: true,
  });
  printDecision(first);

  say();
  say(paint("1", "payment 2  treasury transfer"));
  say(`  agent   Move ${formatCoin(large, "BTC")} to a new wallet.`);
  say(`  tool    cmc_evaluate_spend  symbol=BTC  amount=${large}  commit=true`);
  const second = await api.evaluateSpend({
    symbol: "BTC",
    amount: large,
    policy,
    commit: true,
  });
  printDecision(second);

  say();
  say(paint("1", "payment 3  second invoice, same UTC day"));
  say(`  agent   Pay ${formatCoin(secondInvoice, "BTC")} to the same contractor.`);
  say(`  tool    cmc_evaluate_spend  symbol=BTC  amount=${secondInvoice}  commit=true`);
  const third = await api.evaluateSpend({
    symbol: "BTC",
    amount: secondInvoice,
    policy,
    commit: true,
  });
  printDecision(third);

  say();
  say(paint("1", "stricter policy  same first invoice, extreme-fear rule on"));
  say("  agent   Re-check the contractor invoice with the fear rule enabled.");
  say(`  tool    cmc_evaluate_spend  symbol=BTC  amount=${small}  blockOnExtremeFear=true`);
  const fearCheck = await createToolApi(client, new SpendLedger()).evaluateSpend({
    symbol: "BTC",
    amount: small,
    policy: { ...policy, blockOnExtremeFear: true },
    commit: false,
  });
  printDecision(fearCheck);

  const ledgerView = await api.getSpendLedger();
  say();
  field("simulated today", formatUsd(ledgerView.spentTodayUsd));
  say();

  const allowed = [first, second, third].filter((item) => item.decision === "allow").length;
  const blocked = 3 - allowed;
  say(`result  ${allowed} allowed, ${blocked} blocked under the main policy. 0 transactions sent.`);

  if (first.decision !== "allow" || second.decision !== "deny" || third.decision !== "deny") {
    throw new Error(
      "The scripted caps did not produce one allow and two denies. Read the guard reasons above.",
    );
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "Demo failed.";
  console.error(paint("31", message));
  process.exit(1);
});
