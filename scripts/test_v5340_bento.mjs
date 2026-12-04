#!/usr/bin/env node
// ════════════════════════════════════════════════════════════════════
// test_v5340_bento.mjs — v5.34.0: Dashboard + Profile adopt the AI
// Settings bento + glassmorphism system. Asserts (1) the shared bento
// components carry the EXACT AI Settings class strings, (2) both pages
// use the bento composition (hero/tiles/glass lists), (3) the AI
// Settings page is untouched (§5: it is the reference), (4) every
// existing feature/action survived. Runs standalone.
// ════════════════════════════════════════════════════════════════════
import { readFileSync } from 'fs'

let pass = 0, fail = 0
const failures = []
const ok = (c, name) => { if (c) pass++; else { fail++; failures.push(name); console.error('  ✗', name) } }
const read = (p) => readFileSync(`/home/z/my-project/kivora/${p}`, 'utf8')

const B = read('components/bento.jsx')
const D = read('app/dashboard/page.jsx')
const P = read('app/profile/page.jsx')
const S = read('app/chat/ChatClient.jsx')

console.log('── bento components carry the exact AI Settings classes ──')
ok(B.includes('bg-gradient-to-br from-[#1a1a1a] to-[#0a0a0a] border border-white/10 rounded-3xl p-5 shadow-2xl relative overflow-hidden'), 'BentoHero = the Active Model card surface')
ok(B.includes('absolute -top-10 -right-10 w-32 h-32 bg-red-500/10 blur-3xl rounded-full'), 'the red corner glow is part of the hero')
ok(B.includes('w-10 h-10 rounded-xl bg-red-500/10 border border-red-500/20'), 'hero chip = red-500/10 style')
ok(B.includes('w-full py-2.5 bg-white/5 hover:bg-white/10 border border-white/10 text-sm font-medium text-white rounded-xl'), 'hero action = Switch Model pattern')
ok(B.includes('bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 rounded-3xl p-4 flex flex-col items-center justify-center gap-2'), 'BentoTile = the Voice/Usage tile')
ok(B.includes('w-8 h-8 rounded-full bg-[#161616]'), 'tile chip = circular 161616')
ok(B.includes('bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 rounded-3xl overflow-hidden shadow-2xl'), 'BentoList = the glass list container')
ok(B.includes('w-10 h-10 rounded-2xl bg-gradient-to-b from-[#1a1a1a] to-[#0a0a0a] border border-white/10 flex items-center justify-center shadow-inner'), 'row chip = gradient shadow-inner')
ok(B.includes('text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-2 ml-2'), 'section label = the mockup eyebrow')
ok(B.includes("border-t border-white/5"), 'rows divide on white/5 hairlines')

console.log('── Dashboard composition (§2) ──')
ok(D.includes("from '@/components/bento'"), 'Dashboard imports the shared system')
ok(D.includes('bg-gradient-to-br from-[#1a1a1a] to-[#0a0a0a] rounded-2xl p-4 relative overflow-hidden flex items-center gap-3.5'), 'featured streak = compact gradient band (v5.40)')
ok(D.includes('Best {streakInfo.best}d'), 'hero badge shows the real best streak')
ok(D.includes("onClick={() => setTab('activity')}"), 'streak action deep-links into the existing activity tab')
ok(D.includes("tab: 'saved'") && D.includes('onClick={() => setTab(stat.tab)}'), 'stat cells deep-link into their tabs (v5.40 stats surface)')
ok(D.includes('<CreditPill />'), 'CreditPill kept (not redesigned)')
ok(D.includes('backdrop-blur-xl border border-white/5 p-1 rounded-2xl mb-5 overflow-x-auto scrollbar-hide shadow-lg'), 'tab bar is glass (v5.40: mb-5, tied to content)')
ok(D.includes("tab === tabItem.id ? 'bg-white/5 text-white'"), 'active tab = white/5 pill (AI Settings hover tone)')
ok(!D.includes('bg-[#0c0c0c] rounded-2xl px-5 py-4'), 'no chat-tier boxes left in the list sections')
ok(D.includes("<BentoList>") && (D.match(/border-t border-white\/5/g) || []).length >= 3, 'saved/chats/messages are divided glass lists')
ok(D.includes('bg-red-950/10') && D.includes('bg-red-500 rounded-full'), 'unread message keeps its red status accent')
ok(D.includes('requestDelete(\'save\'') && D.includes('requestDelete(\'goal\'') && D.includes('requestDelete(\'message\''), 'all three delete flows intact')
ok(D.includes('markRead(msg.id)'), 'mark-read intact')
ok(D.includes('setShowGoalModal(true)'), 'goal creation intact')
ok(D.includes('onClick={() => toggleMilestone(goal.id, mi)}'), 'milestone toggling intact')
ok(D.includes('heatmapData.map((week, wi) =>'), 'weekly heatmap intact')
ok(D.includes('computeStreak(sessions)'), 'streak computation untouched')
ok(D.includes('skeleton border border-white/5 rounded-3xl'), 'loading skeletons consistent')
ok(D.includes("router.push(`/explore/${save.result_slug}`)"), 'saved-item navigation intact')
ok(D.includes("bg-[#0c0c0c] border border-white/10 rounded-3xl w-full max-w-lg"), 'goal modal untouched (modal = structural surface)')

