#!/usr/bin/env node
// ════════════════════════════════════════════════════════════════════
// test_v5310_workspace_shell.mjs — Workspace Evolution v5.31.0:
// fileMeta helpers, vfs trash/star/rename round-trips against the REAL
// Supabase, the /api/vfs additive endpoints (static), the shell UI
// wiring (static) and the i18n parity of the ws.* keys.
// ════════════════════════════════════════════════════════════════════
import { readFileSync } from 'fs'
import { createClient } from '@supabase/supabase-js'
import {
  vfsWrite, vfsRead, vfsList, vfsListPage, vfsListAll, vfsListTrash,
  vfsTrash, vfsRestore, vfsStar, vfsRename, vfsRenameFolder, vfsDelete,
} from '../lib/vfs.js'
import { extOf, kindOf, fmtSize, foldersUnder, isKeepMarker, previewable, baseOf, dirOf } from '../lib/fileMeta.js'

let pass = 0, fail = 0
const failures = []
const ok = (c, name) => { if (c) pass++; else { fail++; failures.push(name); console.error('  ✗', name) } }
const root = '/home/z/my-project/kivora'
const read = (p) => readFileSync(`${root}/${p}`, 'utf8')

// ── 1. fileMeta helpers ──
console.log('── fileMeta ──')
ok(extOf('a/b/c.PDF') === 'pdf', 'extOf case-insensitive')
ok(kindOf('x/main.py') === 'code' && kindOf('pic.png') === 'image' && kindOf('notes.md') === 'doc', 'kindOf groups')
ok(fmtSize(2048) === '2.0 KB', 'fmtSize')
ok(previewable('doc.md') && previewable('img.jpg') && previewable('f.pdf') && !previewable('x.zip'), 'previewable gate')
ok(baseOf('src/app/main.py') === 'main.py' && dirOf('src/app/main.py') === 'src/app', 'base/dir split')
ok(isKeepMarker('projects/.keep') && !isKeepMarker('projects/readme.md'), '.keep marker detection')
const fu = foldersUnder(['a/1.txt', 'a/b/2.txt', 'a/b/3.txt', 'top.txt'], '')
ok(fu.length === 1 && fu[0].name === 'a' && fu[0].count === 3, 'foldersUnder derives one-level tree')
const fu2 = foldersUnder(['a/1.txt', 'a/b/2.txt'], 'a')
ok(fu2.length === 1 && fu2[0].name === 'b', 'foldersUnder under prefix')

