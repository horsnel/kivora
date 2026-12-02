# Kivora Agent Tool Registry — 29 Tools & Connected Services

> Baseline: v5.30.55 · Source of truth: `lib/toolRegistry.js` (2,865 lines) ·
> Full formatted report: `download/Kivora_Agent_Tools_Report.docx`
>
> Count note: the informal number is "28 tools", but the registry defines **29**
> (`toolDefs` = 29, `toolHandlers` = 29). Each request only surfaces a
> keyword-filtered subset, so any single turn exposes 28 or fewer.

## Dispatch pipeline (app/api/chat/route.js)

- **Query filtering** — `filterToolsByQuery()` reduces the registry to a per-query
  subset; `web_search` is always included; category keyword maps add the rest.
- **Intent forcing** — `detectRequiredTool()` maps unambiguous phrasing to a tool
  (image, map, …) and forces it via `tool_choice`.
- **Live status events** — SSE `status` frames drive the client cards (shimmer
  card for image gen, terminal card for exec, task board from the checkpoint
  ledger). Since v5.30.55, image-intent turns (`imageIntentTurn`) suppress the
  compose card + checkpoint ledger so the image card is the only surface.
- **Timeouts** — non-exec 45 s (`TOOL_TIMEOUT_MS`), exec 120 s
  (`EXEC_TOOL_TIMEOUT_MS`), image 120 s (`IMAGE_TOOL_TIMEOUT_MS`).

## Tool inventory

| # | Tool | Purpose | Connected services / fallback chain |
|---|------|---------|--------------------------------------|
| 1 | web_search | Multi-provider web search | Tavily + Brave + Firecrawl (keyed) ∥ DuckDuckGo (keyless), merged — Firecrawl search also answers keylessly |
| 2 | execute_code | Sandboxed code, 12+ languages | Fast path: OnlineCompiler.io (keyed + guest) → Wandbox → Judge0; Cloudflare Sandbox primary for workspace runs |
| 3 | read_url | Page → clean markdown | In-house browser proxy (stored site credentials) + `readUrl` extractor |
| 4 | generate_image | Text-to-image | CF Workers AI `flux-1-schnell` → SiliconFlow → Pollinations (keyless) |
| 5 | get_weather | Weather + 3-day forecast | Nominatim geocode + met.no locationforecast (keyless) → wttr.in fallback (v5.30.56) |
| 6 | search_wikipedia | Encyclopedia search | Wikipedia Action + REST APIs (keyless, descriptive UA per Wikimedia policy) |
| 7 | get_exchange_rate | Currency conversion | open.er-api.com (160+ currencies, keyless) → frankfurter.dev fallback (v5.30.56) |
| 8 | get_crypto_price | Crypto prices | CoinGecko (keyless) → Coinbase spot fallback (v5.30.56) |
| 9 | calculate_math | Symbolic math | Python via OnlineCompiler.io (sympy verified) → public Judge0 (v5.30.57) |
| 10 | format_json | JSON/YAML/TOML transform | Python via OnlineCompiler.io → public Judge0 (v5.30.57) |
| 11 | color_palette | Palette generation | Python via OnlineCompiler.io → public Judge0 (v5.30.57) |
| 12 | generate_qr_code | QR codes | goqr.me QR server (keyless) |
| 13 | check_website | Site up-check | Direct HTTP HEAD, 10 s timeout (keyless) |
| 14 | web_scrape | Structured extraction | Same reader stack as read_url |
| 15 | screenshot_page | Rendered screenshots | Kivora Browser engine (Kitesurf) via browser proxy |
| 16 | search_news | News search | NewsAPI + NewsData.io (both keyed) → Google News RSS keyless fallback (v5.30.56) |
| 17 | get_stock_price | Stock data | AlphaVantage → Yahoo chart keyless fallback on missing key / rate-limit (v5.30.56) |
| 18 | search_images | Stock photos | Pixabay API → Openverse CC keyless fallback without key (v5.30.56) |
| 19 | translate_text | Translation | MyMemory (keyless) → Google gtx fallback on 429 (v5.30.56) |
| 20 | search_past_chats | Search past conversations | Supabase (authenticated scan) |
| 21 | generate_map | Map artifact | No data API — Leaflet + OpenStreetMap tiles client-side |
| 22 | sandbox_exec | Workspace terminal | Daytona → Docker; VFS (Supabase) persistence; no network/git |
| 23 | sandbox_file | Workspace file ops | Daytona → Docker + VFS; ≤96 KB files auto-stage |
| 24 | sandbox_git | Repo clone to workspace | GitHub/GitLab codeload tarball (keyless) → VFS; Daytona gitClone |
| 25 | generate_downloadable | Downloadable files | CF Sandbox downloads service + VFS copy |
| 26 | recommend_opportunities | Income recommendations | Supabase opportunities table + fallback |
| 27 | run_on_gpu | GPU ML runs | Router: Kaggle (T4) / Colab (L4/A100) / E2B / Daytona / Docker |
| 28 | run_code | Multi-backend execution | Router: Daytona, Docker, E2B, Kaggle, Colab, Codespaces |
| 29 | deploy_site | Instant site deploys | Cloudflare Pages REST API → `*.pages.dev` |
| 30 | browser_use | Goal-oriented page task | In-house fetch/extract (SSRF-walled) + fast-model reasoning (v5.30.57) |
| 31 | analyze_image | Vision / OCR on images | Groq `VISION_MODEL` (image URL or data URI) (v5.30.57) |
| 32 | generate_speech | Text-to-speech WAV | Groq `playai-tts` (base64 audio artifact) (v5.30.57) |
| 33 | transcribe_audio | Speech-to-text | Groq `whisper-large-v3`, ≤25MB upload (v5.30.57) |
| 34 | mcp_connect | External MCP servers | JSON-RPC streamable-HTTP client (initialize → tools/list → tools/call) (v5.30.57) |
| 35 | delegate_agent | Agent-as-tool sub-task | Fast model, no tools, no conversation memory (v5.30.57) |
| 36 | workspace_search | Search files, projects, tasks, docs (owner-scoped) | Read-only; file names only, contents via documents read (v5.31.2) |
| 37 | workspace_projects | List / summarize / suggest_plan / create / update | Writes gated behind confirm; no delete action exists (v5.31.2) |
| 38 | workspace_tasks | List / summarize / breakdown / organize_day / create / update / apply_subtasks | Writes gated behind confirm; append-only subtasks; NO delete (v5.31.2) |
| 39 | workspace_documents | List / read / draft / create / rewrite / extract_actions | rewrite previews the full replacement before confirm (v5.31.2) |

