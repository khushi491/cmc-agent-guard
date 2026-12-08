import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { CmcClient, type CmcCall } from "./cmc/client.js";
import { normalizeAssets, normalizeFearGreed, normalizeGlobal, pickPricedAsset } from "./cmc/parse.js";

interface ProofFile {
  recordedAt: string;
  mode: string;
  baseUrl: string;
  request: {
    method: "GET";
    path: string;
    query: Record<string, string>;
  };
  httpStatus: number;
  note: string;
  response: unknown;
  error?: string;
}

function envelope(call: CmcCall, response: unknown, error?: string): ProofFile {
  return {
    recordedAt: new Date().toISOString(),
    mode: call.mode,
    baseUrl: call.baseUrl,
    request: {
      method: call.method,
      path: call.path,
      query: call.query,
    },
    httpStatus: call.httpStatus,
    note: "The API key is not written to this file.",
    response,
    ...(error ? { error } : {}),
  };
}

function statusOf(body: unknown): unknown {
  if (typeof body === "object" && body !== null && "status" in body) {
    return (body as { status: unknown }).status;
  }
  return null;
}

async function main(): Promise<void> {
  const client = new CmcClient();
  const dir = path.resolve("proof");
  await mkdir(dir, { recursive: true });
  const failures: string[] = [];

  async function save(file: string, run: () => Promise<ProofFile>): Promise<void> {
    try {
      const proof = await run();
      await writeFile(path.join(dir, file), `${JSON.stringify(proof, null, 2)}\n`, "utf8");
      console.log(`${file}  ${proof.request.path}  HTTP ${proof.httpStatus}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : "request failed";
      failures.push(`${file}: ${message}`);
      console.error(`${file}  failed  ${message}`);
    }
  }

  await save("quotes.json", async () => {
    const call = await client.call(client.path("quotes"), { symbol: "BTC,ETH", convert: "USD" });
    const assets = normalizeAssets(call.body, "USD");
    const selected = ["BTC", "ETH"].map((symbol) => {
      const picked = pickPricedAsset(assets, { symbol });
      return {
        ...picked.selected,
        pricedMatchCount: picked.pricedMatchCount,
      };
    });
    return envelope(call, { status: statusOf(call.body), selected });
  });

  await save("listings.json", async () => {
    const call = await client.call(client.path("listings"), {
      start: "1",
      limit: "5",
      convert: "USD",
    });
    const listings = normalizeAssets(call.body, "USD").slice(0, 5).map((asset) => ({
      id: asset.id,
      name: asset.name,
      symbol: asset.symbol,
      cmcRank: asset.cmcRank,
      price: asset.price,
      percentChange24h: asset.percentChange24h,
      marketCap: asset.marketCap,
    }));
    return envelope(call, { status: statusOf(call.body), listings });
  });

  await save("global-metrics.json", async () => {
    const call = await client.call(client.path("globalMetrics"), { convert: "USD" });
    return envelope(call, {
      status: statusOf(call.body),
      data: normalizeGlobal(call.body, "USD"),
    });
  });

  await save("fear-and-greed.json", async () => {
    const call = await client.call(client.path("fearGreed"), {});
    return envelope(call, {
      status: statusOf(call.body),
      data: normalizeFearGreed(call.body),
    });
  });

  if (failures.length > 0) {
    throw new Error(failures.join("\n"));
  }
  console.log(`wrote ${dir}`);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "Proof failed.";
  console.error(message);
  process.exit(1);
});
