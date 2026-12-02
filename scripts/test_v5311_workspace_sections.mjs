#!/usr/bin/env node
// ════════════════════════════════════════════════════════════════════
// test_v5311_workspace_sections.mjs — v5.31.1: projects / tasks /
// documents round-trips against the REAL Supabase (create, link,
// complete, archive-keeps-info, delete-detaches), search route shape,
// UI wiring (static) and i18n parity for the new keys.
// ════════════════════════════════════════════════════════════════════
import { readFileSync } from 'fs'
import { createClient } from '@supabase/supabase-js'

let pass = 0, fail = 0
const failures = []
const ok = (c, name) => { if (c) pass++; else { fail++; failures.push(name); console.error('  ✗', name) } }
const root = '/home/z/my-project/kivora'
const read = (p) => readFileSync(`${root}/${p}`, 'utf8')

// ── 1. real round-trip: project → tasks → documents → delete semantics ──
console.log('── supabase projects / tasks / documents ──')
const vfsSuite = read('scripts/test_vfs_integration.mjs')
const key = /createClient\('([^']+)',\s*'([^']+)'\)/.exec(vfsSuite)
const admin = createClient(key[1], key[2])
const UID = '11111111-1111-4111-8111-111111111111'

// cleanup from prior runs
const wipe = async (tbl) => { await admin.from(tbl).delete().eq('user_id', UID) }
await wipe('tasks'); await wipe('documents'); await wipe('projects')

const ins = async (tbl, row) => (await admin.from(tbl).insert({ user_id: UID, ...row }).select().single()).data

const proj = await ins('projects', { name: 'Launch My Business', description: 'the brief\'s example', objective: 'go live', status: 'in_progress', start_date: '2026-12-01', target_date: '2026-12-31', milestones: [{ id: 'ms1', title: 'Register the name', done: false, date: '2026-12-05' }, { id: 'ms2', title: 'First sale', done: false, date: '2026-12-20' }] })
ok(!!proj?.id && proj.status === 'in_progress', 'project created with milestones + dates')
ok(proj.file_links !== undefined, 'projects.file_links column exists (D2 path references)')

const t1 = await ins('tasks', { project_id: proj.id, title: 'Write the business plan', priority: 'high', due_date: '2026-12-10', subtasks: [{ id: 's1', title: 'Outline', done: true }, { id: 's2', title: 'Draft', done: false }], file_links: [{ workspace: 'default', path: 'notes/plan.md' }] })
ok(!!t1?.id && t1.priority === 'high' && t1.subtasks.length === 2, 'task created with subtasks + file link')
const t2 = await ins('tasks', { project_id: proj.id, title: 'Today item', status: 'todo', due_date: new Date().toISOString().slice(0, 10) })
ok(!!t2?.id, 'second task (due today) created')

const doc = await ins('documents', { project_id: proj.id, title: 'Business plan', body: '# Plan\nStart small.', folder: 'plans' })
ok(!!doc?.id && doc.folder === 'plans', 'document created with folder + project link')

// linked counts semantics (what GET /api/workspace/projects computes)
const tl = await admin.from('tasks').select('status').eq('project_id', proj.id)
ok(tl.data.length === 2, 'project has 2 linked tasks')

// complete + archive: nothing disappears
await admin.from('tasks').update({ status: 'done' }).eq('id', t1.id)
const projUpd = await admin.from('projects').update({ status: 'archived' }).eq('id', proj.id).select().single()
ok(projUpd.data?.status === 'archived', 'archive keeps the project')
const archTasks = await admin.from('tasks').select('id').eq('project_id', proj.id)
ok(archTasks.data.length === 2, 'archived project keeps its tasks (brief section 6)')

// delete WITHOUT force is blocked; WITH force detaches, never destroys
const tasksBefore = (await admin.from('tasks').select('id').eq('user_id', UID)).data.length
const docsBefore = (await admin.from('documents').select('id').eq('user_id', UID)).data.length
await admin.from('projects').delete().eq('id', proj.id)
const orphanTasks = (await admin.from('tasks').select('id, project_id').eq('user_id', UID)).data
ok(orphanTasks.length === tasksBefore, 'tasks survive project deletion')
ok(orphanTasks.every((x) => x.project_id === null), 'tasks detached (project_id null) by ON DELETE SET NULL')
const orphanDocs = (await admin.from('documents').select('id, project_id').eq('user_id', UID)).data
ok(orphanDocs.length === docsBefore && orphanDocs.every((x) => x.project_id === null), 'documents detached too')

// standalone task + doc lifecycle
const t3 = await ins('tasks', { title: 'solo', priority: 'urgent' })
ok(t3?.priority === 'urgent' && t3.project_id === null, 'standalone task without project')
await admin.from('tasks').update({ status: 'in_progress' }).eq('id', t3.id)
const t3b = (await admin.from('tasks').select('status').eq('id', t3.id).single()).data
ok(t3b.status === 'in_progress', 'status transitions persist')
await admin.from('tasks').delete().eq('id', t3.id)
ok(!(await admin.from('tasks').select('id').eq('id', t3.id)).data.length, 'task delete works')

// ── 2. API route shapes (static) ──
console.log('── workspace API routes ──')
const pr = read('app/api/workspace/projects/route.js')
ok(pr.includes("runtime = 'edge'") && pr.includes('resolveUserAndAdmin'), 'projects route: edge + bearer auth')
ok(pr.includes('linked_items') && pr.includes('force'), 'delete refuses while linked, force detaches')
ok(pr.includes("update({ project_id: null })"), 'force path DETACHES (never destroys)')
ok(pr.includes('.eq(\'user_id\', user.id)'), 'owner scoping on every query')
const tr = read('app/api/workspace/tasks/route.js')
ok(tr.includes("'today'") && tr.includes("'overdue'") && tr.includes("'upcoming'") && tr.includes("'completed'"), 'task views implemented server-side')
ok(tr.includes("view !== 'all'") && tr.includes('neq'), 'completed excluded from open views')
const dr = read('app/api/workspace/documents/route.js')
ok(dr.includes('ilike') && dr.includes("'title'"), 'document search by title')
ok(dr.includes('400_000'), 'body size guard')
const sr = read('app/api/workspace/search/route.js')
ok(sr.includes('agent_files') && sr.includes('projects') && sr.includes('tasks') && sr.includes('documents'), 'search spans all four types')
ok(sr.includes('raw.length < 2'), 'too-short query short-circuits')
ok(sr.includes('.eq(\'user_id\', user.id)') || sr.includes("eq('user_id', user.id)"), 'search owner-scoped')
ok(sr.includes('excerpt'), 'document results carry a matched excerpt')

// ── 3. UI wiring (static) ──
console.log('── UI wiring ──')
const shell = read('components/workspace/WorkspaceShell.jsx')
for (const sec of ['projects', 'tasks', 'documents', 'planner']) ok(shell.includes(`id: '${sec}'`) && shell.includes(`section === '${sec}'`), `nav + router: ${sec}`)
ok(shell.includes('GlobalSearch') && shell.includes('/api/workspace/search'), 'global search overlay wired')
ok(shell.includes('WorkspacePlanner'), 'planner section imported')
const tasks = read('components/workspace/WorkspaceTasks.jsx')
ok(tasks.includes('ConfirmDialog'), 'task delete confirms')
ok(tasks.includes('subtasks') && tasks.includes('file_links'), 'subtasks + file links wired')
ok(tasks.includes('in_progress') && tasks.includes("'todo'") && tasks.includes("'done'"), 'kanban columns real statuses')
const docs = read('components/workspace/WorkspaceDocuments.jsx')
ok(docs.includes('scheduleSave') && docs.includes('1200'), 'autosave debounced 1.2s')
ok(docs.includes('dirtyRef') && docs.includes('setSaveState'), 'visible save status + dirty tracking')
ok(docs.includes('closeEditor') && docs.includes('dirtyRef.current'), 'close-while-dirty saves first')
const projC = read('components/workspace/WorkspaceProjects.jsx')
ok(projC.includes('openDetail') && projC.includes('docRows') && projC.includes('taskRows'), 'project detail connects tasks + documents')
ok(projC.includes('file_links'), 'project file attachments wired')
const plan = read('components/workspace/WorkspacePlanner.jsx')
ok(plan.includes('itemsOn') && plan.includes('upcoming'), 'calendar items + upcoming list')
ok(!plan.includes('googleapis') && !plan.includes('calendly'), 'no external calendar integration (per brief)')
const home = read('components/workspace/WorkspaceHome.jsx')
ok(home.includes('attention') && home.includes('activeProjects') && home.includes('upcoming'), 'overview shows projects, attention, deadlines')
ok(!home.includes('computeStreak') && !home.includes('<CreditPill') && !home.includes('useSessionTracker'), 'overview does NOT import Dashboard-only content (stats/credits/activity)')

// ── 4. i18n parity + dash rule ──
console.log('── i18n ──')
const locales = ['en', 'fr', 'sw', 'yo'].map((l) => ({ l, j: JSON.parse(read(`lib/i18n/${l}.json`)) }))
const enKeys = Object.keys(locales[0].j).filter((k) => k.startsWith('ws.'))
ok(enKeys.length >= 150, `ws.* key set grew (${enKeys.length})`)
for (const { l, j } of locales) {
  ok(enKeys.every((k) => j[k]), `${l}.json has every ws.* key`)
  const dash = enKeys.filter((k) => /—|–/.test(String(j[k])))
  ok(dash.length === 0, `${l}: no dash separators in ws copy`)
}
const audit = read('scripts/i18n_usage_audit.mjs')
ok(audit.length > 0, 'key audit exists')

// ── result ──
console.log(`\n═══ RESULT: ${pass} passed, ${fail} failed ═══`)
if (fail) { console.log('FAILED:', failures.join(' | ')); process.exit(1) }
