#!/usr/bin/env node
// ════════════════════════════════════════════════════════════════════
// test_v53045_backend_resilience.mjs — v5.30.45: backend error-proofing.
//
//   Bug 1 — generated images died on app close / session switch: both
//     session-save paths persisted text-only {role, content}; the base64
//     image lived only in client state. Fix: persistChatImage() uploads
//     to a public 'chat-images' Storage bucket; the durable URL rides in
//     the done event AND in the saved message (msg.image.url); loads map
//     it back; render prefers imageUrl. Base64 never enters the DB.
//
//   Bug 2 — "Something went wrong" wall / over-eager one-take turns:
//     per-turn tool budget (10 execs / 90s wall clock), per-tool timeout
//     (45s, 120s for exec), structured budget-exhausted note the model
//     synthesizes into a progress report. Client error card shows the
//     server's honest text when card-sized.
//
//   Bug 3 — workspace files of one chat leaked into all chats: /api/vfs
//     defaults to workspace 'default' and no caller passed one. Fix:
//     sessionId threaded as the workspace everywhere (save + list +
//     download + delete).
//
//   Payload diet: the client request no longer re-uploads display-only
//     base64 (imageData / userImageData) on every follow-up.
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
const tw = read('components/chat/TerminalWorkspace.jsx')

// ── Fix 1: durable image persistence (server) ───────────────────────
console.log('── images: server-side persistence ──')
ok('persistChatImage helper: public chat-images bucket + getPublicUrl', route.includes("createBucket(CHAT_IMAGE_BUCKET, { public: true })") && route.includes(".from(CHAT_IMAGE_BUCKET).getPublicUrl(path)"))
ok('bucket path keyed by owner + session (no cross-user/cross-chat bleed)', route.includes('`${ownerId}/${sessionId}/${Date.now()}'))
ok('generate_image persists bytes and exposes imageUrl', /name === 'generate_image'[\s\S]{0,400}persistChatImage\(admin, chatUser\?\.id \|\| userId, sessionId, response\.imageData\)[\s\S]{0,120}response\.imageUrl = persisted/.test(route))
ok('screenshot_page persists too (same mechanism)', /name === 'screenshot_page'[\s\S]{0,700}persistChatImage\(admin, chatUser\?\.id \|\| userId, sessionId, response\.imageData\)/.test(route))
ok('base64 size guard (1KB..12MB) before upload', /bytes.length < 1000 \|\| bytes.length > 12 \* 1024 \* 1024/.test(route))
ok('session save moved AFTER the metadata loop (image exists at save time)',
  route.includes('// v5.30.45 — the session save moved below the response-metadata loop') && /const assistantMsg = \{ role: 'assistant', content: reply \}/.test(route) && route.includes('messages: [...storedHistory(messages, storedUserMsg, session?.messages), assistantMsg],'))
