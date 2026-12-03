#!/usr/bin/env node
// ════════════════════════════════════════════════════════════════════
// test_v53049_graceful_degradation.mjs — v5.30.49: Graceful Degradation.
//
//   The report: a hard token limit / backend timeout lands exactly when
//   the model is building (or about to deploy) — the stream dies, the
//   red 'Something went wrong' card paints, and the draft the user
//   watched build is thrown away. This increment:
//     1. Task 1 — the outer catch now runs a graceful finalize: whatever
//        streamed lives in the recorder buffer, gets the SAME persist
//        pipeline as the disconnect guard (extract→strip→persist), and
//        returns a calm done event (generationStopped). Timeout flavor
//        copy ("taking longer than usual — saved the draft"), snag
//        flavor otherwise. The red error card is retired: ChatNoticeCard
//        renders failures on the platform's neutral card with the white
//        pill CTA; the headline is 'Hit a snag', never 'Something went
//        wrong'.
//     2. Task 2 — <think>/<thought> blocks are peeled off the stream
//        server-side (createReasoningTap) into reasoning SSE events +
//        a persisted msg.reasoning transcript; the client renders the
//        collapsible Reasoning block (open + pulsing dot while
//        streaming, 'View reasoning process' collapsed afterwards).
//        Generic tool activity feeds the same block live.
//     3. Task 3 — a failed/timed-out deploy_site call stamps a
//        structured deployFailed marker on the done payload + saved
//        message; the client renders the non-intrusive
//        'Status: Deploy Failed (Retry)' pill next to the artifact card.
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
const card = read('components/ChatNoticeCard.jsx')

// ── functional: the REAL tap + classifier, extracted and evaluated ──
console.log('── functional: reasoning tap (real code) ──')
const classifierSrc = route.match(/function classifyGenerationFailure\(err\) \{[\s\S]*?\n\}/)?.[0]
const tapSrc = route.match(/function createReasoningTap\(emit\) \{[\s\S]*?\n\}\n\n\/\/ Wraps a tap/)?.[0]?.replace(/\n\n\/\/ Wraps a tap$/, '')
const captureSrc = route.match(/function createReasoningCapture\(deliver\) \{[\s\S]*?\n\}/)?.[0]
let tapApi = null
try {
  tapApi = eval(`${classifierSrc}\n${tapSrc}\n${captureSrc}\n({ classifyGenerationFailure, createReasoningCapture })`)
} catch (e) {
  console.log('  ✗ tap/classifier extraction failed:', e.message)
}
if (tapApi) {
  const run = (chunks) => {
    const deltas = [], reasoning = []
    const cap = tapApi.createReasoningCapture((evt) => {
      if (evt.type === 'delta') deltas.push(evt.v)
      else if (evt.type === 'reasoning') reasoning.push(evt.v)
    })
    for (const c of chunks) cap.consume(c)
    cap.flush()
    return { deltas: deltas.join(''), reasoning: reasoning.join('') }
  }
  let r = run(['hello world'])
  ok('plain text → delta only', r.deltas === 'hello world' && r.reasoning === '')
  r = run(['before <think>secret plan</think> after'])
  ok('closed think block → peeled into reasoning, deltas clean', r.deltas === 'before  after' && r.reasoning === 'secret plan')
  r = run(['a <thi', 'nk>mid-tag split</tho', 'ught> b'])
  ok('tags split across chunks (think + thought) → correct routing', r.deltas === 'a  b' && r.reasoning === 'mid-tag split')
  r = run(['Plan: <think>step one, step two'])
  ok('unterminated trailing think → all reasoning (no leak into deltas)', r.deltas === 'Plan: ' && r.reasoning === 'step one, step two')
  r = run(['x <think>t1</think>y <think>t2</think>z'])
  ok('two blocks in one chunk → interleaved correctly', r.deltas === 'x y z' && r.reasoning === 't1t2')
  r = run(['math: 1 < 2 and <b>not a tag</b>'])
  ok("lone '<' at chunk edge doesn't hang or misroute", r.deltas.includes('1 < 2') && r.reasoning === '')
  r = run(['<think>a</think>', 'visible', ' <think>b</think>'])
  ok('capture survives multiple streamed calls (mode resets)', r.deltas === 'visible ' && r.reasoning === 'ab')
  const cap2 = tapApi.createReasoningCapture(() => {})
  cap2.consume('<think>tail held')
  ok('reasoning() returns the capped transcript', cap2.reasoning() === 'tail held')
  ok('classifier: timeout flavor', ['TimeoutError: request timed out', 'aborted before finish', 'ETIMEDOUT'].every(m => tapApi.classifyGenerationFailure({ message: m }) === 'timeout'))
  ok('classifier: token-limit flavor', ['maximum context length reached', "This model's maximum context length is 8192 tokens", 'max_tokens exceeded'].every(m => tapApi.classifyGenerationFailure(new Error(m)) === 'token-limit'))
  ok('classifier: unknown → provider', tapApi.classifyGenerationFailure(new Error('upstream 502')) === 'provider')
}

