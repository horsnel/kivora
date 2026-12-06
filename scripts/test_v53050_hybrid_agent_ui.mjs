#!/usr/bin/env node
// ─────────────────────────────────────────────────────────────────────────────
// v5.30.50 "Hybrid Agent UI" assertion suite
// The uploaded kivora-hybrid-agent-ui.html is the design source of truth:
// every block (Reasoning / Task Board / Terminal / File Tree / Diff /
// Artifact Preview / Progress Report / Action Card) renders from REAL data,
// with the mockup's exact classes, animations and palette. This suite
// string-checks the shipped sources and EVALS the real pure logic
// (computeArtifactDiff / findPrevArtifact / recorderCheckpoint) extracted
// from the files — no invented behavior, no mocked code under test.
// ─────────────────────────────────────────────────────────────────────────────
import { readFileSync } from 'node:fs'

let pass = 0, fail = 0
const ok = (name, cond) => {
  if (cond) { pass++; console.log(`  ✓ ${name}`) }
  else { fail++; console.log(`  ✗ ${name}`) }
}
const read = (p) => readFileSync(p, 'utf8')

const ROOT = new URL('../', import.meta.url).pathname
const cc = read(`${ROOT}app/chat/ChatClient.jsx`)
const card = read(`${ROOT}components/ChatNoticeCard.jsx`)
const route = read(`${ROOT}app/api/chat/route.js`)
const css = read(`${ROOT}app/globals.css`)
const mockup = read('/home/z/my-project/upload/kivora-hybrid-agent-ui.html')

// ── 0. the mockup is real and was read as the source of truth ──
console.log('── mockup contract ──')
ok('the uploaded mockup carries the seven blocks', ['REASONING BLOCK', 'REPLIT TASK BOARD', 'BOLT TERMINAL', 'BOLT FILE TREE', 'CURSOR DIFF VIEW', 'REPLIT ARTIFACT PREVIEW', 'KIMI PROGRESS REPORT', 'KIVORA ACTION CARD'].every(s => mockup.includes(s)))

// ── 1. mockup CSS verbatim in globals.css ──
console.log('── mockup CSS (verbatim classes + keyframes) ──')
ok('step-animate + slideIn keyframes', css.includes('@keyframes slideIn') && css.includes('.step-animate { animation: slideIn 0.3s ease-out forwards; }'))
ok('task-scroll + task-card (snap)', css.includes('.task-scroll { overflow-x: auto; scroll-snap-type: x mandatory;') && css.includes('.task-card { scroll-snap-align: start; flex-shrink: 0; }'))
ok('cursor-blink + blink keyframes', css.includes('@keyframes blink { 0%, 100% { opacity: 1; } 50% { opacity: 0; } }') && css.includes('.cursor-blink { animation: blink 1s step-end infinite; }'))
ok('diff line classes exact (rgba fills + 2px borders)', css.includes('.diff-line-add { background-color: rgba(34, 197, 94, 0.1); border-left: 2px solid #22c55e; }') && css.includes('.diff-line-remove { background-color: rgba(239, 68, 68, 0.1); border-left: 2px solid #ef4444; }'))
ok('fade-in + fadeIn keyframes', css.includes('@keyframes fadeIn') && css.includes('.fade-in { animation: fadeIn 0.4s ease-out forwards; }'))
ok('typing-dots exact (1.5s, content dots)', css.includes(".typing-dots::after { content: ''; animation: typing 1.5s infinite; }") && css.includes("25% { content: '.'; }") && css.includes("75% { content: '...'; }"))
ok('turn-based reveal (display:none until .show)', css.includes('.turn:not(.show) { display: none; }') && css.includes('.turn.show { animation: fadeIn 0.4s ease-out forwards; }'))

// ── 2. Reasoning block (mockup block 1) ──
console.log('── reasoning block (mockup #1) ──')
ok('unified card skin + red left edge header', cc.includes('turn show bg-[#0c0c0c] rounded-2xl overflow-hidden w-full shadow-lg shadow-black/40') && cc.includes('border-l-2 border-red-500'))
ok("'Thinking process...' header label while streaming", cc.includes("'Thinking process...'"))
ok("tool activity header 'Working · {tool}' kept (v5.30.49)", cc.includes('`Working · ${tool}`'))
ok('step rows: green check-circle for done steps', cc.includes('<polyline points="22 4 12 14.01 9 11.01" />') && cc.includes('text-[13px] text-gray-300 font-medium'))
ok('active step: red spinner + typing-dots + red-400 text', cc.includes('text-[13px] text-red-400 font-medium') && cc.includes('<span className="typing-dots" data-reasoning-pulse="true" />'))
ok('step-animate rides the finished step rows', cc.includes('className="flex items-start gap-3 step-animate"'))
ok('transcript capped to the newest 8 steps', cc.includes('lines.slice(-8)'))

