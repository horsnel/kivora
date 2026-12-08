#!/usr/bin/env node
// test_v53060_artifacts_edit_menu.mjs — v5.30.60 assertion suite.
// Two shipped fixes:
//   A. Artifact persistence: every chat turn re-saved the session row from the
//      CLEAN request history, wiping artifacts/artifactIncomplete/reasoning/
//      checkpoint/deployFailed/generationStopped/feedback off every PRIOR
//      message — artifact cards vanished on the next turn/reload. storedHistory
//      now merges those keys back from the row being replaced (index-aligned,
//      role+content gated, shape-guarded), and all five save sites pass the
//      prior messages (the tools path gained the row read it was missing).
//   B. User-message context menu: right-click/long-press opens the bubble
//      action card with Copy / Share / Edit message (Lucide geometry icons,
//      spec card classes). Edit puts the typed text back into the composer via
//      setInput + the existing autoResize entry point and truncates client
//      state; the send replaces the saved row with the truncated history —
//      that IS backend truncation in single-JSONB-row storage. The composer
//      textarea/focus/expand systems are NOT modified.
// Pattern: real unit tests for the pure logic (storedHistory + merge extracted
// and evaluated — route.js can't be imported under Node's edge deps), direct
// import of lib/messageActions.js, source pins for the wiring.
import { readFileSync } from 'fs'
import { canEditMessage, editMessageSource, rerunTruncation } from '../lib/messageActions.js'

let pass = 0, fail = 0
const ok = (name, cond) => { if (cond) { pass++; console.log('  ok  ', name) } else { fail++; console.log('  FAIL', name) } }
console.log('v5.30.60 — artifact persistence + user-message edit menu')

// ── Extract the pure server functions from route.js ──
const route = readFileSync('app/api/chat/route.js', 'utf8')
function extractFn(src, name) {
  const start = src.indexOf(`function ${name}(`)
  if (start === -1) return null
  let i = src.indexOf('{', start), depth = 0, end = -1
  for (; i < src.length; i++) {
    if (src[i] === '{') depth++
    else if (src[i] === '}') { depth--; if (depth === 0) { end = i + 1; break } }
  }
  return end === -1 ? null : src.slice(start, end)
}
const mergeSrc = extractFn(route, 'mergePriorMessageState')
const storedSrc = extractFn(route, 'storedHistory')
if (!mergeSrc || !storedSrc) { console.log('  FAIL could not extract storedHistory/mergePriorMessageState'); process.exit(1) }
const capM = route.match(/const PRIOR_ARTIFACT_CODE_CAP = ([\d* ]+?)\n/)
const capExpr = capM ? capM[1].trim() : '512 * 1024'
const stored = new Function(`const PRIOR_ARTIFACT_CODE_CAP = ${capExpr}\n${mergeSrc}\n${storedSrc}\nreturn storedHistory`)()
const PRIOR_CAP = 512 * 1024

// ── A1. The core regression: a follow-up turn must NOT wipe prior artifacts ──
{
  const artifact = { type: 'html', title: 'Landing page', code: '<html>…</html>' }
  const priorRow = [
    { role: 'user', content: 'build me a landing page' },
    { role: 'assistant', content: 'Here is your landing page.', artifacts: [artifact], reasoning: 'planned the layout', checkpoint: { steps: [{ seq: 1, tool: 'compose', ok: true, note: 'final reply composed' }], total: 1 }, feedback: 'up' },
    { role: 'user', content: 'make the header blue' },
  ]
  const request = [
    { role: 'user', content: 'build me a landing page' },
    { role: 'assistant', content: 'Here is your landing page.' }, // CLEAN — no artifacts (as the client sends)
    { role: 'user', content: 'make the header blue' },
  ]
  const out = stored(request, { role: 'user', content: 'make the header blue' }, priorRow)
  const saved = out[1]
  ok('prior assistant keeps artifacts on the follow-up save', Array.isArray(saved.artifacts) && saved.artifacts[0]?.title === 'Landing page' && saved.artifacts[0]?.type === 'html')
  ok('prior assistant keeps reasoning/checkpoint/feedback through the merge', saved.reasoning === 'planned the layout' && saved.checkpoint?.steps?.length === 1 && saved.feedback === 'up')
  ok('stored history still ends on the new user message', out[out.length - 1].content === 'make the header blue' && out.length === 3)
}

