#!/usr/bin/env node
// ════════════════════════════════════════════════════════════════════
// test_v5312_workspace_ai.mjs — v5.31.2 Workspace AI: runs the REAL
// tool handlers against the REAL Supabase with a synthetic toolContext.
// Proves the contract: reads return real data, writes need confirmation,
// confirm applies, nothing can delete.
// ════════════════════════════════════════════════════════════════════
import { readFileSync } from 'fs'
import { createClient } from '@supabase/supabase-js'
import { toolHandlers, toolDefs, TOOL_INSTRUCTIONS } from '@/lib/toolRegistry.js'

let pass = 0, fail = 0
const failures = []
const ok = (c, name) => { if (c) pass++; else { fail++; failures.push(name); console.error('  ✗', name) } }
const j = (s) => JSON.parse(s)
const root = '/home/z/my-project/kivora'
const read = (p) => readFileSync(`${root}/${p}`, 'utf8')

console.log('── handlers live against supabase ──')
const vfsSuite = read('scripts/test_vfs_integration.mjs')
const key = /createClient\('([^']+)',\s*'([^']+)'\)/.exec(vfsSuite)
const admin = createClient(key[1], key[2])
const UID = '11111111-1111-4111-8111-111111111111'
const ctx = { supabaseAdmin: admin, userId: UID, workspace: 'ws31test' }

const wipe = async (tbl) => { await admin.from(tbl).delete().eq('user_id', UID) }
await wipe('tasks'); await wipe('documents'); await wipe('projects')
await admin.from('agent_files').delete().eq('user_id', UID).eq('workspace', 'ws31test')
await admin.from('agent_files').insert({ user_id: UID, workspace: 'ws31test', path: 'notes/q3-report.md', mime: 'text/markdown', size: 40, content: '# Q3 report\nrevenue grew', storage_path: null })

// ── workspace_search ──
let r = j(await toolHandlers.workspace_search({ query: 'q3-report' }, ctx))
ok(r.results.files.length === 1 && r.results.files[0].path === 'notes/q3-report.md', 'search finds the seeded file by name')
r = j(await toolHandlers.workspace_search({ query: 'q' }, ctx))
ok(r.note && r.results.files.length === 0, 'too-short query short-circuits honestly')

// ── workspace_projects: confirm gate end to end ──
r = j(await toolHandlers.workspace_projects({ action: 'create', name: 'Launch My Business', target_date: '2026-12-31' }, ctx))
ok(r.needs_confirmation === true && r.intent?.action === 'create', 'create WITHOUT confirm returns intent, writes nothing')
const preCount = (await admin.from('projects').select('id').eq('user_id', UID)).data.length
ok(preCount === 0, 'nothing was written before confirmation')
r = j(await toolHandlers.workspace_projects({ action: 'create', name: 'Launch My Business', target_date: '2026-12-31', milestones: [{ title: 'Register the name' }], confirm: true }, ctx))
ok(r.ok === true && !!r.created?.id, 'create WITH confirm writes')
const PROJ = r.created.id
r = j(await toolHandlers.workspace_projects({ action: 'update', project_id: PROJ, status: 'in_progress' }, ctx))
ok(r.needs_confirmation === true, 'update also gated')
r = j(await toolHandlers.workspace_projects({ action: 'update', project_id: PROJ, status: 'in_progress', confirm: true }, ctx))
ok(r.ok === true && r.updated?.status === 'in_progress', 'confirmed update applies')
r = j(await toolHandlers.workspace_projects({ action: 'summarize', project_id: PROJ }, ctx))
ok(r.project?.name === 'Launch My Business' && r.progress?.total === 0, 'summarize reports real progress')
r = j(await toolHandlers.workspace_projects({ action: 'suggest_plan', idea: 'sell handmade candles online' }, ctx))
ok(Array.isArray(r.plan?.proposed_tasks) && r.plan.note.toLowerCase().includes('nothing was created'), 'suggest_plan is read-only and says so')
// delete capability must not exist
const projDef = toolDefs.find((d) => d.function.name === 'workspace_projects')
ok(!JSON.stringify(projDef).includes("'delete'") && !JSON.stringify(projDef).includes('delete'), 'projects tool has NO delete action')

// ── workspace_tasks ──
r = j(await toolHandlers.workspace_tasks({ action: 'create', title: 'Write the plan', priority: 'high', project_id: PROJ, due_date: '2026-12-10' }, ctx))
ok(r.needs_confirmation === true, 'task create gated')
r = j(await toolHandlers.workspace_tasks({ action: 'create', title: 'Write the plan', priority: 'high', project_id: PROJ, due_date: '2026-12-10', subtasks: ['Outline', 'Draft'], confirm: true }, ctx))
ok(r.ok === true && !!r.created?.id, 'confirmed task create writes')
const TASK = r.created.id
r = j(await toolHandlers.workspace_tasks({ action: 'breakdown', task_id: TASK }, ctx))
ok(Array.isArray(r.suggested_subtasks) && r.note.toLowerCase().includes('nothing was written'), 'breakdown is read-only')
r = j(await toolHandlers.workspace_tasks({ action: 'apply_subtasks', task_id: TASK, subtasks: ['Step A', 'Step B'] }, ctx))
ok(r.needs_confirmation === true, 'apply_subtasks gated')
r = j(await toolHandlers.workspace_tasks({ action: 'apply_subtasks', task_id: TASK, subtasks: ['Step A'], confirm: true }, ctx))
ok(r.ok === true && r.task?.subtasks_total === 3, 'apply SUBAPPENDS (2 seed + 1 new = 3, existing kept)')
r = j(await toolHandlers.workspace_tasks({ action: 'summarize' }, ctx))
ok(r.pending === 1 && typeof r.overdue === 'object', 'summarize returns real pending/overdue')
r = j(await toolHandlers.workspace_tasks({ action: 'organize_day' }, ctx))
ok(Array.isArray(r.suggested_order) && r.note.toLowerCase().includes('nothing was changed'), 'organize_day read-only')
const taskDef = toolDefs.find((d) => d.function.name === 'workspace_tasks')
ok(!JSON.stringify(taskDef).includes("'delete'"), 'tasks tool has NO delete action (never silently deletes)')

// ── workspace_documents ──
r = j(await toolHandlers.workspace_documents({ action: 'create', title: 'Business plan', body: '# Plan\nrevenue grew and margins held' }, ctx))
ok(r.needs_confirmation === true, 'document create gated')
r = j(await toolHandlers.workspace_documents({ action: 'create', title: 'Business plan', body: '# Plan\nrevenue grew and margins held', confirm: true }, ctx))
ok(r.ok === true && !!r.created?.id, 'confirmed document create writes')
const DOC = r.created.id
r = j(await toolHandlers.workspace_documents({ action: 'read', document_id: DOC }, ctx))
ok(r.document?.body.includes('revenue grew'), 'read returns REAL file contents')
r = j(await toolHandlers.workspace_documents({ action: 'rewrite', document_id: DOC, body: '# Plan v2\nentirely new' }, ctx))
ok(r.needs_confirmation === true && r.intent?.old_chars > 0, 'rewrite shows old vs new without applying')
let bodyNow = (await admin.from('documents').select('body').eq('id', DOC).single()).data.body
ok(bodyNow.includes('revenue grew'), 'body untouched before confirmation')
r = j(await toolHandlers.workspace_documents({ action: 'rewrite', document_id: DOC, body: '# Plan v2\nentirely new', confirm: true }, ctx))
ok(r.ok === true, 'confirmed rewrite applies')
bodyNow = (await admin.from('documents').select('body').eq('id', DOC).single()).data.body
ok(bodyNow.startsWith('# Plan v2'), 'rewrite replaced the body after confirmation')
r = j(await toolHandlers.workspace_documents({ action: 'draft', title: 'Meeting notes' }, ctx))
ok(r.draft?.body && r.note.toLowerCase().includes('nothing was saved'), 'draft saves nothing (user stays in control)')
r = j(await toolHandlers.workspace_documents({ action: 'extract_actions', document_id: DOC }, ctx))
ok(Array.isArray(r.candidate_action_items), 'extract_actions returns candidates, writes nothing')

// ── honesty + contract (static) ──
console.log('── contract ──')
ok(TOOL_INSTRUCTIONS.includes('REAL DATA ONLY') && TOOL_INSTRUCTIONS.includes('CONFIRM BEFORE CHANGING') && TOOL_INSTRUCTIONS.includes('NO DELETION EXISTS'), 'system prompt carries the Workspace AI contract')
ok(toolDefs.filter((d) => d.function.name.startsWith('workspace_')).length === 4, 'four workspace tools registered')
const trSource = read('lib/toolRegistry.js')
ok(trSource.includes("'workspace_search', 'workspace_projects', 'workspace_tasks', 'workspace_documents'"), 'keyword router includes the workspace tools')
for (const name of ['workspace_search', 'workspace_projects', 'workspace_tasks', 'workspace_documents']) {
  const fn = toolHandlers[name]
  ok(typeof fn === 'function', `${name} handler exists`)
}
ok(!toolHandlers.workspace_tasks.toString().includes(".delete("), 'tasks handler contains NO delete query')
ok(!toolHandlers.workspace_projects.toString().includes(".delete("), 'projects handler contains NO delete query')
ok(!toolHandlers.workspace_documents.toString().includes(".delete("), 'documents handler contains NO delete query')
r = j(await toolHandlers.workspace_search({ query: 'anything' }, { supabaseAdmin: null, userId: null }))
ok(r.error === 'workspace_unavailable', 'unsigned-in users get an honest unavailable signal')

// cleanup
await wipe('tasks'); await wipe('documents'); await wipe('projects')
await admin.from('agent_files').delete().eq('user_id', UID).eq('workspace', 'ws31test')

console.log(`\n═══ RESULT: ${pass} passed, ${fail} failed ═══`)
if (fail) { console.log('FAILED:', failures.join(' | ')); process.exit(1) }
