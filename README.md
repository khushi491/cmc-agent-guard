# cmc-agent-guard

An MCP server and a small library that give an agent live CoinMarketCap prices, then block a crypto payment when that price breaks a policy. The payment side is simulated. Nothing is signed or broadcast.

Track: **AI Agents and Automation** ([Build with CMC: API Hackathon, Round 2](https://coinmarketcap.com/api/ur/resources/api-hackathon-2026-11/)).

An agent that can move coins will spend whatever the prompt asks unless something checks the price first. The model does not know what BTC is worth right now, how far it moved today, or whether the Fear & Greed index is in extreme fear. This project is that check. It returns allow or deny with a sentence a person can read.

## What it does

- `cmc_get_quotes` returns a latest quote for one or more symbols or CoinMarketCap ids.
- `cmc_get_listings` returns the top of the market.
- `cmc_get_global_metrics` returns total market cap, 24h volume, and BTC and ETH dominance.
- `cmc_get_fear_greed` returns the latest CMC Crypto Fear & Greed reading.
- `cmc_evaluate_spend` prices a coin amount in USD and applies a policy: a max USD value per payment, a max USD value per UTC day, an optional cap on the absolute 24h move, and an optional block when the market is in extreme fear.
- `cmc_get_spend_ledger` shows the simulated payments recorded in this process today.

`commit: true` only writes an allowed payment into an in-memory ledger. The ledger resets when the process stops, and it rolls over at UTC midnight. There is no wallet and no chain call.

The same decision function is exported as a library, so a script can use it without MCP.

## Quickstart

Requires Node.js 22 or newer. No API key is required for the demo.

```bash
npm install
npm run demo
```

With a free Basic key the same commands call production instead of the keyless public API:

```bash
export CMC_API_KEY="your-key"
npm run demo
```

If a keyless run stops with HTTP 429 and error 1022, the anonymous cap for this IP is used up. Set a free Basic key and run it again.

Copy `.env.example` if you want the variable names written down. The process reads `CMC_API_KEY` from the environment only. Do not commit a key.

## Demo

`npm run demo` runs a scripted agent. There is no LLM and no model key. The script is deterministic about the USD caps, and it prints whatever the live market does for the fear rule.

The policy in the demo is $200 per payment, $100 per UTC day, and a 100% 24h-move ceiling. Extreme fear is off for the main payments, because a fearful day would otherwise hide the cap checks.

1. A contractor invoice of about $40 in BTC is allowed and recorded as a simulation.
2. A treasury move of about $500 in BTC is denied.
3. A second invoice of about $80 is denied because the day would go over $100.
4. The same $40 invoice is checked again with the extreme-fear rule turned on. The result follows the live index.

The screen recording should be that command in a terminal.

## MCP server

Build once, then point the client at `dist/server.js`. Transport is stdio.

```bash
npm install
npm run build
```

Cursor, in `.cursor/mcp.json` (or your user MCP config):

```json
{
  "mcpServers": {
    "cmc-agent-guard": {
      "command": "node",
      "args": ["/absolute/path/to/cmc-agent-guard/dist/server.js"],
      "env": {
        "CMC_API_KEY": "your-free-basic-key"
      }
    }
  }
}
```

Claude Desktop uses the same block. On macOS the file is `~/Library/Application Support/Claude/claude_desktop_config.json`. On Linux it is `~/.config/Claude/claude_desktop_config.json`.

Leave `env` out, or leave `CMC_API_KEY` empty, to use the keyless public API. Restart the client after saving the file. The server writes logs to stderr only, so it does not corrupt the stdio stream.

`npx tsx src/server.ts` also works from this repo if you would rather skip the build.

## Library

```ts
import { CmcClient, SpendLedger, evaluateSpend } from "cmc-agent-guard";

const decision = await evaluateSpend(new CmcClient(), new SpendLedger(), {
  symbol: "BTC",
  amount: 0.001,
  commit: false,
  policy: {
    maxUsdPerPayment: 100,
    maxUsdPerDay: 300,
    maxAbsChange24hPct: 15,
    blockOnExtremeFear: true,
  },
});

console.log(decision.decision, decision.reason);
```

`evaluateSpendPolicy` is the pure function behind that call. Tests cover it without the network.

## Endpoints

All four are on the free Basic plan. Confirmed from the plan list on each official endpoint page on 8 Dec 2026. The hackathon Startup upgrade is not required.

| Tool | Request | Basic plan |
| --- | --- | --- |
| `cmc_get_quotes`, spend pricing | `GET /v3/cryptocurrency/quotes/latest` | Yes. [Quotes Latest](https://coinmarketcap.com/api/documentation/pro-api-reference/cryptocurrency/quotes-latest.md) |
| `cmc_get_listings` | `GET /v3/cryptocurrency/listings/latest` | Yes. [Listings Latest](https://coinmarketcap.com/api/documentation/pro-api-reference/cryptocurrency/listings-latest.md) |
| `cmc_get_global_metrics` | `GET /v1/global-metrics/quotes/latest` | Yes. [Global Metrics](https://coinmarketcap.com/api/documentation/pro-api-reference/global-metrics/) |
| `cmc_get_fear_greed`, extreme-fear rule | `GET /v3/fear-and-greed/latest` | Yes. [Fear and Greed Latest](https://coinmarketcap.com/api/documentation/pro-api-reference/global-metrics/cmc-crypto-fear-and-greed-latest.md) |

Production base URL: `https://pro-api.coinmarketcap.com`, header `X-CMC_PRO_API_KEY`.

Keyless base URL, used when `CMC_API_KEY` is unset: `https://pro-api.coinmarketcap.com/public-api`. Same paths, no header. Documented as the [Keyless Public API](https://coinmarketcap.com/api/documentation/pro-api-reference/keyless-public-api).

Sandbox mode (`CMC_MODE=sandbox`) uses `https://sandbox-api.coinmarketcap.com` and the test key CMC publishes in its older quick-start samples, `b54bcf4d-1bca-4e8e-9a24-22ff2c3d462c`. Quote and listing calls in that mode use the v1 paths the sandbox was built for (`/v1/cryptocurrency/quotes/latest` and `/v1/cryptocurrency/listings/latest`). Global metrics and Fear & Greed keep the paths above. A personal key is not sent to the sandbox.

`CMC_MODE` may be `production`, `keyless`, or `sandbox`. When it is unset, a non-empty `CMC_API_KEY` selects production and an empty one selects keyless.

## Proof of real API calls

```bash
npm run proof
```

This calls the four endpoints above and writes trimmed JSON to `proof/`. Each file has the request path, the query, the HTTP status, the CMC `status` object, and a short slice of the body. The API key is not written.

The files currently in `proof/` are from a keyless run on 8 Dec 2026 (real responses, no account key). Run the script again with `CMC_API_KEY` set and it will overwrite them with production responses from that key.

| File | Path |
| --- | --- |
| `proof/quotes.json` | `/v3/cryptocurrency/quotes/latest?symbol=BTC,ETH&convert=USD` |
| `proof/listings.json` | `/v3/cryptocurrency/listings/latest?start=1&limit=5&convert=USD` |
| `proof/global-metrics.json` | `/v1/global-metrics/quotes/latest?convert=USD` |
| `proof/fear-and-greed.json` | `/v3/fear-and-greed/latest` |

## What the CMC API made possible / where it got in the way

What it made possible:

- One quotes call is enough to value a payment in USD and to read `percent_change_24h`. The guard does not need a second price source or a historical endpoint.
- Fear & Greed latest is on Basic and on the keyless API, so a sentiment rule does not need a paid plan.
- Listings and global metrics give the agent a picture of the market before it asks to pay.
- The keyless public API uses the same paths and the same JSON envelope as a keyed call, which is why one demo run needs no signup.

Where it got in the way:

- The anonymous cap is small. After the demo and the proof script from this machine, the next keyless call was HTTP 429, error 1022, "You've reached the limit for anonymous access." A free Basic key is what you want if an agent will call this more than a few times. The tool error says so.
- `sandbox-api.coinmarketcap.com` does not resolve. On 8 Dec 2026 it was NXDOMAIN at the local resolver, at 1.1.1.1, and at 8.8.8.8. Older quick-start samples still tell you to call that host with the published test key. Sandbox mode is implemented as documented, and it cannot succeed while the name has no record. The no-key default is the keyless API because that one answers.
- `symbol=BTC` is not a lookup by id. Quotes latest returned 9 priced assets named BTC, plus more with a null price. The guard keeps the best `cmc_rank` with a positive price (Bitcoin, id 1) and says how many others it skipped. Passing `id` is the safer tool input. CMC's own docs already say to prefer ids.
- On v3, `quote` is an array of convert objects. On the older v1 shape it is a map keyed by currency. Both have to be read.
- The Fear & Greed sample in the docs says `Extreme Fear`. The live value on 8 Dec 2026 was `Extreme fear`. Matching is case-insensitive. The published bands are also applied: a value under 20 counts as extreme fear even if the label is missing.
- `error_code` is the string `"0"` on some of these endpoints and the number `0` on global metrics. An unknown symbol comes back as HTTP 200 with `data: []`, not an error, so "not found" is easy to miss.
- The endpoint pages do say which plan includes which route. That part was clear, and it is why this project stays on the four routes above.

## Demo video

Paste the link here after recording `npm run demo`:

`DEMO_VIDEO_URL=`

Draft text for the DoraHacks form and the X post is in [docs/SUBMISSION.md](docs/SUBMISSION.md).

## Tests

```bash
npm run lint
npm run typecheck
npm test
```

GitHub Actions runs those three on push and pull request. The workflow does not use a CMC key and the tests do not call the network.

## Layout

```
src/server.ts          MCP stdio entry
src/tools.ts           tool handlers shared by the server and the demo
src/demo.ts            scripted agent
src/proof.ts           writes proof/
src/cmc/               HTTP client, target selection, response parsing
src/guard/             policy, UTC-day ledger, live evaluation
tests/                 policy, ledger, parsing, client, evaluation
```

## License

MIT. Copyright (c) 2026 Khushi Parmar.
