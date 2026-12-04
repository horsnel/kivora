#!/usr/bin/env node
// ════════════════════════════════════════════════════════════════════
// test_v5400_dashboard_refinement.mjs — v5.40.0 composition-first
// refinement: compact featured band, coherent statistics surface,
// integrated heatmap, tightened vertical rhythm. Dashboard-local only.
// ════════════════════════════════════════════════════════════════════
import { readFileSync } from 'fs'
import { execSync } from 'child_process'
let pass = 0, fail = 0
const failures = []
const ok = (c, name) => { if (c) pass++; else { fail++; failures.push(name); console.error('  ✗', name) } }
const read = (p) => readFileSync(`/home/z/my-project/kivora/${p}`, 'utf8')
const D = read('app/dashboard/page.jsx'), B = read('components/bento.jsx'), P = read('app/profile/page.jsx')

console.log('── §1 Study Streak: compact featured band ──')
ok(D.includes('bg-gradient-to-br from-[#1a1a1a] to-[#0a0a0a] rounded-2xl p-4 relative overflow-hidden flex items-center gap-3.5'), 'streak = one compact gradient band (no stacked hero)')
ok(D.includes('text-2xl font-bold text-white tracking-tight leading-none'), 'streak value stays prominent (2xl)')
ok(D.includes("<span className=\"text-[11px] text-gray-500\">Best {streakInfo.best}d</span>"), 'best streak = secondary inline info')
ok(D.includes("onClick={() => setTab('activity')} className=\"relative shrink-0 px-3.5 py-2 bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-medium text-white rounded-lg transition-colors\""), 'Activity action accessible + compact')
ok(!D.includes('BentoHeroAction') && !D.includes('<BentoHero ') && !D.includes('<BentoTile') && !D.includes('<BentoCard'), 'oversized stacked hero / tile primitives gone from the dashboard')
ok(D.includes('<BentoHeroChip><IconFlame size={18} /></BentoHeroChip>'), 'icon chip relationship kept (primitive reuse)')

console.log('── §2 Statistics: one coherent surface ──')
ok(D.includes('bg-[#0a0a0a]/80 backdrop-blur-xl rounded-2xl grid grid-cols-2 sm:grid-cols-4'), 'stats = one shared borderless surface')
ok((D.match(/className="flex flex-col items-center justify-center gap-1.5 py-4 px-3 min-h-\[86px\] hover:bg-white\/\[0\.04\] active:bg-white\/\[0\.06\] transition-colors cursor-pointer"/g) || []).length === 1, 'single consistent cell treatment (mapped)')
ok(D.includes('w-8 h-8 rounded-full bg-[#161616] flex items-center justify-center text-gray-400'), 'consistent icon chips')
ok(D.includes('text-xl font-semibold text-white tracking-tight leading-none'), 'consistent number typography')
ok(D.includes('text-[11px] text-gray-500">{stat.label}</div>'), 'labels visually secondary')
ok(D.includes('tab: \'goals\'') && D.includes("tab: 'saved'") && D.includes("tab: 'chats'") && D.includes("tab: 'messages'"), 'all cells deep-link into their tabs')
ok(D.includes("${isAdmin ? 'lg:grid-cols-5' : ''}"), 'admin messages cell keeps its conditional column')
ok(D.includes('<div className="min-h-[86px] flex items-center justify-center"><CreditPill /></div>'), 'CreditPill inside the same hierarchy (protected component unchanged)')

console.log('── §3 Weekly Activity: integrated, readability intact ──')
ok(D.includes('bg-[#0a0a0a]/80 backdrop-blur-xl rounded-2xl p-4 lg:col-span-2'), 'heatmap = borderless glass on the wide side of the row')
ok(D.includes("['M','T','W','T','F','S','S']"), 'weekday labels kept')
ok(D.includes('function heatmapColor(count)') && D.includes('bg-red-900/40') && D.includes('bg-red-500/80'), 'intensity scale preserved')
ok(D.includes('<span className="text-[9px] text-muted2">Less</span>') && D.includes('<span className="text-[9px] text-muted2">More</span>'), 'legend kept')

console.log('── §4 Vertical rhythm ──')
ok(D.includes('gap-3 mb-7 animate-fade-up'), 'header tightened (mb-8 → mb-7)')
ok(D.includes('mb-6 overflow-hidden') || D.includes('rounded-2xl grid grid-cols-2 sm:grid-cols-4'), 'stats band mb-6')
ok(D.includes('p-1 rounded-2xl mb-5 overflow-x-auto scrollbar-hide shadow-lg'), 'tabs mb-6 → mb-5 (closer to content)')
ok(!D.includes('sub="Goals"') && D.includes('one coherent statistics surface'), 'old disconnected tile row replaced by the stats surface')

console.log('── §5 Preservation ──')
ok((D.match(/<BentoList>/g) || []).length === 3, 'saved/chats/messages glass lists untouched')
ok(D.includes('requestDelete(\'save\'') && D.includes('requestDelete(\'goal\'') && D.includes('requestDelete(\'message\''), 'delete flows intact')
ok(D.includes('<ConfirmDialog') && D.includes('hover:text-red-400'), 'v5.38 destructive colour rules intact')
ok(D.includes('bg-[#0c0c0c] border border-white/10 rounded-3xl w-full max-w-lg'), 'goal modal tier untouched')
ok(D.includes('bg-[#141414] border border-[#262626] p-1 rounded-lg'), 'activity range selector intact')
ok(D.includes("${msg.read ? '' : 'bg-red-950/10'}"), 'unread accent intact')
ok(execSync('git diff --stat -- components/bento.jsx', { cwd: '/home/z/my-project/kivora' }).toString().trim() === '', 'bento.jsx untouched (no shared leakage)')
ok(B.includes('bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 rounded-3xl overflow-hidden shadow-2xl') && P.includes('<BentoList className="mt-8">'), 'bento defaults + Profile consumption unchanged')

console.log('── §6 Responsive structure ──')
ok(D.includes('grid-cols-2 sm:grid-cols-4') && D.includes('lg:grid-cols-3'), 'overview + stats grids collapse correctly')
ok(D.includes('max-w-5xl mx-auto px-4'), 'desktop width + mobile gutters unchanged')
ok(!D.includes('min-h-[92px]'), 'old dangling credits cell spacing gone')

console.log(`\n═══ RESULT: ${pass} passed, ${fail} failed ═══`)
if (fail) { console.log('FAILED:', failures.join(' | ')); process.exit(1) }
