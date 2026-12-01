#!/usr/bin/env node
// ═══════════════════════════════════════════════════════════════
// v5.30.53 "Offline Refresh" — assertion suite
//
// Diagnosis under test: the offline page WAS redesigned in v5.30.44 (the
// minimal mockup) but devices still rendered the OLD red K-mark block —
// because public/sw.js (last touched v5.30.4, VERSION 'kivora-v19')
// precached /offline.html at install and never reinstalled, and its
// navigation fallback serves caches.match('/offline.html'), which searches
// EVERY cache. The redesign shipped without a worker bump → the stale red
// design rode in Cache Storage forever.
//
// Covers:
//  1. offline.html IS the new minimal mockup (icon path, copy, colors,
//     white pill button) with zero old-design remnants and zero network deps
//  2. sw.js v20: version bump (forced reinstall), install fetches with
//     cache:'reload' + ok-guard, navigation fallback self-revalidates
//  3. Policy intact: cookie jar / proxy interception / activate purge
//  4. _headers: /offline.html revalidates at the HTTP layer too
// ═══════════════════════════════════════════════════════════════
import { readFileSync } from 'node:fs'
import { execSync } from 'node:child_process'

const off = readFileSync('/home/z/my-project/kivora/public/offline.html', 'utf8')
const retry = readFileSync('/home/z/my-project/kivora/public/offline-retry.js', 'utf8')
const sw = readFileSync('/home/z/my-project/kivora/public/sw.js', 'utf8')
const hdr = readFileSync('/home/z/my-project/kivora/public/_headers', 'utf8')

let pass = 0, fail = 0
const ok = (name, cond) => { if (cond) { pass++ } else { fail++; console.log('  FAIL', name) } }