ok('saved assistant message carries the durable image ref', /assistantMsg\.image = \{\n              url: response\.imageUrl,/.test(route))
ok('storedHistory preserves image refs on every re-save (url only)', /if \(m\.image && typeof m\.image\.url === 'string' && m\.image\.url\) \{[\s\S]{0,200}url: String\(m\.image\.url\)\.slice\(0, 500\)/.test(route))

// ── Fix 1: client render + load + request diet ──────────────────────
console.log('── images: client lifecycle ──')
ok('done event stores imageUrl + durable msg.image ref', /if \(data\.imageUrl\) \{\n        msg\.imageUrl = data\.imageUrl\n        msg\.image = \{ url: data\.imageUrl/.test(cc))
ok('normalizeMessage maps saved image refs back to renderable fields', /msg\.image\.url === 'string' && msg\.image\.url\) \{\n    msg\.isImage = true\n    msg\.imageUrl = msg\.image\.url/.test(cc))
ok('render + preview prefer imageData || imageUrl', cc.includes('msg.isImage && (msg.imageData || msg.imageUrl)') && (cc.match(/setPreviewImage\(msg\.imageData \|\| msg\.imageUrl\)/g) || []).length >= 2 && cc.includes('<img src={msg.imageData || msg.imageUrl}'))
// v5.30.52 — the payload map also carries contextFiles (Context Tagger
// names) between fileQuestion and image; the assertion's intent (whitelist
// map, no raw newMessages) is unchanged, so the middle field is matched
// flexibly instead of byte-exactly.
ok('request body strips display-only base64 (no more MB re-uploads per turn)', cc.includes('messages: newMessages.map(m => {') && /const out = \{ role: m\.role, content: m\.content \}\n[\s\S]*?if \(m\.image && typeof m\.image\.url === 'string' && m\.image\.url\) out\.image = m\.image/.test(cc) && !cc.includes('messages: newMessages,'))

// ── Fix 2: graceful degradation ─────────────────────────────────────
console.log('── tools: budget + timeouts + honest errors ──')
ok('per-turn budget: 10 executions / 90s wall clock', route.includes('MAX_TOOL_EXECUTIONS_PER_TURN = 10') && route.includes('TOOL_WALL_BUDGET_MS = 90_000'))
ok('per-tool timeout race (45s standard / 120s exec)', route.includes('TOOL_TIMEOUT_MS = 45_000') && route.includes('EXEC_TOOL_TIMEOUT_MS = 120_000') && route.includes('Promise.race([\n              handler(args, toolContext),'))
ok('budget gate runs BEFORE each execution', /if \(toolExecCount >= MAX_TOOL_EXECUTIONS_PER_TURN \|\| \(Date\.now\(\) - toolWallStart\) > TOOL_WALL_BUDGET_MS\) \{[\s\S]{0,200}toolResults\[toolCall\.id\] = TOOL_BUDGET_EXCEEDED_NOTE/.test(route))
ok('budget note instructs synthesis with progress report + continue offer', route.includes('Synthesize NOW: summarize exactly what was completed so far') && route.includes('offer to continue in the next message'))
ok('tool failures already return instructive text to the model (kept)', route.includes('failed to execute') && route.includes('offer a concrete next step'))
ok('client error card shows server honest text when card-sized', /serverDetail && serverDetail\.length <= 140 \? serverDetail : 'That request hit a snag on our side/.test(cc))

// ── Fix 3: per-chat workspace isolation ─────────────────────────────
console.log('── workspace isolation ──')
ok('save-to-workspace threads sessionId as the workspace', /mime: 'text\/markdown', workspace: sessionId \|\| 'default' \}/.test(cc))
ok('terminal listing + download + delete pass workspace param', tw.includes("'/api/vfs?workspace=' + encodeURIComponent(workspace)") && tw.includes('&workspace=${encodeURIComponent(workspace)}') && (tw.match(/encodeURIComponent\(workspace\)/g) || []).length >= 3)
ok('TerminalWorkspace takes the workspace prop + reloads on change', tw.includes("workspace = 'default' }") && tw.includes('[getToken, workspace]'))
ok('ChatClient passes the live session id to the terminal panel', cc.includes("workspace={sessionId || 'default'}"))

// ── regression guards ───────────────────────────────────────────────
console.log('── regression guards ──')
ok('empty-reply hardening kept (retry + honest fallback)', route.includes("retrying without tools") && route.includes("couldn't compose a reply"))
ok('credit refund on failure kept', route.includes('refundCredits(admin, chatUser.id'))
ok('v5.30.43 settings redesign untouched', cc.includes('Switch Model') && cc.includes('Personalization'))
ok('v5.30.44 no-trap swipe kept', cc.includes('settingsDragControls.start(e)') && cc.includes('dragListener={false}'))

console.log(`\nRESULT: ${pass} passed, ${fail} failed`)
process.exit(fail > 0 ? 1 : 0)
