import { ArrowUpRight, Github, Workflow } from "lucide-react";
import { ResearchConsole } from "@/components/research-console";

const triggerUrl =
  process.env.NEXT_PUBLIC_TRIGGER_UTM_URL ??
  "https://trigger.dev/?utm_source=stock-research-agent&utm_medium=demo&utm_campaign=technical-content-engineer";

export default function Home() {
  return (
    <main className="min-h-screen">
      <section className="mx-auto grid min-h-screen w-full max-w-7xl grid-cols-1 gap-8 px-4 py-5 sm:px-6 lg:grid-cols-[0.9fr_1.35fr] lg:px-8">
        <div className="flex min-h-[38rem] flex-col justify-between border border-[var(--ink)] bg-[var(--panel)] p-5 shadow-[8px_8px_0_#171717]">
          <div>
            <div className="mb-8 flex items-center justify-between gap-4">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Workflow className="h-5 w-5" aria-hidden="true" />
                Trigger.dev research agent
              </div>
              <a
                className="inline-flex h-9 w-9 items-center justify-center border border-[var(--ink)] bg-white transition hover:translate-x-0.5 hover:translate-y-0.5"
                href={triggerUrl}
                aria-label="Open Trigger.dev"
              >
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </a>
            </div>

            <p className="mb-4 inline-flex border border-[var(--ink)] bg-[#f0d45f] px-2 py-1 text-xs font-bold uppercase">
              Durable AI workflow demo
            </p>
            <h1 className="max-w-xl text-4xl font-black leading-[1.02] tracking-normal sm:text-5xl">
              Stock research that survives long filings, human gates, and worker restarts.
            </h1>
            <p className="mt-5 max-w-lg text-base leading-7 text-[var(--muted)]">
              Enter a ticker, approve the research plan, then watch parallel
              Trigger.dev subtasks collect fundamentals, earnings, and SEC risk
              factor diffs before the note streams back token by token.
            </p>
          </div>

          <div className="mt-10 grid gap-3 text-sm">
            <div className="grid grid-cols-[7.5rem_1fr] gap-3 border-t border-[var(--line)] pt-3">
              <span className="font-bold">Primitives</span>
              <span className="text-[var(--muted)]">
                task, wait.forToken, batchTriggerAndWait, streams, metadata,
                retry, idempotency
              </span>
            </div>
            <div className="grid grid-cols-[7.5rem_1fr] gap-3 border-t border-[var(--line)] pt-3">
              <span className="font-bold">Data</span>
              <span className="text-[var(--muted)]">
                Financial Datasets SEC filing items, financial statements,
                earnings, insider trades, prices
              </span>
            </div>
            <div className="grid grid-cols-[7.5rem_1fr] gap-3 border-t border-[var(--line)] pt-3">
              <span className="font-bold">Mode</span>
              <span className="text-[var(--muted)]">
                Runs live with keys; without them, falls back to seeded local data for README and video capture.
                This is a developer demo for durable execution patterns, not financial advice.
              </span>
            </div>
            <a
              className="mt-4 inline-flex w-fit items-center gap-2 border border-[var(--ink)] bg-[var(--ink)] px-3 py-2 text-sm font-bold text-white transition hover:translate-x-0.5 hover:translate-y-0.5"
              href="https://github.com/triggerdotdev/trigger.dev"
            >
              <Github className="h-4 w-4" aria-hidden="true" />
              Trigger.dev OSS
            </a>
          </div>
        </div>

        <ResearchConsole />
      </section>
    </main>
  );
}
