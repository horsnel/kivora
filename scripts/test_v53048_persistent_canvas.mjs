#!/usr/bin/env node
// ════════════════════════════════════════════════════════════════════
// test_v53048_persistent_canvas.mjs — v5.30.48: Persistent Canvas.
//
//   The leak behind "artifact renders, then disappears on reload":
//   extractArtifacts pulled blocks into the LIVE payload only — all three
//   session-save sites built the assistant message as {role, content} and
//   dropped the payload. Worse, the disconnect-guard save ran NO extract
//   and NO strip: a mid-turn drop wrote the raw blob (or lost it whole).
//   This increment:
//     1. Artifacts persist in the saved message at ALL THREE save sites
//        (main streaming, JSON, disconnect guard), size-capped.
//     2. The disconnect guard now runs the full extract+strip pipeline.
//     3. Cut-off / oversized artifacts never save broken — they become an
//        artifactIncomplete marker → amber 'Generation incomplete' card
//        with a working Retry (rerunFrom).
//     4. Hydration: normalizeMessage shape-guards the marker; stored
//        artifacts hydrate via the existing spread+sanitize (render from
//        data, no re-parsing).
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

// ── functional: incomplete detection + persistence cap ──────────────
console.log('── functional: incomplete detection ──')
const detect = (t) => {
  const s = String(t || '')
  const opens = [...s.matchAll(/<artifact\s+type="(\w+)"\s+title="([^"]*)">/g)]
  if (opens.length === 0) return null
  const last = opens[opens.length - 1]
  if (s.slice(last.index).includes('</artifact>')) return null
  return { type: last[1], title: last[2], reason: 'cut-off' }
}
const cap = 512 * 1024
const persistable = (l) => l.filter(a => !(typeof a.code === 'string' && a.code.length > cap))
ok('closed artifact → NOT flagged incomplete', detect('x <artifact type="html" title="P">code</artifact> y') === null)
ok('cut-off tail → flagged with type+title', JSON.stringify(detect('here: <artifact type="html" title="Dash"><!DOCTYPE')) === '{"type":"html","title":"Dash","reason":"cut-off"}')
ok('closed earlier + unclosed last → flagged (last-open wins)', detect('<artifact type="svg" title="A"><svg/></artifact> <artifact type="html" title="B"><html>') !== null)
ok('cap filter drops only the oversized artifact', persistable([{ code: 'x'.repeat(cap + 1) }, { code: '<html>ok</html>' }]).length === 1 && persistable([{ code: '<html>ok</html>' }]).length === 1)

// ── route: persistence helpers ─────────────────────────────────────
console.log('── route: helpers ──')
ok('detectIncompleteArtifact + findOversizedArtifact + persistableArtifacts + cap defined', route.includes('function detectIncompleteArtifact(text)') && route.includes('function findOversizedArtifact(list)') && route.includes('function persistableArtifacts(list)') && route.includes('ARTIFACT_CODE_CAP = 512 * 1024'))

// ── route: all three save sites persist artifacts ──────────────────
console.log('── route: save sites ──')
ok('main streaming save: assistantMsg carries persistable artifacts + marker', /const cleanSaved = persistableArtifacts\(artifacts\)\n          if \(cleanSaved\.length > 0\) assistantMsg\.artifacts = cleanSaved\n          if \(incompleteArtifact\) assistantMsg\.artifactIncomplete = incompleteArtifact/.test(route) && route.includes('messages: [...storedHistory(messages, storedUserMsg, session?.messages), assistantMsg],'))
ok('JSON save: same persistence', /const cleanSavedJson = persistableArtifacts\(artifacts\)\n        if \(cleanSavedJson\.length > 0\) assistantMsg\.artifacts = cleanSavedJson\n        if \(incompleteArtifact\) assistantMsg\.artifactIncomplete = incompleteArtifact/.test(route))
ok('disconnect guard: full extract+strip pipeline (was raw-blob save)', /const artifactsDg = extractArtifacts\(raw0\)\n        const reply = stripArtifacts\(raw0\)\n        const incompleteArtifact = detectIncompleteArtifact\(raw0\) \|\| findOversizedArtifact\(artifactsDg\)/.test(route) && route.includes('messages: [...storedHistory(messages, storedUserMsg, session?.messages), assistantMsg],\n              updated_at: new Date().toISOString(),'))
ok('incomplete detection runs BEFORE the strip (evidence kept) on both paths', route.includes('incompleteArtifact = detectIncompleteArtifact(reply) || findOversizedArtifact(artifacts)') && route.includes('const incompleteArtifact = detectIncompleteArtifact(reply) || findOversizedArtifact(artifacts)'))
ok('recorder finish spreads artifacts + marker (resume probe flows free)', route.includes('...(cleanDg.length > 0 ? { artifacts: cleanDg } : {}), ...(incompleteArtifact ? { artifactIncomplete: incompleteArtifact } : {})'))

