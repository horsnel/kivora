#!/usr/bin/env node
// ════════════════════════════════════════════════════════════════════
// test_v53043_settings_redesign.mjs — v5.30.43: chat settings panel
// redesigned to the user's HTML mockup ("Kivora Settings - Hybrid").
//
// Mockup → implementation map (functionality preserved, nothing faked):
//   Bento hero: Active Model card (red glow blob, cpu chip, ACTIVE badge,
//     Current Engine label, live model name, Switch Model → 'model' page)
//   Split tiles: Voice (live engine · speed → 'voice' page) and
//     Effort (live level → 'effort' page — the mockup's "Usage 15/20
//     Runs" tile had no real quota state, so a REAL page took its slot)
//   Personalization glass list: System Prompt row (Default/Custom value,
//     chevron, → 'prompt' page). Mockup's "Chat History / On" toggle and
//     "Danger Zone / Clear all data" have NO backend — omitted, not faked.
//   Root header: mockup's large "Settings" + subtitle in-content; the
//     centered bar title now only renders on sub-pages.
//   Prompt sub-page: mockup's rounded-3xl inset editor (soft red
//     focus-within border), Reset Default + white pill Save Changes;
//     auto-save onChange preserved (existing behavior).
//   New house icons: IconCpu + IconChevronRight (Icons.jsx pattern).
// ════════════════════════════════════════════════════════════════════
import { readFileSync } from 'fs'

let pass = 0, fail = 0
const ok = (label, cond) => {
  if (cond) { pass++; console.log(`  ✓ ${label}`) }
  else { fail++; console.log(`  ✗ ${label}`) }
}
const read = p => readFileSync(p, 'utf8')

const cc = read('app/chat/ChatClient.jsx')
const icons = read('components/Icons.jsx')

// ── 1. root page = mockup bento ─────────────────────────────────────
console.log('── root: bento hero ──')
ok('large in-content header: "Settings" 3xl + subtitle', cc.includes('<h1 className="text-3xl font-semibold text-white tracking-tight">{t(\'chat.settings\') || \'Settings\'}</h1>') && cc.includes('Manage your Kivora experience.'))
ok('active model card: gradient + white/10 border + rounded-3xl', cc.includes('bg-gradient-to-br from-[#1a1a1a] to-[#0a0a0a] border border-white/10 rounded-3xl p-5 shadow-2xl relative overflow-hidden mb-3'))
ok('decorative red glow blob (bg-red-500/10 blur-3xl)', cc.includes('absolute -top-10 -right-10 w-32 h-32 bg-red-500/10 blur-3xl rounded-full'))
ok('cpu chip + ACTIVE badge (green pill)', cc.includes('<IconCpu size={20} />') && cc.includes('text-green-400 bg-green-500/10 px-2 py-1 rounded-full border border-green-500/20'))
ok('Current Engine label + live model name', cc.includes('Current Engine') && cc.includes('{currentModel?.name || \'Default\'}'))
ok('Switch Model button present (wiring asserted in root block below)', cc.includes('Switch Model'))

