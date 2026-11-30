#!/usr/bin/env node
// ════════════════════════════════════════════════════════════════════
// test_v53047_canvas_lite.mjs — v5.30.47: Canvas-lite.
//
//   The renderer was already a full react-markdown pipeline (prism
//   highlighting, copy, run, tables) — the REAL bug was that extracted
//   <artifact> blocks were never removed from the reply TEXT. react-markdown
//   does not render raw HTML, so the blob came out as a mangled wall that
//   pushed the action bar out of place. This increment:
//     1. Server-side stripArtifacts() on streaming + JSON paths (cards keep
//        the code; the text is clean for done/save/resume/history).
//     2. Client display guard strips leftover blobs in OLD saved messages.
//     3. Image tools get a 120s tool race (their provider chain is ~70s
//        worst case — 45s could kill a chain that would have succeeded).
//     4. persistChatImage has a 10s ceiling — a hung Storage upload can no
//        longer stall the turn.
//     5. Layout armor: break-words + min-w-0/max-w-full on the markdown
//        root and the user bubble.
//   Image service verified LIVE during recon: deployed /api/image returned
//   a real JPEG in 2.9s — failures are transient provider throttling, not
//   a broken service.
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
const mr = read('components/MarkdownRenderer.jsx')
const gb = read('lib/genBuffer.js')

// ── functional: the strip regex actually works ──────────────────────
console.log('── functional: stripArtifacts ──')
const strip = (t) => t
  .replace(/<artifact\s+type="\w+"\s+title="[^"]*">[\s\S]*?<\/artifact>/g, '')
  .replace(/<artifact\s+type="\w+"\s+title="[^"]*">[\s\S]*$/g, '')
  .replace(/\n{3,}/g, '\n\n')
  .trim()
const closed = strip('Here is your page:\n\n<artifact type="html" title="Preview"><!DOCTYPE html><html><body>HI</body></html></artifact>\n\nEnjoy!')
const unclosed = strip('Building it now:\n\n<artifact type="html" title="Preview"><!DOCTYPE html><html><body>partial…')
const multi = strip('<artifact type="svg" title="Icon"><svg/></artifact> and <artifact type="html" title="Page"><html/></artifact>')
ok('closed blob removed, surrounding text kept', closed === 'Here is your page:\n\nEnjoy!' && !closed.includes('<artifact') && !closed.includes('DOCTYPE'))
ok('unclosed (cut mid-artifact) tail removed', unclosed === 'Building it now:' && !unclosed.includes('DOCTYPE'))
ok('multiple artifacts all stripped', multi === 'and' && !multi.includes('<artifact'))

// ── route.js: strip wired on both paths ─────────────────────────────
console.log('── route: artifact strip ──')
ok('stripArtifacts defined (closed + unclosed + whitespace collapse)', route.includes('function stripArtifacts(text)') && route.includes('<artifact\\s+type=') && route.includes('[\\s\\S]*$/g') && route.includes(".replace(/\\n{3,}/g, '\\n\\n')"))
ok('streaming path: strip after extraction, incomplete detection between (v5.30.48)', /artifacts = extractArtifacts\(reply\)\n      \}\n[\s\S]{0,400}incompleteArtifact = detectIncompleteArtifact\(reply\) \|\| findOversizedArtifact\(artifacts\)\n[\s\S]{0,300}reply = stripArtifacts\(reply\)/.test(route))
ok('JSON path: strip before the session save (incomplete detection precedes, v5.30.48)', /const artifacts = extractArtifacts\(reply\)\n[\s\S]{0,300}const incompleteArtifact = detectIncompleteArtifact\(reply\) \|\| findOversizedArtifact\(artifacts\)\n[\s\S]{0,250}reply = stripArtifacts\(reply\)/.test(route))

// ── route.js: image tool resilience ────────────────────────────────
console.log('── route: image resilience ──')
ok('image tools get a 120s race (chain worst-case ~70s)', route.includes('const IMAGE_TOOL_TIMEOUT_MS = 120_000') && /const timeoutMs = EXEC_TOOLS\.has\(toolName\) \? EXEC_TOOL_TIMEOUT_MS : IMAGE_TOOLS\.has\(toolName\) \? IMAGE_TOOL_TIMEOUT_MS : TOOL_TIMEOUT_MS/.test(route) && route.includes("IMAGE_TOOLS = new Set(['generate_image', 'screenshot_page'])"))
ok('persistChatImage has a 10s ceiling (upload hang can\'t stall the turn)', route.includes("rej(new Error('image persist timed out (10s)'))") && /const up = await race\(admin\.storage\.from\(CHAT_IMAGE_BUCKET\)\.upload/.test(route) && /try \{ await race\(admin\.storage\.createBucket/.test(route))

// ── client: display guard + layout armor ───────────────────────────
console.log('── client: guard + layout ──')
ok('stripArtifactBlocks guard defined + applied before fence healing', cc.includes('function stripArtifactBlocks(text)') && cc.includes('closeUnclosedFences(stripArtifactBlocks(content))'))
ok('markdown root: break-words + min-w-0/max-w-full', mr.includes('prose-kivora min-w-0 max-w-full break-words'))
ok('user bubble: break-words + max-w-full', cc.includes('rounded-tr-sm leading-[1.5] max-w-full break-words'))
ok('code blocks keep scroll containment (overflow-x-auto + max-w-full)', mr.includes('overscroll-behavior-contain') && mr.includes("my-3 overflow-hidden max-w-full"))

// ── regression guards ───────────────────────────────────────────────
console.log('── regression guards ──')
ok('v5.30.46 checkpoint ledger intact', gb.includes('checkpoint(step)') && route.includes("genRecorder.tag('requestId', clientRequestId)"))
ok('v5.30.46 resume flow intact (card + continuation)', cc.includes("title: 'Stopped mid-task'") && cc.includes('do NOT redo them'))
ok('v5.30.45 image persistence intact', route.includes('persistChatImage') && route.includes("CHAT_IMAGE_BUCKET = 'chat-images'"))
ok('v5.30.45 tool budget intact', route.includes('MAX_TOOL_EXECUTIONS_PER_TURN = 10') && route.includes('TOOL_WALL_BUDGET_MS = 90_000'))
ok('artifact viewer (sandboxed iframe) intact', read('components/ArtifactViewer.jsx').includes('sandbox="allow-scripts allow-same-origin"'))
ok('v5.30.44 no-trap swipe intact', cc.includes('settingsDragControls.start(e)'))

console.log(`\nRESULT: ${pass} passed, ${fail} failed`)
process.exit(fail > 0 ? 1 : 0)
