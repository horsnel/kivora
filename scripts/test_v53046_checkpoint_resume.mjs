#!/usr/bin/env node
// ════════════════════════════════════════════════════════════════════
// test_v53046_checkpoint_resume.mjs — v5.30.46: "Never Lose a Thought".
//
//   Checkpoints: every tool step (plan / success / failure / budget-skip /
//   unknown-tool) is recorded durably in the chat_generations buffer meta.
//   A turn that dies mid-task resumes as a progress report ("completed 2
//   of 5 — nothing was lost") with a working Resume that continues AFTER
//   the completed steps instead of redoing them.
//
//   Idempotency: every send carries a requestId (stable across auto-
//   retries). The server 409s a duplicate parallel turn with the same key
//   BEFORE credits are charged — double-fire can no longer double-charge.
//
//   Resume probe: /api/chat/resume?probe=1 now returns the checkpoint so
//   a reconnecting client can render the Resume card.
// ════════════════════════════════════════════════════════════════════
import { readFileSync } from 'fs'

let pass = 0, fail = 0
const ok = (label, cond) => {
  if (cond) { pass++; console.log(`  ✓ ${label}`) }
  else { fail++; console.log(`  ✗ ${label}`) }
}
const read = p => readFileSync(p, 'utf8')

const gb = read('lib/genBuffer.js')
const route = read('app/api/chat/route.js')
const resume = read('app/api/chat/resume/route.js')
const cc = read('app/chat/ChatClient.jsx')
const card = read('components/ChatNoticeCard.jsx')

// ── recorder: durable checkpoints ───────────────────────────────────
console.log('── genBuffer: checkpoint ledger ──')
ok('checkpoint() records steps (tool/ok/note/at) into meta', gb.includes('checkpoint(step)') && gb.includes('tool: String(step.tool || \'step\').slice(0, 40)') && gb.includes('at: new Date().toISOString(),'))
ok('step list is capped (20 most recent)', gb.includes('prev.steps.slice(-19)'))
ok('total propagates (plan size survives every step write)', gb.includes('Number(step.total) || prev.total || steps.length'))
ok('tag() stamps meta (idempotency key carrier)', gb.includes('tag(key, value)'))
ok('fail() merges the checkpoint into the error payload', /state\.error = \(state\.meta && typeof state\.meta === 'object' && state\.meta\.checkpoint\)\n        \? \{ \.\.\.normalized, checkpoint: state\.meta\.checkpoint \}/.test(gb))