// ── A2. Identity gate: mismatched content does NOT attach wrong state ──
{
  const out = stored(
    [{ role: 'user', content: 'different question' }, { role: 'assistant', content: 'a reshaped reply' }, { role: 'user', content: 'x' }],
    { role: 'user', content: 'x' },
    [{ role: 'user', content: 'original' }, { role: 'assistant', content: 'original reply', artifacts: [{ type: 'html', title: 't', code: '<p/>' }] }, { role: 'user', content: 'x' }],
  )
  ok('content mismatch → no cross-attached artifacts', !('artifacts' in out[1]))
}

// ── A3. Truncation (edit-message send): prefix-aligned merge still works ──
{
  const priorRow = [
    { role: 'user', content: 'q1' },
    { role: 'assistant', content: 'a1', artifacts: [{ type: 'svg', title: 'logo', code: '<svg/>' }] },
    { role: 'user', content: 'q2' },
    { role: 'assistant', content: 'a2', artifacts: [{ type: 'html', title: 'page', code: '<html/>' }] },
    { role: 'user', content: 'q3' },
  ]
  // edited send: history truncated at index 1 + the edited message
  const truncated = [
    { role: 'user', content: 'q1' },
    { role: 'assistant', content: 'a1' },
    { role: 'user', content: 'q1 (edited)' },
  ]
  const out = stored(truncated, { role: 'user', content: 'q1 (edited)' }, priorRow)
  ok('truncated send keeps the surviving turn’s artifacts', out[1]?.artifacts?.[0]?.title === 'logo')
  ok('truncated send drops everything after the edit point', out.length === 3 && out[2].content === 'q1 (edited)')
}

// ── A4. No prior row (fresh session) behaves exactly as before ──
{
  const out = stored(
    [{ role: 'user', content: 'hello' }],
    { role: 'user', content: 'hello' },
    undefined,
  )
  ok('fresh session: single user message, no phantom fields', out.length === 1 && out[0].role === 'user' && !('artifacts' in out[0]))
  const legacy = stored([{ role: 'user', content: 'a' }, { role: 'assistant', content: 'b' }, { role: 'user', content: 'c' }], { role: 'user', content: 'c' }, 'not-an-array')
  ok('non-array prior disables the merge (legacy drift safe)', legacy.length === 3 && !('artifacts' in legacy[1]))
}

// ── A5. Shape guards: drifted values are dropped, oversized code dropped ──
{
  const out = stored(
    [{ role: 'user', content: 'q' }, { role: 'assistant', content: 'a' }, { role: 'user', content: 'q2' }],
    { role: 'user', content: 'q2' },
    [
      { role: 'user', content: 'q' },
      {
        role: 'assistant', content: 'a',
        artifacts: [{ type: 'html', title: 'ok', code: '<p>hi</p>' }, null, 'leak', { type: 'html', title: 'huge', code: 'x'.repeat(PRIOR_CAP + 1) }, [1, 2]],
        artifactIncomplete: { type: 'html', title: 'cut', reason: 'cut-off' },
        reasoning: 'x'.repeat(9000),
        checkpoint: { steps: [{ seq: 1, tool: 'plan', ok: true, note: 'n' }, null, 'junk'], total: 2 },
        deployFailed: { reason: 'boom', timedOut: true },
        generationStopped: true, stopReason: 'timeout',
        feedback: 'sideways',
      },
      { role: 'user', content: 'q2' },
    ],
  )
  const m = out[1]
  ok('artifact merge keeps clean objects, drops null/string/array items', Array.isArray(m.artifacts) && m.artifacts.length === 1 && m.artifacts[0].title === 'ok')
  ok('oversized artifact code is dropped by the merge cap', !m.artifacts.some(a => a.title === 'huge'))
  ok('artifactIncomplete survives with guarded strings', m.artifactIncomplete?.reason === 'cut-off' && typeof m.artifactIncomplete.type === 'string')
  ok('reasoning capped at 8000', m.reasoning.length === 8000)
  ok('checkpoint steps filtered to objects, total coerced', m.checkpoint.steps.length === 1 && m.checkpoint.total === 2)
  ok('deployFailed shape-guarded', m.deployFailed?.reason === 'boom' && m.deployFailed.timedOut === true)
  ok('generationStopped + stopReason pass', m.generationStopped === true && m.stopReason === 'timeout')
  ok('invalid feedback value dropped', !('feedback' in m))
}

