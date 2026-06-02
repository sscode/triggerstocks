import { idempotencyKeys, logger, metadata, schedules, task, wait } from "@trigger.dev/sdk";
import { createResearchPlan } from "@/lib/dimensions";
import { seededFindings } from "@/lib/demo-data";
import { fetchFinancialDataset } from "@/lib/financial-datasets";
import { saveNote } from "@/lib/note-store";
import { streamSynthesisText } from "@/lib/synthesis";
import type { DimensionFinding, ProgressEvent, ResearchDimension, ResearchPlan } from "@/lib/types";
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
  index?: number;
  total?: number;
};

type RunApprovedResearchOptions = {
  stream?: boolean;
  source: "ui" | "schedule";
};

// Child worker task: one durable research lane per dimension, such as fundamentals,
// earnings, or the Item 1A risk-factor diff highlighted in the video.
export const dimensionResearchTask = task({
  id: "stock-research.dimension",
  // External data calls are the unreliable/costly part of the workflow, so this
  // task owns retries and queue pressure instead of hiding them in the UI.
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
    const dimensionPosition = formatPosition(payload.index, payload.total);
    const startedAt = Date.now();

    logger.info("Dimension research started", {
      ticker: payload.ticker,
      focus: payload.focus,
      dimensionId: payload.dimension.id,
      dimensionLabel: payload.dimension.label,
      endpoint: payload.dimension.endpoint,
      position: dimensionPosition,
      queue: "financialdatasets",
    });

    // Metadata is the observability layer: the Trigger.dev run and UI can show
    // which research lane is active instead of treating the agent as a black box.
    metadata
      .set("ticker", payload.ticker)
      .set("focus", payload.focus)
      .set("dimensionId", payload.dimension.id)
      .set("dimensionLabel", payload.dimension.label)
      .set("endpoint", payload.dimension.endpoint)
      .set("status", "fetching")
      .set("position", dimensionPosition);
    metadata.parent.set("activeDimension", payload.dimension.label);

    if (!process.env.FINANCIAL_DATASETS_API_KEY) {
      const seeded = seededFindings.find((finding) => finding.dimension === payload.dimension.id);
      if (seeded) {
        logger.info("Dimension research using seeded finding", {
          ticker: payload.ticker,
          dimensionId: payload.dimension.id,
          evidenceCount: seeded.evidence.length,
          sourceCount: seeded.sources.length,
        });
        metadata.set("status", "seeded").set("durationMs", Date.now() - startedAt);
        metadata.parent.append("completedDimensions", payload.dimension.id);
        return seeded;
      }
    }

    try {
      // Durable sleep for provider pacing. If the worker restarts, Trigger.dev
      // resumes the workflow instead of losing this rate-limit checkpoint.
      logger.info("Dimension rate-limit delay started", {
        ticker: payload.ticker,
        dimensionId: payload.dimension.id,
        delaySeconds: 1,
      });
      await wait.for({ seconds: 1 });

      const finding = await fetchFinancialDataset(payload);
      const durationMs = Date.now() - startedAt;
      logger.info("Dimension research completed", {
        ticker: payload.ticker,
        dimensionId: payload.dimension.id,
        dimensionLabel: payload.dimension.label,
        evidenceCount: finding.evidence.length,
        sourceCount: finding.sources.length,
        estimatedCostCents: finding.costCents,
        durationMs,
      });
      metadata
        .set("status", "complete")
        .set("evidenceCount", finding.evidence.length)
        .set("sourceCount", finding.sources.length)
        .set("costCents", finding.costCents)
        .set("durationMs", durationMs);
      metadata.parent.append("completedDimensions", payload.dimension.id);
      return finding;
    } catch (error) {
      const durationMs = Date.now() - startedAt;
      logger.error("Dimension research failed", {
        ticker: payload.ticker,
        dimensionId: payload.dimension.id,
        dimensionLabel: payload.dimension.label,
        endpoint: payload.dimension.endpoint,
        durationMs,
        error: error instanceof Error ? error.message : error,
      });
      metadata
        .set("status", "error")
        .set("durationMs", durationMs)
        .set("error", error instanceof Error ? error.message : String(error));
      throw error;
    }
  },
});

