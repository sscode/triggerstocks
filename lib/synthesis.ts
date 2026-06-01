import { anthropic } from "@ai-sdk/anthropic";
import { streamText } from "ai";
import type { DimensionFinding, ResearchNote, ResearchPlan } from "@/lib/types";
import { synthesizeSeededNote } from "@/lib/demo-data";
import { parseGeneratedResearchNote } from "@/lib/research-note-format";

export function createNoteFromFindings(plan: ResearchPlan, findings: DimensionFinding[]): ResearchNote {
  const riskFinding = findings.find((finding) => finding.dimension === "risk-factors");

  return {
    id: `${plan.ticker.toLowerCase()}-${Date.now()}`,
    ticker: plan.ticker,
    focus: plan.focus,
    verdict: `Research focus: ${plan.focus}. The strongest signal is ${riskFinding?.summary ?? findings[0]?.summary ?? "still forming"}`,
    bullCase: findings.slice(0, 3).map((finding) => finding.summary),
    bearCase: findings
      .flatMap((finding) => finding.evidence)
      .slice(0, 3)
      .map((evidence) => evidence.slice(0, 220)),
    whatWouldChangeMyMind: [
      "A new filing that contradicts the Item 1A trend.",
      "A guidance reset that changes the earnings surprise pattern.",
      "A material price move without a matching fundamental revision.",
    ],
    riskFactorDiff:
      riskFinding?.evidence.join(" ").slice(0, 900) ??
      "Risk-factor diff unavailable until the Item 1A task succeeds.",
    sources: Array.from(new Set(findings.flatMap((finding) => finding.sources))),
    costCents: findings.reduce((sum, finding) => sum + finding.costCents, 0),
    createdAt: new Date().toISOString(),
  };
}

export async function streamSynthesisText(
  plan: ResearchPlan,
  findings: DimensionFinding[],
  write: (chunk: string) => Promise<void> | void
) {
  if (!process.env.ANTHROPIC_API_KEY) {
    const note = findings.length ? createNoteFromFindings(plan, findings) : synthesizeSeededNote(plan);
    for (const chunk of chunkText(renderResearchNote(note), 34)) {
      await write(chunk);
      await sleep(35);
    }
    return note;
  }

  const prompt = [
    `Ticker: ${plan.ticker}`,
    `Research focus: ${plan.focus}`,
    "Write a concise institutional-quality research note with sections: verdict, bull case, bear case, what would change my mind, sources.",
    "Call out the year-over-year Item 1A risk-factor diff as the distinctive finding.",
    "Findings:",
    JSON.stringify(findings, null, 2),
  ].join("\n\n");

  const result = streamText({
    model: anthropic("claude-sonnet-4-20250514"),
    prompt,
  });

  let fullText = "";
  for await (const chunk of result.textStream) {
    fullText += chunk;
    await write(chunk);
  }

  return parseGeneratedResearchNote(fullText, createNoteFromFindings(plan, findings));
}

export function renderResearchNote(note: ResearchNote) {
  return `# ${note.ticker} research note

Verdict: ${note.verdict}

## Bull case
${note.bullCase.map((item) => `- ${item}`).join("\n")}

## Bear case
${note.bearCase.map((item) => `- ${item}`).join("\n")}

## What would change my mind
${note.whatWouldChangeMyMind.map((item) => `- ${item}`).join("\n")}

## Item 1A risk-factor diff
${note.riskFactorDiff}

Sources: ${note.sources.join(", ")}

Estimated external-data cost: $${(note.costCents / 100).toFixed(2)}
`;
}

export function chunkText(text: string, size: number) {
  const chunks: string[] = [];
  for (let index = 0; index < text.length; index += size) {
    chunks.push(text.slice(index, index + size));
  }
  return chunks;
}

export function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
