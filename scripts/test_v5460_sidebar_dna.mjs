#!/usr/bin/env node
// ════════════════════════════════════════════════════════════════════
// test_v5460_sidebar_dna.mjs — Sidebar DNA finalization:
// #0c0c0c unified sidebar surface (v5.57.1 — both drawers, seamless, no
// border), #161616 hover (no new greys), Research Red
// active (bg-red-400/10 text-red-400), full monochrome icons, spec
// typography, profile cards.
// v5.57.2 — secondary text/icon greys unified to the nav drawer's two
// source values: #737373 (icons + labels) and #404040 (headings +
// metadata). No new grey shades introduced.
// v5.57.3 — hover-only Research Red: sidebar nav rows default to the
// secondary grey #737373 and turn #F87171 (red-400) only while hovered,
// over the existing subtle red-tinted bg-red-400/10. Explore's
// route-active red is removed in both drawers (hover ≠ active); all
// other active states stay byte-identical.
// v5.57.4 — the same hover design extended to the chat sidebar's
// conversation rows (container tint, title, pin/star markers); selected
// conversation styling byte-identical, markers stay grey when selected.
// ════════════════════════════════════════════════════════════════════
import { readFileSync } from 'fs'
const R = '/home/z/my-project/kivora/'
let pass = 0, fail = 0
const failures = []
const ok = (c, name) => { if (c) pass++; else { fail++; failures.push(name); console.error('  ✗', name) } }
const read = p => readFileSync(R + p, 'utf8')
const CC = read('app/chat/ChatClient.jsx'), NB = read('components/Navbar.jsx'),
      HUB = read('components/SidebarSearchHub.jsx'), IC = read('components/Icons.jsx')

