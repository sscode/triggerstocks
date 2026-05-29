import type { ResearchNote } from "@/lib/types";

const notesDir = ".data";
const notesFile = `${notesDir}/research-notes.json`;

type NotesRecord = Record<string, ResearchNote>;

export async function saveNote(note: ResearchNote) {
  if (postgresUrl()) {
    return saveNoteToPostgres(note);
  }

  return saveNoteToFile(note);
}

export async function getNote(id: string) {
  if (postgresUrl()) {
    return getNoteFromPostgres(id);
  }

  return getNoteFromFile(id);
}

async function saveNoteToFile(note: ResearchNote) {
  const fs = await import("node:fs/promises");
  await fs.mkdir(notesDir, { recursive: true });

  const notes = await readAllNotes();
  notes[note.id] = note;

  await fs.writeFile(notesFile, JSON.stringify(notes, null, 2));
  return note;
}

async function getNoteFromFile(id: string) {
  const notes = await readAllNotes();
  return notes[id] ?? null;
}

async function saveNoteToPostgres(note: ResearchNote) {
  const pool = await getPostgresPool();
  await ensurePostgresSchema();

  await pool.query(
    `
      insert into research_notes (id, ticker, focus, verdict, note, created_at, updated_at)
      values ($1, $2, $3, $4, $5::jsonb, $6, now())
      on conflict (id) do update set
        ticker = excluded.ticker,
        focus = excluded.focus,
        verdict = excluded.verdict,
        note = excluded.note,
        updated_at = now()
    `,
    [note.id, note.ticker, note.focus, note.verdict, JSON.stringify(note), note.createdAt]
  );

  return note;
}

async function getNoteFromPostgres(id: string) {
  const pool = await getPostgresPool();
  await ensurePostgresSchema();

  const result = await pool.query<{ note: ResearchNote }>(
    "select note from research_notes where id = $1 limit 1",
    [id]
  );

  return result.rows[0]?.note ?? null;
}

async function readAllNotes(): Promise<NotesRecord> {
  const fs = await import("node:fs/promises");

  try {
    const file = await fs.readFile(notesFile, "utf8");
    return JSON.parse(file) as NotesRecord;
  } catch (error) {
    if (isMissingFile(error)) return {};
    throw error;
  }
}

function isMissingFile(error: unknown) {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}

function postgresUrl() {
  return process.env.DATABASE_URL || process.env.POSTGRES_URL || process.env.POSTGRES_PRISMA_URL;
}

let schemaReady = false;

async function ensurePostgresSchema() {
  if (schemaReady) return;

  const pool = await getPostgresPool();
  await pool.query(`
    create table if not exists research_notes (
      id text primary key,
      ticker text not null,
      focus text not null,
      verdict text not null,
      note jsonb not null,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    );

    create index if not exists research_notes_ticker_created_at_idx
      on research_notes (ticker, created_at desc);
  `);
  schemaReady = true;
}

async function getPostgresPool() {
  const url = postgresUrl();
  if (!url) throw new Error("DATABASE_URL or POSTGRES_URL is required for Postgres note storage.");

  const globalForPg = globalThis as typeof globalThis & {
    stockResearchNotePool?: import("pg").Pool;
  };

  if (!globalForPg.stockResearchNotePool) {
    const { Pool } = await import("pg");
    globalForPg.stockResearchNotePool = new Pool({
      connectionString: url,
      ssl: process.env.POSTGRES_SSL === "false" ? false : { rejectUnauthorized: false },
      max: 3,
    });
  }

  return globalForPg.stockResearchNotePool;
}
