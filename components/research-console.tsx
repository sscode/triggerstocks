"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  Check,
  CheckCircle2,
  CircleDashed,
  Clock3,
  Code2,
  FileText,
  GitBranch,
  Loader2,
  Play,
  RotateCcw,
  SquareArrowOutUpRight,
  Workflow,
  XCircle,
} from "lucide-react";
import { useRealtimeRun, useRealtimeStream } from "@trigger.dev/react-hooks";
import clsx from "clsx";
import { progressStream, researchNoteStream } from "@/trigger/streams";
import {
  cleanMarkdownText,
  fullMarkdownForNote,
  markdownBlocks,
  normalizeResearchNoteForDisplay,
} from "@/lib/research-note-format";
import type { ProgressEvent, ResearchDimensionId, ResearchNote, ResearchPlan } from "@/lib/types";

const STORAGE_KEY = "triggerstocks.console.v1";
const INITIAL_CONSOLE = {
  ticker: "",
  focus: "quality of earnings and filing changes",
  state: { mode: "idle" },
} satisfies PersistedConsole;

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

type PersistedConsole = {
  ticker: string;
  focus: string;
  state: ConsoleState;
};

type TraceStatus = "done" | "active" | "pending" | "error";

type TraceItem = {
  label: string;
  primitive: string;
  detail: string;
  status: TraceStatus;
};

function loadPersistedConsole(): PersistedConsole {
  if (typeof window === "undefined") return INITIAL_CONSOLE;

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? ({ ...INITIAL_CONSOLE, ...JSON.parse(raw) } as PersistedConsole) : INITIAL_CONSOLE;
  } catch {
    window.localStorage.removeItem(STORAGE_KEY);
    return INITIAL_CONSOLE;
  }
}

