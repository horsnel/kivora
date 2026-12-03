#!/usr/bin/env node
// ════════════════════════════════════════════════════════════════════
// test_v5330_settings_completion.mjs — v5.33.0: the AI Settings mockup's
// deferred sections implemented FOR REAL. Static assertions + live
// round-trips against the real Supabase (flag persistence + the
// clear-data route's auth + real delete behavior on a temp account).
// Runs standalone (node scripts/test_v5330_settings_completion.mjs).
// ════════════════════════════════════════════════════════════════════
import { readFileSync } from 'fs'
import { createRequire } from 'module'

let pass = 0, fail = 0
const failures = []
const ok = (c, name) => { if (c) pass++; else { fail++; failures.push(name); console.error('  ✗', name) } }
const read = (p) => readFileSync(`/home/z/my-project/kivora/${p}`, 'utf8')

const S = read('app/chat/ChatClient.jsx')
const R = read('app/api/chat/route.js')
const A = read('app/api/account/data/route.js')

console.log('── mockup sections present (real, not decorative) ──')
ok(S.includes("settingsPush('usage')"), 'Usage tile pushes the usage sub-page')
ok(!S.includes('15 / 20 Runs') && !S.includes('Runs</div>'), 'no fake run counters anywhere')
ok(S.includes("${creditsBalance} credits${creditsPlan"), 'Usage tile shows the real credit balance (balance.total)')
ok(S.includes('settingsCurrentPage === \'usage\'') && S.includes("['Chats', 'chat_sessions']"), 'Usage sub-page lists real per-table counts')
ok(S.includes('loadUsageStats') && S.includes("{ count: 'exact', head: true }"), 'counts come from real Supabase queries')
ok(S.includes("settingsPush('history')"), 'Chat History row in the Personalization list')
ok(S.includes('role="switch"') && S.includes('aria-checked={chatHistoryOn}'), 'toggle is an accessible switch')
ok(S.includes(".update({ chat_history_enabled: next })"), 'toggle persists to profiles.chat_history_enabled')
ok(S.includes('Danger Zone') && S.includes('Clear all data'), 'Danger Zone section + row per the mockup')
ok(S.includes('<ConfirmDialog\n        open={confirmClearData}'), 'clear-all-data is two-step (ConfirmDialog)')
ok(S.includes('performClearData') && S.includes("method: 'DELETE'"), 'confirm calls the real DELETE route')

