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
