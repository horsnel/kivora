#!/usr/bin/env node
// ═══════════════════════════════════════════════════════════════
// v5.30.58 "Key to secret" — security hardening of the v5.30.57
// OnlineCompiler integration:
//   • lib/runCode.js: ocApiKey() reads ONLY ONLINECOMPILER_API_KEY
//     from the CF Pages env — no key material in the repo
//   • guest attempt unconditional (keyless floor survives without
//     the secret); keyed attempt added only when the key exists
//   • audit harness keyed probes read process.env, skipped+noted
//     when absent
//   • regression scan: the key material must never reappear in any
//     committed file (lib / scripts / app)
// ═══════════════════════════════════════════════════════════════
import { readFileSync } from 'node:fs'
import { execSync } from 'node:child_process'

const runCode = readFileSync('/home/z/my-project/kivora/lib/runCode.js', 'utf8')
const audit = readFileSync('/home/z/my-project/kivora/scripts/tool_live_audit.mjs', 'utf8')
const docs = readFileSync('/home/z/my-project/kivora/docs/tool-test-results.md', 'utf8')
const refDoc = readFileSync('/home/z/my-project/kivora/docs/agent-tools-report.md', 'utf8')

let pass = 0, fail = 0
const ok = (name, cond) => { if (cond) { pass++ } else { fail++; console.log('  FAIL', name) } }

// The scan target is reconstructed from halves so THIS file never
// contains the contiguous key literal (it would match its own scan).
// The real fix for the leaked value is rotation in the OnlineCompiler
// dashboard — the key entered git history in v5.30.57 and cannot be
// scrubbed by code changes alone.
const KEY = ['a01da4cda5f5195d', '8eaf2eb31b0c897d'].join('')

console.log('── 1. no key material anywhere in the repo ──')
let scanHits = ''
try {
  scanHits = execSync(`rg -l ${KEY} --glob '!node_modules' /home/z/my-project/kivora 2>/dev/null`, { encoding: 'utf8' }).trim()
} catch { /* rg exit 1 = no matches = good */ }
ok('key literal absent from the whole repo tree', scanHits === '')

console.log('── 2. env-only key logic in lib/runCode.js ──')
ok("ocApiKey reads ONLINECOMPILER_API_KEY via getEnvVar", runCode.includes("getEnvVar('ONLINECOMPILER_API_KEY')"))
ok('returns null when the env var is absent', runCode.includes('return (await getEnvVar(\'ONLINECOMPILER_API_KEY\')) || null') && runCode.includes('return null\n}'))
ok('no fallback key literal remains', !runCode.includes(KEY))
ok('keyed attempt conditional on the key', runCode.includes("...(key ? [{ ep: '/api/run-code-sync/', auth: key, note: 'keyed' }] : [])"))
ok('guest attempt unconditional (keyless floor)', runCode.includes("{ ep: '/api/guest/run-code/', auth: null, note: 'guest' },\n  ]"))

console.log('── 3. audit harness env-gated probes ──')
ok('keyed probes read process.env, not a literal', audit.includes('process.env.ONLINECOMPILER_API_KEY') && !audit.includes(KEY))
ok('skip note documents the CF-secret move', audit.includes('CF Pages secret since v5.30.58'))
ok('guest floor probe unconditional', audit.includes("await t('oc-guest'"))

console.log('── 4. docs record the hardening ──')
ok('v5.30.58 section in tool-test-results.md', docs.includes('## v5.30.58 — secret hardening') && docs.includes('test_v53058_key_to_secret.mjs'))
ok('reference doc no longer claims a coded default', !refDoc.includes('provisioned key as the server-side default') && refDoc.includes('CF Pages secret since v5.30.58'))

console.log('── 5. neighbors ──')
for (const s of ['test_v53055_image_card_retry_registry.mjs', 'test_v53056_tool_service_fixes.mjs', 'test_v53057_expanded_registry.mjs']) {
  ok(`${s} passes`, (() => {
    try { execSync('node /home/z/my-project/kivora/scripts/' + s, { encoding: 'utf8' }); return true } catch { return false }
  })())
}

console.log(`\nv5.30.58 suite: ${pass} pass / ${fail} fail`)
process.exit(fail === 0 ? 0 : 1)