// ── §1 container ──
console.log('── §1 sidebar container ──')
ok(!CC.includes('bg-[#0f0f0f] ghost') && CC.includes('bg-[#0c0c0c] ghost-enter-shadow-left') && !CC.includes('bg-[#0a0a0a] ghost-enter-shadow-left'), 'chat sidebar: #0c0c0c unified bg, seamless (v5.57.1)')
ok((NB.match(/bg-\[#0c0c0c\] ghost-enter-shadow-left/g) || []).length === 2, 'both drawer asides: #0c0c0c unified bg, seamless (v5.57.1)')
ok(CC.includes('overscroll-behavior-contain min-h-0 mt-2">') && NB.includes('overscroll-behavior-contain min-h-0">'), 'chat list carries the restored mt-2 offset (v5.49 — drawer never had it)')

// ── §2 search pill ──
console.log('── §2 search pill ──')
ok(HUB.includes('w-full rounded-full bg-[#1a1a1a] border border-transparent py-3.5 pl-11 pr-4'), 'search input: full pill #1a1a1a py-2.5')
ok(HUB.includes('text-[#737373] pointer-events-none'), 'search icon = nav drawer icon grey #737373 (v5.57.2)')
ok(HUB.includes('text-sm text-[#737373] placeholder-[#404040] outline-none'), 'input text #737373 + placeholder #404040 = nav greys (v5.57.2)')
ok(!HUB.includes('bg-[#161616] border border-transparent py-3.5'), 'old #161616 tall pill gone')

// ── §3 hover + active ──
console.log('── §3 hover Research Red / active Research Red ──')
ok(NB.split("isActive ? 'bg-red-400/10 text-red-400' : 'text-[#737373] hover:text-red-400 hover:bg-red-400/10'").length - 1 === 2, 'drawer linkClass ×2 (minimal+normal): red active, hover-only Research Red (v5.57.3)')
ok(NB.includes("isActive('/dashboard')\n                ? 'bg-red-400/10 text-red-400'\n                : 'text-[#737373] hover:text-red-400 hover:bg-red-400/10'"), 'dashboard row: red active, hover-only Research Red (v5.57.3)')
ok(CC.includes("'bg-red-400/10' : 'hover:bg-red-400/10'"), 'conversation row: red active (byte-identical), red-tinted hover (v5.57.4)')
ok(CC.includes("? 'text-red-400'") && CC.includes("'text-[#737373] hover:text-red-400'"), 'conversation text: red-400 active, #737373 default, Research Red hover (v5.57.4)')
ok(!CC.includes('text-[#e5e7eb]'), 'old cool-grey #e5e7eb conversation title gone (v5.57.2)')
ok(CC.includes("settingsOpen\n                ? 'bg-red-400/10 text-red-400'\n                : 'text-muted hover:text-red-400 hover:bg-red-400/10'"), 'Settings: red open-state, hover-only Research Red (v5.57.3)')
ok(CC.includes('text-muted hover:text-red-400 hover:bg-red-400/10'), 'Explore: hover-only Research Red over the red-tinted bg (v5.57.3)')
ok(HUB.includes("? 'bg-red-400/10 text-red-400'"), 'filter pill active = Research Red token')
ok(!CC.includes('bg-[#2f2f2f]') && !CC.includes("hover:bg-[#1a1a1a] '"), 'old greys gone from sidebar rows')
ok(NB.includes('gap-2.5 px-4 py-2 rounded-none') && CC.includes('gap-2.5 px-4 py-2 rounded-none'), 'rows keep the pre-v5.46 gap rhythm + thinner py-2 red hover (v5.49)')

// ── §4 monochrome icons ──
console.log('── §4 monochrome icons ──')
ok(!HUB.includes('yellow-400') && !CC.includes('text-[#facc15] shrink-0'), 'no yellow star anywhere in sidebar')
ok(HUB.includes("className=\"text-[#737373] shrink-0\""), 'Starred pill star = nav icon grey #737373 (v5.57.2)')
ok((CC.match(/align-middle text-\[#737373\] group-hover:text-red-400 shrink-0/g) || []).length === 2 && !CC.includes('align-middle text-gray-500'), 'history pin/star markers: #737373 default, Research Red on row hover (v5.57.4)')
ok(CC.includes('className="shrink-0 text-[#737373] group-hover:text-red-400"'), 'compass = nav icon grey #737373, hover-only Research Red (v5.57.3)')
ok(!CC.includes('text-[#FF3366]" />') || !CC.includes('IconCompass'), 'no stray #FF3366 on the compass')
ok(IC.includes('export function IconDotsHorizontal'), 'IconDotsHorizontal exists')
ok((NB.match(/IconDotsHorizontal/g) || []).length === 0 && (CC.match(/<IconDotsHorizontal size=\{18\} strokeWidth=\{2\.2\} \/>/g) || []).length === 1, 'dots retired from the profile cards (v5.49); the single use is the Memory Summary overlay trigger (v5.51, size 18 since v5.57)')

// ── §5 typography ──
console.log('── §5 typography ──')
ok(CC.includes('text-[10px] font-bold text-[#404040] uppercase tracking-widest px-4 mb-1'), 'section headers: 10px bold tracking-widest, metadata grey #404040 (v5.57.2)')
ok(CC.includes('text-left px-4 py-2 text-[14px] transition-colors truncate'), 'row text: 14px + truncate + thinner py-2 (v5.49)')
ok(CC.includes('overscroll-behavior-contain min-h-0 mt-2">'), 'list container mt-2 restored (v5.49)')

// ── §6 profile cards ──
console.log('── §6 profile cards ──')
ok(NB.includes('flex items-center gap-2 px-4 py-3 rounded-none transition-colors ${') && !NB.includes('mx-2 flex items-center gap-3 bg-[#161616]'), 'drawer profile back to the plain row (v5.49)')
ok(CC.includes('justify-center transition-colors rounded-none hover:bg-[#1a1a1a] px-4 py-1.5'), 'chat profile back to the plain avatar link (v5.49)')
ok(!CC.includes("{creditsPlan || 'Free'}"), 'plan label retired with the card (v5.49)')
ok(!CC.includes('text-[10px] font-bold uppercase tracking-wide text-gray-500'), 'plan label styling retired (v5.49)')
ok(!CC.includes('mx-2 flex items-center gap-3 bg-[#161616] border border-white/5 rounded-xl p-2'), 'floating card avatar row gone (v5.49)')
ok(CC.includes('data-tour') === false || NB.includes('data-tour="nav-profile"'), 'tour anchor kept on drawer card')

console.log('\n── §7 v5.57.2 grey unification ──')
ok(!CC.includes('text-[#2e2e2e]'), 'empty-state off-system #2e2e2e gone (v5.57.2)')
ok((CC.match(/text-caption text-\[#404040\] px-4 pt-2/g) || []).length === 2, 'empty states = muted2 metadata grey #404040 (v5.57.2)')
ok(HUB.includes("'bg-[#161616] text-[#737373] hover:bg-[#222]'"), 'filter pill label = nav label grey #737373 (v5.57.2)')
ok(!HUB.includes('gray-'), 'search hub fully off the cool grey family (v5.57.2)')
ok(CC.includes("? 'bg-red-400/10 text-red-400'") && HUB.includes("? 'bg-red-400/10 text-red-400'"), 'red accents byte-identical (v5.57.2)')
ok(CC.includes("'text-muted hover:text-red-400 hover:bg-red-400/10'"), 'Explore/Settings labels still carry muted=#737373 token (v5.57.3)')

// ── §8 v5.57.3 hover-only Research Red ──
console.log('── §8 hover-only Research Red (v5.57.3) ──')
ok(NB.includes("const isActive = href === '/explore' ? false : active"), 'Explore route-active red disabled in the nav drawer (hover ≠ active)')
ok(!CC.includes("pathname === '/explore'") && !NB.includes("pathname === '/explore'"), 'no route-conditional red left on any Explore row')
ok(NB.split('hover:text-red-400 hover:bg-red-400/10').length - 1 === 3, 'nav drawer: exactly 3 hover-red rows (linkClass ×2 + dashboard)')
ok(CC.split('hover:text-red-400 hover:bg-red-400/10').length - 1 === 2, 'chat drawer: exactly 2 hover-red rows (Explore link + Settings)')
ok(NB.split("? 'bg-red-400/10 text-red-400'").length - 1 === 3, 'nav drawer active states byte-identical (linkClass ×2 + dashboard)')
ok(CC.split("? 'bg-red-400/10 text-red-400'").length - 1 === 1, 'chat drawer active state byte-identical (Settings open)')
ok(NB.split('text-sm text-[#737373] hover:text-white hover:bg-[#161616] transition-colors font-medium').length - 1 === 2, 'currency/language control rows keep their white hover (not nav items)')
ok(CC.split("'text-[#737373] hover:text-white'").length - 1 === 0, 'conversation titles: white hover retired (v5.57.4)')
ok(!CC.includes("'bg-red-400/10' : 'hover:bg-[#161616]'"), 'conversation rows: #161616 row hover retired (v5.57.4)')
ok(NB.includes('hover:bg-red-400/10') && CC.includes('hover:bg-red-400/10'), 'hover bg = the existing subtle red-tinted bg-red-400/10 token')
ok(!NB.includes("active ? 'bg-red-400/10 text-red-400' : 'text-[#737373] hover:text-white"), 'old route-active + white-hover linkClass string gone')

// ── §9 v5.57.4 conversation rows hover Research Red ──
console.log('── §9 conversation-row hover Research Red (v5.57.4) ──')
ok(CC.includes("s.id === sessionId ? 'bg-red-400/10' : 'hover:bg-red-400/10'"), 'row container: selected tint byte-identical, hover = the same red tint')
ok(CC.split("'text-[#737373] hover:text-red-400'").length - 1 === 1, 'row title: grey default + Research Red hover, selected branch untouched')
ok(CC.split('hover:bg-red-400/10').length - 1 === 3, 'chat drawer: exactly 3 red-tinted hovers (Explore + Settings + conversation rows)')
ok((CC.match(/text-\[#737373\] group-hover:text-red-400 shrink-0/g) || []).length === 2, 'pin/star markers follow the row hover (group-hover), stay grey when selected')

console.log(`\n═══ RESULT: ${pass} passed, ${fail} failed ═══`)
if (fail) { console.log('FAILED:', failures.join(' | ')); process.exit(1) }
