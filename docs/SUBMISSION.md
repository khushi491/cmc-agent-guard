# DoraHacks submission draft

Do not post this anywhere as-is. Paste the sections into the DoraHacks form, then fill the placeholders after the repo is public, the demo is recorded, and the X post is up.

Project: **cmc-agent-guard**
Author: Khushi Parmar
GitHub: https://github.com/khushi491/cmc-agent-guard
Track: **AI Agents and Automation**

## One line

An MCP server that prices a crypto payment with live CoinMarketCap data and allows or blocks it against a USD policy. Payments are simulated.

## Description

cmc-agent-guard is a small TypeScript MCP server and library for agents that might spend crypto.

The server exposes four CoinMarketCap reads that are on the free Basic plan: a latest quote, top listings, global market metrics, and the Fear & Greed index. It also exposes a spending guard. Before a payment, the guard looks up the live USD price and checks a policy: a maximum USD value per payment, a maximum USD value per UTC day, an optional block when the absolute 24h move is too large, and an optional block when Fear & Greed is in extreme fear. The result is allow or deny, with a short reason.

Nothing is sent to a chain. An allowed payment can be recorded in an in-memory ledger so the daily cap works inside one process. The demo is a scripted agent, not a model call, so it runs with no LLM key. `npm run demo` shows one payment allowed and others blocked.

A free Basic key calls `https://pro-api.coinmarketcap.com`. With no key, the same code calls CoinMarketCap's keyless public API. `CMC_MODE=sandbox` targets the published sandbox host and test key. That hostname did not resolve on 8 Dec 2026, which is written up in the README.

## Endpoints used

All four are listed on the Basic plan in the current CMC docs:

- `GET /v3/cryptocurrency/quotes/latest`
- `GET /v3/cryptocurrency/listings/latest`
- `GET /v1/global-metrics/quotes/latest`
- `GET /v3/fear-and-greed/latest`

## What the CMC API made possible

A single quotes response carries the USD price and the 24h percent change, so the guard can value a payment and judge volatility without a second data source. Fear & Greed is on the free plan, so the sentiment rule is possible without paying. Listings and global metrics give an agent market context in two more calls. The keyless public API uses the same paths, which meant the project could be demoed with no account.

## Where it got in the way

The sandbox host in the older quick-start samples, `sandbox-api.coinmarketcap.com`, is NXDOMAIN (checked 8 Dec 2026 against 1.1.1.1 and 8.8.8.8), so the published sandbox key cannot be used until that name exists again. Symbol lookup is ambiguous: `symbol=BTC` returned several priced assets, and the guard has to pick Bitcoin by rank instead of trusting the ticker. The v3 `quote` field is an array, while the older shape is a map. Fear & Greed labels came back as `Extreme fear` rather than the `Extreme Fear` in the doc sample. `error_code` is sometimes the string `"0"` and sometimes the number `0`, and an unknown symbol is an empty `data` array with HTTP 200.

The plan list on each endpoint page was clear. Staying on Basic was a documentation problem only in the sense of having to check each page, not because the pages hid the answer.

The keyless cap is tight. After one demo and one proof run from the same IP, the next call was HTTP 429 with error code 1022 and the message "You've reached the limit for anonymous access." A free Basic key clears that. The anonymous path is fine for a single screen recording, not for an agent that keeps running.

## How to run

```bash
npm install
npm run demo
npm run proof
```

`npm run proof` writes the request path and a trimmed response to `proof/`. Set `CMC_API_KEY` first if the proof should hit production with a free Basic key. The copies in the repo are from a keyless run.

MCP setup for Cursor and Claude Desktop is in the README.

## Links to paste into the form

- GitHub: https://github.com/khushi491/cmc-agent-guard
- Demo video: PASTE_VIDEO_URL
- DoraHacks project: PASTE_DORAHACKS_URL
- X post: PASTE_POST_URL

## Draft X post

Do not post this until the DoraHacks page and the demo video exist. Replace the two placeholders. Keep `#BuildwithCMC`.

```
I made cmc-agent-guard for the CoinMarketCap API hackathon, on the AI Agents and Automation track.

It is a small MCP server. An agent can ask for a live quote, top listings, global metrics, and the Fear & Greed index. Before it simulates a crypto payment, a guard checks that price against a limit per payment, a limit per day, the 24h move, and extreme fear.

The demo allows one payment and blocks another. No real transfer goes out.

#BuildwithCMC

DoraHacks: PASTE_DORAHACKS_URL
Demo: PASTE_VIDEO_URL
Code: https://github.com/khushi491/cmc-agent-guard
```

## Checklist before submitting

- Record `npm run demo` and put the URL in the README (`DEMO_VIDEO_URL`) and in this form.
- Run `npm run proof` with your free Basic key if you want `proof/` to show a keyed production call. Do not commit the key.
- Confirm the GitHub repo is public.
- Post the draft above, with the real DoraHacks link, and paste the post URL into the form.
- Register the hackathon with the email on your CoinMarketCap account if you have not already.
