#!/usr/bin/env node
// ════════════════════════════════════════════════════════════════════
// test_v5380_destructive.mjs — v5.38.0 two-level destructive colours
// + explore card menus + research card options.
// References: Profile Danger Zone (bg-red-950/30 border-red-900/40
// text-red-400) = ordinary inline deletes; AI Settings "Clear all
// data" red (red-500 = #ef4444) = solid destructive confirmations.
// v5.42: action-card Delete rows (history pill etc.) = red-500 text +
// red-500/10 hover per the Currency-DNA danger spec.
// ════════════════════════════════════════════════════════════════════
import { readFileSync } from 'fs'
let pass = 0, fail = 0
const failures = []
const ok = (c, name) => { if (c) pass++; else { fail++; failures.push(name); console.error('  ✗', name) } }
const read = (p) => readFileSync(`/home/z/my-project/kivora/${p}`, 'utf8')
const W = (f) => read(`components/workspace/${f}.jsx`)

console.log('── §1 Reference implementations untouched ──')
const P = read('app/profile/page.jsx')
ok(P.includes('bg-red-950/30 border border-red-900/40 hover:bg-red-950/50 text-red-400'), 'Profile Delete Account: reference treatment intact')
const C = read('app/chat/ChatClient.jsx')
ok(C.includes('active:bg-red-500/10 transition-colors text-red-500'), 'AI Settings Clear all data row: red-500 intact')

console.log('── §2 Confirmation dialogs: red-500 + white text ──')
const CD = read('components/ConfirmDialog.jsx')
ok(!CD.includes('FF3366'), 'ConfirmDialog: zero pink left')
ok(CD.includes('bg-red-500 text-caption text-white font-semibold hover:bg-red-400'), 'confirm button: red-500 bg + white text + red-400 hover (v5.50)')
ok(!CD.includes('rounded-full bg-red-500/10') && !CD.includes('stroke="#ef4444"'), 'warning chip retired with the v5.50 compact seamless card')
ok(CD.includes("confirmLabel || 'Delete'"), 'ConfirmDialog structure unchanged')

console.log('── §3 Ordinary deletes: Profile treatment everywhere ──')
const F = W('WorkspaceFiles'), T = W('WorkspaceTasks'), D = W('WorkspaceDocuments'), PR = W('WorkspaceProjects')
ok(F.includes("bg-red-950/30 border border-red-900/40 text-[11.5px] text-red-400 font-semibold hover:bg-red-950/50"), 'Files bulk delete button: Profile treatment')
ok(F.includes('hover:border-red-900/40 hover:text-red-400'), 'Files empty-trash hover: Profile hover')
ok(F.includes("bg-red-950/30 border-red-900/40 text-red-400"), 'Files trash-mode chip: Profile treatment')
ok(F.includes('hover:text-red-400 hover:bg-white/[0.07]'), 'Files row delete icon hover: coral')
ok(T.includes('hover:text-red-400') && D.includes('hover:text-red-400') && PR.includes('hover:text-red-400'), 'Tasks/Documents/Projects delete hovers: coral')
ok(C.includes('text-red-500 hover:bg-red-500/10 transition-colors text-left'), 'conversation Delete row: red-500 danger spec (v5.44 DNA card; coral Profile tier superseded for action-card deletes)')
const B = read('components/BrowserApp.jsx')
ok((B.match(/hover:text-red-400/g) || []).length >= 2, 'Browser clear-history + remove-bookmark hovers: coral')
const R = read('app/research/page.jsx')
ok(R.includes('text-red-500 hover:bg-red-500/10'), 'research pill Delete row: red-500 + red-500/10 hover (v5.42 Currency-DNA danger spec supersedes the coral tier for action-card delete rows)')

console.log('── §4 Untreated roles preserved ──')
ok(T.includes("urgent: '#ef4444'"), 'task urgent priority: danger red (v5.48 — pink #FF3366 eliminated from the Workspace)')
ok(C.includes('tint: \'#FF3366\'') || C.includes("'#FF3366'"), 'chat accents: untouched')
ok(read('components/NoticeCard.jsx').includes('bg-[#FF3366]'), 'NoticeCard explore CTA: untouched (non-destructive)')
ok(C.includes('from-[#FF3366]/45'), 'Image Generation card: protected identity intact')
ok(C.includes('h-9 px-3 rounded-xl bg-white text-black text-[13px] font-semibold') && C.includes('commitSessionRename'), 'rename view: Save is a solid white CTA (v5.50 compact card) — not a destructive surface')

console.log('── §5 Explore card menus (same OutputMenu card as opportunities) ──')
const E = read('app/explore/page.jsx')
ok(E.includes("import OutputMenu from '@/components/OutputMenu'"), 'explore imports the shared OutputMenu')
ok(E.includes('function exploreCardAsText(') && E.includes('exploreCardAsText(card)'), 'copy text helper wired')
ok(E.includes('<div key={card.slug} className="relative">'), 'card wrapped (menu is a sibling, no nested buttons)')
ok(E.includes('shareData={() => ({') && E.includes('`/explore/${card.slug}`'), 'share row: card slug link')
ok(E.includes("title={t('menu.actions')}") && E.includes("copyLabel={t('common.copy')}") && E.includes("shareLabel={t('menu.share')}"), 'same menu labels as the opportunity card')
ok(!/formats={/.test(E.split('OutputMenu')[1] || ''), 'no export formats on explore cards (Copy + Share rows only)')

console.log('── §6 Research card options ──')
ok(R.includes('IconCopy }') || R.includes(', IconCopy }'), 'IconCopy imported')
ok(R.includes('<span className="flex-1">Copy query</span>') && R.includes('<span className="flex-1">Open research</span>'), 'Copy + Open rows added to the pill menu (v5.43 flex-1 DNA)')
ok(R.includes('<span className="flex-1">Delete research</span>'), 'existing Delete row preserved (v5.43 flex-1 DNA)')
ok(R.includes("onClick={() => { setMenuOpen(false); onLoad(item) }}"), 'Open row loads the research item')

console.log(`\n═══ RESULT: ${pass} passed, ${fail} failed ═══`)
if (fail) { console.log('FAILED:', failures.join(' | ')); process.exit(1) }
