// Kivora Service Worker v18 — BROWSER COOKIE JAR PIPE + MINIMAL-RISK CACHING
//
// History: v8–v9 had caching bugs (undefined respondWith crashes, stale HTML
// referencing old chunk hashes after deploys) → v10–v12 went full no-op.
// v13 reintroduced caching with a strictly additive, provably-safe policy.
// v14 was a policy-identical version bump whose ONLY job is to guarantee
// every client swaps onto the current worker: the install → skipWaiting →
// activate → clients.claim → purge-foreign-caches chain forcibly retires
// any zombie v8/v9 worker a device may still be running (those served
// stale HTML that pinned users to dead builds across refreshes).
// v15 (v5.24.4) keeps the v14 caching policy byte-identical and upgrades
// the push handler: full-options display → minimal-options retry → and a
// KIVORA_PUSH_RESULT postMessage to every open page, so the profile test
// button can tell "never reached the device" apart from "reached but the
// OS blocked the display" without any guesswork.
// v16 (v5.24.5) adds server-side receipts: every display attempt is also
// POSTed to /api/push/receipt (keyed by an unguessable endpoint suffix),
// so the verdict survives page closes and phone reboots — and a message
// ping-pong lets the page verify WHICH worker version is actually
// controlling it (zombie-worker detection).
// v17 (v5.24.6) is a policy-identical version bump riding the Kivora
// Browser release — its only job is to move every device onto the
// current worker so the profile version readout stays trustworthy.
// v18 (v5.30) — KIVORA BROWSER SIGN-IN: intercepts /api/browser/proxy
// requests (GET navigations AND POST form submissions — the only API
// route this worker ever touches) and pipes a client-held cookie jar:
//   load jar → attach as `x-kv-jar` → proxy forwards cookies upstream →
//   proxy captures Set-Cookie at every redirect hop → response carries
//   the updated jar in `x-kv-cookies` → stored back (Cache API, keyed by
//   the `ks` browser-session id). The jar NEVER touches page JS: the
//   response header is not CORS-safelisted, so the sandboxed iframe
//   (opaque origin) cannot read it — only this worker can.
// v19 (v5.30.4) — BROWSER SPEED: anonymous proxy HTML (no cookies for
//   the target host in the jar, no Set-Cookie in the response) is cached
//   PER DEVICE for 60s, so revisits and back/forward are instant while
//   cookie-carrying pages still hit the network every time. Also: the
//   jar cache name is now version-INDEPENDENT (kivora-jar-v1) so worker
//   upgrades stop orphaning everyone's signed-in sessions.
//
// v20 (v5.30.53) — OFFLINE REFRESH: policy byte-identical to v19; the ONLY
//   job of the version bump is to force a worker reinstall on every device
//   so the precached /offline.html is refetched. The v5.30.44 redesign of
//   that file (red K-mark block → minimal mockup) deployed without bumping
//   the worker, so pre-v5.30.44 devices kept serving the OLD red design
//   from Cache Storage forever (caches.match searches every cache). Install
//   now fetches with cache:'reload' (no HTTP-cache staleness) and the
//   navigation fallback revalidates the copy it serves.
//
// v21 (v5.30.54) — OFFLINE FALLBACK INTEGRITY: fixes a flaw in the previous
//   bump's install. Promise.allSettled + an ok-guard meant a FAILED
//   /offline.html fetch (update check firing while the network was down —
//   e.g. while testing offline mode — or a deploy hiccup) still counted as
//   a successful install, so skipWaiting ran and the activate purge deleted
//   the previous worker's cache: the ONLY copy of the working offline page.
//   Devices were left with an empty precache and the bare-text fallback —
//   "blank black screen with a lone Offline string". Now: install FAILS
//   unless the offline page is provably cached (the browser discards the
//   new worker and keeps the old one with its proven cache, retrying on the
//   next update check); activate refuses to purge or claim unless the new
//   precache exists; a fallback cache miss tries the network once and
//   self-repairs the precache; and the last resort renders the offline
//   design inline instead of bare text.
//
// v22 (v5.30.55) — RETRY WIRING: the offline page's Retry button and
//   online→reload auto-recover moved to the external /offline-retry.js —
//   the platform CSP for HTML (script-src 'self', no 'unsafe-inline')
//   silently blocked the page's inline onclick and inline <script>, so
//   Retry never fired. The script is now PRECACHED and served cache-first
//   (below), and the precache list grew — which alone justifies the bump:
//   installed workers only refetch the precache on reinstall.
//
//   1. /_next/static/*        → cache-first. These URLs are content-hashed
//                               and served immutable (see public/_headers),
//                               so a cache hit can never be stale.
//   2. Navigations (HTML)     → network-first with NO HTML caching. If the
//                               network fails, serve /offline.html. Deploy
//                               freshness is never compromised — an open tab
//                               always gets fresh HTML when online, so the
//                               stale-chunk class of bugs cannot return.
//   3. Everything else        → NOT intercepted. API routes (including SSE
//                               streaming), RSC payload fetches, cross-origin
//                               requests all pass through untouched.
//
// Every respondWith() path resolves to a concrete Response — this worker can
// never crash by resolving undefined (the v8 failure mode).