// ── 1. offline page = the new minimal mockup ──
console.log('── offline page (new minimal design) ──')
ok('mockup icon path exact (unplugged phone, stroke 1.5)', off.includes('d="M18.364 5.636a9 9 0 010 12.728m0 0l-2.829-2.829m2.829 2.829L21 21M15.536 8.464a5 5 0 010 7.072m0 0l-2.829-2.829m-4.243 2.829a4.978 4.978 0 01-1.414-2.83m-1.414-4.243l-2.829-2.829m2.829 2.829l2.829 2.829m3.536-7.071l-2.829 2.829"'))
ok('mockup copy exact (heading / sub / retry)', off.includes('<h1>No internet connection</h1>') && off.includes('<p>Check your network and try again.</p>') && off.includes('>Retry</button>'))
ok('mockup backdrop (#050505 + radial #111→#050505)', off.includes('background-color: #050505') && off.includes('radial-gradient(circle at 50% 50%, #111 0%, #050505 60%)'))
ok('mockup gray icon (40px, #4b5563, mb 24px)', off.includes('width: 40px; height: 40px; color: #4b5563; margin-bottom: 24px'))
ok('mockup typography (18px/500/#fff heading, 13px/#6b7280 sub)', off.includes('font-size: 18px; font-weight: 500; color: #fff; margin-bottom: 6px') && off.includes('font-size: 13px; color: #6b7280'))
ok('mockup white pill button (bg #fff, text #000, radius 9999px, active scale .95)', off.includes('background: #fff') && off.includes('color: #000') && off.includes('border-radius: 9999px') && off.includes('transform: scale(0.95)'))
ok('mockup wrap geometry (max-w-sm 384px, px-8 32px)', off.includes('max-width: 384px') && off.includes('padding: 0 32px'))
ok('zero old-design remnants (red gradient / mark block / old copy)', !off.includes('#e02020') && !off.includes('#a81c1c') && !off.includes('#dc2626') && !off.includes('#b91c1c') && !off.includes('border-radius: 16px') && !off.includes('Connection restored'))
ok('zero network requests (offline page is fully self-contained)', !/<script[^>]+src=["']https?:/.test(off) && !/<link[^>]+href=["']https?:/.test(off))
ok('retry wiring is CSP-safe (external script, id-based; inline handlers are blocked by script-src without unsafe-inline)', off.includes('id="retry"') && off.includes('<script src="/offline-retry.js"') && !off.includes('onclick=') && !/<script>[\s\S]+<\/script>/.test(off))
ok('retry + auto-recover live in /offline-retry.js (click reload + online reload)', retry.includes("getElementById('retry')") && retry.includes("location.reload()") && retry.includes("addEventListener('online'"))

// ── 2. sw.js v22 — the freshness + integrity chain ──
console.log('── service worker v22 ──')
ok("VERSION bumped to kivora-v22 (precache grew: retry wiring rides it)", sw.includes("const VERSION = 'kivora-v22'"))
ok('no stale worker-version literal survives', !sw.includes('kivora-v19') && !sw.includes('kivora-v20') && !sw.includes('kivora-v21'))
ok('install fetches precache via fetchFresh (cache:\'reload\' → plain-fetch retry)', /PRECACHE\.map\(async \(url\) => \{\s*\n\s*const res = await fetchFresh\(url\)/.test(sw))
ok('install fails loudly when the precache can\'t be fetched (install-must-fail)', /if \(!res\) throw new Error\(`precache fetch failed/.test(sw) && /throw new Error\('precache incomplete'\)/.test(sw))
ok('no unguarded cache.add precache remains', !sw.includes('cache.add(url)'))
ok('navigation fallback serves the cached offline page', sw.includes("const offline = await caches.match('/offline.html')"))
ok('navigation fallback self-revalidates the copy it serves', /fetch\('\/offline\.html', \{ cache: 'reload' \}\)[\s\S]{0,400}cache\.put\('\/offline\.html', fresh\.clone\(\)\)/.test(sw))
ok('revalidation is failure-silent (real offline stays honest)', /const fresh = await fetch\('\/offline\.html', \{ cache: 'reload' \}\)[\s\S]{0,400}\} catch \{\}/.test(sw))

// ── 3. policy intact (v5.30 browser jar + proxy untouched) ──
console.log('── policy intact ──')
ok('cookie-jar cache still version-independent', sw.includes("const JAR_CACHE = 'kivora-jar-v1'"))
ok('proxy interception still precedes the navigation branch', sw.indexOf('/api/browser/proxy') !== -1 && sw.indexOf('/api/browser/proxy') < sw.indexOf("req.mode === 'navigate'"))
ok('activate purge still keeps jar + current static + proxy caches', /k !== STATIC_CACHE && k !== JAR_CACHE && k !== PROXY_CACHE && !k\.startsWith\('kivora-jar-'\)/.test(sw))
ok('precache list = offline page + retry wiring', sw.includes("const PRECACHE = ['/offline.html', '/offline-retry.js']"))
ok('navigations still network-first (deploy freshness preserved)', sw.indexOf('return await fetch(req)') !== -1)

// ── 4. HTTP layer ──
console.log('── headers ──')
ok('/offline.html no-cache rule present (belt & suspenders — live-verified: the platform serves HTML with its own max-age=0, must-revalidate, functionally equivalent)', /\/offline\.html\s*\n\s*Cache-Control: no-cache/.test(hdr))
ok('/sw.js + /sw-register.js + /offline-retry.js still no-cache (worker update check fresh)', /\/sw\.js\s*\n\s*Cache-Control: no-cache/.test(hdr) && /\/sw-register\.js\s*\n\s*Cache-Control: no-cache/.test(hdr) && /\/offline-retry\.js\s*\n\s*Cache-Control: no-cache/.test(hdr))

// ── 5. neighbors still green ──
console.log('── neighbor suites ──')
ok('v5.30.44 no-trap/offline suite still passes', (() => {
  try { execSync('node /home/z/my-project/kivora/scripts/test_v53044_no_trap_offline.mjs', { encoding: 'utf8' }); return true } catch { return false }
})())
ok('v5.30.52 context-tagger suite still passes', (() => {
  try { execSync('node /home/z/my-project/kivora/scripts/test_v53052_context_tagger.mjs', { encoding: 'utf8' }); return true } catch { return false }
})())

console.log(`\nv5.30.53 suite: ${pass} pass / ${fail} fail`)
process.exit(fail === 0 ? 0 : 1)
