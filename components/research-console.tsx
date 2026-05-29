"use client";

import { useMemo, useState } from "react";
import { Check, Loader2, Play, RotateCcw, ShieldAlert, SquareArrowOutUpRight } from "lucide-react";
import { useRealtimeRun, useRealtimeStream } from "@trigger.dev/react-hooks";
import clsx from "clsx";
import { progressStream, researchNoteStream } from "@/trigger/streams";
import type { ProgressEvent, ResearchNote, ResearchPlan } from "@/lib/types";

type StartResponse =
  | {
      mode: "demo";
      plan: ResearchPlan;
    }
  | {
      mode: "trigger";
      plan: ResearchPlan;
      runId: string;
      publicAccessToken: string;
      approval: {
        tokenId: string;
        publicAccessToken: string;
      };
    };

type ConsoleState =
  | { mode: "idle" }
  | { mode: "planning"; ticker: string; focus: string }
  | { mode: "approval"; response: StartResponse; ticker: string; focus: string }
  | { mode: "demo-running"; plan: ResearchPlan; output: string; progress: ProgressEvent[]; note?: ResearchNote }
  | { mode: "trigger-running"; response: Extract<StartResponse, { mode: "trigger" }> };

export function ResearchConsole() {
  const [ticker, setTicker] = useState("NVDA");
  const [focus, setFocus] = useState("margin compression and export-control risk");
  const [state, setState] = useState<ConsoleState>({ mode: "idle" });

  async function start() {
    setState({ mode: "planning", ticker, focus });
    const response = await fetch("/api/research/start", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ticker, focus }),
    });
    const json = (await response.json()) as StartResponse;
    setState({ mode: "approval", response: json, ticker, focus });
  }

  async function approve() {
    if (state.mode !== "approval") return;

    if (state.response.mode === "demo") {
      runDemo(state.response.plan);
      return;
    }

    const response = await fetch("/api/research/approve", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tokenId: state.response.approval.tokenId,
        publicAccessToken: state.response.approval.publicAccessToken,
        status: "approved",
      }),
    });
    if (!response.ok) throw new Error("Failed to approve research plan.");

    setState({ mode: "trigger-running", response: state.response });
  }

  function runDemo(plan: ResearchPlan) {
    const params = new URLSearchParams({ ticker: plan.ticker, focus: plan.focus });
    const eventSource = new EventSource(`/api/research/demo?${params.toString()}`);

    setState({ mode: "demo-running", plan, output: "", progress: [], note: undefined });

    eventSource.addEventListener("progress", (event) => {
      const progress = JSON.parse((event as MessageEvent).data) as ProgressEvent;
      setState((current) => {
        if (current.mode !== "demo-running") return current;
        return { ...current, progress: [...current.progress, progress] };
      });
    });

    eventSource.addEventListener("chunk", (event) => {
      const chunk = JSON.parse((event as MessageEvent).data) as string;
      setState((current) => {
        if (current.mode !== "demo-running") return current;
        return { ...current, output: current.output + chunk };
      });
    });

    eventSource.addEventListener("complete", (event) => {
      const note = JSON.parse((event as MessageEvent).data) as ResearchNote;
      setState((current) => {
        if (current.mode !== "demo-running") return current;
        return { ...current, note };
      });
      eventSource.close();
    });
  }

  const plan = state.mode === "approval" ? state.response.plan : undefined;
  const isBusy = state.mode === "planning";

  return (
    <div className="grid min-h-[38rem] grid-rows-[auto_1fr] border border-[var(--ink)] bg-[var(--panel)] shadow-[8px_8px_0_#171717]">
      <div className="border-b border-[var(--ink)] p-4">
        <div className="grid gap-3 md:grid-cols-[8rem_1fr_auto]">
          <label className="grid gap-1 text-xs font-bold uppercase">
            Ticker
            <input
              className="h-11 border border-[var(--ink)] bg-white px-3 text-base font-black uppercase outline-none focus:ring-2 focus:ring-[#2457c5]"
              value={ticker}
              onChange={(event) => setTicker(event.target.value.toUpperCase())}
              maxLength={8}
            />
          </label>
          <label className="grid gap-1 text-xs font-bold uppercase">
            Research focus
            <input
              className="h-11 border border-[var(--ink)] bg-white px-3 text-base outline-none focus:ring-2 focus:ring-[#2457c5]"
              value={focus}
              onChange={(event) => setFocus(event.target.value)}
            />
          </label>
          <button
            className="mt-5 inline-flex h-11 items-center justify-center gap-2 border border-[var(--ink)] bg-[var(--ink)] px-4 font-bold text-white transition hover:translate-x-0.5 hover:translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-60"
            onClick={start}
            disabled={isBusy}
          >
            {isBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
            Run
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[20rem_1fr]">
        <aside className="border-b border-[var(--ink)] p-4 lg:border-b-0 lg:border-r">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-black uppercase">Plan gate</h2>
            <span
              className={clsx(
                "border border-[var(--ink)] px-2 py-1 text-xs font-bold",
                state.mode === "approval" ? "bg-[#f0d45f]" : "bg-white"
              )}
            >
              {state.mode === "approval" ? "Needs approval" : "Idle"}
            </span>
          </div>

          {plan ? (
            <div className="space-y-3">
              {plan.dimensions.map((dimension) => (
                <div key={dimension.id} className="border border-[var(--line)] bg-white p-3">
                  <div className="text-sm font-bold">{dimension.label}</div>
                  <div className="mt-1 text-xs text-[var(--muted)]">{dimension.endpoint}</div>
                  <p className="mt-2 text-sm leading-5">{dimension.why}</p>
                </div>
              ))}
              <button
                className="inline-flex w-full items-center justify-center gap-2 border border-[var(--ink)] bg-[#116149] px-3 py-3 font-bold text-white transition hover:translate-x-0.5 hover:translate-y-0.5"
                onClick={approve}
              >
                <Check className="h-4 w-4" />
                Approve plan
              </button>
            </div>
          ) : (
            <div className="flex h-full min-h-80 flex-col justify-between">
              <p className="text-sm leading-6 text-[var(--muted)]">
                The first pause is deliberate. The worker creates a research
                plan, waits on a token, then resumes only after approval.
              </p>
              <div className="border border-[var(--ink)] bg-white p-3 text-sm">
                <div className="mb-2 flex items-center gap-2 font-bold">
                  <ShieldAlert className="h-4 w-4" />
                  Not financial advice
                </div>
                <p className="leading-5 text-[var(--muted)]">
                  This is a developer demo for durable execution patterns.
                </p>
              </div>
            </div>
          )}
        </aside>

        <section className="min-h-[34rem] p-4">
          {state.mode === "trigger-running" ? (
            <TriggerRunViewer response={state.response} />
          ) : state.mode === "demo-running" ? (
            <DemoRunViewer state={state} />
          ) : (
            <EmptyRunState />
          )}
        </section>
      </div>
    </div>
  );
}

