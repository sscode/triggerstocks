# Next Steps

## Current State

The app is a Next.js 16 stock research demo backed by Trigger.dev tasks, Financial Datasets API calls, Anthropic synthesis, optional Postgres note storage, optional Upstash rate limits, and a seeded local demo path. The README checklist is mostly complete; the main unresolved proof point is a verified live Trigger.dev run with real credentials.

## 1. Establish a Clean Baseline

- Run `pnpm install` with the package manager the team wants to standardize on, then decide whether to keep both `package-lock.json` and `pnpm-lock.yaml` or remove one.
- Run `pnpm lint` and `pnpm typecheck`.
- Start `pnpm dev` and run `pnpm smoke:local` against `http://localhost:3000`.
- Capture any failures as small follow-up fixes before touching live integrations.

Acceptance criteria:

- Local lint, typecheck, and smoke test pass.
- The local demo can start, stream output, save a note, and load the share page.

## 2. Verify Live Integration Path

- Fill `.env.local` with real `TRIGGER_SECRET_KEY`, `TRIGGER_PROJECT_REF`, `ANTHROPIC_API_KEY`, and `FINANCIAL_DATASETS_API_KEY`.
- Run `pnpm verify:integrations` first to validate configuration without paid calls.
- Run `pnpm verify:integrations:live` once credentials are confirmed.
- Run `pnpm dev` and `pnpm trigger:dev` together, start a ticker from the UI, approve the plan, and confirm the Trigger.dev run completes.
- Confirm the UI receives realtime metadata and note streaming from the live run.

Acceptance criteria:

- `pnpm verify:integrations:live` passes.
- A live approved research run completes and persists a shareable note.
- The Trigger.dev dashboard shows the parent task, approval waitpoint, child dimension tasks, retries/metadata, and stream output clearly.

## 3. Harden Failure Handling

- Add UI handling for failed `/api/research/start`, `/api/research/approve`, and demo `EventSource` errors.
- Confirm rejected approvals produce a clear terminal state in the UI.
- Review live Financial Datasets failures for partial data behavior. Decide whether one failed dimension should fail the whole run or produce a note with missing-dimension warnings.
- Add a visible timeout/expired state for the 30 minute approval token.

Acceptance criteria:

- Users get actionable error states instead of silent console failures.
- Approval rejection and waitpoint expiration are represented in UI copy and task metadata.
- The behavior for partial dimension failures is explicit and documented.

## 4. Improve Evidence Quality

- Validate each Financial Datasets endpoint response shape against real payloads, especially filings, institutional holdings, KPI metrics, and prices.
- Tighten normalization so evidence lines avoid empty placeholders and surface dates, units, and source context consistently.
- Improve the Item 1A diff output beyond keyword counts if the live filing payloads contain enough text.
- Add a small fixture-based test or script for `normalizeDimensionFinding` behavior using saved redacted API payload examples.

Acceptance criteria:

- Live notes contain useful evidence for all eight dimensions.
- The Item 1A section is strong enough to lead the README/video.
- Normalization has regression coverage from representative payloads.

## 5. Validate Persistence and Hosted Settings

- Test local file persistence under `.data/research-notes.json`.
- Test Postgres persistence with `DATABASE_URL` or `POSTGRES_URL`, including `db/schema.sql`.
- Test Redis-backed rate limiting with `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`.
- Confirm `NEXT_PUBLIC_APP_URL` produces correct share URLs and OG image URLs in the target deployment environment.

Acceptance criteria:

- Notes can be saved and reloaded locally and in Postgres.
- Hosted rate limits work across process restarts/serverless instances.
- Share pages and OG images work from the deployed public URL.

## 6. Add Targeted Automated Coverage

- Add focused unit coverage for ticker/focus validation, research plan creation, note formatting, and generated-note parsing.
- Add route-level coverage for invalid start/approve requests and demo mode behavior if the chosen test stack supports Next route handlers cleanly.
- Keep `scripts/smoke-local.ts` as the end-to-end sanity check and document when to run it.

Acceptance criteria:

- Core formatting and validation logic is covered without overbuilding a large test suite.
- `pnpm lint`, `pnpm typecheck`, and the smoke script remain the required pre-PR checks.

## 7. Polish the Demo Package

- Capture a short GIF or screenshots of the live approval gate, fan-out tasks, stream output, and Item 1A diff.
- Update the README with live-run evidence once validated.
- Add a short "demo script" section or separate notes file for the intended walkthrough.
- Make sure the disclaimer remains visible anywhere a research note is shared.

Acceptance criteria:

- The README shows the real Trigger.dev workflow, not only the local demo.
- The strongest visual proof is the live run plus the risk-factor diff.
- A reviewer can clone, run demo mode, and understand what extra credentials unlock.

## 8. Deploy and Final Review

- Choose the deployment target and configure required env vars there.
- Run `pnpm build` before deployment.
- Run a production smoke test against the deployed URL.
- Review logs for secrets exposure, noisy errors, and unexpected paid API calls.
- Open the final PR against `main` with screenshots, validation output, and known limitations.

Acceptance criteria:

- Production build succeeds.
- Deployed app completes the local demo path and, with credentials, the live Trigger.dev path.
- PR description includes commands run, live validation status, and any remaining risks.
