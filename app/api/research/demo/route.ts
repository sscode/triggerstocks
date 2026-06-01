import { NextRequest } from "next/server";
import { createResearchPlan } from "@/lib/dimensions";
import { seededFindings, synthesizeSeededNote } from "@/lib/demo-data";
import { saveNote } from "@/lib/note-store";
import { getClientKey, rateLimit } from "@/lib/rate-limit";
import { chunkText, renderResearchNote, sleep } from "@/lib/synthesis";
import type { DimensionFinding } from "@/lib/types";

export async function GET(request: NextRequest) {
  const limited = await rateLimit({
    key: getClientKey(request, "research:demo"),
    limit: 30,
    windowMs: 60 * 60 * 1000,
  });
  if (limited) return limited;

  const ticker = request.nextUrl.searchParams.get("ticker") ?? "TICKER";
  const focus = request.nextUrl.searchParams.get("focus") ?? "quality of earnings";
  const plan = createResearchPlan(ticker, focus);

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      };

      send("progress", {
        step: "Plan approved",
        detail: "Demo approval accepted. In live mode this completes wait.forToken().",
        percent: 18,
      });
      await sleep(450);

      const plannedFindings = plan.dimensions
        .map((dimension) => seededFindings.find((finding) => finding.dimension === dimension.id))
        .filter((finding): finding is DimensionFinding => Boolean(finding));

      for (const [index, finding] of plannedFindings.entries()) {
        send("progress", {
          step: finding.label,
          detail: `Subtask ${index + 1}/${plannedFindings.length}: ${finding.summary}`,
          percent: 25 + Math.round(((index + 1) / plannedFindings.length) * 45),
        });
        await sleep(500);
      }

      send("progress", {
        step: "Worker restart checkpoint",
        detail: "Subtask outputs are already materialized; synthesis can resume without refetching.",
        percent: 72,
      });
      await sleep(650);

      const note = await saveNote(synthesizeSeededNote(plan));
      for (const chunk of chunkText(renderResearchNote(note), 42)) {
        send("chunk", chunk);
        await sleep(40);
      }

      send("complete", note);
      controller.close();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