// ── A6. Every save site passes the prior messages ──
ok('five save sites pass session?.messages into storedHistory', (route.match(/storedHistory\(messages, (?:lastUserMsg|storedUserMsg), session\?\.messages\)/g) || []).length === 5)
ok('tools path gained the row read before its save (it was the only site without one)', /const \{ data: session \} = await admin\s*\n\s*\.from\('chat_sessions'\)\s*\n\s*\.select\('messages'\)/.test(route.slice(route.indexOf('// v5.30.60 — read the row being replaced'), route.indexOf('// v5.30.60 — read the row being replaced') + 400)))

// ── B1. Edit source helpers (lib/messageActions.js, direct import) ──
ok('plain user message is editable, full content returned', editMessageSource({ role: 'user', content: 'fix the header' }) === 'fix the header' && canEditMessage({ role: 'user', content: 'fix the header' }) === true)
ok('assistant message never editable', editMessageSource({ role: 'assistant', content: 'sure' }) === null)
ok('image upload (durable ref) not editable', editMessageSource({ role: 'user', content: '[Image: pic.png]\nnice', image: { url: 'https://x/y.jpg' } }) === null)
ok('raw base64 image upload not editable', editMessageSource({ role: 'user', content: '[Image: pic.png]\ndata:image/png;base64,AAAA' }) === null)
ok('file upload uses fileQuestion (typed words only, never the file body)', editMessageSource({ role: 'user', content: '[File: app.html]\n<html>…huge…</html>', fileQuestion: 'review this' }) === 'review this')
ok('file upload without fileQuestion not editable (body is machinery)', editMessageSource({ role: 'user', content: '[File: app.html]\n<html>…</html>' }) === null)
ok('empty/whitespace user message not editable', canEditMessage({ role: 'user', content: '   ' }) === false)
ok('garbage input safe', editMessageSource(null) === null && editMessageSource('string') === null && editMessageSource([]) === null)

// ── B2. Truncation contract: the edit prefix is user-terminated; rerun keeps its own contract ──
{
  const msgs = [{ role: 'user', content: 'q1' }, { role: 'assistant', content: 'a1' }, { role: 'user', content: 'q2' }, { role: 'assistant', content: 'a2' }]
  // bubbleEdit truncates to messages.slice(0, i) with i = the edited user message's index
  const editPrefix = msgs.slice(0, 1)
  ok('edit prefix ends on a user message (send appends the edited text to it)', editPrefix.length === 1 && editPrefix[0].role === 'user')
  ok('rerunTruncation contract unchanged for its own caller (reply index)', rerunTruncation(msgs, 3)?.length === 3 && rerunTruncation(msgs, 3)[2].role === 'user' && rerunTruncation(msgs, 2) === null)
}

