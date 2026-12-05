#!/usr/bin/env node
// ════════════════════════════════════════════════════════════════════
// test_v5420_currency_dna.mjs — Action Cards adopt the Currency Card DNA.
// Reference: components/Navbar.jsx InlineCurrencyToggle (USD/NGN/GHS/INR).
// ════════════════════════════════════════════════════════════════════
import { readFileSync } from 'fs'
const R = '/home/z/my-project/kivora/'
let pass = 0, fail = 0
const failures = []
const ok = (c, name) => { if (c) pass++; else { fail++; failures.push(name); console.error('  ✗', name) } }
const read = p => readFileSync(R + p, 'utf8')
const NB = read('components/Navbar.jsx'), OM = read('components/OutputMenu.jsx'),
  CC = read('app/chat/ChatClient.jsx'), RP = read('app/research/page.jsx'),
  B = read('components/BrowserApp.jsx'), LP = read('app/page.jsx')

// ── §1 The reference itself is intact ──
console.log('── §1 Currency Card reference (Navbar) intact ──')
ok(NB.includes('bg-[#141414] border border-[#262626] rounded-xl overflow-hidden shadow-2xl animate-scale-in z-50'), 'currency container classes = the DNA source')
ok(NB.includes('w-full flex items-center justify-between px-4 py-3 text-sm hover:bg-[#1a1a1a] transition-colors'), 'currency row rhythm = the DNA source (v5.45: square, px-4 py-3)')
ok(NB.includes("font-mono w-8"), 'currency fixed-width leading column = the DNA source')

// ── §2 Landing page ──
console.log('── §2 Landing page ──')
ok(!LP.includes("t('welcome.badge')"), 'welcome.badge pill removed from the landing hero')
ok(LP.includes('Intelligence for'), 'landing hero intact')
ok(read('app/welcome/page.jsx').includes("t('welcome.badge')"), 'welcome page untouched (pill only removed from landing)')

// ── §3 Shared OutputMenu (⋮ on research/reelpen/devtools/study/explore) ──
console.log('── §3 OutputMenu rebuilt with the DNA ──')
ok(OM.includes('w-48 bg-[#141414] border border-[#262626] rounded-xl shadow-2xl py-1 z-50 animate-scale-in overflow-hidden'), 'container = currency surface (w-48)')
ok(OM.includes("const menuRow = 'w-full flex items-center justify-between px-3 py-2.5 text-sm text-[#737373] hover:text-white hover:bg-[#1a1a1a] transition-colors text-left disabled:opacity-50'"), 'rows = refined DNA rhythm (px-3 py-2.5 text-sm, neutral hover, muted→white)')
ok(!OM.includes('hover:bg-[#FF3366]/[0.07]'), 'red hover state removed')
ok(!OM.includes('border-b border-white/[0.06]'), 'seamless: header + back-row rules removed')
ok(!OM.includes('px-3 pt-2 pb-1.5'), 'header title div deleted — card starts with the first action row')
ok((OM.match(/w-6 flex justify-start shrink-0/g) || []).length >= 3, 'rigid w-6 icon column on Share/Copy/Export rows')
ok(OM.includes('<IconCheck size={14} className="text-red-400" />'), 'copied check = currency selected red-400 (rigid column wrapper)')
ok(OM.includes('hover:border-[#FF3366]/60'), '⋮ trigger keeps its HUSH identity hover (not part of the popup card)')

// ── §4 Chat long-press bubble action card ──
console.log('── §4 Bubble action card rebuilt with the DNA ──')
ok(CC.includes('hush-pop fixed z-[999] w-[224px] bg-[#141414] border border-[#262626] rounded-xl shadow-2xl overflow-hidden'), 'container = currency surface (224px small-card width kept)')
ok((CC.match(/w-full flex items-center justify-between px-3 py-2\.5 text-sm text-\[#737373\] hover:text-white hover:bg-\[#1a1a1a\] transition-colors text-left cursor-pointer/g) || []).length === 6, 'all 6 rows = refined DNA rhythm (py-2.5)')
ok(!CC.includes('px-3 pt-2 pb-1.5'), 'bubble role-label header deleted')
ok((CC.match(/<span className="flex-1">/g) || []).length >= 6, 'every bubble row text wrapped in flex-1')
ok((CC.match(/w-6 flex justify-start shrink-0/g) || []).length >= 6, 'rigid w-6 icon column on every row')
ok(!CC.includes('h-px bg-white/[0.06]'), 'seamless: divider before Export removed')
ok(!CC.includes('hover:bg-[#FF3366]/15 hover:text-[#FF3366]'), 'export chips: red hover removed')
ok(CC.includes('hover:bg-white/[0.08] hover:text-white'), 'export chips neutral hover')

// ── §5 Research history-pill action card (+ danger spec) ──
console.log('── §5 Research action card rebuilt with the DNA ──')
ok(RP.includes('hush-pop fixed z-[999] min-w-[148px] bg-[#141414] border border-[#262626] rounded-xl shadow-2xl overflow-hidden py-1'), 'container = currency surface + py-1 breathing')
ok((RP.match(/flex items-center justify-between w-full px-3 py-2\.5 text-sm text-\[#737373\] hover:text-white hover:bg-\[#1a1a1a\] transition-colors text-left cursor-pointer/g) || []).length === 2, 'Copy/Open rows = refined DNA rhythm (py-2.5 + text-left)')
ok(RP.includes('flex items-center justify-between w-full px-3 py-2.5 text-sm text-red-500 hover:bg-red-500/10 transition-colors text-left cursor-pointer'), 'DANGER row: exact spec (red-500 text + red-500/10 hover, same layout)')
ok(RP.includes('<span className="w-6 flex justify-start shrink-0"><IconTrash size={14} className="text-red-500" /></span>'), 'danger icon red-500 in the rigid column')

// ── §6 Browser kebab action card ──
console.log('── §6 Browser kebab rebuilt with the DNA ──')
ok(B.includes('absolute right-0 top-11 z-40 w-60 bg-[#141414] border border-[#262626] rounded-xl shadow-2xl shadow-black/70 py-1 overflow-hidden'), 'container = currency surface (deep shadow toned for bright-page contrast)')
ok(!B.includes("{ divider: true }"), 'seamless: group dividers removed')
ok(B.includes("<span className=\"w-6 flex justify-start shrink-0\">{item.icon}</span>"), 'rigid w-6 icon column')
ok(B.includes("item.on ? 'text-[#FF3366]' : 'text-[#737373] hover:text-white'"), 'rows muted→white; active toggle keeps HUSH identity')
ok(B.includes('hover:bg-[#1a1a1a]'), 'neutral hover = currency hover')
ok(B.includes('w-full flex items-center justify-between px-3 py-2.5 text-sm transition-colors'), 'browser rows on the refined rhythm')

// ── §7 Colour preservation ──
console.log('── §7 Colour preservation ──')
ok((B.match(/#FF3366/g) || []).length >= 10, `browser HUSH identity count ${(B.match(/#FF3366/g) || []).length}`)
ok(read('components/CurrencyToggle.jsx').length > 0, 'CurrencyToggle banner untouched')

console.log(`\n═══ RESULT: ${pass} passed, ${fail} failed ═══`)
if (fail) { console.log('FAILED:', failures.join(' | ')); process.exit(1) }