// ── 3. Task board (mockup block 2) ──
console.log('── task board (mockup #2) ──')
ok("'Project Tasks' header + red badge", cc.includes('Project Tasks') && cc.includes('bg-red-500/10 text-red-500 px-2 py-0.5 rounded border border-red-500/20'))
ok('task cards: w-40, #1a1a1a, white/5, rounded-xl + snap classes', cc.includes('task-card w-40 bg-[#1a1a1a] border border-white/5 rounded-xl p-3') && cc.includes('flex gap-2 task-scroll pb-2'))
ok('status labels: Active (red) / Ready (green) / Failed', cc.includes("'Active'") && cc.includes("'Ready'") && cc.includes("'Failed'"))
ok('progress bar on the active card (h-1, bg-red-500)', cc.includes('h-1 w-full bg-white/10 rounded-full overflow-hidden') && cc.includes("h-full bg-red-500 transition-all duration-500"))

// ── 4. Terminal (mockup block 3a) ──
console.log('── bolt terminal (mockup #3a) ──')
ok('font-mono 11px card + Terminal header', cc.includes('bg-[#0c0c0c] rounded-2xl overflow-hidden font-mono text-[11px]') && cc.includes('<span className="text-gray-400 font-semibold">Terminal</span>'))
ok('green ✓ lines + red active line + blinking cursor bar', cc.includes('<span className="text-green-400">✓ </span>') && cc.includes('w-1.5 h-3 bg-gray-400 cursor-blink inline-block ml-1'))
ok('exit-code line rendered red on failure', cc.includes('[Exit code: '))
ok('persisted turn renders the honest compact summary from real flags', cc.includes('`Executed ${msg.execLanguage || \'code\'} on ${msg.accelerator || \'T4\'}`') && cc.includes("'Executed in sandbox'"))
ok('the retired compact pill leaves no duplicate surface', !cc.includes('GPU executed ('))

// ── 5. File tree (mockup block 3b) ──
console.log('── bolt file tree (mockup #3b) ──')
ok('Files card: folder header + count + mono rows', cc.includes('<span className="text-[12px] font-medium text-gray-300">Files</span>') && cc.includes('p-2 flex flex-col gap-0.5 text-[12px] font-mono text-gray-400'))
ok('rows wired to the real workspace listing (/api/vfs)', cc.includes("fetch('/api/vfs?workspace=' + encodeURIComponent(sessionId || 'default')"))
ok('listing is signed-in only and best-effort (no invented data)', cc.includes('refreshAgentFiles') && cc.includes('if (!res.ok) return'))

// ── 6. Diff view (mockup block 4) ──
console.log('── cursor diff view (mockup #4) ──')
ok('diff card: mono header + +/- counts + Accept/Reject footer', cc.includes('data-artifact-diff="true"') && cc.includes('Reject') && cc.includes('Accept') && cc.includes('bg-green-500/10 hover:bg-green-500/20 border border-green-500/20 text-green-400'))
ok('diff body on #0a0a0a with the mockup line classes', cc.includes('p-3 font-mono text-[12px] leading-loose bg-[#0a0a0a] overflow-x-auto') && cc.includes('diff-line-remove px-2 text-red-300') && cc.includes('diff-line-add px-2 text-green-300'))
ok('Reject reruns the turn (real behavior, no invented revert)', cc.includes('onReject={() => rerunFrom(i)}'))
ok('Accept dismisses the review for the session', cc.includes('setDiffDismissed(prev => ({ ...prev, [i]: String(art.title || \'\') })'))

