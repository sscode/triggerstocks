import { idempotencyKeys, logger, metadata, schedules, task, wait } from "@trigger.dev/sdk";
import { createResearchPlan } from "@/lib/dimensions";
import { seededFindings } from "@/lib/demo-data";
import { fetchFinancialDataset } from "@/lib/financial-datasets";
import { saveNote } from "@/lib/note-store";
import { streamSynthesisText } from "@/lib/synthesis";
import type { DimensionFinding, ResearchDimension, ResearchPlan } from "@/lib/types";
import { progressStream, researchNoteStream } from "@/trigger/streams";

type ResearchPayload = {
  ticker: string;
  focus?: string;
  dimensions?: ResearchDimension[];
  approvalTokenId: string;
};

type DimensionPayload = {
  ticker: string;
  focus: string;
  dimension: ResearchDimension;
};

type RunApprovedResearchOptions = {
  stream?: boolean;
  source: "ui" | "schedule";
};

export const dimensionResearchTask = task({
  id: "stock-research.dimension",
  retry: {
    maxAttempts: 3,
    factor: 2,
    minTimeoutInMs: 1_000,
    maxTimeoutInMs: 30_000,
    randomize: true,
  },
  queue: {
    name: "financialdatasets",
    concurrencyLimit: 4,
  },
  run: async (payload: DimensionPayload): Promise<DimensionFinding> => {
    metadata.parent.set("activeDimension", payload.dimension.label);
    metadata.parent.append("completedDimensions", payload.dimension.id);

    if (!process.env.FINANCIAL_DATASETS_API_KEY) {
      const seeded = seededFindings.find((finding) => finding.dimension === payload.dimension.id);
      if (seeded) return seeded;
    }

    await wait.for({ seconds: 1 });
    return fetchFinancialDataset(payload);
  },
});

export const stockResearchTask = task({
  id: "stock-research.run",
  retry: {
    maxAttempts: 2,
    factor: 2,
    minTimeoutInMs: 2_000,
    maxTimeoutInMs: 60_000,
    randomize: true,
  },
  run: async (payload: ResearchPayload) => {
    const plan = createResearchPlan(payload.ticker, payload.focus);
    const dimensions = payload.dimensions?.length ? payload.dimensions : plan.dimensions;
    const approvedPlan: ResearchPlan = { ...plan, dimensions };

    metadata
      .set("ticker", approvedPlan.ticker)
      .set("focus", approvedPlan.focus)
      .set("status", "waiting-for-human")
      .set("progress", 0.12)
      .set("dimensions", dimensions.map((dimension) => dimension.label));

    await progressStream.append({
      step: "Plan ready",
      detail: "Waiting for human approval before calling external data APIs.",
      percent: 12,
    });

    const approval = await wait
      .forToken<{ status: "approved" | "rejected"; reviewer?: string }>(payload.approvalTokenId)
      .unwrap();

    if (approval.status !== "approved") {
      metadata.set("status", "rejected").set("progress", 1);
      await progressStream.append({
        step: "Rejected",
        detail: "Research plan was rejected before data collection.",
        percent: 100,
      });
      return { status: "rejected" as const };
    }

    const savedNote = await runApprovedResearch(approvedPlan, {
      source: "ui",
      stream: true,
    });

    return {
      status: "complete" as const,
      note: savedNote,
    };
  },
});

export const scheduledWatchlistResearchTask = schedules.task({
  id: "stock-research.watchlist-nightly",
  cron: {
    pattern: process.env.WATCHLIST_CRON ?? "0 22 * * 1-5",
    timezone: process.env.WATCHLIST_TIMEZONE ?? "America/New_York",
    environments: ["PRODUCTION"],
  },
  retry: {
    maxAttempts: 2,
    factor: 2,
    minTimeoutInMs: 5_000,
    maxTimeoutInMs: 60_000,
    randomize: true,
  },
  run: async () => {
    const tickers = parseWatchlistTickers(process.env.WATCHLIST_TICKERS);
    const focus = process.env.WATCHLIST_FOCUS ?? "overnight risk, valuation, and filing changes";

    metadata
      .set("status", "scheduled-watchlist")
      .set("tickerCount", tickers.length)
      .set("focus", focus);

    if (!tickers.length) {
      logger.warn("WATCHLIST_TICKERS is empty; scheduled research skipped.");
      metadata.set("status", "skipped").set("progress", 1);
      return {
        status: "skipped" as const,
        reason: "WATCHLIST_TICKERS is empty",
      };
    }

    const notes = [];
    for (const [index, ticker] of tickers.entries()) {
      const plan = createResearchPlan(ticker, focus);
      metadata
        .set("activeTicker", plan.ticker)
        .set("progress", index / tickers.length)
        .append("scheduledTickers", plan.ticker);

      const note = await runApprovedResearch(plan, {
        source: "schedule",
        stream: false,
      });
      notes.push(note);

      if (index < tickers.length - 1) {
        await wait.for({ seconds: 5 });
      }
    }

    metadata.set("status", "complete").set("progress", 1).set(
      "noteIds",
      notes.map((note) => note.id)
    );

    return {
      status: "complete" as const,
      notes,
    };
  },
});

async function runApprovedResearch(plan: ResearchPlan, options: RunApprovedResearchOptions) {
  metadata
    .set("ticker", plan.ticker)
    .set("focus", plan.focus)
    .set("status", "fan-out")
    .set("progress", 0.28)
    .set("dimensions", plan.dimensions.map((dimension) => dimension.label))
    .set("source", options.source);

  if (options.stream) {
    await progressStream.append({
      step: "Fan-out started",
      detail: `${plan.dimensions.length} dimension subtasks triggered in parallel.`,
      percent: 28,
    });
  }

  const runs = await dimensionResearchTask.batchTriggerAndWait(
    await Promise.all(
      plan.dimensions.map(async (dimension) => ({
        payload: {
          ticker: plan.ticker,
          focus: plan.focus,
          dimension,
        },
        options: {
          idempotencyKey: await idempotencyKeys.create(
            `${options.source}:${plan.ticker}:${plan.focus}:${dimension.id}`,
            { scope: "run" }
          ),
        },
      }))
    )
  );

  const findings: DimensionFinding[] = [];
  for (const run of runs.runs) {
    if (run.ok) {
      findings.push(run.output);
    } else {
      logger.error("Dimension task failed", { taskIdentifier: run.taskIdentifier, error: run.error });
    }
  }

  metadata.set("status", "synthesizing").set("progress", 0.74);
  if (options.stream) {
    await progressStream.append({
      step: "Synthesis",
      detail: "Streaming final note from the durable worker.",
      percent: 74,
    });
  }

  const note = await streamSynthesisText(plan, findings, async (chunk) => {
    if (options.stream) {
      await researchNoteStream.append(chunk);
    }
  });
  const savedNote = await saveNote(note);

  metadata.set("status", "complete").set("progress", 1).set("noteId", savedNote.id);
  if (options.stream) {
    await progressStream.append({
      step: "Complete",
      detail: `Research note persisted as ${savedNote.id}.`,
      percent: 100,
    });
  }

  return savedNote;
}

function parseWatchlistTickers(value: string | undefined) {
  return (value ?? "")
    .split(",")
    .map((ticker) => ticker.trim().toUpperCase())
    .filter(Boolean)
    .slice(0, 20);
}
