import { ArrowLeft, Share2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { createResearchPlan } from "@/lib/dimensions";
import { synthesizeSeededNote } from "@/lib/demo-data";
import { getNote } from "@/lib/note-store";
import {
  cleanMarkdownText,
  fullMarkdownForNote,
  markdownBlocks,
  normalizeResearchNoteForDisplay,
} from "@/lib/research-note-format";

type PageProps = {
  params: Promise<{ id: string }>;
};

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  const note = await getNote(id);
  const title = note ? `${note.ticker}: ${note.focus}` : "Research note";

  return {
    title,
    description: note?.verdict ?? "A durable Trigger.dev stock research note.",
    openGraph: {
      title,
      description: note?.verdict ?? "A durable Trigger.dev stock research note.",
      type: "article",
    },
  };
}

export default async function ResearchNotePage({ params }: PageProps) {
  const { id } = await params;
  const ticker = id.split("-")[1]?.toUpperCase() || "TICKER";
  const rawNote = (await getNote(id)) ?? synthesizeSeededNote(createResearchPlan(ticker, "quality of earnings"));
  const note = normalizeResearchNoteForDisplay(rawNote);
  const fullMarkdown = fullMarkdownForNote(rawNote);

  return (
    <main className="min-h-screen px-4 py-6 sm:px-6 lg:px-8">
      <article className="mx-auto max-w-4xl border border-[var(--ink)] bg-[var(--panel)] p-5 shadow-[8px_8px_0_#171717]">
        <div className="mb-8 flex flex-wrap items-center justify-between gap-3">
          <Link className="inline-flex items-center gap-2 text-sm font-bold" href="/">
            <ArrowLeft className="h-4 w-4" />
            Back to agent
          </Link>
          <button className="inline-flex items-center gap-2 border border-[var(--ink)] bg-white px-3 py-2 text-sm font-bold">
            <Share2 className="h-4 w-4" />
            Share
          </button>
        </div>

        {fullMarkdown ? (
          <MarkdownReport markdown={fullMarkdown} fallbackTitle={`${note.ticker}: ${note.focus}`} />
        ) : (
          <>
            <p className="mb-3 text-sm font-bold uppercase text-[var(--muted)]">Research note</p>
            <h1 className="text-4xl font-black">{note.ticker}: {note.focus}</h1>
            <p className="mt-5 whitespace-pre-line border-l-4 border-[#2457c5] bg-white p-4 text-lg leading-8">
              {note.verdict}
            </p>

            <div className="mt-8 grid gap-5 md:grid-cols-2">
              <NoteSection title="Bull case" items={note.bullCase} />
              <NoteSection title="Bear case" items={note.bearCase} />
            </div>

            <section className="mt-6 border border-[var(--ink)] bg-white p-4">
              <h2 className="mb-3 text-xl font-black">Item 1A risk-factor diff</h2>
              <p className="whitespace-pre-line leading-7 text-[var(--muted)]">{note.riskFactorDiff}</p>
            </section>

            <NoteSection className="mt-6" title="What would change my mind" items={note.whatWouldChangeMyMind} />
          </>
        )}

        <footer className="mt-8 border-t border-[var(--line)] pt-4 text-sm text-[var(--muted)]">
          Note ID: {note.id}. Sources: {note.sources.join(", ")}.
        </footer>
      </article>
    </main>
  );
}

function NoteSection({
  title,
  items,
  className,
}: {
  title: string;
  items: string[];
  className?: string;
}) {
  return (
    <section className={className ?? "border border-[var(--line)] bg-white p-4"}>
      <h2 className="mb-3 text-xl font-black">{title}</h2>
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

function MarkdownReport({ markdown, fallbackTitle }: { markdown: string; fallbackTitle: string }) {
  const blocks = markdownBlocks(markdown);

  return (
    <section>
      <p className="mb-3 text-sm font-bold uppercase text-[var(--muted)]">Research note</p>
      <div className="space-y-5">
        {blocks.length ? (
          blocks.map((block, index) => {
            if (block.type === "heading") {
              const isTitle = index === 0 || block.level === 1;
              const Tag = isTitle ? "h1" : "h2";
              return (
                <Tag
                  key={`${block.type}-${index}`}
                  className={isTitle ? "text-4xl font-black leading-tight" : "pt-3 text-2xl font-black leading-tight"}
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
          })
        ) : (
          <h1 className="text-4xl font-black">{fallbackTitle}</h1>
        )}
      </div>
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
