import type { ResearchNote } from "@/lib/types";

type MarkdownSection = {
  title: string;
  body: string;
};

export type MarkdownBlock =
  | { type: "heading"; level: number; text: string }
  | { type: "paragraph"; text: string }
  | { type: "list"; items: string[] };

export function normalizeResearchNoteForDisplay(note: ResearchNote): ResearchNote {
  if (note.markdown) {
    return parseGeneratedResearchNote(note.markdown, note);
  }

  if (looksLikeMarkdownDocument(note.verdict)) {
    return parseGeneratedResearchNote(note.verdict, note);
  }

  return {
    ...note,
    verdict: cleanMarkdownText(note.verdict),
    bullCase: note.bullCase.map(cleanMarkdownText),
    bearCase: note.bearCase.map(cleanMarkdownText),
    whatWouldChangeMyMind: note.whatWouldChangeMyMind.map(cleanMarkdownText),
    riskFactorDiff: cleanMarkdownText(note.riskFactorDiff),
  };
}

export function fullMarkdownForNote(note: ResearchNote, streamedOutput = "") {
  const streamed = streamedOutput.trim();
  if (looksLikeMarkdownDocument(streamed)) return streamed;
  if (note.markdown && looksLikeMarkdownDocument(note.markdown)) return note.markdown;
  if (looksLikeMarkdownDocument(note.verdict)) return note.verdict;
  return "";
}

export function markdownBlocks(markdown: string): MarkdownBlock[] {
  const blocks: MarkdownBlock[] = [];
  const paragraph: string[] = [];
  let list: string[] = [];

  function flushParagraph() {
    const text = cleanMarkdownText(paragraph.join("\n"));
    if (text) blocks.push({ type: "paragraph", text });
    paragraph.length = 0;
  }

  function flushList() {
    if (list.length) blocks.push({ type: "list", items: list.map(cleanMarkdownText).filter(Boolean) });
    list = [];
  }

  for (const line of markdown.replace(/\r/g, "").split("\n")) {
    const heading = line.match(/^(#{1,6})\s+(.+?)\s*$/);
    if (heading) {
      flushParagraph();
      flushList();
      blocks.push({ type: "heading", level: heading[1].length, text: cleanMarkdownText(heading[2]) });
      continue;
    }

    const bullet = line.match(/^\s*(?:[-*+]|\d+\.)\s+(.+?)\s*$/);
    if (bullet) {
      flushParagraph();
      list.push(bullet[1]);
      continue;
    }

    if (!line.trim()) {
      flushParagraph();
      flushList();
      continue;
    }

    flushList();
    paragraph.push(line);
  }

  flushParagraph();
  flushList();

  return blocks;
}

export function parseGeneratedResearchNote(markdown: string, fallback: ResearchNote): ResearchNote {
  const sections = markdownSections(markdown);
  const verdictSection = findSection(sections, "verdict");
  const bullSection = findSection(sections, "bull");
  const bearSection = findSection(sections, "bear");
  const changeSection = findSection(sections, "change");
  const riskSection = sections.find((section) => {
    const title = section.title.toLowerCase();
    return title.includes("item 1a") || title.includes("risk-factor") || title.includes("risk factor");
  });

  return {
    ...fallback,
    markdown,
    verdict:
      cleanMarkdownText([verdictHeadingText(verdictSection), verdictSection?.body].filter(Boolean).join("\n\n")) ||
      cleanMarkdownText(fallback.verdict),
    bullCase: listFromSection(bullSection, fallback.bullCase),
    bearCase: listFromSection(bearSection, fallback.bearCase),
    whatWouldChangeMyMind: listFromSection(changeSection, fallback.whatWouldChangeMyMind),
    riskFactorDiff: cleanMarkdownText(riskSection?.body ?? fallback.riskFactorDiff),
  };
}

export function cleanMarkdownText(text: string) {
  return text
    .replace(/\r/g, "")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/^\s*\d+\.\s+/gm, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/_([^_]+)_/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[([^\]]+)]\([^)]+\)/g, "$1")
    .replace(/\*\*/g, "")
    .replace(/__/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function looksLikeMarkdownDocument(text: string) {
  return /^#{1,6}\s+/m.test(text) || /\n#{1,6}\s+/.test(text) || /\*\*[^*]+\*\*/.test(text);
}

function markdownSections(markdown: string) {
  const sections: MarkdownSection[] = [];
  let current: MarkdownSection | undefined;

  for (const line of markdown.replace(/\r/g, "").split("\n")) {
    const heading = line.match(/^#{1,6}\s+(.+?)\s*$/);
    if (heading) {
      current = { title: cleanMarkdownText(heading[1]), body: "" };
      sections.push(current);
      continue;
    }

    if (!current) {
      current = { title: "intro", body: "" };
      sections.push(current);
    }
    current.body = `${current.body}${current.body ? "\n" : ""}${line}`;
  }

  return sections;
}

function findSection(sections: MarkdownSection[], term: string) {
  return sections.find((section) => section.title.toLowerCase().includes(term));
}

function verdictHeadingText(section: MarkdownSection | undefined) {
  if (!section) return "";
  const [, suffix] = section.title.split(/:\s*/, 2);
  return suffix ?? "";
}

function listFromSection(section: MarkdownSection | undefined, fallback: string[]) {
  if (!section || isProbablyTruncated(section.body)) return fallback.map(cleanMarkdownText);

  const bulletItems = section.body
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => /^([-*+]|\d+\.)\s+/.test(line))
    .map(cleanMarkdownText)
    .filter(Boolean);

  if (bulletItems.length) return bulletItems;

  const paragraphs = section.body
    .split(/\n{2,}/)
    .map(cleanMarkdownText)
    .filter(Boolean);

  return paragraphs.length ? paragraphs : fallback.map(cleanMarkdownText);
}

function isProbablyTruncated(text: string) {
  const trimmed = text.trim();
  if (!trimmed) return false;
  const doubleStarCount = (trimmed.match(/\*\*/g) ?? []).length;
  if (doubleStarCount % 2 !== 0) return true;

  const lastLine = trimmed.split("\n").filter(Boolean).at(-1) ?? "";
  if (/^[-*+]\s+\S/.test(lastLine) && !/[.!?)]$/.test(cleanMarkdownText(lastLine))) return true;

  return false;
}
