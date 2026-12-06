#!/usr/bin/env node
// ════════════════════════════════════════════════════════════════════
// test_v5480_composer_workspace.mjs — composer control swap, Add-Context
// ghost bottom sheet, full-screen Workspace overlay, Platform Red sweep.
// ════════════════════════════════════════════════════════════════════
import { readFileSync } from 'fs'
import { globSync } from 'node:fs'
const R = '/home/z/my-project/kivora/'
let pass = 0, fail = 0
const failures = []
const ok = (c, name) => { if (c) pass++; else { fail++; failures.push(name); console.error('  ✗', name) } }
const read = p => readFileSync(R + p, 'utf8')
const CC = read('app/chat/ChatClient.jsx'), SH = read('components/workspace/WorkspaceShell.jsx'),
      HOME = read('components/workspace/WorkspaceHome.jsx')

// ── §1 the swap ──
console.log('── §1 composer swap ──')
ok(CC.includes('data-workspace-pill="true"') && CC.includes("onClick={() => setWsOpen(true)}\n                data-workspace-pill=\"true\""), 'folder pill in the context bar (was Add Context)')
ok(CC.includes('data-workspace-pill="true"') && /data-workspace-pill[\s\S]{0,800}t\('ws.title'\)/.test(CC), 'workspace pill labelled with ws.title')
ok(/chat-toolbar-btn \$\{ctxMenuOpen \? 'chat-toolbar-btn-active' : ''\}\`[\s\S]{0,200}data-context-add="true"/.test(CC), '@ Add Context in the toolbar (was folder) + active state')
ok(!CC.includes('v5.27 — Workspace: files the AI creates persist here'), 'old toolbar folder button gone')
ok(!CC.includes('data-context-menu="true"'), 'inline dropdown gone (replaced by sheet)')

// ── §2 ghost bottom sheet ──
console.log('── §2 Add-Context ghost sheet ──')
ok(CC.includes('const [ctxSheetMounted, setCtxSheetMounted] = useState(false)'), 'sheet latch state')
ok(CC.includes('if (ctxMenuOpen) setCtxSheetMounted(true)'), 'latch effect (model-sheet pattern)')
ok(/ctxSheetMounted && \(\s*<div\s*className="chat-sheet-backdrop"\s*style=\{\{ opacity: ctxMenuOpen/.test(CC), 'backdrop gated by ctxMenuOpen')
ok(/chat-sheet-wrap"\s*style=\{\{ transform: ctxMenuOpen \? 'translateY\(0\)' : 'translateY\(110%\)'/.test(CC), 'slide-up wrap (translateY 110% ↔ 0)')
ok(CC.includes('<div className="chat-dd-title">{t(\'chat.context.add\')}</div>'), 'sheet titled like the model selector')
ok(/chat-dd-title.{0,80}chat\.context\.add[\s\S]{0,2500}data-context-file/.test(CC), 'workspace file list inside the sheet')
ok(/data-context-upload="true"[\s\S]{0,200}chat-dd-action-circle/.test(CC), 'upload action in chat-dd-actions')
ok(/chat-dd-action[^]*?IconCheck size=\{18\}[^]*?chat\.dd\.done/.test(CC), 'Done action closes the sheet')

// ── §3 full-screen workspace overlay ──
console.log('── §3 workspace overlay ──')
ok(SH.includes('fixed inset-0 z-[9996]'), 'overlay container: fixed inset-0')
ok(SH.includes('relative w-full sm:max-w-3xl mx-0 sm:mx-4 h-full sm:h-[96dvh] sm:mb-[2dvh] flex flex-col rounded-none sm:rounded-3xl bg-[#0c0c0c] border-0 sm:border sm:border-white/5'), 'card: full-screen mobile, rounded-3xl border-white/5 desktop')
ok(/onClick=\{onClose\}[\s\S]{0,200}aria-label=\{t\('common.back'\)\}/.test(SH), 'back arrow returns to chat')
ok(/w-8 h-8 rounded-xl bg-red-600\/10 border border-red-600\/20[\s\S]{0,320}text-red-600/.test(SH), 'folder icon: red-600 chip')
ok(!SH.includes('M6 18L18 6M6 6l12 12'), 'X close removed (back arrow owns it)')
ok(!SH.includes('hidden sm:flex'), 'desktop rail removed')
ok(!SH.includes('sm:hidden'), 'tab bar no longer mobile-only')
ok((SH.match(/bg-red-400\/10 text-red-400/g) || []).length === 1, 'tab active = Research Red')

// ── §4 platform red sweep ──
console.log('── §4 color unification ──')
const ws = globSync(R + 'components/workspace/*.jsx')
let dirty = ws.filter(f => read(f.replace(R, '')).includes('FF3366'))
ok(dirty.length === 0, `zero #FF3366 across ${ws.length} workspace files${dirty.length ? ' (left: ' + dirty + ')' : ''}`)
ok(/bg-red-600[\s\S]{0,80}hover:bg-red-500/.test(HOME), 'Create new = bg-red-600 hover:bg-red-500')
ok(SH.includes('focus:border-red-400/60'), 'search focus border unified')
ok(CC.includes('data-context-add') , 'context-add identifier kept for pins')

console.log(`\n═══ RESULT: ${pass} passed, ${fail} failed ═══`)
if (fail) { console.log('FAILED:', failures.join(' | ')); process.exit(1) }
