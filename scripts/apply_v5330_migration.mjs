#!/usr/bin/env node
// ════════════════════════════════════════════════════════════════════
// apply_v5330_migration.mjs — v5.33.0: profiles.chat_history_enabled
// Additive only. Powers the AI Settings "Chat History" toggle (the
// mockup row the v5.30.43 redesign deferred). Default true = current
// behaviour unchanged for every existing account.
// ════════════════════════════════════════════════════════════════════
import pg from 'pg'

const client = new pg.Client({
  host: 'aws-0-eu-west-1.pooler.supabase.com',
  port: 5432,
  user: 'postgres.asfzdbpfakwpiawhhrby',
  password: 'G1m@s2neeef',
  database: 'postgres',
  ssl: { rejectUnauthorized: false },
})

const DDL = [
  `alter table public.profiles add column if not exists chat_history_enabled boolean not null default true`,
]

async function main() {
  await client.connect()
  for (const sql of DDL) {
    await client.query(sql)
    console.log('OK:', sql.slice(0, 76))
  }
  const { rows } = await client.query(
    `select column_name, data_type, column_default from information_schema.columns
     where table_schema = 'public' and table_name = 'profiles' and column_name = 'chat_history_enabled'`
  )
  console.log('verified:', JSON.stringify(rows))
  const { rows: total } = await client.query(`select count(*)::int as n from public.profiles`)
  console.log('existing profiles untouched:', total[0].n)
  await client.end()
}
main().catch(e => { console.error('MIGRATION FAILED:', e.message); process.exit(1) })
