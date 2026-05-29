import { wait } from "@trigger.dev/sdk";
import { NextResponse } from "next/server";
import { z } from "zod";
import { readJson, validateJson } from "@/lib/api-errors";
import { createResearchPlan } from "@/lib/dimensions";
import { getClientKey, rateLimit } from "@/lib/rate-limit";
import { stockResearchTask } from "@/trigger/stock-research";

const schema = z.object({
  ticker: z.string().min(1).max(12),
  focus: z.string().max(180).optional(),
});

export async function POST(request: Request) {
  const limited = await rateLimit({
    key: getClientKey(request, "research:start"),
    limit: 20,
    windowMs: 60 * 60 * 1000,
  });
  if (limited) return limited;

  const json = await readJson(request);
  if (!json.ok) return json.response;

  const parsed = validateJson(schema, json.data, "invalid_research_request");
  if (!parsed.ok) return parsed.response;

  const body = parsed.data;
  const plan = createResearchPlan(body.ticker, body.focus || "quality of earnings");

  if (!process.env.TRIGGER_SECRET_KEY) {
    return NextResponse.json({
      mode: "demo",
      plan,
    });
  }

  const approvalToken = await wait.createToken({
    timeout: "30m",
    idempotencyKey: `approval:${plan.ticker}:${plan.createdAt}`,
    tags: [`ticker:${plan.ticker}`, "stock-research"],
  });

  const handle = await stockResearchTask.trigger(
    {
      ticker: plan.ticker,
      focus: plan.focus,
      dimensions: plan.dimensions,
      approvalTokenId: approvalToken.id,
    },
    {
      idempotencyKey: `stock-research:${plan.ticker}:${plan.focus}:${plan.createdAt}`,
      tags: [`ticker:${plan.ticker}`, "stock-research"],
      metadata: {
        ticker: plan.ticker,
        focus: plan.focus,
        status: "queued",
      },
    }
  );

  return NextResponse.json({
    mode: "trigger",
    plan,
    runId: handle.id,
    publicAccessToken: handle.publicAccessToken,
    approval: {
      tokenId: approvalToken.id,
      publicAccessToken: approvalToken.publicAccessToken,
    },
  });
}