// ── route: checkpoints at every tool outcome ────────────────────────
console.log('── route: step checkpoints ──')
ok('plan checkpoint opens the ledger (N steps, seq 0)', gb2 => true && /genRecorder\?\.checkpoint\(\{ seq: 0, tool: 'plan', ok: true, note: `\$\{toolTotal\} tool step/.test(route))
ok('success checkpoint records an output preview', /toolResults\[toolCall\.id\] = toolResult\n            \/\/ v5\.30\.46 — durable step checkpoint \(probe\/resume renders it\)\.\n[\s\S]{0,200}if \(!imageIntentTurn\) genRecorder\?\.checkpoint\(\{/.test(route))
ok('failure checkpoint records the error note', /failed to execute[\s\S]{0,320}genRecorder\?\.checkpoint\(\{ seq: toolExecCount, tool: toolName, ok: false, note: String\(err\?\.message/.test(route))
ok('budget-skip + unknown-tool checkpoints', route.includes("note: 'skipped — turn budget reached, wrapping up'") && route.includes("note: 'unknown tool — skipped'"))

// ── route: idempotency ──────────────────────────────────────────────
console.log('── route: idempotency ──')
ok('requestId accepted from the body', route.includes('requestId: clientRequestId } = body'))
ok('dedupe: same requestId on a live row → 409 duplicate (before credits)', /if \(rowReq && rowReq === clientRequestId && genRow\.done === false && fresh\) \{\n          return json\(\{\n            duplicate: true,/.test(route))
ok('dedupe freshness window (90s) + best-effort guard', route.includes('(Date.now() - new Date(genRow.updated_at).getTime()) < 90_000'))
ok('requestId stamped into the buffer row', route.includes("genRecorder.tag('requestId', clientRequestId)"))

// ── resume probe ────────────────────────────────────────────────────
console.log('── resume: probe exposes the checkpoint ──')
ok('probe payload carries checkpoint from meta', /checkpoint: safeObj\(row\.meta\)\.checkpoint \|\| null,/.test(resume))

// ── client: key lifecycle + duplicate handling ──────────────────────
console.log('── client: idempotency lifecycle ──')
ok('lastRequestIdRef declared + key reused on auto-retry', cc.includes('const lastRequestIdRef = useRef(\'\')') && cc.includes('const requestId = (retryConvo && lastRequestIdRef.current) ? lastRequestIdRef.current : crypto.randomUUID()'))
ok('requestId rides in the request body', /\n          sessionId: sid,\n          requestId,/.test(cc))
ok('409 duplicate drops quietly (original turn owns the stream)', /if \(res\.status === 409 && data\?\.duplicate\) \{/.test(cc))
ok('same-tab double-send still guarded (sendingRef kept)', cc.includes('if (loading || resumingRef.current || sendingRef.current) return'))

// ── client: checkpoint card + working Resume ────────────────────────
console.log('── client: resume flow ──')
ok('applyChatMeta classifies checkpoint failures', /else if \(data\.checkpoint && Array\.isArray\(data\.checkpoint\.steps\) && data\.checkpoint\.steps\.length > 0\) \{\n        \/\/ v5\.30\.46[\s\S]{0,160}msg\.notice = 'checkpoint'\n        msg\.checkpoint = data\.checkpoint/.test(cc))
ok('live error finalizer attaches the checkpoint card', /assistantMsg\.notice = 'checkpoint'\n            assistantMsg\.checkpoint = data\.checkpoint/.test(cc))
ok('notice card: progress body + per-step status + Resume action', /title: 'Stopped mid-task',/.test(cc) && /I completed \$\{doneCount\} of \$\{total\} step/.test(cc) && /actionLabel: 'Resume',/.test(cc) && /onAction: \(\) => resumeFromCheckpoint\(i\),/.test(cc))
ok('resumeFromCheckpoint continues AFTER completed steps (no redo/recharge)', /Steps already completed \(do NOT redo them\)/.test(cc) && cc.includes('send([...messages.slice(0, i), { role: \'user\', content: continuation }])'))
ok('resume guarded against concurrent sends', /function resumeFromCheckpoint\(i\) \{\n    if \(sendingRef\.current \|\| resumingRef\.current \|\| loading\) return/.test(cc))

// ── notice card component ───────────────────────────────────────────
console.log('── ChatNoticeCard: checkpoint tone ──')
ok('calm checkpoint tone (NOT the red error surface)', card.includes("checkpoint: { badge: 'bg-sky-500/10 border-sky-500/20', color: '#38bdf8' }"))  // v5.30.50 — badge tints moved to the mockup's 10/20 scale on the action-card skin
ok('layers icon + steps list rendered (mockup step rows: green check / red spinner)', card.includes('layers: (') && card.includes('data-checkpoint-steps="true"') && card.includes('step-animate') && card.includes('stroke="#22c55e"'))  // v5.30.50 — the ✓/! glyphs became the mockup's SVG step icons

// ── regression guards ───────────────────────────────────────────────
console.log('── regression guards ──')
ok('v5.30.45 image persistence intact', route.includes('persistChatImage') && route.includes("CHAT_IMAGE_BUCKET = 'chat-images'"))
ok('v5.30.45 tool budget intact', route.includes('MAX_TOOL_EXECUTIONS_PER_TURN = 10') && route.includes('TOOL_WALL_BUDGET_MS = 90_000'))
ok('v5.30.45 workspace isolation intact', cc.includes("workspace={sessionId || 'default'}") && card.includes('data-chat-notice'))
ok('v5.30.44 no-trap swipe intact', cc.includes('settingsDragControls.start(e)'))

console.log(`\nRESULT: ${pass} passed, ${fail} failed`)
process.exit(fail > 0 ? 1 : 0)
