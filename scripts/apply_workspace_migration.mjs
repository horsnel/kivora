#!/usr/bin/env node
// ════════════════════════════════════════════════════════════════════
// apply_workspace_migration.mjs — Kivora Workspace Evolution (v5.31.0)
//
// ADDITIVE migration, preserves every existing record:
//   1. agent_files gains: starred boolean (favourites), deleted_at
//      timestamptz (trash / recovery area). No column is dropped or
//      rewritten; existing rows keep their values.
//   2. Three new owner-scoped tables: projects, tasks, documents.
//      tasks/documents reference projects(id) ON DELETE SET NULL, so
//      deleting a project detaches but never destroys its tasks and
//      documents (the brief's "archived/deleted project keeps its
//      information" rule). File links are workspace+path references,
//      NOT foreign keys into agent_files (D2): moving or archiving a
//      file never breaks a link.
//   3. RLS owner-only policies on the three new tables, matching the
//      agent_files pattern.
// Idempotent: safe to run twice.
// ════════════════════════════════════════════════════════════════════
import pg from 'pg'
import { readFileSync } from 'fs'
import { dirname, join } from 'path'
import { fileURLToPath } from 'url'

// The credential lives in exactly ONE file (apply_vfs_migration.mjs);
// this script parses it out instead of duplicating it.
const here = dirname(fileURLToPath(import.meta.url))
const src = readFileSync(join(here, 'apply_vfs_migration.mjs'), 'utf8')
const pw = /password:\s*'([^']+)'\s*,\s*\n\s*database/.exec(src)?.[1]
const host = /host:\s*'([^']+)'/.exec(src)?.[1]
const userRe = /user:\s*'([^']+)'/.exec(src)?.[1]
if (!pw || !host || !userRe) { console.error('could not read connection details from apply_vfs_migration.mjs'); process.exit(1) }

const client = new pg.Client({
  host, port: 5432, user: userRe, password: pw, database: 'postgres',
  ssl: { rejectUnauthorized: false },
})
await client.connect()

const DDL = [
  // ── 1. agent_files additions (trash + star) ──
  `alter table public.agent_files add column if not exists starred boolean not null default false`,
  `alter table public.agent_files add column if not exists deleted_at timestamptz`,

  // ── 2. projects ──
  `create table if not exists public.projects (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null,
    name text not null,
    description text not null default '',
    objective text not null default '',
    status text not null default 'not_started'
      check (status in ('not_started','in_progress','on_hold','completed','archived')),
    start_date date,
    target_date date,
    milestones jsonb not null default '[]'::jsonb,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
  )`,
  `create index if not exists projects_user_idx on public.projects (user_id, updated_at desc)`,
  // v5.31.1 — attached files as workspace+path references (D2): moving
  // or archiving a file never breaks the link
  `alter table public.projects add column if not exists file_links jsonb not null default '[]'::jsonb`,

  // ── 3. tasks ──
  `create table if not exists public.tasks (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null,
    project_id uuid references public.projects(id) on delete set null,
    title text not null,
    notes text not null default '',
    priority text not null default 'medium' check (priority in ('low','medium','high','urgent')),
    status text not null default 'todo' check (status in ('todo','in_progress','done')),
    due_date date,
    subtasks jsonb not null default '[]'::jsonb,
    file_links jsonb not null default '[]'::jsonb,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
  )`,
  `create index if not exists tasks_user_idx on public.tasks (user_id, updated_at desc)`,
  `create index if not exists tasks_project_idx on public.tasks (project_id)`,

  // ── 4. documents ──
  `create table if not exists public.documents (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null,
    project_id uuid references public.projects(id) on delete set null,
    title text not null default 'Untitled',
    body text not null default '',
    folder text not null default '',
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
  )`,
  `create index if not exists documents_user_idx on public.documents (user_id, updated_at desc)`,
]

const RLS = [['projects'], ['tasks'], ['documents']]
try {
  for (const sql of DDL) {
    await client.query(sql)
    console.log('OK  ', sql.slice(0, 76).replace(/\s+/g, ' ') + '…')
  }
  for (const [tbl] of RLS) {
    await client.query(`alter table public.${tbl} enable row level security`)
    await client.query(`drop policy if exists "${tbl}_owner_all" on public.${tbl}`)
    await client.query(`create policy "${tbl}_owner_all" on public.${tbl} for all using (auth.uid() = user_id) with check (auth.uid() = user_id)`)
    console.log('OK   RLS', tbl)
  }
  const cols = await client.query(`select column_name from information_schema.columns where table_name='agent_files' and column_name in ('starred','deleted_at')`)
  const counts = await client.query(`select
    (select count(*)::int from public.projects) as projects,
    (select count(*)::int from public.tasks) as tasks,
    (select count(*)::int from public.documents) as documents,
    (select count(*)::int from public.agent_files) as files`)
  console.log('\nmigration complete — new columns present:', cols.rowCount === 2,
    '| existing rows preserved: files', counts.rows[0].files, 'projects', counts.rows[0].projects, 'tasks', counts.rows[0].tasks, 'documents', counts.rows[0].documents)
} finally {
  await client.end()
}