const VERSION = 'kivora-v22'
const STATIC_CACHE = `${VERSION}-static`
// v19 — version-INDEPENDENT: cookie jars must survive worker bumps
// (previously every deploy silently signed the user out of every site).
const JAR_CACHE = 'kivora-jar-v1'
const PROXY_CACHE = `${VERSION}-proxy-html`
const PROXY_HTML_TTL = 60 * 1000
const PROXY_HTML_MAX = 80
// v22 — the retry wiring script rides the precache: an offline reload must
// be able to wire the Retry button with zero network requests.
const PRECACHE = ['/offline.html', '/offline-retry.js']

// v5.30.54 — the never-should-happen last resort for navigations when
// neither the precache nor the network has an offline page. It is the
// /offline.html design inlined (fully self-contained, zero network
// requests), so even this path renders the real offline page — a previous
// regression served bare text here ("blank screen, lone Offline string").
const OFFLINE_LAST_RESORT_HTML = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Kivora - Offline</title><style>*{margin:0;padding:0;box-sizing:border-box}html,body{height:100%}body{background-color:#050505;background-image:radial-gradient(circle at 50% 50%,#111 0%,#050505 60%);color:#d1d5db;font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,Inter,sans-serif;display:flex;align-items:center;justify-content:center;-webkit-tap-highlight-color:transparent}.wrap{width:100%;max-width:384px;padding:0 32px;text-align:center;display:flex;flex-direction:column;align-items:center;justify-content:center}.icon{width:40px;height:40px;color:#4b5563;margin-bottom:24px}h1{font-size:18px;font-weight:500;color:#fff;margin-bottom:6px}p{font-size:13px;color:#6b7280;margin:0}button{margin-top:32px;padding:10px 32px;background:#fff;color:#000;border:none;cursor:pointer;font-size:14px;font-weight:500;border-radius:9999px;transition:transform .15s ease}button:active{transform:scale(0.95)}</style></head><body><div class="wrap"><svg class="icon" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M18.364 5.636a9 9 0 010 12.728m0 0l-2.829-2.829m2.829 2.829L21 21M15.536 8.464a5 5 0 010 7.072m0 0l-2.829-2.829m-4.243 2.829a4.978 4.978 0 01-1.414-2.83m-1.414-4.243l-2.829-2.829m2.829 2.829l2.829 2.829m3.536-7.071l-2.829 2.829"/></svg><h1>No internet connection</h1><p>Check your network and try again.</p><button onclick="location.reload()">Retry</button></div><script>window.addEventListener(\'online\',function(){location.reload()})</script></body></html>'

// ── v5.30 cookie jar storage (Cache API as a tiny KV) ──
// Keyed by the sanitized browser-session id from the proxy URL's `ks`
// param. Values are JSON jars: { [scope]: [{ n, v, exp? }] }. A synthetic
// https URL is the cache key — it is never fetched.
const jarUrlFor = (sid) => `https://kv-jar.kivora.internal/${sid}`

async function jarLoad(sid) {
  try {
    const cache = await caches.open(JAR_CACHE)
    const hit = await cache.match(jarUrlFor(sid))
    return hit ? await hit.json() : {}
  } catch {
    return {}
  }
}

async function jarSave(sid, jar) {
  try {
    const cache = await caches.open(JAR_CACHE)
    await cache.put(jarUrlFor(sid), new Response(JSON.stringify(jar || {}), { headers: { 'content-type': 'application/json' } }))
  } catch {}
}

// Mirror of core.mjs cookiesForHost (the SW is a classic script — no
// module imports). host === scope, or a subdomain of it.
function kvHostMatches(host, scope) {
  return host === scope || host.endsWith('.' + scope)
}

function kvCookiesForHost(jar, host) {
  try {
    const h = String(host || '').toLowerCase()
    if (!h) return ''
    const now = Date.now()
    const seen = new Set()
    const parts = []
    for (const scope of Object.keys(jar || {})) {
      if (!kvHostMatches(h, scope)) continue
      for (const c of jar[scope] || []) {
        if (!c || !c.n) continue
        if (c.exp && Date.parse(c.exp) <= now) continue
        if (seen.has(c.n)) continue
        seen.add(c.n)
        parts.push(`${c.n}=${c.v}`)
      }
    }
    return parts.join('; ').slice(0, 6144)
  } catch {
    return ''
  }
}

// v5.30.54 — freshness-first fetch: cache:'reload' bypasses the HTTP cache
// entirely; if that throws (some engines reject the cache option in worker
// contexts) or lands non-ok, retry through the normal HTTP cache — a stale
// copy beats NO copy. Returns null only when both attempts fail.
async function fetchFresh(url) {
  try {
    const res = await fetch(url, { cache: 'reload' })
    if (res && res.ok) return res
  } catch {}
  try {
    const res = await fetch(url)
    if (res && res.ok) return res
  } catch {}
  return null
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(STATIC_CACHE)
      // v5.30.54 — INSTALL-MUST-FAIL semantics (the v14-style guarantee,
      // applied to the precache): if any precache URL cannot be fetched and
      // stored, the install THROWS — the browser discards this worker and
      // keeps the old one with its proven cache, retrying on the next
      // update check. The previous bump's allSettled+ok-guard turned a
      // failed fetch into a successful install, and the activate purge
      // then destroyed the only working offline fallback. skipWaiting
      // below is unreachable on failure, so a successful install now
      // GUARANTEES a populated precache.
      const results = await Promise.allSettled(PRECACHE.map(async (url) => {
        const res = await fetchFresh(url)
        if (!res) throw new Error(`precache fetch failed: ${url}`)
        await cache.put(url, res)
      }))
      if (results.some((r) => r.status === 'rejected')) throw new Error('precache incomplete')
      await self.skipWaiting()
    })()
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      // v5.30.54 — INTEGRITY GUARD: the purge below deletes every stale
      // cache, including the previous worker's — which (before this fix)
      // could still be the ONLY place a working /offline.html existed.
      // Never purge, and never claim clients, unless the new precache
      // provably holds the offline page. (Unreachable in practice since
      // install now fails without it — this is the belt to the braces.)
      const cache = await caches.open(STATIC_CACHE)
      const hasOffline = await cache.match('/offline.html')
      if (!hasOffline) return
      const keys = await caches.keys()
      // kivora-jar-* persists across versions (signed-in sessions survive
      // deploys); everything else stale is purged.
      await Promise.all(keys.filter((k) => k !== STATIC_CACHE && k !== JAR_CACHE && k !== PROXY_CACHE && !k.startsWith('kivora-jar-')).map((k) => caches.delete(k)))
      await self.clients.claim()
    })()
  )
})