// ── route: graceful finalize in the outer catch ─────────────────────
console.log('── route: graceful degradation ──')
ok('gracefulFinalize closure defined after the disconnect guard', route.includes('gracefulFinalize = async (failureKind) => {') && route.indexOf('armDisconnectGuard({') < route.indexOf('gracefulFinalize = async (failureKind) => {'))
ok('closure runs the disconnect-guard persist pipeline (polish→extract→strip→incomplete→persistable)', /gracefulFinalize = async \(failureKind\) => \{[\s\S]*?const raw0 = polishReply\(raw\)\n        const artifactsG = extractArtifacts\(raw0\)\n        const reply = stripArtifacts\(raw0\)\n        const incompleteArtifact = detectIncompleteArtifact\(raw0\) \|\| findOversizedArtifact\(artifactsG\)/.test(route))
ok('nothing-usable falls through to the terminal error (no fake save)', route.includes("if (!reply.trim() && cleanG.length === 0 && !incompleteArtifact) return false"))
ok('calm done payload: generationStopped + stopReason + artifacts/marker/reasoning', /const stopPayload = \{[\s\S]*?\.\.\.\(stopped \? \{ generationStopped: true, stopReason: failureKind \} : \{\}\),[\s\S]*?\.\.\.\(cleanG\.length > 0 \? \{ artifacts: sanitizeArtifactList\(cleanG\) \} : \{\}\),[\s\S]*?\.\.\.\(incompleteArtifact \? \{ artifactIncomplete: incompleteArtifact \} : \{\}\),[\s\S]*?\.\.\.\(reasoningText \? \{ reasoning: reasoningText \} : \{\}\),/.test(route))
ok('recorder FINISHES (not fails) with the stopped payload — reconnecting clients get the saved-draft card', route.includes('try { await genRecorder?.finish({ ...stopPayload, interrupted: true }) } catch {}'))
ok('graceful save skips double-save after the disconnect guard (interruptedFinalized guard)', route.includes('if (chatUser?.id && sessionId && !interruptedFinalized && (await historyPersistEnabled(admin, chatUser.id))) {\n          try {\n            const { data: session } = await admin\n              .from(\'chat_sessions\')\n              .select(\'messages\')'))
ok('outer catch: refund runs FIRST (covers both paths)', route.indexOf('catch (err) {\n    console.error(\'[chat]\', err)\n\n    // Refund credits') !== -1 && route.indexOf('refundCredits(admin, chatUser.id') < route.indexOf('gracefulFinalize(classifyGenerationFailure(err))'))
ok('outer catch: graceful branch returns a handled done before any terminal error', route.includes('if (send && gracefulFinalize) {') && route.includes('if (await gracefulFinalize(classifyGenerationFailure(err))) return null'))
ok('terminal path only reachable when nothing was salvageable (fail records the crash)', route.indexOf("try { await genRecorder?.fail({ error: 'I hit a snag reaching the AI service. Please try again in a moment.' }) } catch {}") > route.indexOf('if (await gracefulFinalize(classifyGenerationFailure(err))) return null'))

// ── route: reasoning tap wiring ─────────────────────────────────────
console.log('── route: reasoning tap wiring ──')
ok('capture created once send exists (recorder observes only visible deltas)', route.includes('if (send) reasoningCapture = createReasoningCapture(send)'))
ok('all three streamed calls route deltas through the tap', (route.match(/reasoningCapture \? reasoningCapture\.consume\(v\) : send\(\{ type: 'delta', v \}\)/g) || []).length === 3)
ok('flush after every streamed call (tap mode resets between calls)', (route.match(/reasoningCapture\?\.flush\(\)/g) || []).length >= 3)
ok('done payload + saved message carry the reasoning transcript (tool path)', route.includes('if (turnReasoning) response.reasoning = turnReasoning') && (route.match(/if \(turnReasoning\) assistantMsg\.reasoning = turnReasoning/g) || []).length === 2)

// ── route: deploy-failure capture ───────────────────────────────────
console.log('── route: deploy failure capture ──')
ok('tool-error catch stamps deployFailed for deploy_site (timeout-flagged)', /if \(toolName === 'deploy_site'\) \{[\s\S]*?deployFailed = \{\n                reason: String\(err\?\.message \|\| 'deploy failed'\)[\s\S]*?timedOut: \/timed\?\[\\s-\]\?out\|timeout\/i\.test/.test(route))
ok('deploy_site result parse stamps deployFailed on success:false', /if \(deployResult\.success\) \{[\s\S]*\} else \{\n              \/\/ v5\.30\.49 — structured deploy failure \(see the tool-error site\)\.\n              deployFailed = \{[\s\S]*?String\(deployResult\?\.error \|\| 'deploy failed'\)/.test(route))
ok('deployFailed rides the done payload + the saved message (tool path)', route.includes('if (deployFailed) response.deployFailed = deployFailed') && route.includes('if (deployFailed) assistantMsg.deployFailed = deployFailed'))

// ── client: hydration guards ────────────────────────────────────────
console.log('── client: hydration guards ──')
ok('normalizeMessage shape-guards reasoning (string, capped)', /if \(msg\.reasoning != null\) \{\n    if \(typeof msg\.reasoning === 'string' && msg\.reasoning\.trim\(\)\) msg\.reasoning = msg\.reasoning\.slice\(0, 8000\)\n    else delete msg\.reasoning\n  \}/.test(cc))
ok('normalizeMessage shape-guards generationStopped (+stopReason) and deployFailed', /if \(msg\.generationStopped != null\) \{[\s\S]*?else delete msg\.generationStopped\n  \}\n  if \(msg\.deployFailed != null\) \{[\s\S]*?\} else delete msg\.deployFailed/.test(cc))
ok('applyChatMeta maps reasoning / generationStopped / deployFailed from done + resume payloads', /const liveReasoning = typeof data\.reasoning === 'string' \? data\.reasoning\.trim\(\)\.slice\(0, 8000\) : ''\n    if \(liveReasoning\) msg\.reasoning = liveReasoning\n    if \(data\.generationStopped === true\) \{[\s\S]*?\}\n    if \(data\.deployFailed && typeof data\.deployFailed === 'object'/.test(cc))

// ── client: the red card is gone ────────────────────────────────────
console.log('── client: red card eliminated ──')
ok("'Something went wrong' headline retired from RENDERED strings (comments may document history)", !cc.includes("title: 'Something went wrong'") && !card.includes('Something went wrong'))
ok('no #FF3366 error gradient / aura / glow remains in ChatNoticeCard', !card.includes('FF3366'))
ok('failure tones render on the unified platform card', card.includes('"turn show bg-[#0c0c0c] rounded-2xl p-4 mt-1 max-w-full shadow-lg shadow-black/40"') && !card.includes('isError'))  // v5.30.50 — reskinned onto the Hybrid Agent mockup's action card (#141414/white/10)
ok('error badge: faint platform-accent tint only', card.includes("error: { badge: 'bg-red-500/[0.07] border-red-500/20', color: '#f87171' }"))
ok('stopped tone: fully neutral badge', card.includes("stopped: { badge: 'bg-white/[0.04] border-white/[0.06]', color: '#a3a3a3' }"))
ok('failure CTA is the platform white pill (mockup action-card CTA: rounded-xl, active:scale-95)', card.includes('w-full py-2.5 bg-white text-black text-[13px] font-semibold rounded-xl active:scale-95 transition-transform'))  // v5.30.50 — the mockup's exact CTA classes replace the Offline-era rounded-full pill
ok("noticeFor: calm saved-draft card (timeout flavor uses the exact ask)", cc.includes("msg.generationStopped && !msg.isError") && cc.includes('This ${artifactWord} is taking longer than usual to build. I saved the draft. Would you like to try again?'))
ok("noticeFor: snag flavor copy verbatim", cc.includes("\"I hit a snag while building this. I've saved your progress so far. Would you like me to try again or continue from where I left off?\""))
ok('error notice title is the calm "Hit a snag"', cc.includes("title: 'Hit a snag'"))

// ── client: Reasoning block ─────────────────────────────────────────
console.log('── client: reasoning UI ──')
ok('ReasoningBlock: unified card styling (#0c0c0c, borderless, rounded-2xl, red left edge on the header)', cc.includes('turn show bg-[#0c0c0c] rounded-2xl overflow-hidden w-full shadow-lg shadow-black/40') && cc.includes('w-full flex items-center justify-between p-3.5 hover:bg-white/5 transition-colors border-l-2 border-red-500'))  // v5.30.50 — the Hybrid Agent mockup's reasoning CARD replaces the v5.30.49 inline shell
ok('ReasoningBlock: spinner + typing-dots while streaming (mockup working indicators)', cc.includes('data-reasoning-pulse="true"') && cc.includes('data-reasoning-spinner="true"') && cc.includes('typing-dots') && cc.includes('animate-spin'))  // v5.30.50 — the mockup's spinner + typing-dots replace the v5.30.49 pulsing dot
ok('ReasoningBlock: collapsed summary after the answer', cc.includes('View reasoning process'))  // v5.30.50 — label kept, now inside the mockup header (title style)
ok('ReasoningBlock: open while streaming (useEffect forces open)', /function ReasoningBlock\(\{ text, streaming, tool \}\) \{[\s\S]*?useState\(!!streaming\)[\s\S]*?if \(streaming\) setOpen\(true\)/.test(cc))
ok('stream handler: reasoning events accumulate (ref mirror + state)', cc.includes("liveReasoningRef.current = (liveReasoningRef.current + String(evt.v || '')).slice(-8000)") && cc.includes('setLiveReasoning(liveReasoningRef.current)'))
ok('stream handler: generic tool start feeds the block; exec hands off to the terminal; done clears', cc.includes("if (evt.tool !== 'screenshot_page') setLiveToolName(") && cc.includes('setLiveToolName(null) // the terminal card owns the surface now'))
ok('render: live block only on the streaming row; persisted transcript renders collapsed', cc.includes('msg.reasoning || (isStreamingRow && (liveReasoning || liveToolName))') && cc.includes('streaming={isStreamingRow && !msg.reasoning && !!(liveReasoning || liveToolName)}'))
ok('live state clears at settle + empty-retry + catch', (cc.match(/liveReasoningRef\.current = ''/g) || []).length >= 3)
ok('stop keeps the already-streamed reasoning on the message', cc.includes('const streamedReasoning = liveReasoningRef.current') && cc.includes('reasoning: streamedReasoning.slice(-8000)'))

// ── client: deploy pill ─────────────────────────────────────────────
console.log('── client: deploy status pill ──')
ok("pill renders next to the artifact cards ('Status: Deploy Failed' + inline Retry)", cc.includes('data-deploy-pill="true"') && cc.includes('<span>Status: Deploy Failed{msg.deployFailed.timedOut ? \' (timed out)\' : \'\'}</span>') && cc.includes('onClick={() => rerunFrom(i)}'))
ok("pill tooltip carries the honest structured sentence", cc.includes('Deployment timed out. The HTML artifact is saved, but the live preview could not be generated.'))

// ── suite summary ───────────────────────────────────────────────────
console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