// Parent orchestrator task: this is the main user-triggered workflow to show on
// camera. It plans, waits for approval, fans out child work, and persists the note.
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

    logger.info("Research run planned", {
      ticker: approvedPlan.ticker,
      focus: approvedPlan.focus,
      approvalTokenId: payload.approvalTokenId,
      dimensionCount: dimensions.length,
      dimensions: dimensions.map((dimension) => ({
        id: dimension.id,
        label: dimension.label,
        endpoint: dimension.endpoint,
      })),
    });

    metadata
      .set("ticker", approvedPlan.ticker)
      .set("focus", approvedPlan.focus)
      .set("status", "waiting-for-human")
      .set("progress", 0.12)
      .set("dimensions", dimensions.map((dimension) => dimension.label));

    // This stream event makes the human approval gate visible in the app, which
    // maps directly to the script's "production agents need approval" point.
    await progressStream.append({
      step: "Plan ready",
      detail: "Waiting for human approval before calling external data APIs.",
      percent: 12,
      status: "waiting",
      primitive: "wait.forToken",
      timestamp: new Date().toISOString(),
    });

    logger.info("Research run waiting for approval", {
      ticker: approvedPlan.ticker,
      focus: approvedPlan.focus,
      approvalTokenId: payload.approvalTokenId,
      timeout: "30m",
    });

    // The API route creates the token with wait.createToken(); this task waits
    // durably here until the UI approves or rejects the plan.
    const approval = await wait
      .forToken<{ status: "approved" | "rejected"; reviewer?: string }>(payload.approvalTokenId)
      .unwrap();

    logger.info("Research approval received", {
      ticker: approvedPlan.ticker,
      status: approval.status,
      reviewer: approval.reviewer,
    });

    if (approval.status !== "approved") {
      metadata.set("status", "rejected").set("progress", 1);
      await progressStream.append({
        step: "Rejected",
        detail: "Research plan was rejected before data collection.",
        percent: 100,
        status: "skipped",
        primitive: "wait.forToken",
        timestamp: new Date().toISOString(),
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

// Scheduled task: same research engine, but started by cron instead of the UI.
// This is the proof point that the demo can become recurring automation.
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

    logger.info("Scheduled watchlist research started", {
      tickerCount: tickers.length,
      tickers,
      focus,
      cron: process.env.WATCHLIST_CRON ?? "0 22 * * 1-5",
      timezone: process.env.WATCHLIST_TIMEZONE ?? "America/New_York",
    });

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
      logger.info("Scheduled ticker research started", {
        ticker: plan.ticker,
        index: index + 1,
        total: tickers.length,
      });
      metadata
        .set("activeTicker", plan.ticker)
        .set("progress", index / tickers.length)
        .append("scheduledTickers", plan.ticker);

      const note = await runApprovedResearch(plan, {
        source: "schedule",
        stream: false,
      });
      notes.push(note);
      logger.info("Scheduled ticker research completed", {
        ticker: plan.ticker,
        noteId: note.id,
        index: index + 1,
        total: tickers.length,
      });

      if (index < tickers.length - 1) {
        // Pace scheduled watchlist runs so recurring automation does not create
        // a burst of expensive provider calls.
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

// Shared execution path after approval. Both the UI flow and scheduled flow use
// this, which keeps the demo honest: the button click and cron job run the same logic.
async function runApprovedResearch(plan: ResearchPlan, options: RunApprovedResearchOptions) {
  const startedAt = Date.now();
  logger.info("Approved research started", {
    ticker: plan.ticker,
    focus: plan.focus,
    source: options.source,
    stream: Boolean(options.stream),
    dimensionCount: plan.dimensions.length,
  });

  metadata
    .set("ticker", plan.ticker)
    .set("focus", plan.focus)
    .set("status", "fan-out")
    .set("progress", 0.28)
    .set("dimensions", plan.dimensions.map((dimension) => dimension.label))
    .set("source", options.source);

  if (options.stream) {
    await appendProgress({
      step: "Fan-out started",
      detail: `${plan.dimensions.length} dimension subtasks triggered in parallel.`,
      percent: 28,
      status: "running",
      primitive: "batchTriggerAndWait",
    });
  }

  const batchItems = await Promise.all(
    plan.dimensions.map(async (dimension, index) => {
      // Idempotency keys protect the expensive unit of work: one ticker, focus,
      // source, and research dimension should not become duplicate paid calls.
      const idempotencyKey = await idempotencyKeys.create(
        `${options.source}:${plan.ticker}:${plan.focus}:${dimension.id}`,
        { scope: "run" }
      );
      logger.info("Prepared dimension subtask", {
        ticker: plan.ticker,
        dimensionId: dimension.id,
        dimensionLabel: dimension.label,
        endpoint: dimension.endpoint,
        index: index + 1,
        total: plan.dimensions.length,
        idempotencyKey,
      });

      return {
        payload: {
          ticker: plan.ticker,
          focus: plan.focus,
          dimension,
          index: index + 1,
          total: plan.dimensions.length,
        },
        options: {
          idempotencyKey,
        },
      };
    })
  );

  logger.info("Triggering dimension batch", {
    ticker: plan.ticker,
    dimensions: plan.dimensions.map((dimension) => dimension.id),
    batchSize: batchItems.length,
  });

  // The core fan-out primitive: launch independent research lanes in parallel,
  // then resume synthesis only after the child task results are materialized.
  const runs = await dimensionResearchTask.batchTriggerAndWait(batchItems);

  logger.info("Dimension batch completed", {
    ticker: plan.ticker,
    total: runs.runs.length,
    succeeded: runs.runs.filter((run) => run.ok).length,
    failed: runs.runs.filter((run) => !run.ok).length,
  });

  const findings: DimensionFinding[] = [];
  const failedDimensions: string[] = [];
  for (const run of runs.runs) {
    if (run.ok) {
      findings.push(run.output);
      logger.info("Dimension result accepted", {
        ticker: plan.ticker,
        taskIdentifier: run.taskIdentifier,
        dimensionId: run.output.dimension,
        label: run.output.label,
        evidenceCount: run.output.evidence.length,
        sourceCount: run.output.sources.length,
        costCents: run.output.costCents,
      });
      if (options.stream) {
        await appendProgress({
          step: run.output.label,
          detail: `${run.output.evidence.length} evidence item(s), ${run.output.sources.length} source(s), estimated ${run.output.costCents} cent(s).`,
          percent: 34 + Math.round((findings.length / plan.dimensions.length) * 36),
          status: "success",
          primitive: "stock-research.dimension",
          dimension: run.output.dimension,
        });
      }
    } else {
      failedDimensions.push(run.taskIdentifier);
      logger.error("Dimension result rejected", {
        ticker: plan.ticker,
        taskIdentifier: run.taskIdentifier,
        error: run.error,
      });
      if (options.stream) {
        await appendProgress({
          step: "Dimension failed",
          detail: `${run.taskIdentifier} failed and will be omitted from synthesis.`,
          percent: 34 + Math.round(((findings.length + failedDimensions.length) / plan.dimensions.length) * 36),
          status: "error",
          primitive: "stock-research.dimension",
        });
      }
    }
  }

  metadata
    .set("status", "synthesizing")
    .set("progress", 0.74)
    .set("findingCount", findings.length)
    .set("failedDimensionCount", failedDimensions.length)
    .set("failedDimensions", failedDimensions);
  if (options.stream) {
    await appendProgress({
      step: "Synthesis",
      detail: `Streaming final note from ${findings.length}/${plan.dimensions.length} completed dimension result(s).`,
      percent: 74,
      status: "running",
      primitive: "streams.define",
    });
  }

  logger.info("Synthesis started", {
    ticker: plan.ticker,
    findingCount: findings.length,
    failedDimensionCount: failedDimensions.length,
  });

  let chunkCount = 0;
  let streamedCharacterCount = 0;
  const note = await streamSynthesisText(plan, findings, async (chunk) => {
    chunkCount += 1;
    streamedCharacterCount += chunk.length;
    if (options.stream) {
      // Separate stream for token-by-token synthesis, so the UI can show the
      // final note forming while the Trigger.dev run is still active.
      await researchNoteStream.append(chunk);
    }
  });

  logger.info("Synthesis completed", {
    ticker: plan.ticker,
    chunkCount,
    streamedCharacterCount,
    sourceCount: note.sources.length,
    costCents: note.costCents,
  });

  const savedNote = await saveNote(note);
  logger.info("Research note persisted", {
    ticker: plan.ticker,
    noteId: savedNote.id,
    source: options.source,
    durationMs: Date.now() - startedAt,
  });

  metadata
    .set("status", "complete")
    .set("progress", 1)
    .set("noteId", savedNote.id)
    .set("durationMs", Date.now() - startedAt);
  if (options.stream) {
    await appendProgress({
      step: "Complete",
      detail: `Research note persisted as ${savedNote.id}.`,
      percent: 100,
      status: "success",
      primitive: "saveNote",
    });
  }

  return savedNote;
}

async function appendProgress(event: Omit<ProgressEvent, "timestamp"> & { timestamp?: string }) {
  await progressStream.append({
    ...event,
    timestamp: event.timestamp ?? new Date().toISOString(),
  });
}

function formatPosition(index: number | undefined, total: number | undefined) {
  return index && total ? `${index}/${total}` : "unknown";
}

function parseWatchlistTickers(value: string | undefined) {
  return (value ?? "")
    .split(",")
    .map((ticker) => ticker.trim().toUpperCase())
    .filter(Boolean)
    .slice(0, 20);
}