self.addEventListener('fetch', (event) => {
  const req = event.request

  let url
  try {
    url = new URL(req.url)
  } catch {
    return
  }
  if (url.origin !== self.location.origin) return

  // ── v5.30 — Kivora Browser proxy: the ONLY API route this worker
  // touches, because it is the one route whose behavior depends on
  // client-held session state (the cookie jar). GET navigations and POST
  // form submissions both flow through here.
  if (url.pathname === '/api/browser/proxy') {
    event.respondWith(
      (async () => {
        try {
          const sid = (url.searchParams.get('ks') || '').replace(/[^\w-]/g, '').slice(0, 64)
          let jar = {}
          if (sid) jar = await jarLoad(sid)
          let cookieHost = ''
          try {
            cookieHost = new URL(url.searchParams.get('url') || '').hostname.toLowerCase()
          } catch {}
          const cookieStr = sid ? kvCookiesForHost(jar, cookieHost) : ''
          // ── v19 per-device HTML cache ── only truly anonymous GET pages
          // (no cookies for this host, no jar-bearing POST, reload-busting
          // &kb= keys the URL) — a cache hit can never serve someone's
          // logged-in copy because cookie'd pages never enter the cache.
          const cacheable =
            req.method === 'GET' &&
            !cookieStr &&
            !url.searchParams.has('diag')
          if (cacheable) {
            try {
              const hit = await caches.match(req)
              if (hit) {
                const at = Number(hit.headers.get('x-kv-cached-at') || 0)
                if (at && Date.now() - at < PROXY_HTML_TTL) return hit
                await caches.delete(req)
              }
            } catch {}
          }
          const headers = new Headers(req.headers)
          headers.set('x-kv-sw', '1') // the proxy ignores jars without this
          if (cookieStr) headers.set('x-kv-jar', JSON.stringify(jar))
          const res = await fetch(req, { headers })
          // Persist the updated jar. The response header is deliberately
          // NOT CORS-safelisted → invisible to the sandboxed iframe's JS.
          if (sid) {
            const updated = res.headers.get('x-kv-cookies')
            if (updated) {
              try {
                const parsed = JSON.parse(updated)
                if (parsed && typeof parsed === 'object') await jarSave(sid, parsed)
              } catch {}
            }
          }
          // cache store: anonymous HTML with no Set-Cookie activity only
          if (
            cacheable &&
            res.status === 200 &&
            !res.headers.get('x-kv-cookies') &&
            (res.headers.get('content-type') || '').includes('text/html')
          ) {
            try {
              const buf = await res.clone().arrayBuffer()
              const stamped = new Response(buf, {
                status: res.status,
                statusText: res.statusText,
                headers: new Headers(res.headers),
              })
              stamped.headers.set('x-kv-cached-at', String(Date.now()))
              const cache = await caches.open(PROXY_CACHE)
              await cache.put(req, stamped)
              const keys = await cache.keys()
              if (keys.length > PROXY_HTML_MAX) {
                for (const oldKey of keys.slice(0, keys.length - PROXY_HTML_MAX)) {
                  await cache.delete(oldKey)
                }
              }
            } catch {}
          }
          return res
        } catch {
          try {
            return await fetch(event.request)
          } catch (e2) {
            return new Response('Proxy unreachable', { status: 504, headers: { 'Content-Type': 'text/plain' } })
          }
        }
      })()
    )
    return
  }

  // Only handle same-origin GETs; everything else passes through untouched.
  if (req.method !== 'GET') return

  // NEVER touch API routes — SSE streaming (/api/chat etc.) must bypass the SW.
  if (url.pathname.startsWith('/api/')) return

  // NEVER touch Next.js RSC/prefetch traffic — intercepting it risks serving
  // stale client-router payloads after a deploy (transient React #300 class).
  if (
    req.headers.get('RSC') ||
    req.headers.get('Next-Router-Prefetch') ||
    req.headers.get('Next-Router-State-Tree')
  ) {
    return
  }

  // ── v5.30.55 — offline retry wiring script: cache-first. Versioned by the
  // worker bump (reinstall refetches the precache), so a cached hit can
  // never be stale; while online a cache miss falls through to the network.
  if (url.pathname === '/offline-retry.js') {
    event.respondWith(
      (async () => {
        const hit = await caches.match(req)
        if (hit) return hit
        try {
          return await fetch(req)
        } catch {
          return new Response('', { status: 504, headers: { 'Content-Type': 'text/javascript' } })
        }
      })()
    )
    return
  }

  // ── Navigations: network-first, offline fallback, NO HTML caching ──
  if (req.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          return await fetch(req)
        } catch {
          try {
            const offline = await caches.match('/offline.html')
            if (offline) {
              // v5.30.53 — self-healing fallback: while the cached copy is
              // served, revalidate it in the background, so a device
              // stranded on a pre-redesign precache (fetch failed while
              // actually online — captive portals, flaky radios) picks up
              // the fresh /offline.html without waiting for a worker bump.
              // Offline for real? The revalidation just fails silently.
              event.waitUntil((async () => {
                try {
                  const fresh = await fetch('/offline.html', { cache: 'reload' })
                  if (fresh && fresh.ok) {
                    const cache = await caches.open(STATIC_CACHE)
                    await cache.put('/offline.html', fresh.clone())
                  }
                } catch {}
              })())
              return offline
            }
          } catch {}
          // v5.30.54 — cache MISS (install/activate can no longer create an
          // empty-precache state, but a device upgrading out of the broken
          // one may still carry it): try the network once and self-repair
          // the precache before giving up.
          try {
            const fresh = await fetchFresh('/offline.html')
            if (fresh) {
              event.waitUntil((async () => {
                try {
                  const cache = await caches.open(STATIC_CACHE)
                  await cache.put('/offline.html', fresh.clone())
                } catch {}
              })())
              return fresh
            }
          } catch {}
          // Last resort — never-should-happen, but it must never again be
          // a bare-text page: render the offline design inline (fully
          // self-contained, Retry, silent auto-recover on reconnect).
          return new Response(OFFLINE_LAST_RESORT_HTML, {
            status: 503,
            headers: { 'Content-Type': 'text/html; charset=utf-8' },
          })
        }
      })()
    )
    return
  }

  // ── Immutable hashed build assets: cache-first ──
  if (url.pathname.startsWith('/_next/static/')) {
    event.respondWith(
      (async () => {
        try {
          const cached = await caches.match(req)
          if (cached) return cached
          const res = await fetch(req)
          if (res && res.ok) {
            try {
              const cache = await caches.open(STATIC_CACHE)
              await cache.put(req, res.clone())
              // Keep the runtime cache bounded — hashed assets accumulate per deploy
              const keys = await cache.keys()
              if (keys.length > 300) {
                for (const oldKey of keys.slice(0, keys.length - 300)) {
                  await cache.delete(oldKey)
                }
              }
            } catch {}
          }
          return res
        } catch {
          try {
            const cached = await caches.match(req)
            if (cached) return cached
          } catch {}
          return new Response('', { status: 504, headers: { 'Content-Type': 'text/plain' } })
        }
      })()
    )
    return
  }

  // Everything else (public/ files, avatar route, etc.) — browser HTTP cache
  // handles these natively via Cache-Control headers. No interception.
})