function TriggerRunViewer({ response }: { response: Extract<StartResponse, { mode: "trigger" }> }) {
  const { run } = useRealtimeRun(response.runId, {
    accessToken: response.publicAccessToken,
  });
  const { parts } = useRealtimeStream(researchNoteStream, response.runId, {
    accessToken: response.publicAccessToken,
    timeoutInSeconds: 600,
  });
  const { parts: progressParts } = useRealtimeStream(progressStream, response.runId, {
    accessToken: response.publicAccessToken,
    timeoutInSeconds: 600,
  });
  const output = useMemo(() => parts?.join("") ?? "", [parts]);
  const progress = Number(run?.metadata?.progress ?? 0);
  const events = useMemo<ProgressEvent[]>(() => {
    if (progressParts?.length) return progressParts;
    return [
      {
        step: String(run?.metadata?.status ?? "queued"),
        detail: `Ticker ${response.plan.ticker}; ${response.plan.dimensions.length} planned dimensions.`,
        percent: Math.round(progress * 100),
      },
    ];
  }, [progress, progressParts, response.plan.dimensions.length, response.plan.ticker, run?.metadata?.status]);

  return (
    <RunShell
      title={`Live Trigger run ${response.runId}`}
      progress={Math.round(progress * 100)}
      events={events}
      output={output}
      noteUrl={run?.output?.note?.id ? `/research/${run.output.note.id}` : undefined}
    />
  );
}

function DemoRunViewer({ state }: { state: Extract<ConsoleState, { mode: "demo-running" }> }) {
  const latest = state.progress.at(-1);
  return (
    <RunShell
      title={`Seeded local run for ${state.plan.ticker}`}
      progress={latest?.percent ?? 0}
      events={state.progress}
      output={state.output}
      noteUrl={state.note ? `/research/${state.note.id}` : undefined}
      demo
    />
  );
}

function RunShell({
  title,
  progress,
  events,
  output,
  noteUrl,
  demo,
}: {
  title: string;
  progress: number;
  events: ProgressEvent[];
  output: string;
  noteUrl?: string;
  demo?: boolean;
}) {
  return (
    <div className="grid h-full grid-rows-[auto_auto_1fr] gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-black">{title}</h2>
          <p className="mt-1 text-sm text-[var(--muted)]">
            {demo ? "Demo mode mirrors the live workflow without external keys." : "Realtime status and stream from Trigger.dev."}
          </p>
        </div>
        {noteUrl ? (
          <a
            className="inline-flex items-center gap-2 border border-[var(--ink)] bg-white px-3 py-2 text-sm font-bold"
            href={noteUrl}
          >
            <SquareArrowOutUpRight className="h-4 w-4" />
            Share note
          </a>
        ) : null}
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between text-xs font-bold uppercase">
          <span>Progress</span>
          <span>{progress}%</span>
        </div>
        <div className="h-3 border border-[var(--ink)] bg-white">
          <div className="h-full bg-[#2457c5]" style={{ width: `${Math.min(progress, 100)}%` }} />
        </div>
      </div>

      <div className="grid min-h-0 gap-4 lg:grid-cols-[16rem_1fr]">
        <div className="terminal-scroll overflow-auto border border-[var(--line)] bg-white p-3">
          <div className="space-y-3">
            {events.map((event, index) => (
              <div key={`${event.step}-${index}`} className="border-l-4 border-[#2457c5] pl-3">
                <div className="text-sm font-bold">{event.step}</div>
                <div className="mt-1 text-xs leading-5 text-[var(--muted)]">{event.detail}</div>
              </div>
            ))}
          </div>
        </div>
        <pre className="terminal-scroll min-h-[24rem] overflow-auto whitespace-pre-wrap border border-[var(--ink)] bg-[#171717] p-4 text-sm leading-6 text-[#fffdf8]">
          {output || "Waiting for streamed synthesis..."}
        </pre>
      </div>
    </div>
  );
}

function EmptyRunState() {
  return (
    <div className="flex h-full min-h-[30rem] items-center justify-center border border-dashed border-[var(--line)] bg-white p-6 text-center">
      <div>
        <RotateCcw className="mx-auto mb-4 h-8 w-8 text-[var(--muted)]" />
        <h2 className="text-lg font-black">Ready for a durable run</h2>
        <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-[var(--muted)]">
          Start with NVDA for the seeded demo, or add Trigger.dev, Anthropic,
          and Financial Datasets keys to run the live version.
        </p>
      </div>
    </div>
  );
}