// ── eval the REAL diff logic from source ──
console.log('── diff logic (real code, evaluated) ──')
{
  const fn = cc.match(/function computeArtifactDiff\(oldCode, newCode\) \{[\s\S]*?\n\}/)?.[0]
  const fn2 = cc.match(/function findPrevArtifact\(msgs, idx, artifact\) \{[\s\S]*?\n\}/)?.[0]
  ok('computeArtifactDiff + findPrevArtifact exist at module scope', !!fn && !!fn2)
  if (fn && fn2) {
    const diff = eval(`(${fn})`)
    const find = eval(`(${fn2})`)
    const oldCode = 'export default function A() {\n  return <div class="grid">x</div>\n}\n'
    const newCode = 'export default function A() {\n  return <div class="flex">x</div>\n}\n'
    const d = diff(oldCode, newCode)
    ok('identical head/tail collapse to the changed middle', d.removed.join('\n').includes('grid') && d.added.join('\n').includes('flex') && !d.same)
    ok('same inputs report same=true', diff(oldCode, oldCode).same === true)
    ok('context rows captured (changed middle framed by unchanged lines)', d.contextBefore.length >= 1 && d.contextAfter.length >= 1)
    const msgs = [
      { role: 'user', content: 'hi' },
      { role: 'assistant', artifacts: [{ type: 'html', title: 'Landing', code: oldCode }] },
      { role: 'user', content: 'update it' },
      { role: 'assistant', artifacts: [{ type: 'html', title: 'Landing', code: newCode }] },
    ]
    const prev = find(msgs, 3, msgs[3].artifacts[0])
    ok('findPrevArtifact matches the earlier same-titled version', prev && prev.code === oldCode)
    ok('no false match for a new title', find(msgs, 3, { type: 'html', title: 'Other', code: newCode }) === null)
  }
}

// ── 7. Artifact preview (mockup block 5) ──
console.log('── artifact preview (mockup #5) ──')
ok('card header: Live Preview + Open button', cc.includes("'Live Preview: '") || cc.includes('Live Preview: {title'), )
ok('real sandboxed iframe preview for HTML artifacts (scaled)', cc.includes('srcDoc={artifact.code}') && cc.includes('sandbox="allow-scripts"') && cc.includes('w-[400%] h-[400%] origin-top-left scale-[0.25] border-0 pointer-events-none'))
ok('mockup skeleton surface for non-HTML artifacts (verbatim classes)', cc.includes('h-32 bg-gradient-to-br from-gray-900 to-black flex items-center justify-center border-b border-white/5 relative') && cc.includes('w-8 h-8 rounded-full bg-red-500/20'))
ok('Open + Apply Changes wired to the real artifact panel (header + footer via onOpen)', cc.includes("onOpen={() => { setActiveArtifact(artifact); setArtifactPanelOpen(true) }}") && (cc.match(/onClick=\{onOpen\}/g) || []).length >= 2 && cc.includes('Apply Changes'))
ok('deploy-failure pill lives in the card footer (v5.30.49 strings intact)', cc.includes('data-deploy-pill="true"') && cc.includes('Status: Deploy Failed'))
ok('standalone pill survives as the no-artifact fallback', cc.includes("msg.deployFailed && !(Array.isArray(msg.artifacts) && msg.artifacts.length > 0)"))

// ── 8. Action card (mockup block 7 = ChatNoticeCard) ──
console.log('── action card (mockup #7) ──')
ok('unified notice-card skin (#0c0c0c, borderless, rounded-2xl, p-4)', card.includes('turn show bg-[#0c0c0c] rounded-2xl p-4 mt-1 max-w-full shadow-lg shadow-black/40'))
ok('icon circle w-8 h-8 rounded-full + tinted tone badge', card.includes('w-8 h-8 rounded-full border flex items-center justify-center shrink-0'))
ok('white pill CTA (rounded-xl, active:scale-95, mockup exact)', card.includes('w-full py-2.5 bg-white text-black text-[13px] font-semibold rounded-xl active:scale-95 transition-transform'))
ok('checkpoint steps keep their marker and gain mockup step rows', card.includes('data-checkpoint-steps="true"') && card.includes('step-animate'))
ok('no centered legacy card remains', !card.includes('text-center') && !card.includes('max-w-sm'))
ok('tone tints kept (error faint red / stopped neutral / checkpoint sky)', card.includes("error: { badge: 'bg-red-500/[0.07] border-red-500/20'") && card.includes("stopped: { badge: 'bg-white/[0.04] border-white/[0.06]'") && card.includes("checkpoint: { badge: 'bg-sky-500/10 border-sky-500/20'"))

