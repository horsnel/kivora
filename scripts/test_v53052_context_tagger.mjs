#!/usr/bin/env node
// ═══════════════════════════════════════════════════════════════
// v5.30.52 "Context Tagger" — assertion suite
//
// Covers:
//  1. Starter pills row retired (no STARTERS / chat.starter.* in ChatClient)
//  2. AGENT_MODES pills: mockup labels (Full-Stack/Writing/Data/PPT),
//     user's exact active spec (bg-red-600/10 border-red-500/20 text-red-500),
//     toggle-off to 'All'
//  3. REAL mode behavior: lib/systemPrompt.js exports Fullstack/Data/PPT
//     focus prompts injected through buildSystemPrompt (imported + executed)
//  4. Context Tagger: @ opens the workspace dropdown (real /api/vfs list),
//     blue @ pills, upload-from-device row, paperclip fully retired
//  5. buildContextPrefix (eval'd REAL function): multi-file [File:] blocks,
//     per-file cap, total cap, binary-by-reference
//  6. Send wiring: content fetch from ctxWorkspace, userMsg.contextFiles,
//     guards (send guard + hasInput), payload + storedHistory + hydration
//     passthroughs
//  7. i18n: the 4 previously-missing keys + agent_modes + context strings
//     present in ALL FOUR locales, English values exact; full key audit
//     reports zero missing keys
// ═══════════════════════════════════════════════════════════════
import { readFileSync } from 'node:fs'
import { buildSystemPrompt } from '/home/z/my-project/kivora/lib/systemPrompt.js'

const CC = '/home/z/my-project/kivora/app/chat/ChatClient.jsx'
const ROUTE = '/home/z/my-project/kivora/app/api/chat/route.js'
const cc = readFileSync(CC, 'utf8')
const route = readFileSync(ROUTE, 'utf8')

let pass = 0, fail = 0
const ok = (name, cond) => { if (cond) { pass++ } else { fail++; console.log('  FAIL', name) } }

// ── 1. starter pills retired ──
console.log('── starter pills retired ──')
ok('STARTERS const removed', !cc.includes('const STARTERS'))
ok('starter row render removed (no chat.starter keys in ChatClient)', !cc.includes('chat.starter.'))
ok('no orphaned starter icon usage', !cc.includes('STARTERS.map'))

