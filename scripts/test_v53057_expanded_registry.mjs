#!/usr/bin/env node
// ═══════════════════════════════════════════════════════════════
// v5.30.57 "Expanded Registry + OnlineCompiler" — verified-service
// integrations from the follow-up live audit:
//   • runCode.js: OnlineCompiler.io backend (keyed + guest), chain
//     becomes dedicated-Judge0 → OnlineCompiler → Wandbox → Judge0
//   • calculate_math / format_json / color_palette: OnlineCompiler
//     first (sympy verified) → Judge0 fallback
//   • 6 new tools (29 → 35): browser_use, analyze_image,
//     generate_speech, transcribe_audio, mcp_connect, delegate_agent
//   • filterToolsByQuery keyword routing for all 6
//   • Rejected-with-evidence: websift, x711, WebsitePublisher (not
//     real), Back4app (no clean API), r.jina.ai (401 blocked),
//     computer_use (no desktop runtime on CF Pages)
// ═══════════════════════════════════════════════════════════════
import { readFileSync } from 'node:fs'
import { execSync } from 'node:child_process'

const runCode = readFileSync('/home/z/my-project/kivora/lib/runCode.js', 'utf8')
const reg = readFileSync('/home/z/my-project/kivora/lib/toolRegistry.js', 'utf8')
const docs = readFileSync('/home/z/my-project/kivora/docs/tool-test-results.md', 'utf8')

let pass = 0, fail = 0
const ok = (name, cond) => { if (cond) { pass++ } else { fail++; console.log('  FAIL', name) } }

console.log('── 1. OnlineCompiler backend ──')
ok('endpoint + compiler map present', runCode.includes('https://api.onlinecompiler.io') && runCode.includes("71: 'python-3.14'") && runCode.includes("63: 'nodejs-24'"))
ok('guest endpoint kept as keyless floor', runCode.includes('/api/guest/run-code/'))
ok('key read from ONLINECOMPILER_API_KEY env first', runCode.includes("getEnvVar('ONLINECOMPILER_API_KEY')"))
ok('Judge0-shaped normalization (status id 3 / 12)', runCode.includes("id: data.exit_code === 0 ? 3 : 12"))
ok('chain: dedicated Judge0 → OnlineCompiler → Wandbox → Judge0', (runCode.match(/name: 'onlinecompiler'/g) || []).length === 2 && runCode.includes("runOnlineCompiler(code, languageId, stdin)"))
ok('exported for the registry + tests', runCode.includes('export async function runOnlineCompiler') && runCode.includes('runOnlineCompiler }'))

console.log('── 2. math legs OC-first ──')
ok('executeOnOcThenJudge0 helper defined', reg.includes('async function executeOnOcThenJudge0'))
ok('all three quick-python legs routed through it', (reg.match(/executeOnOcThenJudge0\(code\)/g) || []).length === 3)

console.log('── 3. six new tools (defs + handlers aligned) ──')
for (const t of ['browser_use', 'analyze_image', 'generate_speech', 'transcribe_audio', 'mcp_connect', 'delegate_agent']) {
  ok(`${t}: def + handler + keyword routing`, reg.includes(`name: '${t}'`) && reg.includes(`async ${t}(args`) && reg.includes(`'${t}'`))
}
ok('registry is 35/35', (reg.match(/^      name: '([a-z_]+)',?$/gm) || []).length === 35 && (reg.match(/^  async [a-z_]+\(/gm) || []).length === 35)
ok('computer_use deliberately absent (no desktop runtime on CF)', !reg.includes('computer_use'))
ok('browser_use rides the SSRF-walled stack (validateTarget + extractArticle)', reg.includes("import('@/lib/browser/core.mjs')") && reg.includes('extractArticle(html, v.url)'))
ok('vision model uses the existing VISION_MODEL constant', reg.includes('model: VISION_MODEL') && reg.includes('image_url'))
ok('speech/STT target Groq audio endpoints', reg.includes('/openai/v1/audio/speech') && reg.includes('/openai/v1/audio/transcriptions') && reg.includes("'whisper-large-v3'"))
ok('mcp_connect speaks JSON-RPC 2.0 with session handling', reg.includes("rpc('initialize'") && reg.includes('mcp-session-id') && reg.includes("rpc('tools/call'"))
ok('delegate_agent caps tokens 64-2048', reg.includes('Math.min(Math.max(Number(args.max_tokens) || 1024, 64), 2048)'))
ok('rejected fakes are documented, not wired', !reg.includes('websift') && !reg.includes('x711') && !reg.includes('WebsitePublisher') && !reg.includes('r.jina.ai'))

console.log('── 4. docs record the verification ──')
ok('all 35 tools in the verdict table', (docs.match(/^\| \d+ \|/gm) || []).length === 35)
ok('v5.30.57 section: OC verified, fakes rejected with evidence', docs.includes('run-code-sync') && docs.includes('HugeDomains') && docs.includes('computer_use') && docs.includes('NOT REAL — rejected'))
ok('harness extended with OC + MCP probes', docs.includes('node scripts/tool_live_audit.mjs'))

console.log('── 5. neighbors ──')
for (const s of ['test_v53055_image_card_retry_registry.mjs', 'test_v53056_tool_service_fixes.mjs']) {
  ok(`${s} passes`, (() => {
    try { execSync('node /home/z/my-project/kivora/scripts/' + s, { encoding: 'utf8' }); return true } catch { return false }
  })())
}

console.log(`\nv5.30.57 suite: ${pass} pass / ${fail} fail`)
process.exit(fail === 0 ? 0 : 1)