// ── 9. Progress report (mockup block 6) — the assistant text ──
console.log('── progress report (mockup #6, card-less) ──')
ok('assistant text is the 15px body between cards (MarkdownRenderer unchanged)', cc.includes('<AssistantContent content={msg.content} streaming={streaming && i === messages.length - 1} />'))
ok('markdown root already carries the mockup type scale', read(`${ROOT}components/MarkdownRenderer.jsx`).includes('text-[15px] leading-[1.7]'))

// ── 10. Render order: mockup block order 1→2→3→4→5 in the DOM ──
console.log('── render pipeline order ──')
{
  const iReason = cc.indexOf('<ReasoningBlock')
  const iTasks = cc.indexOf('<AgentTaskBoard')
  const iTerm = cc.indexOf('<AgentTerminalCard')
  const iFiles = cc.indexOf('<AgentFileTree')
  const iDiff = cc.indexOf('<ArtifactDiffCard')
  const iPrev = cc.indexOf('<ArtifactPreviewCard')
  const iNotice = cc.indexOf('<ChatNoticeCard')
  ok('blocks render in mockup order: reasoning → tasks → terminal → files → diff → preview', iReason < iTasks && iTasks < iTerm && iTerm < iFiles && iFiles < iDiff && iDiff < iPrev)
  ok('notice/action card renders after the artifact preview (text sits between)', iPrev < iNotice)
}

// ── 11. Live wiring: real events feed the blocks ──
console.log('── live wiring (real SSE events) ──')
ok('status start pushes a live task card (screenshot/image excluded)', cc.includes("setLiveTasks(prev => [...prev.slice(-11), { tool: String(evt.tool).slice(0, 40), active: true, ok: null, note: '' }])"))
ok('exec event starts the inline terminal with the real language', cc.includes("lang: LANG_NAMES[evt.language_id] || 'code',"))
ok('done event marks the task + attaches the real output', cc.includes('next[k] = { ...next[k], active: false, ok: okNow, note: okNow ? \'\' : String(evt.output || \'failed\')'))
ok('workspace listing refreshes after a live exec', cc.includes('if (liveExecRef.current) refreshAgentFiles()'))
ok('live tasks/exec clear at settle, empty-retry and catch (handover to persisted)', (cc.match(/setLiveTasks\(\[\]\)/g) || []).length === 3 && (cc.match(/setLiveExec\(null\)/g) || []).length === 3)
ok('fresh send resets files + diff dismissals', cc.includes('setLiveFiles(null)') && cc.includes('setDiffDismissed({})'))

// ── 12. Persistence: checkpoint ledger reaches every payload ──
console.log('── server: task ledger on done payloads ──')
ok('recorderCheckpoint reads the ledger from the recorder snapshot', route.includes('function recorderCheckpoint(genRecorder)') && route.includes('genRecorder?.snapshot?.().meta'))
{
  const fn = route.match(/function recorderCheckpoint\(genRecorder\) \{[\s\S]*?\n\}/)?.[0]
  ok('recorderCheckpoint evals', !!fn)
  if (fn) {
    const cp = eval(`(${fn})`)
    const rec = { snapshot: () => ({ meta: { checkpoint: { steps: [{ seq: 1, tool: 'web_search', ok: true, note: 'found 3 sources  ' }, { seq: 2, tool: 'exec', ok: false, note: 'exit 1' }], total: 5 } } }) }
    const out = cp(rec)
    ok('steps sanitized (trim note, ok flag, cap)', out.steps.length === 2 && out.steps[0].note === 'found 3 sources' && out.steps[1].ok === false && out.total === 5)
    ok('no ledger → null (text-only turns render no board)', cp({ snapshot: () => ({ meta: {} }) }) === null && cp(null) === null)
  }
}
ok('tool path: ledger merged into response + saved message', route.includes('const taskLedger = recorderCheckpoint(genRecorder)') && route.includes('if (taskLedger) response.checkpoint = taskLedger') && route.includes('if (taskLedger) assistantMsg.checkpoint = taskLedger'))
ok('disconnect guard finish carries the ledger', route.includes('...(recorderCheckpoint(genRecorder) ? { checkpoint: recorderCheckpoint(genRecorder) } : {})'))
ok('graceful stop carries the ledger (task board on saved drafts)', route.includes('...(taskLedgerG ? { checkpoint: taskLedgerG } : {})') && route.includes('if (taskLedgerG) assistantMsg.checkpoint = taskLedgerG'))

