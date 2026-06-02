# Trigger Stock Research Agent

An open-source stock research agent built to show why durable execution matters for real AI workflows. A user enters a ticker, approves the research plan, Trigger.dev fans out parallel research subtasks, and the final note streams back while the workflow remains resumable.

This repo is the public artifact for a Technical Content Engineer application to Trigger.dev. The point is not a toy chat UI; it is a concrete reference implementation that uses the product surface a developer would use in production.

## What it demonstrates

- `task()` parent/child hierarchy for an agentic workflow.
- `wait.forToken()` for a human approval gate before paid data calls.
- `batchTriggerAndWait()` for parallel research dimensions.
- `wait.for()` between rate-limited external API calls.
- `streams.define()` and `useRealtimeStream` for token-by-token synthesis.
- `metadata.set()` and `useRealtimeRun` for progress state.
- Retry config and idempotency keys around every external fetch.
- A seeded local demo mode so the repo is usable before API keys are configured.

## Research dimensions

| Dimension | Financial Datasets endpoint |
| --- | --- |
| Fundamentals trend | `/financials` |
| Earnings surprises | `/earnings` |
| Risk factors, 10-K diff | `/filings/items?item=Item-1A` |
| MD&A narrative | `/filings/items?item=Item-7` |
| Insider activity | `/insider-trades` |
| Institutional flow | `/institutional-holdings` |
| KPIs and guidance | `/kpi/metrics` |
| Valuation snapshot | `/prices` |

The distinctive output is the year-over-year Item 1A risk-factor diff. That is the screenshot/GIF to lead with in the final README once the live API pass is complete.

## Architecture

```mermaid
flowchart LR
  UI["Next.js UI"] --> Start["POST /api/research/start"]
  Start --> Token["wait.createToken"]
  Start --> Parent["stock-research.run task"]
  UI --> Approve["Complete wait token"]
  Approve --> Parent
  Parent --> Batch["batchTriggerAndWait"]
  Batch --> F1["Fundamentals task"]
  Batch --> F2["Earnings task"]
  Batch --> F3["Item 1A diff task"]
  Batch --> F4["MD&A task"]
  Batch --> F5["Valuation task"]
  F1 --> Parent
  F2 --> Parent
  F3 --> Parent
  F4 --> Parent
  F5 --> Parent
  Parent --> Stream["research-note stream"]
  Stream --> UI
  Parent --> Note["Shareable note URL"]
```

## Local setup

```bash
pnpm install
cp .env.example .env.local
pnpm dev
```

Open `http://localhost:3000`. With no keys, the app runs a seeded NVDA demo that mirrors the real workflow and is suitable for early video capture.

By default, shareable notes are saved to `.data/research-notes.json`. For a hosted deploy, set `DATABASE_URL` or `POSTGRES_URL`; the app will store notes in Postgres using `db/schema.sql`.

Rate limits use an in-memory fixed window locally. For hosted abuse controls, set `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`; the same limiter will use Redis-backed counters across serverless instances.

For the live Trigger.dev path, fill in:

```bash
TRIGGER_SECRET_KEY=
TRIGGER_PROJECT_REF=
ANTHROPIC_API_KEY=
FINANCIAL_DATASETS_API_KEY=
DATABASE_URL=
UPSTASH_REDIS_REST_URL=
UPSTASH_REDIS_REST_TOKEN=
```

Then run the app and Trigger worker:

```bash
pnpm dev
pnpm trigger:dev
```

Validate local configuration without making paid external calls:

```bash
pnpm verify:integrations
```

With `pnpm dev` running, validate the local HTTP flow:

```bash
pnpm smoke:local
```

Validate live credentials and external API reachability:

```bash
pnpm verify:integrations:live
```

## Technical checklist

- [x] Repo skeleton with Next.js, Trigger.dev SDK, local demo mode, and README.
- [x] Human approval gate shape with `wait.forToken()`.
- [x] Parent task and dimension subtasks using `batchTriggerAndWait()`.
- [x] Realtime stream definitions and UI consumer.
- [x] App-owned approval endpoint for the human gate.
- [x] Local persisted shareable notes.
- [x] Dynamic OG image route for research notes.
- [x] Redis-backed hosted rate limits with local in-memory fallback.
- [x] Endpoint-specific Financial Datasets URL construction and normalization for all eight dimensions.
- [x] Hosted Postgres note store with local file fallback.
- [x] Integration health endpoint and CLI verifier for config/live validation.
- [x] Scripted local smoke test for API validation, demo streaming, persistence, and share pages.
- [ ] Verified live Trigger.dev run with real keys.

## Disclaimer

This is a developer demo for durable AI workflows. It is not financial advice, an investing recommendation, or a claim that language models can replace primary research.
