#!/usr/bin/env node
// ════════════════════════════════════════════════════════════════════
// test_v5320_card_system.mjs — v5.32.0: Dashboard / Profile / Community
// cards adopt the AI Settings card system. Static assertions on the
// shipped class strings + the preservation rules (status borders,
// controls, structural borders, AI Settings untouched).
// ════════════════════════════════════════════════════════════════════
import { readFileSync } from 'fs'

let pass = 0, fail = 0
const failures = []
const ok = (c, name) => { if (c) pass++; else { fail++; failures.push(name); console.error('  ✗', name) } }
const read = (p) => readFileSync(`/home/z/my-project/kivora/${p}`, 'utf8')

console.log('── dashboard ──')
const D = read('app/dashboard/page.jsx')
ok(!D.includes('bg-[#141414] border border-white/[0.06]'), 'old widget dialect fully removed')
ok((D.match(/bg-\[#0a0a0a\]\/80 backdrop-blur-xl rounded-3xl/g) || []).length >= 4, 'borderless tier (v5.39): glass surface, no boundary — goal cards/breakdowns/sessions')
ok(D.includes('<BentoList variant="ghost">') && (D.match(/ ghost \/>/g) || []).length === 4, 'ghost tier (v5.39): lists + stat tiles sit directly on the page')
ok(!D.includes('rounded-xl p-5') && D.includes('shadow-2xl'), 'page content ghost (v5.39); depth only in the modal tier')
ok((D.match(/border-t border-white\/5/g) || []).length >= 3, 'nested rows = divided glass list rows (v5.34 supersedes the interim #0c0c0c boxes)')
ok(D.includes("${msg.read ? '' : 'bg-red-950/10'}") && D.includes('bg-red-500 rounded-full'), 'unread status accent preserved (red tint + dot, v5.34 row form)')
ok(D.includes('bg-[#0c0c0c] border border-white/10 rounded-3xl w-full max-w-lg'), 'goal modal = modal tier (border + 3xl + shadow-2xl)')
ok(D.includes('hover:bg-[#111] transition-colors'), 'interactive rows use the AI Settings hover')
ok(!D.includes('hover:scale'), 'no aggressive hover animations')

console.log('── profile ──')
const P = read('app/profile/page.jsx')
ok(!P.includes('bg-[#141414] border border-white/[0.06]'), 'old dialect removed')
ok(P.includes('bg-gradient-to-br from-[#1a1a1a] to-[#0a0a0a] border border-white/10 rounded-3xl p-6 text-center shadow-2xl'), 'profile header = the AI Settings hero exactly')
ok((P.match(/bg-\[#0a0a0a\]\/80 backdrop-blur-xl border border-white\/5 rounded-3xl/g) || []).length >= 2 && P.includes("<BentoList"), 'section containers = glass (v5.34: lists via BentoList)')
ok(P.includes('border border-red-900/30 rounded-3xl p-6 mt-8'), 'danger card keeps its red status border on glass')
ok(P.includes('bg-red-950/20 border border-red-900/30 rounded-2xl p-4'), 'nested confirm card keeps red border')
ok(P.includes('bg-[#0a0a0a] border border-[#262626] rounded-xl px-4 py-2.5'), 'inputs keep their control shape')

console.log('── community ──')
const C = read('app/community/page.jsx')
ok(C.includes('bg-[#0c0c0c] rounded-2xl px-5 py-4 hover:bg-[#111] transition-colors shadow-lg shadow-black/40'), 'feed cards = Tier 3 borderless hover')
ok(C.includes('bg-[#0c0c0c] border border-white/10 rounded-3xl p-6 space-y-4'), 'post composer = distinct action surface')
ok(C.includes('bg-red-950/30 border border-red-900/40') && C.includes('bg-amber-950/30 border border-amber-900/40'), 'error/warning banners keep status borders')

console.log('── system rules ──')
const S = read('app/chat/ChatClient.jsx')
ok(S.includes('bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 rounded-3xl') && S.includes('rounded-3xl p-5 shadow-2xl'), 'AI Settings page untouched (glass vocabulary intact)')
const N = read('components/Navbar.jsx')
ok(N.includes('border-r border-[#181818]') && N.includes('border-b border-[#141414]/60'), 'sidebar + header structural borders kept')
ok(!read('components/chat/AIActionCard.jsx').includes('TODO'), 'shared components intact')

console.log(`\n═══ RESULT: ${pass} passed, ${fail} failed ═══`)
if (fail) { console.log('FAILED:', failures.join(' | ')); process.exit(1) }