// ── 13. Hydration guards ──
console.log('── hydration + mapping ──')
ok('normalizeMessage shape-guards msg.checkpoint (steps array, cap 20)', /if \(msg\.checkpoint != null\) \{[\s\S]*?msg\.checkpoint\.steps\.slice\(0, 20\)[\s\S]*?\} else delete msg\.checkpoint\n  \}/.test(cc))
ok('applyChatMeta maps the success ledger (error turns keep the notice branch)', cc.includes("if (!msg.notice && data.checkpoint && typeof data.checkpoint === 'object' && Array.isArray(data.checkpoint.steps) && data.checkpoint.steps.length > 0) {"))
ok('persisted board renders only on non-streaming rows without a notice', cc.includes(': (!notice && msg.checkpoint && Array.isArray(msg.checkpoint.steps) && msg.checkpoint.steps.length > 0))'))

// ── 14. Composer (mockup bottom bar, real bindings) ──
console.log('── composer chrome ──')
// v5.30.52 — the pill set moved to AGENT_MODES (Full-Stack/Writing/Data/PPT,
// the mockup's exact labels) with the toggle-off handler, and the @ button
// became the Context Tagger (workspace dropdown); the device picker only
// remains inside the dropdown's upload row. Updated to the new intended shape.
ok('mode pills row: AGENT_MODES bound to focusMode with toggle-off', cc.includes('data-mode-pills="true"') && cc.includes('{AGENT_MODES.map((m) => {') && cc.includes('onClick={() => setFocusMode(activeMode ? \'All\' : m.id)}'))
ok('active/inactive pill classes exact (mockup Z.ai pills, red-500 active)', cc.includes('bg-red-600/10 border-red-500/20 text-red-500') && cc.includes('bg-[#1a1a1a] border border-white/5 text-gray-400 hover:bg-[#222]'))
ok('@ context pill: mockup red mono pill on the real reply-reference chip', cc.includes('data-reply-chip="true"') && cc.includes('px-2.5 py-1 bg-red-500/10 border border-red-500/20 rounded-md text-[11px] font-mono text-red-500'))
ok('Add context is the Context Tagger (v5.48: real-files list + upload row live in the Ghost Bottom Sheet; upload row keeps the picker)', cc.includes('data-context-upload="true"') && cc.includes('<div className="chat-dd-title">{t(\'chat.context.add\')}</div>') && (cc.match(/fileInputRef\.current\?\.click\(\)/g) || []).length === 1 && !cc.includes('data-context-menu="true"'))
ok('composer textareas untouched (collapsed + expanded both present, one occurrence each)', (cc.match(/chat-collapsed-input resize-none/g) || []).length === 1 && (cc.match(/className="chat-textarea-expanded scrollbar-none"/g) || []).length === 1)

// ── 15. Action bar harmonization ──
console.log('── action bar ──')
ok('bar icons use the mockup gray scale (text-gray-500 hover:text-gray-300)', cc.includes('text-gray-500 hover:text-gray-300 hover:bg-white/[0.05] transition-colors disabled:opacity-40'))
ok('all six real actions survive (copy/quote/save/up/down/rerun/quota)', ['data-ab="copy"', 'data-ab="quote"', 'data-ab="save"', 'data-ab="up"', 'data-ab="down"', 'data-ab="rerun"', 'data-ab="quota"'].every(s => cc.includes(s)))

// ── 16. Platform palette discipline ──
console.log('── palette discipline ──')
ok('no #FF3366 in the new Hybrid blocks (accent = red-500/red-600 per mockup)', (() => {
  const seg = cc.slice(cc.indexOf('// ── v5.30.50 Reasoning block'), cc.indexOf('// v5.30.15 — assistant text may carry'))
  return !seg.includes('FF3366')
})())
ok('unified hex surfaces (#0c0c0c cards, #1a1a1a headers, #0a0a0a diff bg)', cc.includes('bg-[#0c0c0c]') && cc.includes('bg-[#1a1a1a] px-3 py-2 flex items-center gap-2 border-b border-white/5') && cc.includes('bg-[#0a0a0a] overflow-x-auto'))

// ── suite summary ──
console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