console.log('── root: split tiles ──')
ok('glass tiles: bg-[#0a0a0a]/80 backdrop-blur-xl border-white/5 rounded-3xl', (cc.match(/bg-\[#0a0a0a\]\/80 backdrop-blur-xl border border-white\/5 rounded-3xl/g) || []).length >= 3)
const rootBlock = cc.slice(cc.indexOf('ROOT — v5.30.43'), cc.indexOf('MODEL SELECTOR'))
ok('Switch Model → model page', rootBlock.includes("settingsPush('model')") && rootBlock.includes('Switch Model'))
ok('Voice tile → voice page, live engine · speed', rootBlock.includes("settingsPush('voice')") && rootBlock.includes("'Browser TTS' : (tts.engines?.find(e => e.id === tts.currentEngine)?.name || 'Browser')} · {(tts.speed || 1.0).toFixed(1)}x") && rootBlock.includes('<div className="text-[13px] font-medium text-white">Voice</div>'))
ok('Usage tile → usage page, live balance (mockup; Effort lives on the model page)', rootBlock.includes("settingsPush('usage')") && rootBlock.includes('${creditsBalance} credits'))

console.log('── root: personalization list ──')
ok('section label Personalization (uppercase tracking-wider)', cc.includes('text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-2 ml-2">Personalization'))
ok('System Prompt row: tile icon + Default/Custom value + chevron → prompt page', rootBlock.includes("settingsPush('prompt')") && rootBlock.includes('System Prompt</div>') && rootBlock.includes("{customSystemPrompt ? 'Custom' : 'Default'}") && rootBlock.includes('<IconChevronRight size={16} className="text-gray-600" />'))
ok('mockup rows implemented FOR REAL (v5.33.0): Danger Zone + history toggle present, still no fake run counters', cc.includes('Clear all data') && cc.includes('Danger Zone') && cc.includes('chat_history_enabled') && !cc.includes('15 / 20 Runs'))

// ── 2. header behavior ──────────────────────────────────────────────
console.log('── header behavior ──')
ok('centered bar title hidden on root (sub-pages only)', cc.includes("{settingsCurrentPage !== 'root' && (\n                <span className=\"text-[17px] font-semibold tracking-tight text-white\">"))

// ── 3. prompt sub-page = mockup editor ──────────────────────────────
console.log('── prompt sub-page ──')
ok('Custom Instructions label', cc.includes("'Custom Instructions'"))
ok('rounded-3xl inset editor + soft red focus-within border', cc.includes('bg-[#0a0a0a] border border-white/10 rounded-3xl p-1 relative shadow-inner focus-within:border-red-500/50 transition-colors'))
ok('transparent textarea 15px + mockup placeholder', cc.includes('w-full bg-transparent px-4 py-4 text-[15px] text-gray-200 placeholder-gray-600 focus:outline-none resize-none leading-relaxed') && cc.includes('e.g., You are a senior developer. Do not explain basic concepts...'))
ok('Reset Default (gray → white hover)', cc.includes("'Reset Default'") && cc.includes('text-[13px] text-gray-400 hover:text-white transition-colors px-2 py-1'))
ok('Save Changes white pill (bg-white text-black rounded-full active:scale-95)', cc.includes("'Save Changes'") && cc.includes('px-6 py-2.5 bg-white text-black text-[13px] font-semibold rounded-full active:scale-95 transition-transform shadow-lg'))
ok('auto-save preserved: onChange still calls saveCustomSystemPrompt', /onChange=\{e => \{\n                          saveCustomSystemPrompt\(e.target.value\)/.test(cc))
ok('reset + Saved flash preserved (resetCustomSystemPrompt + emerald Saved)', cc.includes('resetCustomSystemPrompt(); setSettingsPromptSaved(true)') && cc.includes('<IconCheck size={12} /> Saved'))

// ── 4. untouched pages + icons ──────────────────────────────────────
console.log('── untouched + icons ──')
ok('model / effort / more-models / voice pages intact', cc.includes("settingsCurrentPage === 'model' && (") && cc.includes('ALL_MODELS.map') && cc.includes("settingsCurrentPage === 'effort' && (") && cc.includes('EXTRA_MODELS.map') && cc.includes("settingsCurrentPage === 'voice' && (") && cc.includes('ComingSoonCard feature="Voice Settings"'))
ok('navigation stack + slide animation intact', cc.includes("key={settingsCurrentPage}") && cc.includes("settingsSlideDir === 'push' ? 300 : -100"))
ok('IconCpu + IconChevronRight added in house style (16 viewBox, stroke)', icons.includes('export function IconCpu({ size = 16, className = \'\' })') && icons.includes('viewBox="0 0 16 16"') && icons.includes('export function IconChevronRight({ size = 16, className = \'\' })'))
ok('ChatClient imports the two new icons', cc.includes('IconChevronDown, IconChevronRight, IconCpu, IconMicrophone'))

console.log(`\nRESULT: ${pass} passed, ${fail} failed`)
process.exit(fail > 0 ? 1 : 0)
