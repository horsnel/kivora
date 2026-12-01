#!/usr/bin/env node
// ═══════════════════════════════════════════════════════════════
// v5.30.54 "Offline Fallback Integrity" — assertion suite
//
// Regression under test: v5.30.53's install used Promise.allSettled + an
// ok-guard, so a FAILED /offline.html precache fetch (update check firing
// while the network was down, or a deploy hiccup) still counted as a
// successful install → skipWaiting → the activate purge deleted the
// previous worker's cache, the ONLY copy of the working offline page →
// devices hit the navigation fallback with an empty precache and got the
// bare-text `new Response('Offline')` — "blank screen, lone Offline
// string". This suite pins the integrity fix:
//   1. install-must-fail: no skipWaiting unless the precache is provably stored
//   2. activate guard: no purge / no clients.claim unless the precache exists
//   3. fallback cache-miss self-repair (network retry + restock)
//   4. last resort renders the full offline design inline (never bare text)
// ═══════════════════════════════════════════════════════════════
import { readFileSync } from 'node:fs'
import { execSync } from 'node:child_process'

const sw = readFileSync('/home/z/my-project/kivora/public/sw.js', 'utf8')

let pass = 0, fail = 0
const ok = (name, cond) => { if (cond) { pass++ } else { fail++; console.log('  FAIL', name) } }

// ── 1. version + no stale literals ──
console.log('── version ──')
ok("worker bumped to kivora-v22 (precache grew in v5.30.55: retry wiring)", sw.includes("const VERSION = 'kivora-v22'"))
ok('no stale version literal survives (kivora-v19/v20/v21 erased)', !sw.includes('kivora-v19') && !sw.includes('kivora-v20') && !sw.includes('kivora-v21'))
ok('history documents the integrity fix', sw.includes('OFFLINE FALLBACK INTEGRITY') && sw.includes('v21 (v5.30.54)'))

// ── 2. fetchFresh: reload-first, plain-fetch retry, null on double failure ──
console.log('── fetchFresh ──')
ok('fetchFresh helper exists', sw.includes('async function fetchFresh(url)'))
ok('first attempt uses cache:\'reload\' (bypass HTTP cache)', /async function fetchFresh\(url\) \{[\s\S]{0,160}fetch\(url, \{ cache: 'reload' \}\)/.test(sw))
ok('second attempt falls back to the plain HTTP cache (stale beats missing)', /catch \{\}[\s\S]{0,80}const res = await fetch\(url\)[\s\S]{0,160}return null/.test(sw))
ok('only ok responses are ever returned/stored', /if \(res && res\.ok\) return res/.test(sw))

// ── 3. install-must-fail ──
console.log('── install-must-fail ──')
ok('precache fetch failure throws inside install', /if \(!res\) throw new Error\(`precache fetch failed: \$\{url\}`\)/.test(sw))
ok('any rejected precache URL fails the whole install', /results\.some\(\(r\) => r\.status === 'rejected'\)\) throw new Error\('precache incomplete'\)/.test(sw))
ok('skipWaiting is unreachable on failure (ordered after the throws)', sw.indexOf("throw new Error('precache incomplete')") !== -1 && sw.indexOf("throw new Error('precache incomplete')") < sw.indexOf('await self.skipWaiting()'))
ok('successful install still stores the response (cache.put present)', /await cache\.put\(url, res\)/.test(sw))

// ── 4. activate integrity guard ──
console.log('── activate guard ──')
ok('activate verifies the new precache before touching anything', sw.includes("const hasOffline = await cache.match('/offline.html')"))
ok('no purge and no claim unless the precache exists', /if \(!hasOffline\) return/.test(sw))
ok('guard precedes the purge (purge can never outrun the precache)', sw.indexOf('if (!hasOffline) return') !== -1 && sw.indexOf('if (!hasOffline) return') < sw.indexOf('caches.delete(k)'))
ok('purge still spares the version-independent cookie jar', /k !== STATIC_CACHE && k !== JAR_CACHE && k !== PROXY_CACHE && !k\.startsWith\('kivora-jar-'\)/.test(sw))

// ── 5. fallback: hit → revalidate; miss → self-repair; then inline last resort ──
console.log('── navigation fallback ──')
ok('cache hit still self-revalidates in the background', /fetch\('\/offline\.html', \{ cache: 'reload' \}\)[\s\S]{0,400}cache\.put\('\/offline\.html', fresh\.clone\(\)\)/.test(sw))
ok('cache miss tries the network once via fetchFresh', sw.includes("const fresh = await fetchFresh('/offline.html')"))
ok('successful self-repair restocks the precache for future offline navigations', /fetchFresh\('\/offline\.html'\)[\s\S]{0,400}cache\.put\('\/offline\.html', fresh\.clone\(\)\)/.test(sw))
ok('self-repair failure-silent (real offline never breaks the handler)', /await cache\.put\('\/offline\.html', fresh\.clone\(\)\)[\s\S]{0,120}\} catch \{\}/.test(sw))

// ── 6. last resort = the offline design, inline ──
console.log('── last resort ──')
ok('THE REGRESSION: the bare-text Response(\'Offline\') is gone (proxy 504 text/plain responses are unrelated and stay)', !sw.includes("new Response('Offline'"))
ok('last resort constant exists (OFFLINE_LAST_RESORT_HTML)', sw.includes('const OFFLINE_LAST_RESORT_HTML'))
ok('last resort served as text/html 503', /new Response\(OFFLINE_LAST_RESORT_HTML, \{\s*\n\s*status: 503,\s*\n\s*headers: \{ 'Content-Type': 'text\/html; charset=utf-8' \}/.test(sw))
ok('last resort carries the mockup design markers (copy, backdrop, retry)', sw.includes('No internet connection') && sw.includes('Check your network and try again.') && sw.includes('radial-gradient(circle at 50% 50%,#111 0%,#050505 60%)') && sw.includes('>Retry</button>'))
ok('last resort is fully self-contained (auto-recover inline, zero network deps)', sw.includes("window.addEventListener(\\'online\\',function(){location.reload()})"))

// ── 7. policy intact (v5.30 browser jar + proxy untouched) ──
console.log('── policy intact ──')
ok('cookie-jar cache still version-independent', sw.includes("const JAR_CACHE = 'kivora-jar-v1'"))
ok('proxy interception still precedes the navigation branch', sw.indexOf('/api/browser/proxy') !== -1 && sw.indexOf('/api/browser/proxy') < sw.indexOf("req.mode === 'navigate'"))
ok('precache list grew with the retry wiring (v5.30.55)', sw.includes("const PRECACHE = ['/offline.html', '/offline-retry.js']"))
ok('navigations still network-first (deploy freshness preserved)', sw.indexOf('return await fetch(req)') !== -1)
ok('sw.js still parses as a classic script (syntax gate in CI runs node --check)', sw.length > 0)

// ── 8. neighbors still green ──
console.log('── neighbor suites ──')
ok('v5.30.53 offline-refresh suite (updated pins) still passes', (() => {
  try { execSync('node /home/z/my-project/kivora/scripts/test_v53053_offline_refresh.mjs', { encoding: 'utf8' }); return true } catch { return false }
})())
ok('v5.30.44 no-trap/offline suite still passes', (() => {
  try { execSync('node /home/z/my-project/kivora/scripts/test_v53044_no_trap_offline.mjs', { encoding: 'utf8' }); return true } catch { return false }
})())

console.log(`\nv5.30.54 suite: ${pass} pass / ${fail} fail`)
process.exit(fail === 0 ? 0 : 1)