// ── B3. Client wiring pins (ChatClient source) ──
const cc = readFileSync('app/chat/ChatClient.jsx', 'utf8')
ok('bubble wrapper opens the menu on contextmenu (was bare preventDefault)', cc.includes('onContextMenu={(e) => startBubbleContextMenu(e, msg, i)}'))
ok('right-click guard: mobile long-press contextmenu cannot double-open', /const startBubbleContextMenu = useCallback\(\(e, msg, index\) => \{\s*e\.preventDefault\(\)\s*if \(bubblePressRef\.current\.longFired\) return/.test(cc))
ok('Edit action gated on role + editable source', cc.includes("{bubbleAction.role === 'user' && bubbleAction.editSource != null && (") && cc.includes('onClick={bubbleEdit}'))
ok('Share action present on the user menu (share icon in the rigid w-6 column, text in flex-1)', cc.includes('<IconShare size={14} className="text-[#737373]" /></span>') && cc.includes('<span className="flex-1">Share</span>'))
ok('IconEdit imported (Lucide edit-3 geometry)', cc.includes('IconEdit, IconShare, IconClock, IconTrash, IconPanelsTopLeft, IconBlocks, IconDotsHorizontal, IconRefreshCw, IconInfo }') && readFileSync('components/Icons.jsx', 'utf8').includes('M8 13.33h6'))
ok('bubbleEdit truncates client state at the edit point', /setMessages\(messages\.slice\(0, i\)\) \/\/ truncate the conversation at the edit point/.test(cc))
ok('bubbleEdit blocked while a turn is loading/resuming/sending', /if \(loading \|\| resumingRef\.current \|\| sendingRef\.current\) return/.test(cc.slice(cc.indexOf('function bubbleEdit'), cc.indexOf('function bubbleEdit') + 600)))
ok('composer safety: edit fills input via setInput + existing autoResize (voice-input precedent), never touching the textarea system', /setInput\(src\)\s*\n\s*if \(textareaRef\.current\) \{\s*\n\s*setTimeout\(\(\) => autoResize\(textareaRef\.current\), 0\)/.test(cc))
ok('composer textarea onChange handler untouched', cc.includes("onChange={e => { setInput(e.target.value); autoResize(e.target) }}"))
ok('card shell carries the spec classes', cc.includes('bg-[#141414] border border-[#262626] rounded-xl shadow-2xl overflow-hidden'))
ok('user card height budget raised for the 3-item menu', cc.includes("msg.role === 'user' ? 190 : 240"))
ok('no invented truncation endpoint (single-JSONB-row replace is the mechanism)', !cc.includes('/api/chat/truncate') && !cc.includes('/api/chat/delete'))

// ── B4. Live-surface data still flows (client normalize + render untouched) ──
ok('normalizeMessages still hydrates persisted artifacts on reload', /for \(const key of \['artifacts', 'opportunityCards'\]\)/.test(cc))
ok('render path still builds preview cards from msg.artifacts', cc.includes('Array.isArray(msg.artifacts) && msg.artifacts.length > 0'))

// ── B5. Request stays clean (no client-side artifact re-upload) ──
ok('send() still maps a clean request history (server merge owns persistence)', /const out = \{ role: m\.role, content: m\.content \}/.test(cc) && /CLEAN conversation state/.test(cc))

// ── C. Neighbors: the pipeline this fix rides on still pins green ──
ok('v5.30.48 pins intact: extract→strip→persist pipeline unchanged in route.js', route.includes('function detectIncompleteArtifact(text)') && route.includes('function persistableArtifacts(list)') && route.includes('ARTIFACT_CODE_CAP = 512 * 1024') && /const cleanSaved = persistableArtifacts\(artifacts\)/.test(route))
ok('v5.30.45 image refs still merge through storedHistory', route.includes('url: String(m.image.url).slice(0, 500)'))
ok('v5.30.52 contextFiles still merge through storedHistory', route.includes('out.contextFiles = m.contextFiles.slice(0, 10)'))
ok('resume route still spreads the full done meta (artifacts ride reconnects)', readFileSync('app/api/chat/resume/route.js', 'utf8').includes('...safeObj(row.meta)'))

console.log(`\nv5.30.60: ${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
