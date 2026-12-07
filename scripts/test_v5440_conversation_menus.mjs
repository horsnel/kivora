#!/usr/bin/env node
// ════════════════════════════════════════════════════════════════════
// test_v5440_conversation_menus.mjs — hold-menu hardening + the two
// conversation menus rebuilt on the compact Currency DNA.
// ════════════════════════════════════════════════════════════════════
import { readFileSync } from 'fs'
const R = '/home/z/my-project/kivora/'
let pass = 0, fail = 0
const failures = []
const ok = (c, name) => { if (c) pass++; else { fail++; failures.push(name); console.error('  ✗', name) } }
const read = p => readFileSync(R + p, 'utf8')
const CC = read('app/chat/ChatClient.jsx'), RP = read('app/research/page.jsx'),
  DC = read('components/DeleteConfirmCard.jsx')

// ── §1 Hold-menu open paths are hardened (the "not appearing" bug) ──
console.log('── §1 Hold-menu hardening ──')
ok(CC.includes("// v5.44 — the menu must open no matter what the meta/title shapes do"), 'chat hold timer wrapped in try/catch')
ok(CC.includes("[chat] conversation hold menu failed to open:"), 'chat failure is logged, not silent')
ok(RP.includes('// v5.44 — never let a geometry hiccup swallow the menu'), 'research hold timer wrapped in try/catch')
ok(RP.includes('[research] hold menu failed to position:'), 'research failure logs + still opens the menu')
ok(CC.includes('top: Math.max(8, Math.min(sessionPressRef.current.y'), 'chat card anchored at the hold point (clamped)')

// ── §2 Task 1: Chat Conversation Menu = compact DNA popover ──
console.log('── §2 Chat Conversation Menu rebuilt ──')
ok(!CC.includes('max-w-[360px] bg-[#141414]'), 'giant modal container gone')
ok(!CC.includes('What would you like to do with this conversation?'), 'subtitle text deleted')
ok(CC.includes('<div className="fixed inset-0 z-[998]" onPointerDown={closeSessionAction}'), 'outside-tap catcher is transparent (no dimming — popover, not modal)')
ok(CC.includes("hush-pop fixed z-[999] w-48 bg-[#141414] border border-[#262626] rounded-xl shadow-2xl py-1 overflow-hidden") && CC.includes('w-64 bg-[#141414] rounded-2xl shadow-2xl'), 'popover container: w-48 DNA menu + v5.50 w-64 seamless rename card')
ok(!CC.includes('<h3 className="text-body text-white font-semibold leading-snug mb-1.5 truncate"'), 'conversation title (as heading) deleted')
ok(!CC.includes('w-full h-10 rounded-xl border border-[#2a2a2a] bg-[#1a1a1a]'), 'massive h-10 button rows deleted')
ok((CC.match(/w-full flex items-center px-3 py-2\.5 text-\[13px\] text-\[#737373\] hover:text-white hover:bg-\[#1a1a1a\] transition-colors text-left/g) || []).length >= 4, 'DNA rows at 13px (menu; rename view is now the v5.50 compact card)')
ok(CC.includes('w-full flex items-center px-3 py-2.5 text-[13px] text-red-500 hover:bg-red-500/10 transition-colors text-left'), 'Delete row on the danger spec')
ok(!CC.includes('className="hush-pop fixed z-[999] w-48 bg-[#141414] border border-[#262626] rounded-xl shadow-2xl py-1 overflow-hidden"\n            style={{ top: sessionAction.top, left: sessionAction.left }}\n          >\n            <div'), 'no header div inside the popover')
ok(!CC.includes('bg-[#FF3366]/12 border border-[#FF3366]/25'), 'top icon chip deleted')
ok(CC.includes('onClick={shareSession}'), 'Share row wired')
ok(CC.includes('deleteSession(sid)'), 'Delete row routes through the confirm gate')

// ── §3 Task 2: Delete Confirmation = compact DNA card ──
console.log('── §3 Delete Confirmation Card rebuilt ──')
ok(DC.includes('w-64 bg-[#141414] rounded-2xl shadow-2xl overflow-hidden') && DC.includes('{title &&') && DC.includes('{message &&'), 'compact seamless card with title/warning slots (v5.50)')
ok(!DC.includes('IconClose') && DC.includes('hover:bg-white/5'), 'Cancel: transparent button (v5.50)')
ok(DC.includes('bg-red-500 text-white text-[13px] font-semibold'), 'Delete CTA: solid red-500 (v5.50)')
ok(DC.includes('hover:bg-red-400'), 'Delete CTA: red-400 hover (v5.50)')
ok(DC.includes('title,'), 'title prop present — the card asks before it deletes (v5.50)')
ok(!DC.includes('border-b') && !DC.includes('h-px'), 'seamless: no divider lines')
ok(DC.includes("if (e.key === 'Escape')"), 'Escape cancels')
ok(DC.includes('e.target === e.currentTarget'), 'outside tap cancels')
ok(CC.includes('<DeleteConfirmCard') && RP.includes('<DeleteConfirmCard'), 'both call sites use the compact card')
ok(CC.includes("import ConfirmDialog from '@/components/ConfirmDialog'"), 'Danger Zone Clear-all-data keeps the full ConfirmDialog (account-level confirm)')
ok(read('components/ConfirmDialog.jsx').includes('export default'), 'shared ConfirmDialog component untouched for other flows')

// ── §4 Colour discipline ──
console.log('── §4 Colour discipline ──')
ok(!DC.includes('#FF3366'), 'no pink in the delete card')
ok((RP.match(/text-red-500 hover:bg-red-500\/10/g) || []).length >= 1, 'research pill danger row on the spec (confirm card carries its own)')
ok(read('components/BrowserApp.jsx').includes("item.on ? 'text-[#FF3366]'"), 'browser identity untouched (reference)')

console.log(`\n═══ RESULT: ${pass} passed, ${fail} failed ═══`)
if (fail) { console.log('FAILED:', failures.join(' | ')); process.exit(1) }