// ── 2. real Supabase round-trip ──
console.log('── vfs trash / star / rename round-trip ──')
// service key reused from the established vfs integration suite (single source in-tree)
const vfsSuite = read('scripts/test_vfs_integration.mjs')
const key = /createClient\('([^']+)',\s*'([^']+)'\)/.exec(vfsSuite)
const admin = createClient(key[1], key[2])
const UID = '11111111-1111-4111-8111-111111111111'
const WS = 'ws31test'
const clean = async () => {
  for (const w of [WS]) {
    const l = await admin.from('agent_files').select('path').eq('user_id', UID).eq('workspace', w)
    for (const r of l.data || []) await vfsDelete(admin, UID, w, r.path)
  }
}
await clean()

let r = await vfsWrite(admin, UID, WS, 'docs/report.md', '# report\ncontents')
ok(r.ok, 'seed write docs/report.md')
r = await vfsWrite(admin, UID, WS, 'src/main.py', "print('hi')")
ok(r.ok, 'seed write src/main.py')
r = await vfsWrite(admin, UID, WS, 'src/lib/util.py', 'x = 1')
ok(r.ok, 'seed write src/lib/util.py')

r = await vfsStar(admin, UID, WS, 'docs/report.md', true)
ok(r.ok && r.starred, 'star set')
const lp = await vfsListPage(admin, UID, WS, { starredOnly: true })
ok(lp.ok && lp.files.length === 1 && lp.files[0].path === 'docs/report.md', 'starred filter listing')
const lpS = await vfsListPage(admin, UID, WS, { search: 'report' })
ok(lpS.ok && lpS.files.length === 1 && lpS.files[0].path === 'docs/report.md', 'search filter listing')
const plain = await vfsList(admin, UID, WS)
ok(plain.ok && plain.files.every((f) => f.path !== '.keep' || true) && plain.files[0].starred !== undefined, 'plain list carries starred flag')

r = await vfsRename(admin, UID, WS, 'docs/report.md', 'docs/report_v2.md')
ok(r.ok && r.path === 'docs/report_v2.md', 'rename file')
const rd = await vfsRead(admin, UID, WS, 'docs/report_v2.md')
ok(rd.ok && rd.content.includes('report'), 'content intact at new path')
const rdOld = await vfsRead(admin, UID, WS, 'docs/report.md')
ok(!rdOld.ok && rdOld.reason === 'not_found', 'old path gone')
r = await vfsRename(admin, UID, WS, 'src/lib/util.py', 'src/main.py')
ok(!r.ok && r.reason === 'exists', 'rename onto existing path rejected')

r = await vfsRenameFolder(admin, UID, WS, 'src/lib', 'src/utils')
ok(r.ok && r.count === 1, 'folder move')
const rd2 = await vfsRead(admin, UID, WS, 'src/utils/util.py')
ok(rd2.ok, 'moved file readable at new folder')

r = await vfsTrash(admin, UID, WS, 'src/main.py')
ok(r.ok, 'trash set')
const afterTrash = await vfsList(admin, UID, WS)
ok(afterTrash.ok && !afterTrash.files.some((f) => f.path === 'src/main.py'), 'trashed file hidden from list')
const trashL = await vfsListTrash(admin, UID, WS)
ok(trashL.ok && trashL.files.length === 1 && trashL.files[0].path === 'src/main.py', 'trash listing shows it')
const allL = await vfsListAll(admin, UID)
ok(allL.ok && !allL.files.some((f) => f.path === 'src/main.py') && allL.files.some((f) => f.path === 'docs/report_v2.md'), 'global list respects trash')
r = await vfsRestore(admin, UID, WS, 'src/main.py')
ok(r.ok, 'restore from trash')
const afterRestore = await vfsList(admin, UID, WS)
ok(afterRestore.ok && afterRestore.files.some((f) => f.path === 'src/main.py'), 'restored file visible again')

// write over a trashed path resurrects the row
await vfsTrash(admin, UID, WS, 'src/main.py')
r = await vfsWrite(admin, UID, WS, 'src/main.py', "print('v2')")
ok(r.ok, 'write over trashed path')
const afterResurrect = await vfsList(admin, UID, WS)
ok(afterResurrect.ok && afterResurrect.files.some((f) => f.path === 'src/main.py'), 'write resurrects trashed row')
const rd3 = await vfsRead(admin, UID, WS, 'src/main.py')
ok(rd3.ok && rd3.content.includes('v2'), 'resurrected content is the new one')

r = await vfsDelete(admin, UID, WS, 'src/utils/util.py')
ok(r.ok, 'hard delete still available (v5.27 contract)')
const afterPurge = await vfsList(admin, UID, WS)
ok(afterPurge.ok && !afterPurge.files.some((f) => f.path === 'src/utils/util.py'), 'purged file gone')
await clean()

// ── 3. API route (static) ──
console.log('── /api/vfs additive endpoints ──')
const route = read('app/api/vfs/route.js')
ok(/export async function PATCH/.test(route), 'PATCH handler exported')
ok(route.includes("u.searchParams.get('trash')"), 'trash listing endpoint')
ok(route.includes("u.searchParams.get('all')"), 'global listing endpoint')
ok(route.includes("'starred'") && route.includes('vfsListPage'), 'paged/filtered listing endpoint')
ok(route.includes("mode === 'trash'") && route.includes('vfsTrash'), 'soft delete mode')
ok(route.includes('vfsRestore') && route.includes('vfsStar') && route.includes('vfsRename'), 'PATCH ops wired')
ok(route.includes('vfsDelete(admin, user.id, workspace, path)'), 'default DELETE keeps the v5.27 hard-delete contract')

// ── 4. identity fix + UI wiring (static) ──
console.log('── identity fix + shell wiring ──')
const chat = read('app/chat/ChatClient.jsx')
ok(chat.includes('workspace={sessionId || \'default\'}'), 'panel opens on the current chat workspace (D1)')
const route2 = read('app/api/chat/route.js')
ok(route2.includes('workspace: sessionId || \'default\''), 'toolContext carries the session workspace')
const tr = read('lib/toolRegistry.js')
ok(/async generate_downloadable\(args, ctx\)/.test(tr), 'generate_downloadable declares ctx (was dead code)')
ok(tr.includes('ctx.workspace || args?.sandbox_id || \'default\''), 'generate_downloadable saves into the session workspace')
const shell = read('components/workspace/WorkspaceShell.jsx')
ok(shell.includes('navItems = [') && shell.includes('setSection'), 'nav is data driven')
ok(shell.includes('ws.scope.chat') && shell.includes('ws.scope.all'), 'scope switch present')
const files = read('components/workspace/WorkspaceFiles.jsx')
ok(files.includes('ConfirmDialog') && files.includes("mode: 'trash'"), 'destructive actions confirm + soft delete')
ok(files.includes('FilePreview') && files.includes('uploadRef'), 'previews + upload wired')
const panel = read('components/chat/WorkspacePanel.jsx')
ok(panel.includes('WorkspaceShell') && panel.includes('workspace = \'default\''), 'entry point preserved via wrapper')
ok(shell.includes('ws.nav.overview') && shell.includes('ws.nav.files'), 'nav uses i18n keys')

// ── 5. i18n parity + dash rule ──
console.log('── i18n ──')
const locales = ['en', 'fr', 'sw', 'yo'].map((l) => ({ l, j: JSON.parse(read(`lib/i18n/${l}.json`)) }))
const enKeys = Object.keys(locales[0].j).filter((k) => k.startsWith('ws.'))
ok(enKeys.length >= 60, `ws.* key set present (${enKeys.length})`)
for (const { l, j } of locales) {
  const missing = enKeys.filter((k) => !j[k])
  ok(missing.length === 0, `${l}.json has every ws.* key`)
}
const dashHit = locales.flatMap(({ l, j }) => enKeys.filter((k) => /—|–/.test(String(j[k]))).map((k) => `${l}:${k}`))
ok(dashHit.length === 0, `no dash separators in ws copy (${dashHit.join(',')})`)

// ── result ──
console.log(`\n═══ RESULT: ${pass} passed, ${fail} failed ═══`)
if (fail) { console.log('FAILED:', failures.join(' | ')); process.exit(1) }
