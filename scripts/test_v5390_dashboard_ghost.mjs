#!/usr/bin/env node
// ════════════════════════════════════════════════════════════════════
// test_v5390_dashboard_ghost.mjs — v5.39.0 Dashboard 80/20:
// most content directly on the page (ghost), only complex/featured
// modules keep a subtle glass surface (borderless).
// ════════════════════════════════════════════════════════════════════
import { readFileSync } from 'fs'
let pass = 0, fail = 0
const failures = []
const ok = (c, name) => { if (c) pass++; else { fail++; failures.push(name); console.error('  ✗', name) } }
const read = (p) => readFileSync(`/home/z/my-project/kivora/${p}`, 'utf8')
const B = read('components/bento.jsx'), D = read('app/dashboard/page.jsx'), P = read('app/profile/page.jsx')

console.log('── §1 bento variants: defaults byte-identical (Profile/AI-Settings vocabulary) ──')
ok(B.includes('bg-gradient-to-br from-[#1a1a1a] to-[#0a0a0a] border border-white/10 rounded-3xl p-5 shadow-2xl relative overflow-hidden'), 'BentoHero glass default unchanged')
ok(B.includes('bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 rounded-3xl p-4 flex flex-col items-center justify-center gap-2'), 'BentoTile glass default unchanged')
ok(B.includes('bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 rounded-3xl p-5 shadow-lg'), 'BentoCard glass default unchanged')
ok(B.includes('bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 rounded-3xl overflow-hidden shadow-2xl'), 'BentoList glass default unchanged')
ok(B.includes("variant = 'glass'") && B.includes("if (variant === 'ghost')"), 'controlled variants present (default = glass)')
ok(P.includes('<BentoList className="mt-8">'), 'Profile still consumes the default glass list')

console.log('── §2 Ghost tier (dashboard content on the page) ──')
ok((D.match(/ ghost \/>/g) || []).length === 4, 'all 4 stat tiles ghosted (simple statistics)')
ok(D.includes('flex gap-1 p-1 rounded-2xl mb-6 overflow-x-auto scrollbar-hide'), 'tab bar ghosted: nav on the page')
ok(!D.includes('backdrop-blur-xl border border-white/5 p-1 rounded-2xl'), 'tab bar glass container removed')
ok((D.match(/className="p-5"/g) || []).length >= 4, 'activity stats + subject chips ghosted (p-5, no surface)')
ok(D.includes('className="p-4"'), 'tools category stats ghosted')
ok((D.match(/<BentoList variant="ghost">/g) || []).length === 3, 'saved/chats/messages lists ghosted (rows + hairlines kept)')
ok(D.includes('p-8 text-center') && !D.includes('border-white/5 rounded-3xl p-8'), 'goals empty state ghosted')
ok(D.includes('<div className="text-center py-16">'), 'Empty component already ghost — unchanged')
ok(!D.includes('skeleton border border-white/5'), 'skeletons borderless (transient states match the layout)')

console.log('── §3 Borderless tier (featured/complex modules keep a subtle surface) ──')
ok(D.includes('<BentoHero variant="restrained"'), 'study-streak hero: restrained (gradient kept, boundary + heavy depth dropped)')
ok(D.includes('<BentoCard variant="borderless">'), 'weekly heatmap: borderless glass')
ok((D.match(/bg-\[#0a0a0a\]\/80 backdrop-blur-xl rounded-3xl/g) || []).length >= 4, 'goal cards / tool breakdown / categories / sessions: glass without border+shadow')

console.log('── §4 Functionality + identity preservation ──')
ok(D.includes('requestDelete(\'save\'') && D.includes('requestDelete(\'goal\'') && D.includes('requestDelete(\'message\''), 'all three delete flows intact')
ok(D.includes("<ConfirmDialog") && D.includes("t('common.delete_confirm_action')"), 'delete confirmation still the shared ConfirmDialog (v5.38 red-500 rules)')
ok(D.includes('hover:text-red-400'), 'ordinary delete affordances keep the v5.38 coral treatment')
ok(D.includes('<CreditPill />'), 'CreditPill untouched')
ok(D.includes("${msg.read ? '' : 'bg-red-950/10'}") && D.includes('bg-red-500 rounded-full'), 'unread message accent intact')
ok(D.includes('bg-[#141414] border border-[#262626] p-1 rounded-lg'), 'activity range selector: control surface kept (interaction boundary)')
ok(D.includes('bg-[#0c0c0c] border border-white/10 rounded-3xl w-full max-w-lg'), 'goal modal: modal tier untouched')
ok(D.includes('onClick={() => toggleMilestone(goal.id, mi)}') && D.includes('heatmapData.map((week, wi) =>'), 'milestones + heatmap intact')
ok(D.includes('hover:bg-[#111] transition-colors group'), 'saved-row hover intact')
ok(D.includes("tab === tabItem.id ? 'bg-white/5 text-white'"), 'active tab pill affordance kept')

console.log('── §5 Responsive structure unchanged ──')
ok(D.includes('max-w-5xl mx-auto px-4 py-10'), 'desktop width + mobile gutter unchanged')
ok(D.includes('grid-cols-2 sm:grid-cols-3') && D.includes('lg:grid-cols-5'), 'tile row breakpoints unchanged')
ok(D.includes('grid-cols-1 sm:grid-cols-3') && D.includes('lg:grid-cols-2'), 'activity stat/breakdown breakpoints unchanged')

console.log(`\n═══ RESULT: ${pass} passed, ${fail} failed ═══`)
if (fail) { console.log('FAILED:', failures.join(' | ')); process.exit(1) }