## v5.30.57 addendum — verified integrations

- **OnlineCompiler.io** wired as the code-exec fast path (keyed free plan
  100k runs/month + keyless guest floor of 20 runs/hour): live-verified
  python-3.14 (sympy 1.14 / numpy 2.5) and nodejs-24 in 30-60ms. Key from
  `ONLINECOMPILER_API_KEY` — a CF Pages secret since v5.30.58; the repo
  carries no key material and the guest floor works without it.
- **Six new tools** (registry 29 → 35) with `filterToolsByQuery` keyword
  routing. `computer_use` deliberately NOT implemented: Cloudflare Pages has
  no desktop runtime to drive — a fake tool would lie to the model.
- **Requested-but-rejected with evidence**: `websift` (domain parked at
  HugeDomains — no such service), `x711` (parked domain, no API),
  WebsitePublisher (blog, no deploy API), Back4app fallback (real platform
  but dashboard/GitHub-token deploys — not tool-callable without
  provisioned credentials), r.jina.ai fallback (401-blocks anonymous
  datacenter queries). Full audit trail: `docs/tool-test-results.md`.

## Keyed dependencies (config audit list)

TAVILY_API_KEY · BRAVE_API_KEY · FIRECRAWL_API_KEY · NEWSAPI_KEY · NEWSDATA_KEY ·
PIXABAY_KEY · AlphaVantage key · SiliconFlow key · E2B key · JUDGE0_URL/keys ·
DAYTONA config · Kaggle / Colab / Codespaces credentials · Cloudflare account +
token (Workers AI image gen + Pages deploys) · KIVORA_SANDBOX_URL.

Everything else in the table is keyless or in-house. All handlers degrade
gracefully on missing keys — an absent key removes a capability, never the turn.

## Observations

1. **Single-provider tools are the thinnest points**: weather, FX, crypto,
   translation, QR and site-check each depend on one keyless API with no coded
   fallback. Mirror the generate_image chain where traffic justifies it.
2. **Code execution is strongly resilient**: six availability-registered
   backends per `run_code` call; keep ≥2 configured and alarm when the effective
   backend degrades to the public Judge0 queue (the 25–30 s failure mode recorded
   in `runCode.js` history).
3. **Audit keys quarterly** against the list above; a startup capability probe
   (29 tools at full/limited capability) would pair well with the existing
   service-worker version diagnostics in the profile area.

## Reproduction

`scripts/extract_tools_v53055.mjs` + `scripts/extract_handlers_v53055.mjs`
slice `lib/toolRegistry.js` on `name:` / `async name(` boundaries and print every
URL + helper call per tool (JSON extracts land in `/tmp` for release diffing).