export function ResearchConsole() {
  const [consoleData, setConsoleData] = useState<PersistedConsole>(INITIAL_CONSOLE);
  const [restored, setRestored] = useState(false);
  const { ticker, focus, state } = consoleData;
  const cleanedTicker = ticker.trim().toUpperCase();

  useEffect(() => {
    const id = window.setTimeout(() => {
      setConsoleData(loadPersistedConsole());
      setRestored(true);
    }, 0);

    return () => window.clearTimeout(id);
  }, []);

  useEffect(() => {
    if (!restored) return;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(consoleData));
  }, [consoleData, restored]);

  function setTicker(value: string) {
    setConsoleData((current) => ({ ...current, ticker: value }));
  }

  function setFocus(value: string) {
    setConsoleData((current) => ({ ...current, focus: value }));
  }

  function setConsoleState(next: ConsoleState | ((current: ConsoleState) => ConsoleState)) {
    setConsoleData((current) => ({
      ...current,
      state: typeof next === "function" ? next(current.state) : next,
    }));
  }

  async function start() {
    if (!cleanedTicker) return;

    setConsoleState({ mode: "planning", ticker: cleanedTicker, focus });
    const response = await fetch("/api/research/start", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ticker: cleanedTicker, focus }),
    });
    const json = (await response.json()) as StartResponse;
    setConsoleState({ mode: "approval", response: json, ticker: cleanedTicker, focus });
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

    setConsoleState({ mode: "trigger-running", response: state.response });
  }

  function reset() {
    setConsoleData({
      ticker: "",
      focus: "quality of earnings and filing changes",
      state: { mode: "idle" },
    });
    window.localStorage.removeItem(STORAGE_KEY);
  }

  function runDemo(plan: ResearchPlan) {
    const params = new URLSearchParams({ ticker: plan.ticker, focus: plan.focus });
    const eventSource = new EventSource(`/api/research/demo?${params.toString()}`);

    setConsoleState({ mode: "demo-running", plan, output: "", progress: [], note: undefined });

    eventSource.addEventListener("progress", (event) => {
      const progress = JSON.parse((event as MessageEvent).data) as ProgressEvent;
      setConsoleState((current) => {
        if (current.mode !== "demo-running") return current;
        return { ...current, progress: [...current.progress, progress] };
      });
    });

    eventSource.addEventListener("chunk", (event) => {
      const chunk = JSON.parse((event as MessageEvent).data) as string;
      setConsoleState((current) => {
        if (current.mode !== "demo-running") return current;
        return { ...current, output: current.output + chunk };
      });
    });

    eventSource.addEventListener("complete", (event) => {
      const note = JSON.parse((event as MessageEvent).data) as ResearchNote;
      setConsoleState((current) => {
        if (current.mode !== "demo-running") return current;
        return { ...current, note };
      });
      eventSource.close();
    });
  }

  const isBusy = state.mode === "planning";

  return (
    <div className="grid min-h-[42rem] grid-rows-[auto_1fr] border border-[var(--ink)] bg-[var(--panel)] shadow-[8px_8px_0_#171717]">
      <div className="border-b border-[var(--ink)] p-4">
        <div className="grid gap-3 md:grid-cols-[8rem_1fr_auto_auto]">
          <label className="grid gap-1 text-xs font-bold uppercase">
            Ticker
            <input
              className="h-11 border border-[var(--ink)] bg-white px-3 text-base font-black uppercase outline-none focus:ring-2 focus:ring-[#2457c5]"
              value={ticker}
              onChange={(event) => setTicker(event.target.value.toUpperCase())}
              maxLength={8}
              placeholder="Ticker"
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
            disabled={isBusy || !cleanedTicker}
          >
            {isBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
            Run
          </button>
          <button
            className="mt-5 inline-flex h-11 items-center justify-center gap-2 border border-[var(--ink)] bg-white px-3 text-sm font-bold transition hover:translate-x-0.5 hover:translate-y-0.5"
            onClick={reset}
            type="button"
          >
            <RotateCcw className="h-4 w-4" />
            Reset
          </button>
        </div>
      </div>

      <div className="grid min-h-0 grid-cols-1 lg:grid-cols-[20rem_1fr] lg:items-start">
        <aside className="grid border-b border-[var(--ink)] lg:h-[38rem] lg:grid-rows-[auto_1fr] lg:border-b-0 lg:border-r">
          <div className="border-b border-[var(--line)] p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-black uppercase">Plan gate</h2>
              <span
                className={clsx(
                  "border border-[var(--ink)] px-2 py-1 text-xs font-bold",
                  state.mode === "approval" ? "bg-[#f0d45f]" : "bg-white"
                )}
              >
                {state.mode === "approval" ? "Needs approval" : statusLabel(state.mode)}
              </span>
            </div>
          </div>

          {state.mode === "approval" ? (
            <ApprovalPlanGate plan={state.response.plan} onApprove={approve} />
          ) : state.mode === "trigger-running" ? (
            <TriggerPlanTracker response={state.response} />
          ) : state.mode === "demo-running" ? (
            <DemoPlanTracker state={state} />
          ) : (
            <div className="space-y-4 p-4">
              <p className="text-sm leading-6 text-[var(--muted)]">
                The first pause is deliberate. The worker creates a research plan, waits on a token, then resumes
                only after approval.
              </p>
              <div className="border border-[var(--line)] bg-white p-3">
                <div className="mb-2 flex items-center gap-2 text-sm font-bold">
                  <Workflow className="h-4 w-4" />
                  Durable primitives
                </div>
                <ul className="space-y-2 text-sm leading-5 text-[var(--muted)]">
                  <li>task() parent and dimension subtasks</li>
                  <li>wait.forToken() human approval</li>
                  <li>batchTriggerAndWait() fan-out</li>
                  <li>streams and metadata for live UI state</li>
                </ul>
              </div>
            </div>
          )}
        </aside>

        <section className="min-h-[38rem] p-4">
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

function ApprovalPlanGate({ plan, onApprove }: { plan: ResearchPlan; onApprove: () => void }) {
  return (
    <div className="grid min-h-0 grid-rows-[1fr_auto]">
      <div className="terminal-scroll min-h-0 space-y-3 overflow-auto p-4">
        {plan.dimensions.map((dimension) => (
          <div key={dimension.id} className="border border-[var(--line)] bg-white p-3">
            <div className="text-sm font-bold">{dimension.label}</div>
            <div className="mt-1 break-words text-xs text-[var(--muted)]">{dimension.endpoint}</div>
            <p className="mt-2 text-sm leading-5">{dimension.why}</p>
          </div>
        ))}
      </div>
      <div className="border-t border-[var(--line)] bg-[var(--panel)] p-4">
        <button
          className="inline-flex w-full items-center justify-center gap-2 border border-[var(--ink)] bg-[#116149] px-3 py-3 font-bold text-white transition hover:translate-x-0.5 hover:translate-y-0.5"
          onClick={onApprove}
        >
          <Check className="h-4 w-4" />
          Approve plan
        </button>
      </div>
    </div>
  );
}

function TriggerPlanTracker({ response }: { response: Extract<StartResponse, { mode: "trigger" }> }) {
  const { run } = useRealtimeRun(response.runId, {
    accessToken: response.publicAccessToken,
  });
  const metadata = (run?.metadata ?? {}) as Record<string, unknown>;
  const progress = Math.round(Number(metadata.progress ?? 0) * 100);
  const completedDimensions = normalizeMetadataList(metadata.completedDimensions);
  const status = String(metadata.status ?? "queued");
  const trace = buildTrace({
    plan: response.plan,
    mode: "trigger",
    status,
    progress,
    completedDimensions,
  });

  return <PlanTracker plan={response.plan} trace={trace} progress={progress} />;
}

function DemoPlanTracker({ state }: { state: Extract<ConsoleState, { mode: "demo-running" }> }) {
  const latest = state.progress.at(-1);
  const progress = latest?.percent ?? 0;
  const completedDimensions = state.progress
    .map((event) => state.plan.dimensions.find((dimension) => dimension.label === event.step)?.id)
    .filter((id): id is ResearchDimensionId => Boolean(id));

  const trace = buildTrace({
    plan: state.plan,
    mode: "demo",
    status: state.note ? "complete" : "running",
    progress,
    completedDimensions,
  });

  return <PlanTracker plan={state.plan} trace={trace} progress={progress} />;
}

function PlanTracker({
  plan,
  trace,
  progress,
}: {
  plan: ResearchPlan;
  trace: TraceItem[];
  progress: number;
}) {
  return (
    <div className="grid min-h-0 grid-rows-[auto_1fr]">
      <div className="border-b border-[var(--line)] bg-white p-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="text-sm font-black">{plan.ticker}</div>
            <div className="mt-1 text-xs leading-4 text-[var(--muted)]">{plan.focus}</div>
          </div>
          <div className="text-xs font-bold">{clampPercent(progress)}%</div>
        </div>
        <div className="mt-3 h-2 border border-[var(--ink)] bg-[var(--panel)]">
          <div className="h-full bg-[#2457c5]" style={{ width: `${clampPercent(progress)}%` }} />
        </div>
      </div>

      <div className="terminal-scroll min-h-0 overflow-auto p-3">
        <div className="mb-3 flex items-center gap-2 text-xs font-black uppercase">
          <GitBranch className="h-4 w-4" />
          Live execution
        </div>
        <div className="space-y-2">
          {trace.map((item) => (
            <div
              key={`${item.primitive}-${item.label}`}
              className="grid grid-cols-[1.25rem_1fr] gap-2 border border-[var(--line)] bg-white p-2"
            >
              <StatusIcon status={item.status} />
              <div className="min-w-0">
                <div className="text-sm font-black leading-5">{item.label}</div>
                <div className="mt-1 inline-flex max-w-full border border-[var(--line)] bg-[var(--panel)] px-1.5 py-0.5 text-[0.68rem] font-bold leading-4">
                  <span className="truncate">{item.primitive}</span>
                </div>
                <p className="mt-1 text-xs leading-5 text-[var(--muted)]">{item.detail}</p>
              </div>
            </div>
          ))}
        </div>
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
  const output = useMemo(() => parts?.join("") ?? "", [parts]);
  const metadata = (run?.metadata ?? {}) as Record<string, unknown>;
  const progress = Number(metadata.progress ?? 0);
  const outputNote = (run?.output as { note?: ResearchNote } | undefined)?.note;

  return (
    <RunShell
      title={`Live Trigger run ${response.runId}`}
      subtitle="Realtime status, task fan-out, stream output, and saved note data from Trigger.dev."
      progress={Math.round(progress * 100)}
      output={output}
      note={outputNote}
      noteUrl={outputNote ? `/research/${outputNote.id}` : undefined}
      plan={response.plan}
    />
  );
}

function DemoRunViewer({ state }: { state: Extract<ConsoleState, { mode: "demo-running" }> }) {
  const latest = state.progress.at(-1);

  return (
    <RunShell
      title={`Seeded local run for ${state.plan.ticker}`}
      subtitle="Local stream that mirrors the live workflow when external keys are absent."
      progress={latest?.percent ?? 0}
      output={state.output}
      note={state.note}
      noteUrl={state.note ? `/research/${state.note.id}` : undefined}
      plan={state.plan}
    />
  );
}

function RunShell({
  title,
  subtitle,
  progress,
  output,
  note,
  noteUrl,
  plan,
}: {
  title: string;
  subtitle: string;
  progress: number;
  output: string;
  note?: ResearchNote;
  noteUrl?: string;
  plan: ResearchPlan;
}) {
  const [tab, setTab] = useState<"report" | "stream">("stream");
  const activeTab = note ? tab : "stream";

  return (
    <div className="grid h-full grid-rows-[auto_auto_auto_1fr] gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="break-all font-black">{title}</h2>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-[var(--muted)]">{subtitle}</p>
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
          <span>{Math.max(0, Math.min(progress, 100))}%</span>
        </div>
        <div className="h-3 border border-[var(--ink)] bg-white">
          <div className="h-full bg-[#2457c5]" style={{ width: `${Math.max(0, Math.min(progress, 100))}%` }} />
        </div>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-[var(--line)] pb-2">
        {note ? (
          <TabButton active={activeTab === "report"} icon={<FileText className="h-4 w-4" />} onClick={() => setTab("report")}>
            Report
          </TabButton>
        ) : null}
        <TabButton active={tab === "stream"} icon={<Code2 className="h-4 w-4" />} onClick={() => setTab("stream")}>
          Stream
        </TabButton>
      </div>

      <div className="min-h-0">
        {activeTab === "report" ? <ReportPanel note={note} output={output} plan={plan} /> : null}
        {activeTab === "stream" ? <StreamPanel output={output} /> : null}
      </div>
    </div>
  );
}

function TabButton({
  active,
  icon,
  children,
  onClick,
}: {
  active: boolean;
  icon: ReactNode;
  children: ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      className={clsx(
        "inline-flex h-9 items-center gap-2 border border-[var(--ink)] px-3 text-sm font-bold",
        active ? "bg-[var(--ink)] text-white" : "bg-white"
      )}
      onClick={onClick}
      type="button"
    >
      {icon}
      {children}
    </button>
  );
}

function ReportPanel({ note, output, plan }: { note?: ResearchNote; output: string; plan: ResearchPlan }) {
  if (!note) {
    return (
      <div className="grid min-h-[26rem] gap-4 lg:grid-cols-[1fr_15rem]">
        <div className="terminal-scroll overflow-auto border border-[var(--ink)] bg-white p-5">
          <h3 className="text-xl font-black">{plan.ticker} research note</h3>
          <div className="mt-4 whitespace-pre-wrap text-base leading-7 text-[var(--muted)]">
            {output || "Waiting for synthesis to stream back from the worker..."}
          </div>
        </div>
        <div className="border border-[var(--line)] bg-white p-4">
          <h3 className="mb-3 text-sm font-black uppercase">Planned coverage</h3>
          <ul className="space-y-3 text-sm leading-5 text-[var(--muted)]">
            {plan.dimensions.map((dimension) => (
              <li key={dimension.id}>{dimension.label}</li>
            ))}
          </ul>
        </div>
      </div>
    );
  }

  const fullMarkdown = fullMarkdownForNote(note, output);
  if (fullMarkdown) {
    return <MarkdownReport markdown={fullMarkdown} fallbackTitle={`${note.ticker}: ${note.focus}`} />;
  }

  const displayNote = normalizeResearchNoteForDisplay(note);

  return (
    <article className="terminal-scroll max-h-[30rem] overflow-auto border border-[var(--ink)] bg-white p-5">
      <p className="text-xs font-bold uppercase text-[var(--muted)]">Research note</p>
      <h3 className="mt-2 text-3xl font-black leading-tight">
        {displayNote.ticker}: {displayNote.focus}
      </h3>
      <p className="mt-5 whitespace-pre-line border-l-4 border-[#2457c5] bg-[var(--panel)] p-4 text-base leading-7">
        {displayNote.verdict}
      </p>

      <div className="mt-6 grid gap-5 md:grid-cols-2">
        <ReportList title="Bull case" items={displayNote.bullCase} />
        <ReportList title="Bear case" items={displayNote.bearCase} />
      </div>

      <section className="mt-5 border border-[var(--line)] bg-[var(--panel)] p-4">
        <h4 className="mb-2 text-lg font-black">Item 1A risk-factor diff</h4>
        <p className="whitespace-pre-line leading-7 text-[var(--muted)]">{displayNote.riskFactorDiff}</p>
      </section>

      <ReportList className="mt-5" title="What would change my mind" items={displayNote.whatWouldChangeMyMind} />
    </article>
  );
}

function MarkdownReport({ markdown, fallbackTitle }: { markdown: string; fallbackTitle: string }) {
  const blocks = markdownBlocks(markdown);

  return (
    <article className="terminal-scroll max-h-[30rem] overflow-auto border border-[var(--ink)] bg-white p-5">
      <p className="text-xs font-bold uppercase text-[var(--muted)]">Research note</p>
      {blocks.length ? (
        <div className="mt-2 space-y-4">
          {blocks.map((block, index) => {
            if (block.type === "heading") {
              const isTitle = index === 0 || block.level === 1;
              const Tag = isTitle ? "h3" : "h4";
              return (
                <Tag
                  key={`${block.type}-${index}`}
                  className={isTitle ? "text-3xl font-black leading-tight" : "pt-2 text-xl font-black leading-tight"}
                >
                  {block.text}
                </Tag>
              );
            }

            if (block.type === "list") {
              return (
                <ul key={`${block.type}-${index}`} className="space-y-3">
                  {block.items.map((item) => (
                    <li className="leading-7 text-[var(--muted)]" key={item}>
                      <FormattedListText text={item} />
                    </li>
                  ))}
                </ul>
              );
            }

            return (
              <p key={`${block.type}-${index}`} className="whitespace-pre-line leading-7 text-[var(--muted)]">
                {block.text}
              </p>
            );
          })}
        </div>
      ) : (
        <h3 className="mt-2 text-3xl font-black leading-tight">{fallbackTitle}</h3>
      )}
    </article>
  );
}

function ReportList({ title, items, className }: { title: string; items: string[]; className?: string }) {
  return (
    <section className={className ?? "border border-[var(--line)] bg-[var(--panel)] p-4"}>
      <h4 className="mb-3 text-lg font-black">{title}</h4>
      <ul className="space-y-3">
        {items.map((item) => (
          <li className="leading-7 text-[var(--muted)]" key={item}>
            <FormattedListText text={item} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function FormattedListText({ text }: { text: string }) {
  const cleaned = cleanMarkdownText(text);
  const match = cleaned.match(/^([^:]{3,64}):\s+(.+)$/);
  if (!match) return cleaned;

  return (
    <>
      <strong className="font-black text-[var(--ink)]">{match[1]}:</strong> {match[2]}
    </>
  );
}

function StreamPanel({ output }: { output: string }) {
  return (
    <pre className="terminal-scroll min-h-[26rem] overflow-auto whitespace-pre-wrap border border-[var(--ink)] bg-[#171717] p-4 text-sm leading-6 text-[#fffdf8]">
      {output || "Waiting for streamed synthesis..."}
    </pre>
  );
}

function EmptyRunState() {
  return (
    <div className="flex h-full min-h-[34rem] items-center justify-center border border-dashed border-[var(--line)] bg-white p-6 text-center">
      <div>
        <RotateCcw className="mx-auto mb-4 h-8 w-8 text-[var(--muted)]" />
        <h2 className="text-lg font-black">Ready for a durable run</h2>
        <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-[var(--muted)]">
          Enter any public ticker, choose a research focus, and start a human-gated Trigger.dev workflow.
        </p>
      </div>
    </div>
  );
}

function StatusIcon({ status }: { status: TraceStatus }) {
  if (status === "done") return <CheckCircle2 className="mt-0.5 h-4 w-4 text-[#116149]" />;
  if (status === "active") return <Clock3 className="mt-0.5 h-4 w-4 text-[#2457c5]" />;
  if (status === "error") return <XCircle className="mt-0.5 h-4 w-4 text-[#a33b2f]" />;
  return <CircleDashed className="mt-0.5 h-4 w-4 text-[var(--muted)]" />;
}

function buildTrace({
  plan,
  mode,
  status,
  progress,
  completedDimensions,
}: {
  plan: ResearchPlan;
  mode: "trigger" | "demo";
  status: string;
  progress: number;
  completedDimensions: ResearchDimensionId[];
}): TraceItem[] {
  const isComplete = status === "complete" || progress >= 100;
  const isFanOut = ["fan-out", "synthesizing", "complete"].includes(status) || completedDimensions.length > 0;
  const isSynthesizing = ["synthesizing", "complete"].includes(status) || progress >= 74;

  return [
    {
      label: "Create research plan",
      primitive: "Next route + task.trigger()",
      detail: `${plan.ticker} plan created with ${plan.dimensions.length} dimensions focused on ${plan.focus}.`,
      status: "done",
    },
    {
      label: "Human approval gate",
      primitive: mode === "trigger" ? "wait.createToken() + wait.forToken()" : "seeded approval",
      detail: mode === "trigger" ? "The parent task pauses until the UI completes the wait token." : "Local mode simulates the same approval boundary.",
      status: progress >= 20 || isFanOut ? "done" : "active",
    },
    {
      label: "Parallel research fan-out",
      primitive: "batchTriggerAndWait()",
      detail: "The parent task starts one child task per research dimension and waits for materialized outputs.",
      status: isFanOut ? (isSynthesizing ? "done" : "active") : "pending",
    },
    ...plan.dimensions.map((dimension): TraceItem => {
      const done = completedDimensions.includes(dimension.id) || isSynthesizing || isComplete;
      return {
        label: dimension.label,
        primitive: "stock-research.dimension",
        detail: `${dimension.endpoint} -> ${dimension.why}`,
        status: done ? "done" : isFanOut ? "active" : "pending",
      };
    }),
    {
      label: "Stream synthesis",
      primitive: "streams.define() + metadata.set()",
      detail: "The worker emits progress events and streams the final note back to the UI.",
      status: isComplete ? "done" : isSynthesizing ? "active" : "pending",
    },
    {
      label: "Persist shareable note",
      primitive: "saveNote()",
      detail: "The completed note is saved locally or in Postgres, depending on configured storage.",
      status: isComplete ? "done" : "pending",
    },
  ];
}

function normalizeMetadataList(value: unknown): ResearchDimensionId[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is ResearchDimensionId => typeof item === "string");
}

function clampPercent(value: number | undefined) {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(Math.round(value), 100));
}

function statusLabel(mode: ConsoleState["mode"]) {
  if (mode === "idle") return "Idle";
  if (mode === "planning") return "Planning";
  if (mode === "demo-running" || mode === "trigger-running") return "Running";
  return "Idle";
}