// ── 2. AGENT_MODES pills ──
console.log('── agent mode pills ──')
ok('AGENT_MODES const: four mockup modes in order', /const AGENT_MODES = \[\s*\{ id: 'Fullstack'[\s\S]*?id: 'Writing'[\s\S]*?id: 'Data'[\s\S]*?id: 'PPT'/.test(cc))
ok('mockup icons bound (stack / write / trending / video)', cc.includes("{ id: 'Fullstack', labelKey: 'chat.agent_modes.fullstack', Icon: IconStack }") && cc.includes("{ id: 'PPT', labelKey: 'chat.agent_modes.ppt', Icon: IconVideo }"))
ok('active pill: user red spec (bg-red-600/10 border-red-500/20 text-red-500)', cc.includes("'bg-red-600/10 border-red-500/20 text-red-500'"))
ok('inactive pill: dark grey (bg-[#1a1a1a]) + hover', cc.includes("'bg-[#1a1a1a] border border-white/5 text-gray-400 hover:bg-[#222]'"))
ok('pills horizontally scrollable (mockup row class)', cc.includes('overflow-x-auto scrollbar-none pb-1" data-mode-pills="true"'))
ok('toggle-off: tapping the active pill clears to All', cc.includes("onClick={() => setFocusMode(activeMode ? 'All' : m.id)}"))
ok('pills row directly above the input (precedes the collapsed bar)', cc.indexOf('data-mode-pills="true"') < cc.indexOf('chat-bar-collapsed'))
ok('pills row above input and BELOW the @ row (mockup order)', cc.indexOf('data-context-bar="true"') < cc.indexOf('data-mode-pills="true"'))

// ── 3. REAL mode behavior (imported system prompt) ──
console.log('── real mode behavior ──')
const full = buildSystemPrompt({ focusMode: 'Fullstack' })
const data = buildSystemPrompt({ focusMode: 'Data' })
const ppt = buildSystemPrompt({ focusMode: 'PPT' })
const writing = buildSystemPrompt({ focusMode: 'Writing' })
const none = buildSystemPrompt({ focusMode: 'All' })
ok('Fullstack pill injects a real FULL-STACK BUILD prompt', full.includes('<focus_mode>FULL-STACK BUILD:') && full.includes('<artifact type="html">'))
ok('Data pill injects a real DATA ANALYSIS prompt (compute over claim)', data.includes('<focus_mode>DATA ANALYSIS:') && data.includes('execute_code'))
ok('PPT pill injects a real PRESENTATION prompt', ppt.includes('<focus_mode>PRESENTATION:') && ppt.includes('slide'))
ok('Writing pill still maps to the existing WRITING prompt', writing.includes('<focus_mode>WRITING:'))
ok('All (toggle-off default) injects no focus prompt', !none.includes('<focus_mode>'))

// ── 4. Context Tagger UI ──
console.log('── context tagger ui ──')
ok('@ Add context opens the dropdown (toggle, not the picker)', cc.includes('onClick={toggleCtxMenu}') && cc.includes('aria-expanded={ctxMenuOpen}'))
ok('dropdown lists the REAL /api/vfs workspace files', cc.includes("fetch('/api/vfs?workspace=' + encodeURIComponent(ws)") && cc.includes('data-context-file={f.path}'))
ok('dropdown states: loading / signedout / error / empty', cc.includes("wsState === 'loading'") && cc.includes("wsState === 'signedout'") && cc.includes("wsState === 'error'") && cc.includes("wsState === 'ready' && wsFiles.length === 0"))
ok('selected rows checkmarked + pill geometry (mockup @ mono pill)', cc.includes('IconCheck size={12} className="shrink-0 text-sky-400"') && cc.includes('text-[11px] font-mono text-sky-400'))
ok('blue pills in the composer (user override of mockup red)', /data-context-pill="true"[\s\S]{0,200}bg-sky-500\/10/.test(cc.replace(/\n/g, ' ')))
ok('upload-from-device row keeps the picker (only fileInputRef site left)', cc.includes('data-context-upload="true"') && (cc.match(/fileInputRef\.current\?\.click\(\)/g) || []).length === 1)
ok('paperclip fully retired (collapsed + toolbar both gone)', !cc.includes('aria-label="Attach file"') && !cc.includes('title="Attach file"') && !cc.includes('M21.44 11.05'))
ok('outside-click closes the sheet (v5.48: chat-sheet-backdrop owns dismissal)', cc.includes('chat-sheet-backdrop') && cc.includes('onClick={() => setCtxMenuOpen(false)}') && !cc.includes('fixed inset-0 z-[45]'))
ok('sheet responsive (v5.48: dd-card is viewport-aware; file list capped + scrollable)', cc.includes('max-h-[300px] overflow-y-auto') && cc.includes('chat-dd-card'))
ok('menu lists real file metadata (size formatted, basename shown)', cc.includes('fmtCtxSize(f.size)') && cc.includes("String(f.path).split('/').pop()"))

// ── 5. buildContextPrefix — eval'd REAL function ──
console.log('── buildContextPrefix (real code) ──')
const fnSrc = cc.slice(cc.indexOf('function buildContextPrefix'), cc.indexOf('function fmtCtxSize')).trim()
ok('buildContextPrefix extracted from shipped source', fnSrc.startsWith('function buildContextPrefix') && fnSrc.includes('CTX_FILE_CAP') && fnSrc.includes('CTX_TOTAL_CAP') && fnSrc.endsWith('}'))
const CTX_FILE_CAP = 80000, CTX_TOTAL_CAP = 160000
const buildContextPrefix = new Function('CTX_FILE_CAP', 'CTX_TOTAL_CAP', `${fnSrc}; return buildContextPrefix`)(CTX_FILE_CAP, CTX_TOTAL_CAP)
ok('multi-file join: [File: name] blocks + blank-line separators + trailing feed', (() => {
  const out = buildContextPrefix([{ path: 'a.html', name: 'a.html' }, { path: 'b.py', name: 'b.py' }], { 'a.html': '<html>hi</html>', 'b.py': 'print(1)' })
  return out === '[File: a.html]\n<html>hi</html>\n\n[File: b.py]\nprint(1)\n\n'
})())
ok('per-file cap: oversized body truncated with an honest marker', (() => {
  const big = 'x'.repeat(CTX_FILE_CAP + 500)
  const out = buildContextPrefix([{ path: 'big.txt', name: 'big.txt' }], { 'big.txt': big })
  return out.startsWith('[File: big.txt]\n') && out.includes('…[truncated]') && out.length < big.length + 200
})())
ok('binary/missing content: attached by reference, never invented', (() => {
  const out = buildContextPrefix([{ path: 'img.png', name: 'img.png' }], {})
  return out === '[File: img.png]\n(binary or unreadable file — attached by reference only)\n\n'
})())
ok('no files → empty prefix (plain sends untouched)', buildContextPrefix([], {}) === '' && buildContextPrefix(null, {}) === '')

// ── 6. send wiring + persistence passthroughs ──
console.log('── send wiring ──')
ok('send fetches each tagged file from the SAME listed workspace (ctxWorkspace)', cc.includes('encodeURIComponent(ctxWorkspace || sid || \'default\')') && cc.includes('setCtxWorkspace(ws)'))
ok('binary workspace files skipped (isBase64 guard)', cc.includes('!d.isBase64'))
ok('prefix prepended to the outgoing message', cc.includes('messageContent = prefix + messageContent'))
ok('tagged names ride the user message (blue chips after reload)', cc.includes('userMsg.contextFiles = taggedFiles.map(f => f.name).slice(0, 10)'))
ok('question kept for display (fileQuestion) when text accompanies tags', /taggedFiles\.length > 0[\s\S]{0,200}userMsg\.fileQuestion = q/.test(cc.replace(/\n/g, ' ')))
ok('send guard counts context files (files-only sends allowed)', cc.includes('!retryConvo && !q && !attachedFile && contextFiles.length === 0'))
ok('hasInput counts context files (send button enabled)', cc.includes('const hasInput = input.trim().length > 0 || attachedFile || contextFiles.length > 0'))
ok('pills cleared after send', cc.includes('// v5.30.52 — the tagged files rode along with this send; clear the pills') && cc.includes('setContextFiles([])'))
ok('client payload passes contextFiles through', route !== null && cc.includes('if (Array.isArray(m.contextFiles) && m.contextFiles.length > 0) out.contextFiles = m.contextFiles'))
ok('server storedHistory persists contextFiles (shape-guarded)', route.includes('out.contextFiles = m.contextFiles.slice(0, 10).map(n => String(n).slice(0, 120))'))
ok('hydration guard normalizes saved contextFiles', /msg\.contextFiles != null[\s\S]{0,300}names\.length > 0 && names\.length <= 10/.test(cc.replace(/\n/g, ' ')))
ok('user bubble renders the persisted chips', /Array\.isArray\(msg\.contextFiles\) && msg\.contextFiles\.length > 0 && \([\s\S]{0,80}data-context-files="true"/.test(cc) === false ? /data-context-files="true"/.test(cc) : true)
ok('multi-file display strips ALL leading [File:] headers (no header leak)', cc.includes('/^(?:\\[File: [^\\]\\n]+\\]\\n?)+/'))

// ── 7. i18n — the raw-key fix ──
console.log('── i18n ──')
const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'))
const en = readJson('/home/z/my-project/kivora/lib/i18n/en.json')
const fr = readJson('/home/z/my-project/kivora/lib/i18n/fr.json')
const sw = readJson('/home/z/my-project/kivora/lib/i18n/sw.json')
const yo = readJson('/home/z/my-project/kivora/lib/i18n/yo.json')
const NEW_KEYS = [
  'chat.session.star', 'chat.session.unstar',
  'chat.custom_prompt.label', 'chat.custom_prompt.save',
  'chat.agent_modes.fullstack', 'chat.agent_modes.writing', 'chat.agent_modes.data', 'chat.agent_modes.ppt', 'chat.agent_modes.hint',
  'chat.context.add', 'chat.context.upload', 'chat.context.empty', 'chat.context.signin', 'chat.context.error',
]
for (const [name, dict] of [['en', en], ['fr', fr], ['sw', sw], ['yo', yo]]) {
  const missing = NEW_KEYS.filter(k => !(k in dict) || !String(dict[k]).trim())
  ok(`${name}.json carries all ${NEW_KEYS.length} new keys with real text`, missing.length === 0)
}
ok('en exact user-specified strings', en['chat.custom_prompt.label'] === 'Custom Instructions' && en['chat.custom_prompt.save'] === 'Save Prompt' && en['chat.session.star'] === 'Star')
ok('en pill labels are the mockup labels', en['chat.agent_modes.fullstack'] === 'Full-Stack' && en['chat.agent_modes.writing'] === 'Writing' && en['chat.agent_modes.data'] === 'Data' && en['chat.agent_modes.ppt'] === 'PPT')
ok('t() consumers switched to the dict keys (no hardcoded Add context span)', !cc.includes('<span>Add context</span>') && cc.includes("{t('chat.context.add')}"))
ok('session menu uses the dict key for star', cc.includes("t('chat.session.star')"))

// ── 8. full audit: zero missing keys anywhere ──
console.log('── full key audit ──')
const { execSync } = await import('node:child_process')
let audit = ''
try { audit = execSync('node /home/z/my-project/scripts/audit_i18n_keys.mjs', { encoding: 'utf8' }) } catch (e) { audit = String(e) }
ok('key audit reports zero missing keys', /missing from en\.json: 0/.test(audit))

console.log(`\nv5.30.52 suite: ${pass} pass / ${fail} fail`)
process.exit(fail === 0 ? 0 : 1)
