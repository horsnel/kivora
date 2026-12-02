#!/usr/bin/env node
// ═══════════════════════════════════════════════════════════════
// v5.30.55 "Image Card Only + Working Retry + Tool Registry Docs"
//
// Two user-facing bugs fixed + one deliverable pinned:
//  A. Image-generation requests rendered the agentic working UI (the
//     v5.30.51 every-turn compose status card + reasoning activity line)
//     alongside the image card. Fix: server gates compose events and the
//     checkpoint ledger for image-intent turns (imageIntentTurn); the
//     client strips the compose card + live reasoning when generate_image
//     starts (also covers auto-detected image turns).
//  B. The offline page Retry button did nothing: the platform CSP for HTML
//     (script-src 'self' + bootstrap hash, NO 'unsafe-inline') silently
//     blocked the inline onclick handler and the inline auto-recover
//     <script>. Fix: external /offline-retry.js (id-based wiring), precached
//     and served cache-first by sw v22.
//  C. The 29-tool registry is documented (docs/agent-tools-report.md +
//     download/Kivora_Agent_Tools_Report.docx) — this suite pins the count.
// ═══════════════════════════════════════════════════════════════
import { readFileSync } from 'node:fs'
import { execSync } from 'node:child_process'

const route = readFileSync('/home/z/my-project/kivora/app/api/chat/route.js', 'utf8')
const client = readFileSync('/home/z/my-project/kivora/app/chat/ChatClient.jsx', 'utf8')
const off = readFileSync('/home/z/my-project/kivora/public/offline.html', 'utf8')
const retry = readFileSync('/home/z/my-project/kivora/public/offline-retry.js', 'utf8')
const sw = readFileSync('/home/z/my-project/kivora/public/sw.js', 'utf8')
const hdr = readFileSync('/home/z/my-project/kivora/public/_headers', 'utf8')
const registry = readFileSync('/home/z/my-project/kivora/lib/toolRegistry.js', 'utf8')
const doc = readFileSync('/home/z/my-project/kivora/docs/agent-tools-report.md', 'utf8')

let pass = 0, fail = 0
const ok = (name, cond) => { if (cond) { pass++ } else { fail++; console.log('  FAIL', name) } }

// ── A. image-intent turns render only the image card ──
console.log('── A. image card only ──')
ok('imageIntentTurn flag derived from the forced tool', /const imageIntentTurn = requiredTool === 'generate_image' \|\| requiredTool === 'screenshot_page'/.test(route))
ok('compose start event gated for image-intent turns', /if \(send && !imageIntentTurn\) \{\s*\n\s*try \{ send\(\{ type: 'status', tool: 'compose', phase: 'start' \}\)/.test(route))
ok('plan checkpoint gated (no hydrated board for image turns)', /if \(!imageIntentTurn\) genRecorder\?\.checkpoint\(\{ seq: 0, tool: 'plan'/.test(route))
ok('tool-step checkpoint gated', /if \(!imageIntentTurn\) genRecorder\?\.checkpoint\(\{\s*\n\s*seq: toolExecCount,/.test(route))
ok('compose checkpoint gated (ledger stays empty for image turns)', /if \(!imageIntentTurn\) genRecorder\?\.checkpoint\(\{ seq: toolExecCount \+ 1, tool: 'compose'/.test(route))
ok('client strips compose card + activity line when generate_image starts', /evt\.tool === 'generate_image'\) \{[\s\S]{0,900}setLiveToolName\(null\)[\s\S]{0,300}setLiveTasks\(prev => prev\.filter\(t => t\.tool !== 'compose'\)\)/.test(client))
ok('client clears live reasoning with the ref (reasoning block unmounts)', /liveReasoningRef\.current = ''[\s\S]{0,120}setLiveReasoning\(''\)/.test(client))
ok('the shimmer card still mounts (image surface preserved)', client.includes('setImageGenerating(true)'))

// ── B. Retry actually reloads (CSP-safe external wiring) ──
console.log('── B. working retry ──')
ok('offline.html uses id-based button + external script (no inline handler)', off.includes('<button id="retry" type="button">Retry</button>') && off.includes('<script src="/offline-retry.js"></script>') && !off.includes('onclick=') && !/<script>[\s\S]+<\/script>/.test(off))
ok('offline-retry.js wires Retry (click → reload)', retry.includes("getElementById('retry')") && retry.includes("addEventListener('click'") && retry.includes("location.reload()"))
ok('auto-recover kept in the external script (online → reload)', retry.includes("addEventListener('online'") && retry.includes('location.reload()'))
ok('sw v22 bumped (precache grew → forced reinstall)', sw.includes("const VERSION = 'kivora-v22'"))
ok('retry script precached (offline reload can wire the button)', sw.includes("const PRECACHE = ['/offline.html', '/offline-retry.js']"))
ok('SW serves /offline-retry.js cache-first (sub-resources are not intercepted otherwise)', /url\.pathname === '\/offline-retry\.js'[\s\S]{0,300}caches\.match\(req\)[\s\S]{0,200}fetch\(req\)/.test(sw))
ok('install-must-fail semantics intact (v5.30.54 guarantee carries over)', sw.includes("throw new Error('precache incomplete')") && /if \(!hasOffline\) return/.test(sw))
ok('headers: /offline-retry.js revalidates', /\/offline-retry\.js\s*\n\s*Cache-Control: no-cache/.test(hdr))

// ── C. registry documentation pinned ──
console.log('── C. tool registry docs ──')
const defs = (registry.match(/^      name: '([a-z_]+)',?$/gm) || []).length
const handlers = (registry.match(/^  async [a-z_]+\(/gm) || []).length
ok(`registry holds 39 tool defs (found ${defs})`, defs === 39)
ok(`registry holds 39 handlers (found ${handlers})`, handlers === 39)
ok('29 handlers match defs one-to-one (no orphan handler)', (() => {
  const dn = [...registry.matchAll(/^      name: '([a-z_]+)',?$/gm)].map(m => m[1])
  const hn = [...registry.matchAll(/^  async ([a-z_]+)\(/gm)].map(m => m[1])
  return dn.length === hn.length && dn.every(n => hn.includes(n))
})())
ok('repo report documents all 39 (29 original + 6 v53057 + 4 v5312 workspace) + the 28-vs-29 note', doc.includes('29') && doc.includes('28') && (doc.match(/^\| \d+ \|/gm) || []).length === 39)
ok('repo report lists the dispatch pipeline + timeouts', doc.includes('filterToolsByQuery') && doc.includes('detectRequiredTool') && doc.includes('IMAGE_TOOL_TIMEOUT_MS'))

// ── neighbors still green ──
console.log('── neighbor suites ──')
for (const s of ['test_v53053_offline_refresh.mjs', 'test_v53054_offline_integrity.mjs', 'test_v53044_no_trap_offline.mjs']) {
  ok(`${s} still passes`, (() => {
    try { execSync('node /home/z/my-project/kivora/scripts/' + s, { encoding: 'utf8' }); return true } catch { return false }
  })())
}

console.log(`\nv5.30.55 suite: ${pass} pass / ${fail} fail`)
process.exit(fail === 0 ? 0 : 1)
