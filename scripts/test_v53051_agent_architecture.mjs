#!/usr/bin/env node
// ════════════════════════════════════════════════════════════════════
// test_v53051_agent_architecture.mjs — v5.30.51: Agent Architecture
// Enforcement.
//
//   The report: the deployed app still reads as a plain text chatbot —
//   plain Q&A turns produce ZERO structured activity (no ledger, no
//   status events, no checkpoint persistence), so none of the Hybrid
//   Agent blocks can mount; and a cut-off artifact turn dumps the old
//   v5.30.48 amber 'Generation incomplete' card — the exact yellow
//   default error box the user banned. This increment:
//     1. Compose on EVERY turn — the model call itself is a real
//        'compose' step: live status events (start before the call,
//        done at the finish) mount + flip a real Task Board card on
//        plain answers too; the ledger records compose on both paths
//        (plan → tools → compose / compose-only) and rides the done
//        payload + persisted message on the no-tools path as well.
//     2. Graceful Pause card — the amber warning is retired: the
//        artifactIncomplete surface renders the mockup's dark action
//        card (bg-[#0c0c0c], red pause icon, white Retry CTA). Both
//        deploy-failure pills leave amber too. Yellow is banned from
//        the chat body's failure surfaces.
//     3. Composer chrome — mockup order (context bar → mode pills →
//        input), always visible (fresh chats included); the textarea,
//        its focus/expansion system and toolbar stay untouched.
// ════════════════════════════════════════════════════════════════════
import { readFileSync } from 'fs'

let pass = 0, fail = 0
const ok = (label, cond) => {
  if (cond) { pass++; console.log(`  ✓ ${label}`) }
  else { fail++; console.log(`  ✗ ${label}`) }
}
const read = p => readFileSync(p, 'utf8')

const route = read('app/api/chat/route.js')
const cc = read('app/chat/ChatClient.jsx')