// ── v5.22 Web Push · v5.24.4 device-receipt handshake ───────────────
// "Your reply finished generating while you were offline" — the chat route
// sends this when a background generation completes after a disconnect.
// Display strategy: full options first; if the platform rejects any option
// (icon/badge/tag quirks), retry with a minimal title+body display — a bad
// option must never cost the notification. The outcome is always posted to
// every open page so the profile test can produce a device-side verdict:
//   receipt displayed=true   → Chrome DID show it (shade may be collapsed)
//   receipt displayed=false  → reached the device, display failed (error)
//   no receipt within 15s    → push never reached the SW (delivery layer)
self.addEventListener('push', (event) => {
  let data = {}
  try { data = event.data ? event.data.json() : {} } catch { try { data = { body: event.data ? event.data.text() : '' } } catch {} }
  const title = String(data.title || 'Kivora').slice(0, 120)
  const body = String(data.body || '').slice(0, 300)
  const url = /^\/[a-z]/.test(String(data.url)) ? data.url : '/chat'
  event.waitUntil(
    (async () => {
      let displayed = false
      let error = null
      try {
        await self.registration.showNotification(title, {
          body,
          tag: String(data.tag || 'kivora-chat').slice(0, 60),
          icon: '/icon-192.png',
          badge: '/icon-192.png',
          data: { url },
        })
        displayed = true
      } catch (e1) {
        error = String((e1 && e1.message) || e1).slice(0, 160)
        try {
          await self.registration.showNotification(title, { body: body || title })
          displayed = true
          error = null
        } catch (e2) {
          error = String((e2 && e2.message) || e2).slice(0, 160)
        }
      }
      try {
        const cs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
        for (const c of cs) {
          try { c.postMessage({ type: 'KIVORA_PUSH_RESULT', displayed, error, tag: String(data.tag || 'kivora-chat'), at: Date.now() }) } catch {}
        }
      } catch {}
      // Server-side receipt (v5.24.5): survives page closes. Keyed by the
      // subscription endpoint's unguessable 24-char suffix; the route only
      // accepts tails that match an existing row.
      try {
        let tail = ''
        try {
          const sub = await self.registration.pushManager.getSubscription()
          if (sub && sub.endpoint) tail = sub.endpoint.slice(-24)
        } catch {}
        await fetch('/api/push/receipt', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ tail, displayed, error, sw: VERSION, at: Date.now() }),
        })
      } catch {}
    })()
  )
})

// v5.24.5 — zombie-worker detection: the page pings, we answer with the
// exact version string currently controlling it.
self.addEventListener('message', (event) => {
  try {
    if (event.data && event.data.type === 'KIVORA_PING' && event.source) {
      event.source.postMessage({ type: 'KIVORA_SW_VERSION', version: VERSION })
    }
  } catch {}
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const target = (event.notification.data && event.notification.data.url) || '/chat'
  event.waitUntil(
    (async () => {
      const clientList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      for (const client of clientList) {
        try {
          const u = new URL(client.url)
          if (u.origin === self.location.origin && 'focus' in client) {
            await client.focus()
            if ('navigate' in client) { try { await client.navigate(target) } catch {} }
            return
          }
        } catch {}
      }
      await self.clients.openWindow(target)
    })()
  )
})