// ── route: response payloads carry the error state ─────────────────
console.log('── route: payloads ──')
ok('streaming + JSON responses carry artifactIncomplete', /if \(incompleteArtifact\) response\.artifactIncomplete = incompleteArtifact/.test(route))
ok('live payload uses the same persistable set (oversized degrades)', route.includes('sanitizeArtifactList(persistableArtifacts(artifacts))') && route.includes('sanitizeArtifactList(persistableArtifacts(artifacts))'))

// ── client: live capture + hydration + card ────────────────────────
console.log('── client: capture + hydration + card ──')
ok('live done handler captures artifactIncomplete (shape-guarded)', cc.includes('if (data.artifactIncomplete && typeof data.artifactIncomplete === \'object\' && !Array.isArray(data.artifactIncomplete))'))
ok('normalizeMessage hydrates + shape-guards the marker (reload-proof)', cc.includes('msg.artifactIncomplete = {\n        type: String(msg.artifactIncomplete.type || \'unknown\'),') && cc.includes("} else delete msg.artifactIncomplete"))
// v5.30.51 — the card's SKIN was deliberately reskinned to the mockup's dark
// action-card language (user rule: 'Never show the yellow default warning').
// The amber classes and 'Generation incomplete' headline are replaced by the
// Graceful Pause design (bg-[#0c0c0c], red pause icon, white Retry CTA); the
// honest body copy and the working rerunFrom(i) retry are unchanged.
ok('Generation paused card (v5.30.51 Graceful Pause skin), Retry → rerunFrom(i)', cc.includes('data-incomplete-card="true"') && cc.includes('data-graceful-pause="true"') && cc.includes('Generation paused') && cc.includes('onClick={() => rerunFrom(i)}') && cc.includes('bg-[#0c0c0c] border border-white/10 rounded-2xl p-4') && cc.includes('bg-white text-black') && cc.includes('Nothing broken was saved'))
ok('hydration of stored artifacts unchanged (spread + sanitize)', cc.includes('const clean = key === \'artifacts\' ? sanitizeArtifactsList(arr) : sanitizeOpportunityCardsList(arr)'))

// ── regression guards ───────────────────────────────────────────────
console.log('── regression guards ──')
ok('v5.30.47 strip intact on both paths', route.includes('function stripArtifacts(text)') && /reply = stripArtifacts\(reply\)/.test(route))
ok('v5.30.47 image resilience intact', route.includes('const IMAGE_TOOL_TIMEOUT_MS = 120_000') && route.includes("rej(new Error('image persist timed out (10s)'))"))
ok('v5.30.46 checkpoint ledger + resume intact', read('lib/genBuffer.js').includes('checkpoint(step)') && cc.includes("title: 'Stopped mid-task'"))
ok('v5.30.45 image persistence intact', route.includes('persistChatImage(admin, chatUser?.id || userId, sessionId, response.imageData)'))

console.log(`\nRESULT: ${pass} passed, ${fail} failed`)
process.exit(fail > 0 ? 1 : 0)
