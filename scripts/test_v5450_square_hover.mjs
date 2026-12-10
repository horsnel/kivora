#!/usr/bin/env node
// ════════════════════════════════════════════════════════════════════
// test_v5450_square_hover.mjs — the sidebar hover system:
// px-0 containers, rounded-none rows, px-4 py-3, edge-to-edge
// hover:bg-[#1a1a1a], monochrome history-list icons.
// ════════════════════════════════════════════════════════════════════
import { readFileSync } from 'fs'
const R = '/home/z/my-project/kivora/'
let pass = 0, fail = 0
const failures = []
const ok = (c, name) => { if (c) pass++; else { fail++; failures.push(name); console.error('  ✗', name) } }
const read = p => readFileSync(R + p, 'utf8')
const CC = read('app/chat/ChatClient.jsx'), NB = read('components/Navbar.jsx')

// ── §1 Rule 1: containers have NO horizontal padding ──
console.log('── §1 px-0 containers ──')
ok(NB.includes('overscroll-behavior-contain min-h-0">\n        <div className="space-y-0.5">\n          <NavLinks'), 'nav drawer links container px-0')
ok(NB.includes('<div className="pb-1.5 shrink-0 space-y-0.5">'), 'currency/language container px-0')
ok(NB.includes('<div className="py-2.5 border-t border-[#181818] space-y-1 shrink-0">'), 'auth section container px-0')
ok(CC.includes('overscroll-behavior-contain min-h-0 mt-2">'), 'conversation list container mt-2 restored (v5.49)')
ok(CC.includes('<div className="pt-2.5 pb-[max(10px,env(safe-area-inset-bottom))] border-t'), 'chat settings container px-0')
ok(CC.includes('<div className="shrink-0">\n          <Link\n            href="/explore"'), 'Explore container px-0')

// ── §2 Rules 2-4: square rows, px-4 py-3, edge-to-edge hover ──
console.log('── §2 square px-4 py-3 rows, hover #1a1a1a ──')
ok(NB.includes('flex items-center gap-2.5 px-4 py-2 rounded-none text-sm font-medium transition-colors'), 'drawer nav links: pre-v5.46 gap-2.5 rhythm, thinner py-2 (v5.49)')
ok(NB.includes('w-full flex items-center gap-2 px-4 py-2 rounded-none text-sm text-[#737373] hover:text-white hover:bg-[#161616] transition-colors font-medium'), 'currency + language triggers: gap-2 restored, #161616 hover (v5.49)')
ok(NB.includes('gap-2 px-4 py-2 rounded-none text-sm transition-colors font-medium'), 'dashboard row: gap-2 restored (v5.49)')
ok(NB.includes('flex items-center gap-2 px-4 py-3 rounded-none transition-colors ${') && !NB.includes('mx-2 flex items-center gap-3 bg-[#161616]'), 'profile row: plain full-width link restored (v5.49)')
ok(CC.includes('flex items-center gap-2.5 px-4 py-2 rounded-none text-sm font-medium transition-colors'), 'Explore link: gap-2.5 restored, thinner py-2 (v5.49)')
ok(CC.includes('group relative flex items-center rounded-none transition-colors'), 'conversation rows: square')
ok(CC.includes("'bg-red-400/10' : 'hover:bg-[#161616]'"), 'conversation: Research Red active, #161616 hover (v5.46)')
ok(CC.includes('flex-1 min-w-0 text-left px-4 py-2 text-[14px] transition-colors truncate'), 'conversation row button: 14px text, thinner py-2 (v5.49)')
ok(CC.includes('w-full flex items-center gap-2.5 px-4 py-2 rounded-none text-sm transition-colors font-medium'), 'Settings row: gap-2.5 restored, thinner py-2 (v5.49)')
ok(CC.includes('justify-center transition-colors rounded-none hover:bg-[#1a1a1a] px-4 py-1.5') && !CC.includes('mx-2 flex items-center gap-3 bg-[#161616]'), 'floating avatar link restored (v5.49 — card removed)')
ok(NB.includes('w-full flex items-center justify-between px-4 py-3 text-sm hover:bg-[#1a1a1a] transition-colors'), 'currency/language popup rows: square px-4 py-3')

// ── §3 Rule 5: monochrome list icons ──
console.log('── §3 monochrome list icons ──')
ok(!CC.includes('text-[#facc15]'), 'no yellow star anywhere in chat history list')
ok(CC.includes('mr-1 align-middle text-gray-500 shrink-0'), 'pin + star markers = gray-500')
ok(CC.includes("pathname === '/explore' ? 'text-red-400' : 'text-gray-400 group-hover:text-white'"), 'Explore compass = Research Red ONLY when /explore is active, gray-400 otherwise (v5.56 user spec)')

// ── §4 old treatments gone ──
console.log('── §4 old treatments gone ──')
ok(!CC.includes('group relative flex items-center rounded-full transition-colors'), 'no pill-shaped conversation rows (settings toggles stay pill by design)')
ok(!CC.includes("hover:bg-[#2f2f2f]'"), 'old #2f2f2f hover gone (active state only)')
ok(!NB.includes('px-3 py-2 rounded-lg text-sm font-medium transition-colors'), 'drawer rounded-lg rows gone')
ok(!NB.includes('px-3 py-2 text-sm hover:bg-[#1a1a1a]'), 'old currency row rhythm gone')
ok(CC.includes("text-[#e5e7eb] hover:text-white"), 'conversation text colours untouched')

console.log(`\n═══ RESULT: ${pass} passed, ${fail} failed ═══`)
if (fail) { console.log('FAILED:', failures.join(' | ')); process.exit(1) }
