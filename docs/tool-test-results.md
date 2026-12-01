# Kivora Tool Live Audit — 29 Tools, Tested Directly (v5.30.56)

> Method: `scripts/tool_live_audit.mjs` — 41 direct-service probes replicating
> each handler's core call with realistic arguments. **No Kivora AI / model
> calls anywhere.** Production keys live only in the Cloudflare Pages
> environment, so keyed legs are reported as service-health checks; every
> keyless path and every recommended alternative was verified with a real
> HTTP call from this audit.
>
> Verdict legend: WORKS (verified end-to-end) · WORKS·session (in-house
> endpoint up, user-session data by design) · ENV-GATED (backing service
> configured only via CF Pages env — unverifiable from here) · BROKEN→FIXED
> (broken, fix shipped in v5.30.56) · FALLBACK ADDED (key-only; keyless
> fallback shipped) · DEGRADED→FALLBACK (unreliable provider; fallback added).

## Final verdict — all 29 tools

| # | Tool | Verdict | Evidence (measured) | Action in v5.30.56 |
|---|------|---------|---------------------|---------------------|
| 1 | web_search | WORKS | DDG instant answers ✓ (sparse by design); **Firecrawl `/v1/search` works keylessly** (200 + real results); Tavily/Brave up, keyed legs ride CF env | none |
| 2 | execute_code | ENV-GATED | Keyless floor is **dead**: Judge0 CE `530`×2, Wandbox host DNS-dead, Piston public now auth-gated (401); primary = CF Sandbox (env) | keep CF Sandbox configured; add JUDGE0_URL (RapidAPI free tier) or self-host Judge0 as backup |
| 3 | read_url | WORKS | in-house reader fetched `example.com` end-to-end anon (200 + page content) | none |
| 4 | generate_image | WORKS | Pollinations leg 200, `image/jpeg` 256×256; CF Workers AI / SiliconFlow legs keyed (env) | none |
| 5 | get_weather | BROKEN→FIXED | wttr.in `/format=j1` HTTP 500 ×3 (their infra failing) | **met.no locationforecast + Nominatim geocode shipped as primary**; wttr.in kept as fallback |
| 6 | search_wikipedia | BROKEN→FIXED | UA-less request → HTTP 403 (reproduced); with descriptive UA → 200 + results | **descriptive `User-Agent` shipped on both legs** |
| 7 | get_exchange_rate | BROKEN→FIXED | `api.frankfurter.app` → 404 (domain deprecated); frankfurter.dev works but ECB has **no NGN/KES/GHS** (tool promises African currencies) | **open.er-api.com primary shipped** (160+ currencies, USD→NGN verified 1370.89); frankfurter.dev fallback |
| 8 | get_crypto_price | WORKS + FALLBACK | CoinGecko 200 — BTC $60,348 (+2.98% 24h); rate-limits shared datacenter IPs under load (429 observed on repeat runs) | **Coinbase spot fallback shipped** on CoinGecko 429 (verified: $60,392; market cap/volume unavailable there) |
| 9 | calculate_math | ENV-GATED | Judge0-only leg → `530` with public CE; nothing else to fall back to | configure JUDGE0_URL (RapidAPI free) or self-host; consider CF Sandbox eval leg |
| 10 | format_json | ENV-GATED | same Judge0-only leg → `530` | same |
| 11 | color_palette | ENV-GATED | same Judge0-only leg → `530` | same |
| 12 | generate_qr_code | WORKS | qrserver 200 `image/png` | none |
| 13 | check_website | WORKS | direct HEAD → 200 in 28 ms | none |
| 14 | web_scrape | WORKS | same reader stack as read_url (200 anon) | none |
| 15 | screenshot_page | WORKS·session | browser proxy `&render=1` reachable (200); full render keys the per-browser cookie jar by design | none |
| 16 | search_news | FALLBACK ADDED | NewsAPI/NewsData both up, both 401 without key (keys in CF env); no keyless path existed | **Google News RSS fallback shipped** (verified: 102 items) |
| 17 | get_stock_price | FALLBACK ADDED | AlphaVantage up, key-only; free tier widely exhausted/rate-limited | **Yahoo chart fallback shipped** on no-key / !ok / rate-limit (verified: AAPL $349.37) |
| 18 | search_images | FALLBACK ADDED | Pixabay up, 400 without key | **Openverse CC fallback shipped** when key absent (verified: 240 hits) |
| 19 | translate_text | DEGRADED→FALLBACK | MyMemory 429 ×2 — shared datacenter-IP quota (production egress shares it) | **Google gtx fallback shipped** on 429 (verified: en→fr "bonjour"; unofficial — monitored) |
| 20 | search_past_chats | WORKS·session | endpoint up (404 anon; data access is session-gated by design); Supabase env | none |
| 21 | generate_map | WORKS | pure logic (Leaflet+OSM artifact); OSM tile server 200 | none |
| 22 | sandbox_exec | ENV-GATED | CF Sandbox / Daytona / Docker — env only | keep backends configured |
| 23 | sandbox_file | ENV-GATED | same legs | same |
| 24 | sandbox_git | WORKS | GitHub codeload tarball 200 (keyless leg, public repos); Daytona gitClone env-gated | none |
| 25 | generate_downloadable | ENV-GATED | rides CF Sandbox downloads + Supabase VFS | keep backends configured |
| 26 | recommend_opportunities | WORKS·session | endpoint up; data gated by design | none |
| 27 | run_on_gpu | ENV-GATED | Kaggle / Colab / E2B keys (env) | keep configured |
| 28 | run_code | ENV-GATED | 6 backends env-gated; keyless shared legs (Judge0/Wandbox) dead (see #2) | same recommendation as #2 |
| 29 | deploy_site | WORKS | CF API up (token-gated probe as designed); the live `*.pages.dev` site is the evidence the token works | none |

## Verified free alternatives (all live-tested before recommending)

| Capability | Alternative | Endpoint | Verified |
|------------|-------------|----------|----------|
| Weather | **met.no locationforecast** (shipped as primary) | `api.met.no/weatherapi/locationforecast/2.0/compact` | 200 with UA |
| Exchange rates (160+ currencies, incl. NGN/KES/GHS) | **open.er-api.com** (shipped as primary) | `open.er-api.com/v6/latest/{base}` | 200, USD→NGN 1370.89 |
| News | **Google News RSS** (shipped as fallback) | `news.google.com/rss/search?q=` | 200, 102 items |
| Stocks | **Yahoo Finance chart** (shipped as fallback) | `query1.finance.yahoo.com/v8/finance/chart/{SYM}` | 200, AAPL $349.37 |
| Images | **Openverse CC search** (shipped as fallback) | `api.openverse.org/v1/images/` | 200, 240 hits |
| Translation | **Google gtx endpoint** (shipped as fallback; unofficial) | `translate.googleapis.com/translate_a/single?client=gtx` | 200, en→fr "bonjour" |
| Geocoding (weather/map coords) | **OSM Nominatim** (shipped inside get_weather) | `nominatim.openstreetmap.org/search` | 200, Lagos→6.455,3.394 |
| Crypto (backup if CoinGecko rate-limits) | Coinbase spot | `api.coinbase.com/v2/prices/BTC-USD/spot` | 200, $60,364 |
| QR (backup) | quickchart.io | `quickchart.io/qr?text=` | 200 image/png |

Rejected after live testing: **Piston public** (`execute` now 401 — auth required), **Wandbox** (host unresolvable — dead), **Stooq** (empty body from datacenter IPs), **Open-Meteo** (429 on this shared IP — generally good, but met.no verified better under datacenter egress).

## Code-execution note (the one real risk left)

Every public keyless code-exec provider is dead or auth-gated as of this audit
(Judge0 CE 530, Wandbox DNS-dead, Piston 401). That means `calculate_math`,
`format_json`, `color_palette` (Judge0-only handlers) and the fallback path of
`execute_code`/`run_code` depend entirely on the Cloudflare Pages environment:
`KIVORA_SANDBOX_URL` (CF Sandbox) and/or `JUDGE0_URL`. Recommended free fixes:
a RapidAPI Judge0 free tier as `JUDGE0_URL`, or a self-hosted Judge0
(`docker compose`), alongside the configured CF Sandbox primary.

## Reproduce

```bash
node scripts/tool_live_audit.mjs
```