// ── 1. compose step on every turn (route.js) ────────────────────────
console.log('── route: compose on every turn ──')
const startIdx = route.indexOf("send({ type: 'status', tool: 'compose', phase: 'start' })")
const callIdx = route.indexOf('aiChatComplete(llmParams')
ok('compose start status event exists', startIdx !== -1)
ok('compose start fires BEFORE the model call (real timeline)', startIdx !== -1 && callIdx !== -1 && startIdx < callIdx)
ok('compose start guarded by send (legacy JSON clients unaffected); v5.30.55 also gates image-intent turns', /if \(send && !imageIntentTurn\) \{\n      try \{ send\(\{ type: 'status', tool: 'compose', phase: 'start' \}\) \} catch \{\}/.test(route))
ok('compose done fires on BOTH finish sites', (route.match(/tool: 'compose', phase: 'done', success: true/g) || []).length === 2)
ok('tool path: compose ledger step recorded (plan → tools → compose)', route.includes("tool: 'compose', ok: true, note: 'final reply composed'"))
ok('no-tools path: compose ledger step recorded (direct answer)', route.includes("tool: 'compose', ok: true, note: 'direct answer — no tools needed'"))
ok('no-tools: ledger rides the done payload', route.includes('if (taskLedgerJson) response.checkpoint = taskLedgerJson'))
ok('no-tools: ledger persisted with the saved message', route.includes('if (taskLedgerJson) assistantMsg.checkpoint = taskLedgerJson'))
ok('failures never claim compose (success-only recording)', !/gracefulFinalize[\s\S]{0,400}tool: 'compose'/.test(route))

// functional: the REAL recorderCheckpoint, extracted and evaluated
console.log('── functional: recorderCheckpoint (real code) ──')
const cpSrc = route.match(/function recorderCheckpoint\(genRecorder\) \{[\s\S]*?\n\}/)?.[0]
let cpApi = null
try { cpApi = eval(`${cpSrc}\n({ recorderCheckpoint })`) } catch (e) { console.log('  ✗ extraction failed:', e.message) }
if (cpApi) {
  const fakeRecorder = {
    _steps: [], _total: 0,
    checkpoint(s) { this._steps.push(s); if (s && s.total != null) this._total = s.total },
    snapshot() { return { meta: { checkpoint: { steps: this._steps, total: this._total } } } },
  }
  fakeRecorder.checkpoint({ seq: 0, tool: 'plan', ok: true, note: '1 tool step planned', total: 1 })
  fakeRecorder.checkpoint({ seq: 1, tool: 'web_search', ok: true, note: 'searched', total: 2 })
  fakeRecorder.checkpoint({ seq: 2, tool: 'compose', ok: true, note: 'final reply composed', total: 3 })
  const cp = cpApi.recorderCheckpoint(fakeRecorder)
  ok('eval: full pipeline maps through (plan → tools → compose)', cp && cp.steps.length === 3 && cp.steps[2].tool === 'compose' && cp.steps[2].ok === true)
  ok('eval: notes are normalized + capped', cp && cp.steps[2].note === 'final reply composed' && cp.total === 3)
  ok('eval: empty recorder → null (no fake board data)', cpApi.recorderCheckpoint({ snapshot: () => ({ meta: {} }) }) === null)
} else {
  ok('eval: recorderCheckpoint extracted', false); ok('eval: notes normalized', false); ok('eval: empty recorder', false)
}

// ── 2. de-yellow + Graceful Pause card (ChatClient.jsx) ─────────────
console.log('── client: Graceful Pause card, yellow banned ──')
ok("'Generation incomplete' headline retired", !cc.includes('Generation incomplete'))
ok('amber pill skin retired everywhere (both deploy pills + old card)', !cc.includes('bg-amber-500/[0.07]') && !cc.includes('bg-amber-500/[0.06]') && !cc.includes('text-amber-300') && !cc.includes('text-amber-200'))
ok('Graceful Pause surface mounted (surface markers kept)', cc.includes('data-incomplete-card="true"') && cc.includes('data-graceful-pause="true"'))
ok('card body: mockup dark action card (bg-[#0c0c0c], white/10 border)', cc.includes('<div className="bg-[#0c0c0c] border border-white/10 rounded-2xl p-4">'))
ok('red pause icon in the mockup icon circle', cc.includes('<div className="w-8 h-8 rounded-full bg-red-500/10 border border-red-500/20 flex items-center justify-center shrink-0">') && cc.includes('<rect x="6" y="4" width="4" height="16" rx="1" /><rect x="14" y="4" width="4" height="16" rx="1" />'))
ok("white Retry CTA (mockup primary button)", cc.includes('flex-1 py-2.5 bg-white text-black text-[13px] font-semibold rounded-xl'))
ok("headline 'Generation paused'", cc.includes('Generation paused'))
ok('honest copy kept (nothing broken was saved)', cc.includes('Nothing broken was saved'))
ok('deploy pills: dark mockup skin + red icon accent', (cc.match(/bg-\[#0c0c0c\] border border-white\/10 text-\[11px\] text-gray-300/g) || []).length === 2)
ok('deploy pills: white retry text', (cc.match(/text-white hover:text-white\/80/g) || []).length === 2)
ok('deploy pill tooltips intact (honest structured sentence)', cc.includes('Deployment timed out. The HTML artifact is saved, but the live preview could not be generated.'))

// ── 3. composer chrome: mockup order, always visible ────────────────
console.log('── client: composer chrome ──')
const ctxIdx = cc.indexOf('data-context-bar="true"')
const pillsIdx = cc.indexOf('data-mode-pills="true"')
ok('@ context bar exists and precedes the Mode pills (mockup order)', ctxIdx !== -1 && pillsIdx !== -1 && ctxIdx < pillsIdx)
ok('context bar ungated (visible in fresh chats too)', !/messages\.length > 0 && \(\s*\n?\s*<div className="mb-3 flex items-center gap-2" data-context-bar/.test(cc))
ok('mode pills ungated (visible in fresh chats too)', !/messages\.length > 0 && \(\s*\n?\s*<div className="flex gap-2 mb-3 overflow-x-auto scrollbar-none pb-1" data-mode-pills/.test(cc))
ok('reply chip moved, not duplicated', (cc.match(/data-reply-chip="true"/g) || []).length === 1)
// v5.30.52 — 'Add context' is now the Context Tagger (workspace dropdown);
// the device picker survives only as the dropdown's upload row (exactly one
// fileInputRef click site). Pills moved to AGENT_MODES with toggle-off and
// the user's red-500 active spec.
ok("'Add context' opens the Context Tagger Ghost Bottom Sheet (v5.48 — upload row owns the picker)", cc.includes('data-context-upload="true"') && cc.includes('<div className="chat-dd-title">{t(\'chat.context.add\')}</div>') && (cc.match(/fileInputRef\.current\?\.click\(\)/g) || []).length === 1 && !cc.includes('data-context-menu="true"'))
ok('mode pills bind the REAL agent modes (toggle-off to All)', cc.includes("onClick={() => setFocusMode(activeMode ? 'All' : m.id)}"))
ok('mockup pill classes verbatim (active red-500, idle #1a1a1a)', cc.includes("'bg-red-600/10 border-red-500/20 text-red-500'") && cc.includes("'bg-[#1a1a1a] border border-white/5 text-gray-400 hover:bg-[#222]'"))

// ── 4. render pipeline integrity (real-data triggers untouched) ─────
console.log('── client: render pipeline integrity ──')
ok('Task Board mounts from the live status pipeline while streaming', cc.includes('isStreamingRow\n                      ? liveTasks.length > 0'))
ok('Task Board mounts from the persisted ledger after reload', cc.includes('msg.checkpoint && Array.isArray(msg.checkpoint.steps) && msg.checkpoint.steps.length > 0'))
ok('compose status feeds the live board + reasoning header', cc.includes("evt.tool !== 'screenshot_page') setLiveToolName(String(evt.tool).slice(0, 40))") && cc.includes('liveReasoning || liveToolName'))
ok('status done flips the matching live card to Ready', cc.includes('if (next[k].active && (!evt.tool || next[k].tool === evt.tool))'))
ok('applyChatMeta maps the ledger from the done payload', /if \(!msg\.notice && data\.checkpoint && typeof data\.checkpoint === 'object' && Array\.isArray\(data\.checkpoint\.steps\) && data\.checkpoint\.steps\.length > 0\)/.test(cc))
ok('normalizeMessage shape-guards the persisted ledger', cc.includes('Array.isArray(msg.checkpoint.steps)'))
ok('graceful-stop card untouched (calm saved-draft tone)', cc.includes("title: isTimeout ? 'Still building' : 'Hit a snag'"))
ok('live cards hand over to persisted state at settle (no double board)', cc.includes('setLiveTasks([])'))

// ── composer internals: byte-for-byte untouched (standing rule) ─────
console.log('── client: composer internals untouched ──')
ok('textarea ref + autoResize + focus system intact', cc.includes('textareaRef') && cc.includes('autoResize') && cc.includes('collapsedInputRef'))

console.log(`\nRESULT: ${pass} passed, ${fail} failed`)
process.exit(fail === 0 ? 0 : 1)
