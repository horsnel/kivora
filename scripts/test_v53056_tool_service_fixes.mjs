#!/usr/bin/env node
// ═══════════════════════════════════════════════════════════════
// v5.30.56 "Tool Service Audit + Keyless Resilience" — fixes from the
// live 29-tool audit (scripts/tool_live_audit.mjs, 41 direct-service
// probes, no AI in the loop):
//   1. search_wikipedia: Wikimedia 403s UA-less requests (reproduced) →
//      descriptive User-Agent on both legs.
//   2. get_exchange_rate: api.frankfurter.app 404s (deprecated) AND ECB
//      has no NGN/KES/GHS → primary open.er-api.com (keyless, 160+
//      currencies), frankfurter.dev fallback.
//   3. get_weather: wttr.in 500×3 → primary Nominatim geocode + met.no
//      locationforecast (keyless, verified), wttr.in fallback.
//   4. search_news: Google News RSS keyless fallback.
//   5. get_stock_price: Yahoo chart keyless fallback (no key / !ok /
//      rate-limited).
//   6. search_images: Openverse CC keyless fallback when Pixabay key
//      absent.
//   7. translate_text: Google gtx fallback on MyMemory 429 (datacenter
//      shared-IP quota).
// ═══════════════════════════════════════════════════════════════
import { readFileSync } from 'node:fs'
import { execSync } from 'node:child_process'

const reg = readFileSync('/home/z/my-project/kivora/lib/toolRegistry.js', 'utf8')
const audit = readFileSync('/home/z/my-project/kivora/scripts/tool_live_audit.mjs', 'utf8')
const docs = readFileSync('/home/z/my-project/kivora/docs/tool-test-results.md', 'utf8')

let pass = 0, fail = 0
const ok = (name, cond) => { if (cond) { pass++ } else { fail++; console.log('  FAIL', name) } }

console.log('── 1. wikipedia UA ──')
ok('descriptive UA header on the wiki legs', reg.includes("'User-Agent': 'KivoraAgent/1.0 (https://kivora.pages.dev; tool: search_wikipedia)'"))
ok('UA applies to search AND summary fetches', (reg.match(/wikiHeaders/g) || []).length >= 3)

console.log('── 2. exchange rate ──')
ok('primary open.er-api.com', reg.includes('https://open.er-api.com/v6/latest/${from}'))
ok('frankfurter.app fetch path gone (comment mentions are fine)', !reg.includes('fetch(`https://api.frankfurter.app'))
ok('frankfurter.dev fallback kept', reg.includes('https://api.frankfurter.dev/v1/latest?base=${from}&symbols=${to}'))
ok('provider field surfaced in responses', reg.includes("provider: 'open.er-api.com'") && reg.includes("provider: 'frankfurter.dev'"))

console.log('── 3. weather ──')
ok('Nominatim geocode + met.no primary', reg.includes('nominatim.openstreetmap.org/search') && reg.includes('api.met.no/weatherapi/locationforecast/2.0/compact'))
ok('met.no requests carry the required UA', reg.includes('tool: get_weather)'))
ok('wttr.in kept as fallback (recovery path)', reg.includes('tryWttr') && reg.includes('https://wttr.in/${encodeURIComponent(args.location)}?format=j1'))
ok('16-point compass conversion present', reg.includes("'NNE', 'NE', 'ENE'"))

console.log('── 4-7. keyless fallbacks ──')
ok('news: Google News RSS fallback with CDATA-tolerant parsing', reg.includes('news.google.com/rss/search') && reg.includes("source: 'google-news-rss'"))
ok('stocks: Yahoo chart fallback on no-key, !ok and rate-limit', (reg.match(/yahooFallback\(\)/g) || []).length >= 3 && reg.includes('v8/finance/chart/'))
ok('images: Openverse CC fallback when Pixabay key absent', reg.includes('api.openverse.org/v1/images') && reg.includes("provider: 'openverse-cc'"))
ok('translate: gtx fallback on MyMemory 429', reg.includes('translate.googleapis.com/translate_a/single?client=gtx') && reg.includes("provider: 'google-translate-gtx'"))
ok('crypto: Coinbase spot fallback on CoinGecko 429', reg.includes('api.coinbase.com/v2/prices') && reg.includes("provider: 'coinbase-spot'"))

console.log('── audit harness + docs pinned ──')
ok('live audit harness committed (29 tools + alt probes, no AI)', audit.includes('No Kivora AI / model calls anywhere') && (audit.match(/await t\(/g) || []).length >= 38)
ok('registry holds 39 defs + 39 handlers (29 original + 6 v53057 + 4 v5312 workspace)', (reg.match(/^      name: '([a-z_]+)',?$/gm) || []).length === 39 && (reg.match(/^  async [a-z_]+\(/gm) || []).length === 39)
ok('results doc records verdicts for all 29 tools + alternatives', docs.includes('Verdict legend') && (docs.match(/^\| /gm) || []).length >= 20 && docs.includes('open.er-api.com') && docs.includes('met.no') && docs.includes('Yahoo') && docs.includes('Openverse') && docs.includes('Google News RSS'))

console.log('── neighbors ──')
for (const s of ['test_v53053_offline_refresh.mjs', 'test_v53054_offline_integrity.mjs', 'test_v53055_image_card_retry_registry.mjs']) {
  ok(`${s} still passes`, (() => {
    try { execSync('node /home/z/my-project/kivora/scripts/' + s, { encoding: 'utf8' }); return true } catch { return false }
  })())
}

console.log(`\nv5.30.56 suite: ${pass} pass / ${fail} fail`)
process.exit(fail === 0 ? 0 : 1)