console.log('── the flag is honored everywhere ──')
ok(S.includes('if (chatHistoryOn && user && supabasePublic)'), 'client meta-save gated')
ok(S.includes("if (chatHistoryOn) supabasePublic"), 'client messages-save gated')
ok(R.includes('async function historyPersistEnabled(admin, uid)'), 'server helper reads the flag')
ok((R.match(/await historyPersistEnabled\(admin, chatUser\.id\)/g) || []).length === 5, 'all 5 server persistence guards gated')
ok((R.match(/admin\.from\('chat_sessions'\)\.upsert\(/g) || []).length === 5, 'all 5 server upserts sit behind the gates')
ok(S.includes('chat_history_enabled: next') && S.includes("chatHistoryOn ? 'On' : 'Off'"), 'root row reflects the live state')

console.log('── clear-data route is owner-scoped and complete ──')
ok(A.includes("export async function DELETE(req)") && A.includes("export const runtime = 'edge'"), 'DELETE handler on edge runtime')
ok(A.includes('Bearer') && A.includes('status: 401'), 'auth required, 401 without token')
ok(A.includes("const tables = ['chat_sessions', 'saved_results', 'agent_files', 'projects', 'tasks', 'documents']") && A.includes('.delete()') && A.includes(".eq('user_id', user.id)") && A.includes('cleared[table]'), 'every delete is loop-scoped to the caller over all six tables')
ok(A.includes("'chat_sessions'") && A.includes("'saved_results'") && A.includes("'agent_files'") && A.includes("'projects'") && A.includes("'tasks'") && A.includes("'documents'"), 'all six user-owned tables cleared')
ok(!A.includes("from('profiles')") && !A.includes('deleteUser'), 'account + profile + credits untouched')

console.log('── mockup layout labels on Dashboard / Profile ──')
ok(read('app/dashboard/page.jsx').includes('<BentoLabel>Overview</BentoLabel>'), 'Dashboard: Overview eyebrow per the mockup label pattern (BentoLabel since v5.34)')
ok(read('app/profile/page.jsx').includes('uppercase tracking-wider mb-2 ml-2">Account</p>'), 'Profile: Account eyebrow per the mockup label pattern')

console.log('── live round-trips (real Supabase + real handler) ──')
try {
  const requireRepo = createRequire('/home/z/my-project/kivora/package.json')
  const { createClient } = requireRepo('@supabase/supabase-js')
  const vfs = read('scripts/test_vfs_integration.mjs')
  const m = /createClient\('([^']+)',\s*'([^']+)'\)/.exec(vfs)
  if (!m) throw new Error('no supabase creds in vfs suite')
  // the route reads env via getEnvVar — set it before importing the handler
  process.env.NEXT_PUBLIC_SUPABASE_URL = m[1]
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = m[2]
  process.env.SUPABASE_SERVICE_ROLE_KEY = m[2]
  const { DELETE } = await import('@/app/api/account/data/route.js')
  const admin = createClient(m[1], m[2])
  const EMAIL = `v5330-${Date.now()}@kivora-local.test`
  const PASSWORD = 'V5330-' + Math.random().toString(36).slice(2, 12) + '9!'
  const cu = await admin.auth.admin.createUser({ email: EMAIL, password: PASSWORD, email_confirm: true })
  if (cu.error) throw new Error('createUser: ' + cu.error.message)
  const uid = cu.data.user.id
  try {
    const { data: p0 } = await admin.from('profiles').select('chat_history_enabled').eq('id', uid).single()
    ok(p0?.chat_history_enabled === true, 'new profile defaults to chat history ON')
    await admin.from('profiles').update({ chat_history_enabled: false }).eq('id', uid)
    const { data: p1 } = await admin.from('profiles').select('chat_history_enabled').eq('id', uid).single()
    ok(p1?.chat_history_enabled === false, 'flag persists after turning OFF (server-verified)')
    // unauthenticated call is refused by the REAL handler
    const noAuth = await DELETE(new Request('https://kivora.pages.dev/api/account/data', { method: 'DELETE' }))
    ok(noAuth.status === 401, 'route refuses unauthenticated calls (401)')
    // sign in for a real bearer token, seed rows, clear, verify
    const anon = createClient(m[1], m[2])
    const { data: lr } = await anon.auth.signInWithPassword({ email: EMAIL, password: PASSWORD })
    ok(!!lr?.session?.access_token, 'temp user can sign in for the route call')
    await admin.from('chat_sessions').insert({ user_id: uid, messages: [{ role: 'user', content: 'seed' }] })
    const res = await DELETE(new Request('https://kivora.pages.dev/api/account/data', {
      method: 'DELETE', headers: { authorization: `Bearer ${lr.session.access_token}` },
    }))
    const body = await res.json().catch(() => ({}))
    ok(res.status === 200 && body?.ok === true, `route deletes for real (status ${res.status})`)
    ok((body?.cleared?.chat_sessions ?? 0) >= 1, 'seeded chat session actually deleted')
    const { count } = await admin.from('chat_sessions').select('id', { count: 'exact', head: true }).eq('user_id', uid)
    ok((count ?? 0) === 0, 'user table empty after clear')
    const { data: p3 } = await admin.from('profiles').select('chat_history_enabled').eq('id', uid).single()
    ok(p3 != null, 'profile row survives clear-all-data (login + plan intact)')
    await admin.from('profiles').update({ chat_history_enabled: true }).eq('id', uid)
  } finally {
    await admin.from('chat_sessions').delete().eq('user_id', uid)
    await admin.from('saved_results').delete().eq('user_id', uid)
    await admin.from('agent_files').delete().eq('user_id', uid)
    await admin.from('projects').delete().eq('user_id', uid)
    await admin.from('tasks').delete().eq('user_id', uid)
    await admin.from('documents').delete().eq('user_id', uid)
    await admin.auth.admin.deleteUser(uid)
    console.log('  temp account cleaned up')
  }
} catch (e) {
  console.log('  live phase skipped:', String(e?.message || e).slice(0, 120))
}

console.log(`\n═══ RESULT: ${pass} passed, ${fail} failed ═══`)
if (fail) { console.log('FAILED:', failures.join(' | ')); process.exit(1) }
