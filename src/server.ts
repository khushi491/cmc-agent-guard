#!/usr/bin/env node
import path from "node:path";
import { pathToFileURL } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { CmcClient } from "./cmc/client.js";
import { resolveTarget } from "./cmc/target.js";
import { SpendLedger } from "./guard/ledger.js";
import { createToolApi } from "./tools.js";

const policySchema = z.object({
  maxUsdPerPayment: z.number(),
  maxUsdPerDay: z.number(),
  maxAbsChange24hPct: z.number().optional(),
  blockOnExtremeFear: z.boolean().optional(),
});

function textResult(value: unknown) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }],
  };
}

function errorResult(error: unknown) {
  const message = error instanceof Error ? error.message : "Tool failed.";
  return {
    isError: true,
    content: [{ type: "text" as const, text: message }],
  };
}

export function createServer(client = new CmcClient(), ledger = new SpendLedger()): McpServer {
  const api = createToolApi(client, ledger);
  const server = new McpServer(
    { name: "cmc-agent-guard", version: "1.0.0" },
    {
      instructions:
        "Live CoinMarketCap data and a simulated crypto spending guard. " +
        "Call cmc_evaluate_spend before any crypto payment. " +
        "commit=true records an allowed payment in this process only. Nothing is broadcast.",
    },
  );

  server.registerTool(
    "cmc_get_quotes",
    {
      title: "Get cryptocurrency quotes",
      description:
        "Latest USD (or other) quotes for one or more symbols or CoinMarketCap ids. " +
        "Shared tickers such as BTC match many assets; the priced asset with the best rank is returned, with a count of the others.",
      inputSchema: {
        symbols: z.array(z.string()).optional(),
        ids: z.array(z.number().int().positive()).optional(),
        convert: z.string().optional(),
      },
    },
    async (args) => {
      try {
        return textResult(await api.getQuotes(args));
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    "cmc_get_listings",
    {
      title: "Get top listings",
      description: "Top cryptocurrencies by CoinMarketCap rank, with price and 24h change. Limit 1 to 25.",
      inputSchema: {
        limit: z.number().int().min(1).max(25).optional(),
        convert: z.string().optional(),
      },
    },
    async (args) => {
      try {
        return textResult(await api.getListings(args));
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    "cmc_get_global_metrics",
    {
      title: "Get global market metrics",
      description: "Latest total crypto market cap, 24h volume, and BTC and ETH dominance.",
      inputSchema: {
        convert: z.string().optional(),
      },
    },
    async (args) => {
      try {
        return textResult(await api.getGlobalMetrics(args));
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    "cmc_get_fear_greed",
    {
      title: "Get Fear and Greed",
      description:
        "Latest CMC Crypto Fear & Greed value. Classifications run from Extreme fear near 0 to Extreme greed near 100.",
      inputSchema: {},
    },
    async () => {
      try {
        return textResult(await api.getFearGreed());
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    "cmc_evaluate_spend",
    {
      title: "Check a simulated crypto payment",
      description:
        "Price a coin amount with live CoinMarketCap data and apply a USD spending policy. " +
        "Returns allow or deny with the reason. commit=true stores an allowed payment in the process ledger for the UTC day. No transaction is sent.",
      inputSchema: {
        symbol: z.string().optional(),
        id: z.number().int().positive().optional(),
        amount: z.number().positive(),
        policy: policySchema,
        spentTodayUsd: z.number().nonnegative().optional(),
        commit: z.boolean().optional(),
      },
    },
    async (args) => {
      try {
        return textResult(await api.evaluateSpend(args));
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    "cmc_get_spend_ledger",
    {
      title: "Show today's simulated spend",
      description: "UTC-day total of simulated payments recorded in this server process.",
      inputSchema: {},
    },
    async () => {
      try {
        return textResult(await api.getSpendLedger());
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  return server;
}

async function main(): Promise<void> {
  const client = new CmcClient(resolveTarget());
  const server = createServer(client, new SpendLedger());
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

const entry = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href : "";
if (import.meta.url === entry) {
  main().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : "MCP server failed to start.";
    console.error(message);
    process.exit(1);
  });
}