console.log('── Profile composition (§3) ──')
ok(P.includes("from '@/components/bento'"), 'Profile imports the shared system')
ok(P.includes('p-6 text-center shadow-2xl relative overflow-hidden'), 'hero card got the overflow+relative depth treatment')
ok(P.includes('absolute -top-10 -right-10 w-32 h-32 bg-red-500/10 blur-3xl rounded-full'), 'Profile hero has the mockup glow')
ok(P.includes('<BentoList className="mt-8">'), 'sign-out/your-data are glass list rows now')
ok((P.match(/<BentoChip>/g) || []).length >= 2 && (P.match(/rounded-2xl bg-gradient-to-b from-\[\#1a1a1a\] to-\[\#0a0a0a\]/g) || []).length >= 1, 'gradient icon chips across rows (2 components + inline session chip)')
ok(P.includes('onClick={signOutAll}') && (P.match(/signOutAll/g) || []).length >= 2, 'sign-out actions preserved')
ok(P.includes('onClick={exportMyData}') && P.includes('exportState === \'busy\''), 'export flow + busy state preserved')
ok(P.includes('onClick={pickAvatar}') || P.includes('pickAvatar(url)'), 'avatar picker intact')
ok(P.includes('shuffleAvatar'), 'avatar shuffle intact')
ok(P.includes('border border-red-900/30 rounded-3xl') && P.includes('profile.delete_account'), 'danger zone keeps its status border + delete flow')
ok(P.includes("Type <span className=\"text-red-400 font-mono font-bold\">DELETE</span>"), 'type-DELETE confirmation intact')
ok(P.includes('bg-[#0a0a0a] border border-[#262626] rounded-xl px-4 py-2.5 text-sm text-white'), 'form inputs unchanged (controls rule)')

console.log('── §5 the AI Settings page is the untouched reference ──')
ok(S.includes('bg-gradient-to-br from-[#1a1a1a] to-[#0a0a0a] border border-white/10 rounded-3xl p-5 shadow-2xl relative overflow-hidden mb-3'), 'AI Settings hero classes unchanged')
ok(S.includes('bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 rounded-3xl overflow-hidden shadow-2xl'), 'AI Settings glass list unchanged')
ok(!S.includes("from '@/components/bento'"), 'AI Settings does not import bento.jsx (reference stays pristine)')
ok(S.includes('settingsPush(\'usage\')') && S.includes('Clear all data'), 'AI Settings features (Usage/Danger Zone) intact from v5.33')
ok(S.includes("if (chatHistoryOn && user && supabasePublic)") && S.includes("if (chatHistoryOn) supabasePublic"), 'history gates intact')
ok(S.includes('text-3xl font-semibold text-white tracking-tight'), 'AI Settings header scale unchanged')

console.log('── cross-page identity: one system, not three dialects ──')
const heroSig = 'bg-gradient-to-br from-[#1a1a1a] to-[#0a0a0a] border border-white/10 rounded-3xl'
ok(S.includes(heroSig) && P.includes(heroSig), 'hero surface identical on AI Settings + Profile')
const listSig = 'bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 rounded-3xl overflow-hidden'
ok(S.includes(listSig + ' shadow-2xl') && B.includes(listSig + ' shadow-2xl') && P.includes('BentoList'), 'glass list identical across reference, system, pages')
ok(!D.includes('bg-[#141414] border-white/[0.06]') && !D.includes('141414+white'), 'old dashboard dialect gone')

console.log(`\n═══ RESULT: ${pass} passed, ${fail} failed ═══`)
if (fail) { console.log('FAILED:', failures.join(' | ')); process.exit(1) }
