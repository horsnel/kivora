export const runtime = 'edge' 
import { groq, MODEL, VISION_MODEL, groqChat, GroqError, ALLOWED_MODELS, getPrimaryClientAsync, getFallbackClientAsync, setCerebrasApiKey, setSambanovaApiKey, setSiliconflowApiKey, setGeminiApiKey, setOpenrouterApiKey, setLightningConfig, stripThinking } from '@/lib/groq'
import { mistralChat, mistralChatStream, setMistralApiKeys, isMistralConfigured, messagesHaveImage, setLightningEndpoint } from '@/lib/mistral'
import { setJudge0Config } from '@/lib/judge0'
import { sseResponse } from '@/lib/sse'
import { createClient } from '@supabase/supabase-js'
import { getEnvVar, runInBackground } from '@/lib/cfEnv'
import { createGenRecorder, armDisconnectGuard } from '@/lib/genBuffer'
import { rateLimit, anonymousRateLimit, anonymousDailyLimit, getClientIP } from '@/lib/ratelimit'
import { safeJson } from '@/lib/payload'
import { toolDefs, toolHandlers, TOOL_INSTRUCTIONS, filterToolsByQuery, detectRequiredTool, setToolSandboxConfig } from '@/lib/toolRegistry'
import { recoverToolCallFromText, stripActionTagToolBlocks } from '@/lib/toolCallRecovery'
import { buildSystemPrompt } from '@/lib/systemPrompt'

// v5.33.0 — Chat History preference (AI Settings mockup, previously
// deferred): when the user turns history off, sessions are not written
// to chat_sessions. Defaults to true; failures default to true.
async function historyPersistEnabled(admin, uid) {
  try {
    const { data } = await admin.from('profiles').select('chat_history_enabled').eq('id', uid).single()
    return data?.chat_history_enabled !== false
  } catch {
    return true
  }
}
import { requireCredits, requireFeatureAccess, refundCredits, CREDIT_COSTS } from '@/lib/credits'

const ALLOWED_MODEL_IDS = ALLOWED_MODELS.map(m => m.id)

// ── Image attachment parser ─────────────────────────────────────
// ChatClient sends images as:
//   "[Image: filename]\n<data:image/...;base64,...>"            (no question)
//   "[Image: filename]\n<data:image/...;base64,...>\nquestion"  (with question)
// The OLD regex (/[\s\S]+$/) greedily swallowed the trailing question text
// INTO the data URL — producing "...base64,XXXX\nwho is this?" which every
// vision provider 4xx-rejects (the historic "something went wrong" on
// image+question), and the question was simultaneously erased from the text
// part. Base64 payloads contain only [A-Za-z0-9+/=], so anchoring the capture
// on that alphabet splits the three fields exactly.
function parseImageMessage(content) {
  const m = String(content || '').match(/^\[Image: (.+?)\]\n(data:image\/[A-Za-z0-9.+-]+;base64,[A-Za-z0-9+/=]+)(?:\n([\s\S]*))?$/)
  if (!m) return null
  return { fileName: m[1], dataUrl: m[2], text: (m[3] || '').trim() }
}

// ── Session message history coercion ─────────────────────────────────────
// chat_sessions.messages must ALWAYS be an array of {role, content} objects.
// A legacy/corrupted row (object or JSON string) previously poisoned every
// future save through the spread below (string -> per-character "messages",
// object -> key "messages") and crashed the chat page on load with
// "g.map is not a function". Coerce hard instead of trusting the column.
function prevMessages(session) {
  const m = session?.messages
  if (Array.isArray(m)) return m
  if (typeof m === 'string' && m.trim()) {
    try {
      const parsed = JSON.parse(m)
      if (Array.isArray(parsed)) return parsed
    } catch (_) {}
  }
  return []
}

// ── v5.30.28 — canonical, idempotent session save ─────────────────────
// Every save site used to re-read the session row and APPEND the new
// user+assistant pair. Two writers for the same session (disconnect
// guard vs normal completion, or two in-flight requests) each read a
// different snapshot, so the second write duplicated the user prompt
// mid-history and could land an empty assistant shell — the reported
// "state corruption". The server already knows the exact conversation
// it was asked to continue (the request `messages` array = full history
// including the new user message), so deriving the stored history from
// THAT makes every writer produce the same canonical value: a race
// writes identical bytes twice instead of appending twice.
// ── v5.30.60 — prior-message state merge (artifact persistence fix) ──
// The request history is deliberately CLEAN (the client strips artifacts and
// other heavy/display metadata before sending — request-size discipline), and
// storedHistory rebuilds the canonical row from it. Without a merge, every
// save WIPED artifacts / artifactIncomplete / reasoning / checkpoint /
// deployFailed / generationStopped / feedback from every PRIOR message — the
// reported "artifact preview vanishes after refresh": turn N's cards rendered
// live, then turn N+1's save rewrote the row without them. The durable copy
// of those keys is the row itself, so each save now re-attaches them from the
// existing messages it is about to replace — index-aligned, gated on role AND
// content equality (a truncated/edited history keeps the prefix aligned; any
// mismatch falls back to the plain message instead of attaching wrong data).
// Shape-guarded like every persisted key: drifted values are dropped, never
// forwarded.
const PRIOR_ARTIFACT_CODE_CAP = 512 * 1024
function mergePriorMessageState(out, prior) {
  if (!out || !prior || typeof prior !== 'object') return out
  // artifacts: array of plain objects only; oversized code (drifted or
  // hand-edited rows) is dropped, matching the write-time persistence cap.
  if (Array.isArray(prior.artifacts)) {
    const clean = prior.artifacts.filter(a => a && typeof a === 'object' && !Array.isArray(a)
      && !(typeof a.code === 'string' && a.code.length > PRIOR_ARTIFACT_CODE_CAP))
    if (clean.length > 0) out.artifacts = clean
  }
  if (prior.artifactIncomplete && typeof prior.artifactIncomplete === 'object' && !Array.isArray(prior.artifactIncomplete)) {
    out.artifactIncomplete = {
      type: String(prior.artifactIncomplete.type || 'unknown').slice(0, 40),
      title: String(prior.artifactIncomplete.title || '').slice(0, 200),
      reason: String(prior.artifactIncomplete.reason || 'cut-off').slice(0, 40),
    }
  }
  if (typeof prior.reasoning === 'string' && prior.reasoning.trim()) {
    out.reasoning = prior.reasoning.slice(0, 8000)
  }
  if (prior.checkpoint && typeof prior.checkpoint === 'object' && !Array.isArray(prior.checkpoint) && Array.isArray(prior.checkpoint.steps)) {
    const steps = prior.checkpoint.steps.slice(0, 20).map(s => (s && typeof s === 'object' && !Array.isArray(s)) ? {
      seq: Number(s.seq) || 0,
      tool: String(s.tool || 'step').slice(0, 40),
      ok: s.ok !== false,
      note: String(s.note || '').slice(0, 160),
    } : null).filter(Boolean)
    if (steps.length > 0) out.checkpoint = { steps, total: Number(prior.checkpoint.total) || steps.length }
  }
  if (prior.deployFailed && typeof prior.deployFailed === 'object' && !Array.isArray(prior.deployFailed)) {
    out.deployFailed = {
      reason: String(prior.deployFailed.reason || 'deploy failed').slice(0, 120),
      timedOut: prior.deployFailed.timedOut === true,
    }
  }
  if (prior.generationStopped === true) {
    out.generationStopped = true
    if (typeof prior.stopReason === 'string' && prior.stopReason) out.stopReason = prior.stopReason.slice(0, 20)
  }
  if (prior.feedback === 'up' || prior.feedback === 'down') out.feedback = prior.feedback
  return out
}

function storedHistory(requestMessages, storedUserMsg, priorMessages) {
  const base = Array.isArray(requestMessages) ? requestMessages : []
  // v5.30.60 — the existing row's messages are the durable carrier for the
  // per-message persistence keys the request no longer sends (see the merge
  // helper above). Anything non-array (legacy drift) disables the merge.
  const prior = Array.isArray(priorMessages) ? priorMessages : null
  const head = base.slice(0, -1)
    .filter(m => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
    .map((m, i) => {
      const out = { role: m.role, content: m.content }
      if (m.fileQuestion) out.fileQuestion = m.fileQuestion
      // v5.30.52 — Context Tagger: the tagged file names persist so reloaded
      // history still renders the blue @ chips (display-only metadata).
      if (Array.isArray(m.contextFiles) && m.contextFiles.length > 0) {
        out.contextFiles = m.contextFiles.slice(0, 10).map(n => String(n).slice(0, 120))
      }
      // v5.30.45 — durable image refs survive every re-save (url only;
      // base64 never enters the DB)
      if (m.image && typeof m.image.url === 'string' && m.image.url) {
        out.image = {
          url: String(m.image.url).slice(0, 500),
          prompt: String(m.image.prompt || '').slice(0, 300),
          size: String(m.image.size || '').slice(0, 20),
        }
      }
      // v5.30.60 — re-attach artifacts & co. from the row being replaced.
      // Identity gate: same position, same role, same content — the request
      // history is a prefix-extension of the saved one (or a truncation of
      // it after an edited message), so index alignment holds; a mismatch
      // means a reshaped history and the safe fallback is the plain message.
      const p = prior && prior[i]
      if (p && p.role === m.role && p.content === m.content) {
        mergePriorMessageState(out, p)
      }
      return out
    })
  const tail = storedUserMsg || (base.length
    ? { role: 'user', content: String(base[base.length - 1]?.content || '') }
    : null)
  return tail ? [...head, tail] : head
}

// ── v5.30.45 — durable chat-image persistence ─────────────────────────
// Generated images used to exist ONLY as base64 data-URLs in the live
// client state. The session save stores text-only {role, content}, so the
// image died the moment the app closed or the user switched sessions.
// Bytes now land in a public Supabase Storage bucket ('chat-images') and
// the durable URL rides with the message — renders identically after a
// reload, and the DB never stores megabytes of base64.
const CHAT_IMAGE_BUCKET = 'chat-images'

async function persistChatImage(admin, ownerId, sessionId, dataUrl) {
  // v5.30.47 — hard 10s ceiling: a hung Storage upload must never stall the
  // turn (the data-URL render still works; only the durable copy is skipped).
  const race = (p) => Promise.race([
    p,
    new Promise((_, rej) => setTimeout(() => rej(new Error('image persist timed out (10s)')), 10_000)),
  ])
  try {
    const m = /^data:(image\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/i.exec(String(dataUrl || ''))
    if (!m || !admin || !ownerId || !sessionId) return null
    const mime = m[1].toLowerCase()
    const ext = mime.includes('png') ? 'png' : mime.includes('webp') ? 'webp' : 'jpg'
    const bytes = Uint8Array.from(atob(m[2]), c => c.charCodeAt(0))
    if (bytes.length < 1000 || bytes.length > 12 * 1024 * 1024) return null
    try { await race(admin.storage.createBucket(CHAT_IMAGE_BUCKET, { public: true })) } catch { /* already exists */ }
    const path = `${ownerId}/${sessionId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`
    const up = await race(admin.storage.from(CHAT_IMAGE_BUCKET).upload(path, bytes, { contentType: mime, upsert: false }))
    if (up.error) {
      console.warn(`[chat] image persist failed: ${String(up.error.message).slice(0, 140)}`)
      return null
    }
    const pub = admin.storage.from(CHAT_IMAGE_BUCKET).getPublicUrl(path)
    return pub?.data?.publicUrl || null
  } catch (e) {
    console.warn(`[chat] image persist error: ${String(e?.message || e).slice(0, 140)}`)
    return null
  }
}

// ── v5.30.45 — per-turn tool budget ───────────────────────────────────
// An over-eager turn that chains tool call after tool call used to run
// until the edge isolate died → generic "Something went wrong". The turn
// now carries a hard execution cap and a wall-clock budget; exceeded or
// hung tools get structured fallback text the model can reason about, and
// synthesis ALWAYS happens (progress report + offer to continue).
const MAX_TOOL_EXECUTIONS_PER_TURN = 10
const TOOL_WALL_BUDGET_MS = 90_000
const TOOL_TIMEOUT_MS = 45_000        // non-exec tools
const EXEC_TOOL_TIMEOUT_MS = 120_000  // code execution legitimately runs long
// v5.30.47 — the image chain is up to 4 sequential provider attempts with
// their own internal timeouts (~70s worst case) — a 45s race used to be
// able to kill a chain that would have succeeded at provider #3/#4.
const IMAGE_TOOL_TIMEOUT_MS = 120_000
const TOOL_BUDGET_EXCEEDED_NOTE = 'Tool budget for this turn is exhausted. Do NOT attempt more tool work in this reply. Synthesize NOW: summarize exactly what was completed so far, state what could not run and why, and offer to continue in the next message.'

// ── Artifact Extraction ──
function extractArtifacts(text) {
  const artifacts = []
  const regex = /<artifact\s+type="(\w+)"\s+title="([^"]*)">([\s\S]*?)<\/artifact>/g
  let match
  while ((match = regex.exec(text)) !== null) {
    const type = match[1]
    const title = match[2]
    const content = match[3].trim()

    if (type === 'project') {
      // Parse multi-file project
      const files = []
      const fileRegex = /<file\s+path="([^"]+)">([\s\S]*?)<\/file>/g
      let fileMatch
      while ((fileMatch = fileRegex.exec(content)) !== null) {
        files.push({ path: fileMatch[1], content: fileMatch[2].trim() })
      }
      if (files.length > 0) {
        artifacts.push({ type: 'project', title, files })
      }
    } else {
      artifacts.push({ type, title, code: content })
    }
  }
  return artifacts
}

// v5.30.47 — remove artifact blocks from the reply TEXT. extractArtifacts
// turns them into cards (msg.artifacts → ArtifactViewer with a sandboxed
// iframe preview), but without this strip the raw code blob ALSO rode in
// the message text — react-markdown does not render raw HTML, so the blob
// came out as a mangled wall that pushed the action bar out of place.
// Also catches a reply cut mid-artifact (unclosed tail).
function stripArtifacts(text) {
  if (!text || typeof text !== 'string') return text || ''
  return text
    .replace(/<artifact\s+type="\w+"\s+title="[^"]*">[\s\S]*?<\/artifact>/g, '')
    .replace(/<artifact\s+type="\w+"\s+title="[^"]*">[\s\S]*$/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

// ── v5.30.48 Artifact persistence ──────────────────────────────
// A reply cut mid-artifact (model hit its token ceiling) leaves an
// unclosed <artifact> tail: extractArtifacts can't match it and the
// strip deletes it — silently losing the user's request. Detect it and
// surface an honest 'Generation incomplete' state (never save a broken
// artifact). Oversized code gets the same treatment: JSONB rows are
// cheap but history fetches are not, and a half-saved HTML file is
// worse than none.
const ARTIFACT_CODE_CAP = 512 * 1024
function detectIncompleteArtifact(text) {
  // Check the LAST opening tag: earlier artifacts may be properly closed
  // while a trailing one was cut off. A close tag after the last open
  // means everything matched and nothing is incomplete.
  const s = String(text || '')
  const opens = [...s.matchAll(/<artifact\s+type="(\w+)"\s+title="([^"]*)">/g)]
  if (opens.length === 0) return null
  const last = opens[opens.length - 1]
  if (s.slice(last.index).includes('</artifact>')) return null
  return { type: last[1], title: last[2], reason: 'cut-off' }
}
function findOversizedArtifact(list) {
  if (!Array.isArray(list)) return null
  const hit = Array.isArray(list) && list.find(a => a && typeof a === 'object' && typeof a.code === 'string' && a.code.length > ARTIFACT_CODE_CAP)
  return hit ? { type: String(hit.type || 'unknown'), title: String(hit.title || ''), reason: 'artifact-too-large' } : null
}
function persistableArtifacts(list) {
  if (!Array.isArray(list)) return []
  return list.filter(a => a && typeof a === 'object' && !(typeof a.code === 'string' && a.code.length > ARTIFACT_CODE_CAP))
}

// ── v5.30.49 Graceful degradation ──────────────────────────────
// Two failure classes used to land on the same fatal path: a provider
// timeout (hung stream / dead upstream) and a token-limit abort. Both
// carry partial streamed content in the recorder buffer, and both used
// to be THROWN AWAY — the outer catch emitted a bare 503 error event,
// the client painted the red 'Something went wrong' card, and the draft
// the user watched build was never saved. classifyGenerationFailure()
// sorts the error into a user-facing flavor so the graceful finalize can
// pick the honest copy ("taking longer than usual" vs "hit a snag").
function classifyGenerationFailure(err) {
  const msg = String((err && (err.message || err.code)) || err || '')
  if (/timed?[\s-]?out|timeout|ETIMEDOUT|ECONNABORTED|AbortError|aborted/i.test(msg)) return 'timeout'
  if (/context length|maximum context|max.?tokens?|token limit|too many tokens|reduce the length/i.test(msg)) return 'token-limit'
  return 'provider'
}

// ── v5.30.50 Hybrid Agent task board ──────────────────────────
// The checkpoint ledger (every planned/executed tool step, v5.30.46) used
// to reach the client ONLY through genRecorder.fail on recorded failures.
// The task board renders it on every turn that ran tools, so the ledger is
// read back out of the recorder snapshot and merged into the done payload,
// the disconnect-guard finish and the graceful-stop payload — the live
// event, the reconnect buffer and the saved message all carry the same
// steps the client renders.
function recorderCheckpoint(genRecorder) {
  try {
    const meta = genRecorder?.snapshot?.().meta
    const cp = meta && typeof meta === 'object' && !Array.isArray(meta) ? meta.checkpoint : null
    if (cp && typeof cp === 'object' && Array.isArray(cp.steps) && cp.steps.length > 0) {
      return {
        steps: cp.steps.slice(-20).map(s => (s && typeof s === 'object') ? {
          seq: Number(s.seq) || 0,
          tool: String(s.tool || 'step').slice(0, 40),
          ok: s.ok !== false,
          note: String(s.note || '').replace(/\s+/g, ' ').trim().slice(0, 160),
        } : null).filter(Boolean),
        total: Number(cp.total) || cp.steps.length,
      }
    }
  } catch {}
  return null
}

// ── v5.30.49 Reasoning tap ─────────────────────────────────────
// Reasoning models (gpt-oss planning pass, qwen thinking mode) leak
// <think>…</think> / <thought>…</thought> blocks into the STREAM. Until
// now those blocks rode the delta events raw — the user watched raw
// chain-of-thought flash by and watched it vanish again when the stripped
// done payload replaced the buffer. The tap parses the stream across
// chunk boundaries and re-emits reasoning text as { type: 'reasoning' }
// events, so the client can render the collapsible Reasoning block while
// ONLY the visible reply continues downstream to the delta channel and
// the resume buffer (genRecorder.observe ignores reasoning events).
function createReasoningTap(emit) {
  // Longest tag we can be mid-way through: '</thought>' = 10 chars.
  const OPEN_TAGS = ['<think>', '<thought>']
  const CLOSE_TAGS = ['</think>', '</thought>']
  const holdbackIndex = (buf) => {
    const lower = buf.toLowerCase()
    for (let i = Math.max(0, lower.length - 9); i < lower.length; i++) {
      const s = lower.slice(i)
      if (OPEN_TAGS.some(t => t.startsWith(s) && s.length < t.length)) return i
      if (CLOSE_TAGS.some(t => t.startsWith(s) && s.length < t.length)) return i
    }
    return -1
  }
  let mode = 0 // 0 = visible text, 1 = inside a reasoning block
  let tail = '' // carry-over across chunk boundaries (partial tags)
  function consume(chunk) {
    let buf = tail + String(chunk || '')
    tail = ''
    while (buf) {
      if (mode === 0) {
        const open = buf.match(/<(think|thought)>/i)
        if (open && open.index > 0) {
          emit({ type: 'delta', v: buf.slice(0, open.index) })
          buf = buf.slice(open.index)
        }
        if (open) { // open tag at index 0 — strip it and switch mode
          buf = buf.slice(open[0].length)
          mode = 1
          continue
        }
        const hold = holdbackIndex(buf)
        if (hold === 0) { tail = buf; return }
        if (hold > 0) { emit({ type: 'delta', v: buf.slice(0, hold) }); tail = buf.slice(hold); return }
        emit({ type: 'delta', v: buf })
        return
      }
      const close = buf.match(/<\/(?:think|thought)>/i)
      if (close && close.index > 0) {
        emit({ type: 'reasoning', v: buf.slice(0, close.index) })
        buf = buf.slice(close.index + close[0].length)
        mode = 0
        continue
      }
      if (close) { buf = buf.slice(close[0].length); mode = 0; continue } // empty reasoning block
      const hold = holdbackIndex(buf)
      if (hold === 0) { tail = buf; return }
      if (hold > 0) { emit({ type: 'reasoning', v: buf.slice(0, hold) }); tail = buf.slice(hold); return }
      emit({ type: 'reasoning', v: buf })
      return
    }
  }
  function flush() {
    if (!tail) { mode = 0; return }
    emit({ type: mode === 1 ? 'reasoning' : 'delta', v: tail })
    tail = ''
    mode = 0
  }
  return { consume, flush }
}

// Wraps a tap with reasoning-text accumulation for persistence: the done
// payload and the saved message carry the transcript (capped) so the
// collapsible block survives reloads.
function createReasoningCapture(deliver) {
  let text = ''
  const tap = createReasoningTap((evt) => {
    if (evt && evt.type === 'reasoning' && typeof evt.v === 'string') text += evt.v
    if (deliver) { try { deliver(evt) } catch {} }
  })
  return {
    consume: (v) => tap.consume(v),
    flush: () => tap.flush(),
    reasoning: () => String(text || '').trim().slice(0, 8000),
  }
}

// ── Response payload schema guards ─────────────────────────────
// The client renders artifacts via artifact.type.toUpperCase() and cards via
// opp.url — a non-array or a non-object item crashes the whole chat page
// ("g.map is not a function" family). Normalize at the API boundary so the
// SSE done event / JSON response can never carry a drifted shape, no matter
// what a tool implementation returns in the future.
function sanitizeArtifactList(list) {
  if (!Array.isArray(list)) return []
  return list.filter(a => a && typeof a === 'object' && !Array.isArray(a))
}

function sanitizeOpportunityList(list) {
  if (!Array.isArray(list)) return []
  return list
    .filter(o => o && typeof o === 'object' && !Array.isArray(o))
    .map(o => ({ ...o, url: typeof o.url === 'string' ? o.url : '#' }))
}

// ── Wiki Ingest (non-blocking) ──────────────────────────────────
// After a substantive assistant reply, fire a background wiki ingest
// so future queries can use the knowledge. We extract entities and
// upsert into wiki_pages. This never blocks the response — failures
// are silently swallowed (logged only).
function slugifyText(text) {
  return (text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .trim()
    .slice(0, 80)
}

async function ingestToWiki(admin, { userMessage, assistantReply, userId }) {
  if (!admin || !userMessage || !assistantReply) return
  // Only ingest substantive replies (>150 chars) — skip greetings, errors, short answers
  if (assistantReply.length < 150) return
  // Skip if it's mostly an error message
  if (/^(sorry|error|failed|unable|i can't)/i.test(assistantReply.trim())) return

  try {
    const title = userMessage.slice(0, 80).trim() || 'Untitled conversation'
    const slug = `chat-${slugifyText(title)}-${Date.now().toString(36)}`
    const content = `User asked: ${userMessage.slice(0, 500)}\n\nKivora answered:\n${assistantReply.slice(0, 2500)}`

    await admin
      .from('wiki_pages')
      .upsert({
        slug,
        title: `Chat: ${title}`,
        content,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'slug' })

    console.log('[chat] Wiki ingest OK:', slug)
  } catch (err) {
    console.warn('[chat] Wiki ingest failed:', err?.message || err)
  }
}

// ── Mistral-first chat with legacy-chain fallback ────────────────
// Mistral's light tiers answer in well under a second of provider time; the
// legacy 7-provider chain (SiliconFlow→SambaNova→Groq→grok→Gemini→
// OpenRouter→Cerebras) adds seconds of dead retries before generation even
// starts, so it is now the FALLBACK. Response shape is OpenAI-compatible for
// both paths (choices[0].message), so callers are unchanged.
//
// v5.11: image messages SKIP Mistral — its pixtral/small vision tiers are
// weak at person/celebrity identification. The legacy chain (lib/groq.js)
// runs an image-aware provider order (qwen3.8-27b → Gemini → Mistral) instead.
// v5.29: FORCED tool_choice requests SKIP Mistral too. The free-tier ladder's
// head model (open-mistral-nemo, 12B) is unreliable at named-function
// tool_choice — in production it repeatedly answered "Clone the repo …" with
// prose and a fabricated "permission issue" instead of calling sandbox_git
// (3/3 probes), even with the call forced. The legacy chain's head
// (SiliconFlow → gpt-oss-120b) reliably honors forced calls — image, weather,
// QR and deploy forcing have worked through it for months — so intent-locked
// requests go straight there.
async function aiChat(params) {
  const forcedToolCall = params?.tool_choice && typeof params.tool_choice === 'object' && params.tool_choice?.type === 'function'
  if (isMistralConfigured() && !forcedToolCall && !messagesHaveImage(params.messages)) {
    try {
      const m = await mistralChat({
        messages: params.messages,
        temperature: params.temperature,
        maxTokens: params.max_tokens,
        tools: params.tools,
        toolChoice: params.tool_choice,
      })
      if (m?.choices?.[0]?.message) return m
    } catch (err) {
      console.warn(`[chat] mistral unavailable (${String(err?.message).slice(0, 80)}) — falling back to legacy chain`)
    }
  }
  return groqChat(params)
}

// ── Mistral-first STREAMING chat with legacy-chain fallback ──────
// Streams Mistral tokens through onDelta as they arrive. If Mistral is
// unavailable (or dies before the stream starts), falls back to the legacy
// chain — v5.13: the chain now streams too (every provider in lib/groq.js
// forwards deltas through onDelta), so tokens flow token-by-token no matter
// which provider serves the reply. Previously the chain path buffered the
// ENTIRE generation and emitted one giant delta — dead air, then a wall of
// text. That's the "not seamless" bug.
async function aiChatStream(params, { onDelta }) {
  const forcedToolCall = params?.tool_choice && typeof params.tool_choice === 'object' && params.tool_choice?.type === 'function'
  if (isMistralConfigured() && !forcedToolCall && !messagesHaveImage(params.messages)) {
    try {
      const m = await mistralChatStream({
        messages: params.messages,
        temperature: params.temperature,
        maxTokens: params.max_tokens,
        tools: params.tools,
        toolChoice: params.tool_choice,
        onDelta,
      })
      if (m?.choices?.[0]?.message) return m
    } catch (err) {
      console.warn(`[chat] mistral stream unavailable (${String(err?.message).slice(0, 80)}) — falling back to legacy chain`)
    }
  }
  return groqChat(params, { onDelta })
}

// ── Truncation guard: complete-length continuation + sentence finisher ──
// Providers stop at max_tokens (finish_reason 'length') — or silently DROP
// the stream early (finish_reason 'stop' on a mid-sentence corpse). Both
// leave the user with a reply cut mid-thought. This wrapper continues an
// unfinished completion up to MAX_CONTINUATIONS times (streaming the
// continuation through the same onDelta so the client renders seamlessly),
// then trims to the last complete sentence so a reply never ends mid-thought.
const MAX_CONTINUATIONS = 3

// Heuristic: does this text end mid-thought? Catches the silent-drop case
// that never reports finish_reason 'length'. Conservative — only fires on
// replies long enough that an abrupt stop is never intentional. Legitimate
// endings (closed code fence, table row ending in |, bold ending in *,
// list/heading lines) must NOT trigger continuation.
function looksCutOff(text) {
  const s = String(text || '')
  // Unbalanced code fence — a block was opened and never closed. Checked
  // BEFORE the length guard: an unclosed fence at ANY length poisons the
  // whole conversation (everything after renders inside the code block).
  const fenceCount = (s.match(/```/g) || []).length
  if (fenceCount % 2 === 1) return true
  // Unclosed `inline code` span (single backticks, not fence markers)
  const backtickRuns = (s.match(/`+/g) || [])
  const singleBackticks = backtickRuns.filter(r => r.length === 1).length
  if (singleBackticks % 2 === 1) return true
  // v5.24.2 — dangling connector word at the very end ("…the best part is",
  // "…which means the"). No legitimate reply ends on a function word, so
  // this fires BEFORE the length guard: silent provider drops on SHORT
  // replies (<400 chars) previously shipped mid-thought corpses.
  if (/\b(?:and|or|but|nor|yet|so|the|a|an|this|that|these|those|to|of|in|on|at|by|for|with|from|into|onto|over|under|about|across|after|before|between|through|during|without|within|along|across|behind|beyond|is|are|was|were|be|been|being|am|has|have|had|will|would|shall|should|can|could|may|might|must|do|does|did|not|no|also|just|only|than|then|when|while|if|because|since|though|although|however|therefore|thus|hence|which|who|whom|whose|what|where|why|how|it|its|they|their|them|he|she|his|her|we|our|us|you|your|i|my|me|as|vs|via|per|plus)\s*$/i.test(s)) return true
  // Strong dangling token (comma / semicolon / colon / unclosed bracket) is
  // NEVER a legitimate ending either — also fires before the length guard.
  if (/[,;:([{]$/.test(s.trimEnd())) return true
  if (s.trim().length < 400) return false
  const trimmed = s.trimEnd()
  // Last line opens a structure it never finished: a list bullet or numbered
  // item with no content after it
  const lastLine = trimmed.slice(trimmed.lastIndexOf('\n') + 1)
  if (/^\s*(-|\*|\d+\.)\s*$/.test(lastLine)) return true
  // Prose with no sentence terminator in the final stretch: the provider
  // stopped mid-paragraph. Requires >200 chars since the last terminator.
  if (!/[.!?)\]"'”’]\s*$/.test(trimmed) && !/```$/.test(trimmed) && !/\|$/.test(lastLine)) {
    const lastTerminator = Math.max(trimmed.lastIndexOf('.'), trimmed.lastIndexOf('!'), trimmed.lastIndexOf('?'))
    if (lastTerminator > 0 && lastTerminator < trimmed.length - 200) return true
  }
  return false
}

// ── v5.30.27 — self-healing tool payloads ─────────────────────────────
// Large tool payloads (a whole website inside execute_code arguments)
// occasionally arrive truncated or malformed from the model. Historically
// the raw parse error ("Unterminated string in JSON at position N") rode
// the tool result straight into the chat as the visible reply. These
// helpers validate deterministically, run a bounded hidden self-correction
// loop with the model, and keep every raw error server-side.

const TOOL_PARSE_MAX_ATTEMPTS = 3

// Shown to the MODEL (never the user) when all self-correction attempts
// fail — it turns this into a clean, human explanation and starts building
// in parts instead of echoing jargon.
const TOOL_PAYLOAD_FALLBACK =
  'This tool call could not be executed: its arguments failed JSON validation after repeated self-correction attempts, most likely because the generated content was too large for a single tool call. ' +
  'Do NOT show this notice, JSON errors, positions, or any technical jargon to the user. ' +
  'Instead, briefly tell the user this build is too large for one step, then immediately start building it in smaller parts with separate sequential tool calls — minimal working version first (e.g. a compact single-file page), then enhancements in follow-up steps.'

function tryParseToolArguments(raw) {
  const text = String(raw ?? '').trim()
  if (!text) return { ok: false, error: 'arguments payload was empty' }
  let primaryError = null
  try {
    return { ok: true, value: JSON.parse(text) }
  } catch (e) {
    primaryError = e?.message || 'invalid JSON'
  }
  // Models sometimes wrap arguments in a markdown fence — strip and retry.
  const fence = text.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i)
  if (fence) {
    try { return { ok: true, value: JSON.parse(fence[1]) } } catch {}
  }
  // Trailing commas before a closing brace/bracket are a common model slip.
  const noTrailers = text.replace(/,(\s*[}\]])/g, '$1')
  if (noTrailers !== text) {
    try { return { ok: true, value: JSON.parse(noTrailers) } } catch {}
  }
  return { ok: false, error: primaryError }
}

// Best-effort deterministic salvage for the truncation signature — a
// payload cut off mid-generation (max_tokens hit, stream dropped) leaves
// an unterminated string and unbalanced brackets. Closing the open string
// and balancing the stack costs zero model calls; partial content beats a
// dead turn. Tries a small ladder of repairs and returns the first that
// parses; if none do, the self-correction loop takes over.
function salvageTruncatedJson(raw) {
  const text = String(raw ?? '')
  if (!text.trim()) return { ok: false }
  let inStr = false, esc = false
  const stack = []
  for (const ch of text) {
    if (inStr) {
      if (esc) esc = false
      else if (ch === '\\') esc = true
      else if (ch === '"') inStr = false
      continue
    }
    if (ch === '"') { inStr = true; continue }
    if (ch === '{' || ch === '[') stack.push(ch)
    else if (ch === '}' || ch === ']') stack.pop()
  }
  const candidates = []
  const balance = (t) => {
    let out = t
    if (esc) out = out.slice(0, -1) // dangling backslash before the cut
    if (inStr) out += '"'           // close the unterminated string
    for (let i = stack.length - 1; i >= 0; i--) out += stack[i] === '{' ? '}' : ']'
    return out
  }
  candidates.push(balance(text))
  // a cut can land mid-literal ("tru") or right after a comma — strip the
  // trailing fragment before balancing
  candidates.push(balance(text.replace(/[\s,]*[A-Za-z0-9_]{1,6}$/, '')))
  candidates.push(balance(text.replace(/[\s,]+$/, '')))
  for (const c of candidates) {
    try { return { ok: true, value: JSON.parse(c) } } catch {}
  }
  return { ok: false }
}

// ── v5.30.29 — deploy-claim honesty enforcement ───────────────────────
// The model once narrated "Deploying the website…", invented
// sports-predictions-kivora.netlify.app and presented a fake "Live
// Preview" — deploy_site only ever returns *.pages.dev links and nothing
// had actually deployed (both domains dead). Deterministic guardrail: any
// live-hosting URL in the final reply that did not come from a successful
// deploy_site result is treated as a fabrication. The reply gets one
// silent, non-streamed correction call to rewrite the deployment part
// honestly; if that fails, the fabricated URLs are stripped directly.
// (The client's done frame is authoritative and replaces the streamed
// text, so the user never keeps the fabricated link.)
const DEPLOY_HOST_TLDS = [
  'pages.dev', 'netlify.app', 'vercel.app', 'github.io', 'onrender.com',
  'firebaseapp.com', 'web.app', 'surge.sh', 'repl.co', 'glitch.me', 'fly.dev',
]
function isDeployableHost(host) {
  const h = String(host || '').toLowerCase()
  return DEPLOY_HOST_TLDS.some(t => h === t || h.endsWith('.' + t))
}
function collectDeployedHosts(toolResults) {
  const hosts = new Set()
  for (const raw of Object.values(toolResults || {})) {
    const parsed = tryParseToolArguments(raw)
    if (!parsed.ok) continue
    const v = parsed.value
    if (v && typeof v === 'object' && v.success === true) {
      const url = String(v.url || v.siteUrl || v.deployUrl || v.liveUrl || '')
      const m = url.match(/^https?:\/\/([^/?#]+)/i)
      if (m) hosts.add(m[1].toLowerCase())
    }
  }
  return hosts
}
function findFabricatedDeployUrls(reply, deployedHosts) {
  const out = []
  for (const m of String(reply || '').matchAll(/https?:\/\/[^\s<>"')\]]+/gi)) {
    const url = m[0].replace(/[.,;!?]+$/, '')
    const host = url.match(/^https?:\/\/([^/?#]+)/i)?.[1]?.toLowerCase()
    if (host && isDeployableHost(host) && !(deployedHosts instanceof Set && deployedHosts.has(host))) {
      out.push(url)
    }
  }
  return [...new Set(out)]
}

// Hidden self-correction: re-ask the model for a fresh, valid payload.
// The failed tool call plus its parse error are appended to the context
// (agentic feedback shape), then a corrective nudge — all invisible to
// the client: non-streamed, never rendered, never persisted.
async function repairToolArguments({ toolName, toolCall, error, attempt, llmParams }) {
  if (!llmParams || !Array.isArray(llmParams.messages)) return null
  const lastChance = attempt >= TOOL_PARSE_MAX_ATTEMPTS - 1
  const nudge =
    `Your tool call "${toolName}" above could not be executed because its JSON arguments failed to parse. ` +
    `Re-emit that tool call now with syntactically valid, COMPLETE JSON arguments. ` +
    (lastChance
      ? `This is the final retry — use a much smaller payload. `
      : `If the content is too large for one tool call, make it smaller and self-contained, or split the work across several smaller sequential tool calls. `) +
    `Respond with the tool call only — no visible text, no code fences.`
  const repairParams = {
    ...llmParams,
    messages: [
      ...llmParams.messages,
      { role: 'assistant', content: '', tool_calls: [toolCall] },
      { role: 'tool', tool_call_id: toolCall.id, content: `ERROR: arguments failed JSON validation — ${error}` },
      { role: 'user', content: `[internal — hidden from the user] ${nudge}` },
    ],
  }
  const res = await aiChatComplete(repairParams, { stream: false })
  const msg = res?.choices?.[0]?.message
  const calls = msg?.tool_calls || []
  const match = calls.find(c => c?.function?.name === toolName) || calls[0]
  return match?.function?.arguments ?? null
}

// ── v5.30.33 — provider usage capture ────────────────────────────
// OpenAI-compatible providers return a usage object (non-streamed bodies
// always; streamed ones on the final chunk / via _usage from the mistral
// lib). Used to power the client's per-turn quota card with REAL token
// counts. Zero-token stubs (offline fallbacks) are treated as absent.
function pickUsage(chat) {
  const u = chat?.usage || chat?._usage || null
  if (!u || Number(u.total_tokens) <= 0) return null
  return {
    prompt_tokens: Number(u.prompt_tokens) || 0,
    completion_tokens: Number(u.completion_tokens) || 0,
    total_tokens: Number(u.total_tokens) || (Number(u.prompt_tokens) || 0) + (Number(u.completion_tokens) || 0),
  }
}
// Sum usage across the LLM calls that produced one reply (continuation
// rounds, post-tool synthesis). Prompt tokens only double-count when the
// provider re-reads the growing context — which it genuinely does — so
// plain addition is the honest number.
function mergeUsage(a, b) {
  if (!a) return b || null
  if (!b) return a || null
  return {
    prompt_tokens: a.prompt_tokens + b.prompt_tokens,
    completion_tokens: a.completion_tokens + b.completion_tokens,
    total_tokens: a.total_tokens + b.total_tokens,
  }
}

async function aiChatComplete(params, { onDelta, stream }) {
  const call = (p) => (stream
    ? aiChatStream(p, { onDelta })
    : aiChat(p))

  let chat = await call(params)
  let usage = pickUsage(chat)
  // v5.14 CRITICAL fix: preserve the provider's message object (tool_calls!).
  // Since v5.11 this wrapper rebuilt the response with ONLY `content`, which
  // silently stripped `message.tool_calls` — so generate_image, web_search,
  // execute_code, deploy_site and every other tool NEVER executed (the route
  // saw an empty reply, the empty-reply fallback re-asked the model WITHOUT
  // tools, and the user got a text description of what the AI "would do").
  const firstMessage = chat?.choices?.[0]?.message || {}
  let text = firstMessage.content || ''
  let finish = chat?.choices?.[0]?.finish_reason
  let rounds = 0

  // Continuation fires when the provider honestly reported a max_tokens stop
  // ('length') OR when the text LOOKS cut off (silent mid-stream drops report
  // a clean 'stop' on a half-finished corpse). Only applies to text replies —
  // a tool_call reply passes through untouched (executing the tool IS the
  // continuation). Tools are stripped from continuation calls: a continuation
  // that itself emits a tool_call would silently swallow the text.
  while ((finish === 'length' || looksCutOff(text)) && !firstMessage.tool_calls && text.trim() && rounds < MAX_CONTINUATIONS) {
    rounds += 1
    console.warn(`[chat] completion ${finish === 'length' ? 'hit max_tokens' : 'looks cut off (silent stream drop)'} (round ${rounds}) — continuing`)
    let cont
    try {
      const contParams = { ...params }
      delete contParams.tools
      delete contParams.tool_choice
      cont = await call({
        ...contParams,
        messages: [
          ...params.messages,
          { role: 'assistant', content: text },
          { role: 'user', content: 'Continue your previous reply from EXACTLY where you stopped. Do not repeat any earlier text, do not add an introduction — resume mid-sentence if that is where you stopped, and finish the thought.' },
        ],
      })
    } catch (contErr) {
      console.warn('[chat] continuation failed:', String(contErr?.message || contErr).slice(0, 100))
      break
    }
    const contText = cont?.choices?.[0]?.message?.content || ''
    if (!contText.trim()) break
    text += contText
    finish = cont?.choices?.[0]?.finish_reason
    usage = mergeUsage(usage, pickUsage(cont))
  }

  return {
    choices: [{
      // Tool-call replies keep the FULL message (tool_calls, id, …) — content
      // is only stripped of thinking blocks. Text replies keep the lean shape.
      message: firstMessage.tool_calls?.length
        ? { ...firstMessage, content: stripThinking(text) }
        : { role: 'assistant', content: stripThinking(text) },
      finish_reason: finish || 'stop',
    }],
    ...(usage ? { usage } : {}),
  }
}

// Trim an over-running reply back to its last complete sentence. Never trims
// short replies (they may legitimately end without terminal punctuation),
// code fences, or list tables mid-structure.
function completeSentences(text) {
  const s = stripThinking(text)
  if (s.length < 240) return s
  // Balanced code fences — leave code blocks untouched
  const fenceCount = (s.match(/```/g) || []).length
  if (fenceCount % 2 === 1) return s
  if (/[.!?)\]"'”’`*…]\s*$/.test(s.trim())) return s
  // Walk to the last sentence terminator that is followed by whitespace/EOS
  let last = -1
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]
    if ((ch === '.' || ch === '!' || ch === '?') && (i + 1 >= s.length || /\s/.test(s[i + 1]))) last = i
  }
  if (last > 80) return s.slice(0, last + 1).trimEnd()
  return s
}

// ── v5.15 — visible-reply de-jargonizer ─────────────────────────────
// Providers occasionally leak plumbing into visible content: tool-call JSON
// emitted as text (a ```json fence or a bare line), <function=…> fragments,
// <think> tails. This strips them so chat bubbles never show raw machinery.
const KNOWN_TOOL_NAMES = new Set(Object.keys(toolHandlers))
function looksLikeToolJson(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false
  const name = String(obj.tool || obj.tool_name || obj.function || obj.name || '')
  if (name && KNOWN_TOOL_NAMES.has(name)) return true
  // argument-shaped payloads referencing a tool-ish key also count
  const hasArgs = obj.arguments !== undefined || obj.parameters !== undefined || obj.args !== undefined
  const hasPayload = ['prompt', 'query', 'code', 'url', 'location', 'files'].some(k => obj[k] !== undefined)
  return hasArgs && hasPayload
}
function sanitizeVisibleReply(text) {
  let s = String(text || '')
  if (!s) return s
  if (s.includes('<function=')) {
    s = s.replace(/<function=[\s\S]*?(?:<\/function>|$)/gi, ' ')
  }
  // v5.30.15 — action-tag-wrapped tool JSON (<file type="json" …>…</file> and
  // siblings). Recovery normally converts these into a real tool call before
  // the reply is finalized; this strip is the belt-and-suspenders for paths
  // where recovery did not run (tools disabled, unknown tool name). Non-JSON
  // bodies — legacy <file path> artifact files, prose examples — are kept.
  if (/<(?:file|tool_call|tool|action|function)\b[^>]*>/i.test(s)) {
    s = stripActionTagToolBlocks(s, looksLikeToolJson)
  }
  if (s.includes('```')) {
    // Unbalanced fence at the end. v5.24.2 — CLOSE it instead of amputating:
    // cutting from the last opening fence destroyed the whole final block of
    // a reply whose closing fence was lost to a mid-stream drop (the user
    // watched the bubble shrink at done — "cut off responses"). The tail is
    // only removed when it is genuinely machine jargon: empty, or an
    // unterminated block whose body parses as a known tool-call payload.
    const fenceCount = (s.match(/```/g) || []).length
    if (fenceCount % 2 === 1) {
      const lastFence = s.lastIndexOf('```')
      const tail = lastFence !== -1 ? s.slice(lastFence + 3) : ''
      const tailTrimmed = tail.trim()
      // Skip a fence language marker line (```json / ```js / ```python …) so
      // the probe sees the block BODY — "json\n{…partial" used to dodge the
      // { / [ check and get rendered instead of recognized as jargon.
      const probeBody = tailTrimmed.replace(/^[a-zA-Z0-9_-]*\n/, '')
      let tailIsToolJson = false
      if (probeBody.startsWith('{') || probeBody.startsWith('[')) {
        try {
          const candidate = probeBody + (probeBody.startsWith('[') ? ']' : '}')
          tailIsToolJson = looksLikeToolJson(JSON.parse(candidate))
        } catch {
          // Unterminated JSON can't parse — probe for a known tool name so a
          // truncated tool-call block is still recognized as jargon, while a
          // truncated real code block (const x = …) is kept.
          try {
            const toolRe = new RegExp(`"\\s*(?:${[...KNOWN_TOOL_NAMES].join('|')})\\s*"`)
            tailIsToolJson = toolRe.test(probeBody)
          } catch { /* empty tool set — keep */ }
        }
      }
      if (lastFence !== -1 && (!tailTrimmed || tailIsToolJson)) {
        s = s.slice(0, lastFence)
      } else if (lastFence !== -1) {
        // Real content inside the unterminated block — keep it all, just
        // append the missing closing fence (after the block body).
        s = tail.endsWith('\n') ? `${s}\`\`\`` : `${s}\n\`\`\``
      }
    }
    // Drop closed fenced blocks whose body parses as tool-call JSON — keep
    // real code blocks intact.
    if (s.includes('```')) {
      s = s.replace(/```(?:json)?\s*([\s\S]*?)```/gi, (m, body) => {
        const t = String(body || '').trim()
        if (!t.startsWith('{') && !t.startsWith('[')) return m
        try {
          if (looksLikeToolJson(JSON.parse(t))) return ''
        } catch { /* not JSON — keep the code block */ }
        return m
      })
    }
  }
  // Bare JSON tool-call lines ({"tool": …} / {"name": "<known tool>", …})
  s = s.replace(/(^|\n)(\s*\{[^\n]{0,2000}\})(?=\s*(\n|$))/g, (m, pre, body) => {
    try {
      if (looksLikeToolJson(JSON.parse(body))) return pre
    } catch { /* plain text — keep */ }
    return m
  })
  // Tool-call narrations some models prepend ("I'll use the X tool now.")
  s = s.replace(/^\s*I(?:'ll| will|'m going to| am going to)?(?:\s+now)?\s+(?:use|call|invoke|run)\s+(?:the|my)\s+[\w_]+\s+tool\b[^\n]*$/gim, '')
  s = s.replace(/\n{3,}/g, '\n\n').trim()
  // Collapse doubled spaces left by tag removal — only outside code fences
  if (!s.includes('```')) s = s.replace(/ {2,}/g, ' ')
  return s
}
function polishReply(text) {
  return sanitizeVisibleReply(completeSentences(text))
}

// ── v5.15 — text-embedded tool-call recovery ────────────────────────
// When a provider emits the tool call as VISIBLE text (a ```json fence, a
// bare JSON line, or — since v5.30.15 — a pseudo-XML action-tag wrapper like
// <file type="json" title="…">…</file>) instead of a native tool_calls
// payload, that JSON used to surface in the chat bubble as gibberish and the
// tool never ran. Convert it into a real tool call. Implementation lives in
// lib/toolCallRecovery.js (pure, unit-tested); the known-name set comes from
// the server-side registry.

export async function POST(req) {
  // 10MB cap — chat bodies carry base64 image attachments; this blocks
  // multi-hundred-MB junk requests before they reach any handler logic.
  const body = await safeJson(req, 10 * 1024 * 1024)
  if (body === null) {
    return Response.json({ error: 'Payload too large or invalid JSON.' }, { status: 413 })
  }
  // Streaming mode: SSE response opens immediately, then all events
  // (deltas + final payload / errors) flow through it. The handler's work
  // promise is registered with ctx.waitUntil (v5.20) so generation keeps
  // running — and keeps persisting to the resumable-stream buffer — even
  // after the client's network drops mid-response.
  if (body?.stream) {
    return sseResponse(
      (send, conn) => processChat(req, body, send, conn),
      (work) => { runInBackground(work) }
    )
  }
  return processChat(req, body, null, null)
}

async function processChat(req, body, _send, conn) {
  // v5.20 — every send goes through the recorder: after a client disconnect
  // the raw send turns into a silent no-op (sseResponse swallows enqueue
  // failures), but the recorder keeps persisting output so a reconnecting
  // client can catch up via /api/chat/resume.
  let send = _send
  let genRecorder = null
  // v5.24.3 — set by the disconnect guard when it finalizes an interrupted
  // generation. The normal done paths then skip their session save + push
  // (the guard already did both); genRecorder.finish still runs so the full
  // reply overwrites the partial meta in the buffer when the work completes.
  let interruptedFinalized = false

  // v5.22 — Web Push: when the reply finishes while the client is gone, a
  // notification is the difference between "checked back later" and
  // "never knew". Fire-and-forget at every terminal done path below via
  // pushIfDisconnected(); no-op for anonymous users and unconfigured keys.
  // opts.force lets the disconnect guard push after it claimed the flag.
  const pushIfDisconnected = async (note, opts = {}) => {
    if (interruptedFinalized && !opts?.force) return
    if (!conn?.closed || !chatUser?.id || !admin) return
    try {
      const { sendPushToUser } = await import('@/lib/push')
      await sendPushToUser(admin, chatUser.id, note, getEnvVar)
    } catch {}
  }

  // JSON emission helper — in streaming mode, error payloads travel through
  // SSE error events instead of Response.json (status is carried in-band).
  // Terminal errors are also recorded in the buffer so a reconnecting
  // client renders the same notice card instead of waiting on a dead stream.
  const json = (payload, status) => {
    if (genRecorder && send && status && status >= 400) {
      try { genRecorder.fail({ status: status || 400, ...payload }) } catch {}
    }
    if (!send) return Response.json(payload, { status: status || 200 })
    send({ type: 'error', status: status || 200, ...payload })
    return null
  }
  const ip = getClientIP(req)
  if (!rateLimit(ip).ok) {
    // Stream-aware: in SSE mode this travels as an in-band error event, not a
    // bare Response (a Response returned after the stream opened is silently
    // discarded and the client sees a truncated stream with no explanation).
    return json({ error: "You're sending requests too quickly. Slow down and try again shortly." }, 429)
  }

  // Hoisted so the catch block can refund on failure
  let chatUser = null
  let chatAction = 'chat'
  // Hoisted: the catch block below references `admin` for credit refunds.
  // It used to be declared inside the try, so any LLM failure crashed the
  // catch itself ("admin is not defined") and escaped as a generic stream error.
  let admin = null
  // v5.30.49 — the reasoning tap for this turn (created once `send` exists)
  // and the graceful-finalize closure (created where the turn's save context
  // is in scope). The outer catch runs both: a mid-stream timeout / token
  // limit keeps the partial draft instead of painting the red error card.
  let reasoningCapture = null
  let gracefulFinalize = null
  // v5.30.49 — structured deploy-failure marker (set by the tool loop when a
  // deploy_site call fails or times out; rides the done payload + saved
  // message so the client can render the non-intrusive status pill).
  let deployFailed = null

  try {
    // Access Cloudflare Workers secrets via getEnvVar (process.env has empty values for secrets)
    const groqKey = await getEnvVar('GROQ_API_KEY')
    const groqFallbackKey = await getEnvVar('GROQ_API_KEY_FALLBACK')
    const cerebrasKey = await getEnvVar('CEREBRAS_API_KEY')
    const sambanovaKey = await getEnvVar('SAMBANOVA_API_KEY')
    const siliconflowKey = await getEnvVar('SILICONFLOW_API_KEY')
    const geminiKey = await getEnvVar('GEMINI_API_KEY')
    const openrouterKey = await getEnvVar('OPENROUTER_API_KEY')
    // v5.30.21 — self-hosted Lightning AI gateway (serves when configured;
    // absent/empty → the hop is skipped and the cloud chain serves as before)
    setLightningConfig(await getEnvVar('LIGHTNING_BASE_URL'), await getEnvVar('LIGHTNING_API_KEY'))
    const supaUrl = await getEnvVar('NEXT_PUBLIC_SUPABASE_URL')
    const supaKey = await getEnvVar('SUPABASE_SERVICE_ROLE_KEY')

    // Wire all provider keys into the multi-provider chain.
    // Order is: Cerebras → SambaNova → SiliconFlow → Groq(primary) → Groq(fallback) → Gemini → OpenRouter
    const mistralKey = await getEnvVar('MISTRAL_API_KEY')
    const mistralFallbackKey = await getEnvVar('MISTRAL_API_KEY_FALLBACK')
    setMistralApiKeys(mistralKey, mistralFallbackKey)
    // v5.30.21 — self-hosted Lightning AI gateway (first hop when configured)
    setLightningEndpoint(await getEnvVar('LIGHTNING_BASE_URL'), await getEnvVar('LIGHTNING_API_KEY'))
    setCerebrasApiKey(cerebrasKey)
    setSambanovaApiKey(sambanovaKey)
    setSiliconflowApiKey(siliconflowKey)
    setGeminiApiKey(geminiKey)
    setOpenrouterApiKey(openrouterKey)
    const groqClient = await getPrimaryClientAsync(groqKey)
    if (groqFallbackKey) await getFallbackClientAsync(groqFallbackKey)

    admin = supaUrl && supaKey ? createClient(supaUrl, supaKey) : null
    // Groq client is no longer strictly required — direct providers (Cerebras/SambaNova/SiliconFlow)
    // can serve requests without it. But Supabase is still mandatory for session storage.
    if (!admin) {
      return json({ error: 'Service not configured' }, 503)
    }
    // If no LLM provider is configured at all, fail fast with a clear error.
    if (!isMistralConfigured() && !groqClient && !cerebrasKey && !sambanovaKey && !siliconflowKey && !geminiKey && !openrouterKey) {
      return json({ error: 'No LLM providers configured' }, 503)
    }
    const { messages, sessionId, userId, model: requestedModel, systemPrompt, focusMode, proMode, proModeType, effort: requestedEffort, requestId: clientRequestId } = body
    // Strict array validation — a client bug once stringified a SyntheticEvent
    // into this field ({} after JSON round-trip). `!messages?.length` let
    // strings and other non-arrays slip through and crash the provider call.
    if (!Array.isArray(messages) || !messages.length) {
      return json({ error: 'messages required' }, 400)
    }

    // ── Charge credits (1 for standard chat, 3 for reasoning model) ──
    // We trust the userId from the body for now (it's authenticated by the
    // Supabase RLS layer when reading sessions). Anonymous users skip charging.
    const authHeader = req.headers.get('authorization') || ''
    const accessToken = authHeader.replace(/^Bearer\s+/i, '')
    const supaAnon = await getEnvVar('NEXT_PUBLIC_SUPABASE_ANON_KEY')
    if (accessToken && supaUrl && supaAnon) {
      try {
        const userClient = createClient(supaUrl, supaAnon, {
          global: { headers: { Authorization: `Bearer ${accessToken}` } },
        })
        const { data: { user: u } } = await userClient.auth.getUser()
        chatUser = u
      } catch { /* anonymous */ }
    }

    // ── v5.20 resumable-stream buffer ──
    // Created before any gate that can terminate the request, so even a
    // 402/429 rejection survives a reload as a renderable notice.
    if (send && sessionId) {
      genRecorder = createGenRecorder(admin, sessionId, chatUser?.id || null)
      if (genRecorder) {
        const rawSend = send
        send = (evt) => {
          try { genRecorder.observe(evt) } catch {}
          rawSend(evt)
        }
      }
    }
    // v5.30.49 — the reasoning tap rides the wrapped send: <think>/<thought>
    // blocks are peeled off the delta stream into reasoning events (the
    // recorder ignores them, so resume content stays visible-text only) and
    // the transcript is captured for the done payload + the saved message.
    if (send) reasoningCapture = createReasoningCapture(send)

    // ── v5.30.46 idempotency — same requestId on a live generation ──
    // A retrying client (flaky network, double-fire from another tab) used
    // to start a SECOND parallel turn and pay credits twice. The buffer row
    // now carries the turn's requestId; a matching still-active row means
    // "already running" → 409 with an honest hint, charged zero credits.
    if (clientRequestId && genRecorder && sessionId) {
      try {
        const { data: genRow } = await admin
          .from('chat_generations')
          .select('done, meta, updated_at')
          .eq('id', sessionId)
          .maybeSingle()
        const rowReq = genRow?.meta && typeof genRow.meta === 'object' && !Array.isArray(genRow.meta)
          ? genRow.meta.requestId
          : null
        const fresh = genRow?.updated_at && (Date.now() - new Date(genRow.updated_at).getTime()) < 90_000
        if (rowReq && rowReq === clientRequestId && genRow.done === false && fresh) {
          return json({
            duplicate: true,
            sid: sessionId,
            error: 'That message is already generating — reopening it instead of starting over.',
          }, 409)
        }
      } catch { /* dedupe is best-effort — never block a fresh turn */ }
      try { genRecorder.tag('requestId', clientRequestId) } catch {}
    }

    // Logged-in burst protection (per-account, complements the per-IP limits
    // below — prevents rapid-fire abuse even when the client IP rotates)
    if (chatUser && !rateLimit('u:' + chatUser.id, 8).ok) {
      return json({
        error: "You're sending messages too quickly. Give it a few seconds and try again.",
        quotaExceeded: true,
      }, 429)
    }

    // Anonymous user — apply daily limit (5 chat messages/day) + per-minute burst protection
    if (!chatUser) {
      // Per-minute burst protection (prevents rapid-fire abuse)
      if (!anonymousRateLimit(ip).ok) {
        return json({
          error: "You're sending messages too quickly. Slow down or sign in for more.",
          quotaExceeded: true,
          upgrade_url: '/auth',
        }, 429)
      }
      // Daily limit — 5 chat messages per day for anonymous visitors
      const dailyCheck = await anonymousDailyLimit(admin, ip, 'chat', 5)
      if (!dailyCheck.ok) {
        return json({
          error: "You've used all 5 free chat messages for today. Sign in for unlimited access.",
          quotaExceeded: true,
          anonLimitReached: true,
          limit: dailyCheck.limit,
          used: dailyCheck.used,
          upgrade_url: '/auth',
        }, 429)
      }
    }

    // Determine action: reasoning model costs more
    const isReasoning = proMode || proModeType === 'reasoning' || (requestedModel && /reason|think|o1|o3/i.test(requestedModel))
    chatAction = isReasoning ? 'chat_reasoning' : 'chat'

    if (admin && chatUser?.id) {
      const creditCheck = await requireCredits(req, admin, chatUser, chatAction, {
        cost: CREDIT_COSTS[chatAction],
        description: `Chat: ${messages[messages.length - 1]?.content?.slice(0, 80) || ''}`,
        metadata: {
          session_id: sessionId,
          model: requestedModel || MODEL,
          pro_mode: !!proMode,
          message_count: messages.length,
        },
      })
      // Stream-aware failure: creditCheck.response is a bare 402 Response —
      // returning it after the SSE stream opened gets it silently DISCARDED
      // (ReadableStream.start() ignores return values), leaving the client
      // with an event-less stream it renders as "I couldn't generate a
      // response for that." Route the real reason through the error event.
      if (!creditCheck.ok) {
        const gateRes = creditCheck.response
        const gatePayload = await gateRes.json().catch(() => ({ error: 'Request blocked by your plan or credit balance.' }))
        return json(gatePayload, gateRes.status)
      }
    }

    let model = MODEL
    if (requestedModel && ALLOWED_MODEL_IDS.includes(requestedModel)) {
      model = requestedModel
    }

    // ── Pro model gate — DeepSeek R1 / Qwen QwQ require Pro and above ──
    const modelMeta = ALLOWED_MODELS.find(m => m.id === model)
    if (modelMeta?.pro) {
      if (!chatUser?.id) {
        return json({
          error: `${modelMeta.name} is a Pro model. Sign in with a Pro plan to unlock it.`,
          upgrade_url: '/pricing',
          needed_plan: 'pro',
          quotaExceeded: true,
        }, 402)
      }
      const proGate = await requireFeatureAccess(admin, chatUser, 'proModels')
      // Same stream-aware treatment as the credits gate above — a bare
      // Response return mid-stream is discarded and the user sees nothing.
      if (proGate) {
        const gateRes = proGate.response
        const gatePayload = await gateRes.json().catch(() => ({ error: 'This feature needs a plan upgrade.' }))
        return json(gatePayload, gateRes.status)
      }
    }

    // ── Effort level — controls how much the model is allowed to generate ──
    // v5.11 — raised caps + server-side continuation (aiChatComplete) so a
    // reply that hits the token ceiling CONTINUES instead of stopping
    // mid-sentence. Output still stays concise by default (medium = 6144).
    const EFFORT_TOKENS = { low: 3072, medium: 6144, high: 12288 }
    const effort = EFFORT_TOKENS[requestedEffort] ? requestedEffort : 'medium'

    // Check if the last user message contains an image attachment
    const lastUserMsg = messages[messages.length - 1]
    let hasImage = false
    let imageBase64 = null
    let imageText = ''
    let imageFileName = 'image'

    if (lastUserMsg?.role === 'user' && typeof lastUserMsg.content === 'string') {
      const parsed = parseImageMessage(lastUserMsg.content)
      if (parsed) {
        hasImage = true
        imageBase64 = parsed.dataUrl
        imageText = parsed.text
        imageFileName = parsed.fileName
      }
    }

    // ── Greeting shortcut ──
    // Short-circuit common greetings ("hi", "hello", "hey", "yo", "sup",
    // "good morning", etc.) with a warm canned reply. This guarantees no
    // tool flow ever triggers for greetings, regardless of model behavior.
    // Multi-turn check: only fire if this is the first user message OR the
    // previous assistant message is also a greeting reply.
    if (!hasImage && lastUserMsg?.role === 'user' && typeof lastUserMsg.content === 'string') {
      const trimmed = lastUserMsg.content.trim().toLowerCase()
      // Greeting patterns: bare greeting, or greeting + 1-2 short follow-up words
      const greetingPatterns = [
        /^(hi|hello|hey|yo|sup|hiya|heya|howdy|greetings|good\s+(morning|afternoon|evening)|ello|hay)\b/,
        /^h+e+l+l+o+$/,
        /^h+i+\b/,
      ]
      const isGreeting = greetingPatterns.some(re => re.test(trimmed)) && trimmed.length < 50
      // Don't fire if the user's message has a question mark (likely a real question)
      const hasQuestion = /[?]/.test(trimmed)

      if (isGreeting && !hasQuestion) {
        // Pick a varied greeting — use sessionId hash for deterministic-but-varied pick
        const greetings = [
          "Hey! What can I help you build, research, or figure out today?",
          "Hi there! I'm Kivora. I can search the web, run code, build websites, generate images, and more. What are you working on?",
          "Hello! Ready when you are — ask me anything, or describe what you want to create.",
          "Hey! Good to see you. What's on your mind today?",
          "Hi! Whether it's a quick fact-check, a chunk of code, or a full website — I've got you. What's the task?",
        ]
        const idx = sessionId
          ? Math.abs([...sessionId].reduce((a, c) => a + c.charCodeAt(0), 0)) % greetings.length
          : Math.floor(Math.random() * greetings.length)
        const reply = greetings[idx]

        // Save session so the greeting shows up in history.
        // Identity comes from the verified JWT (chatUser), never the body.
        if (chatUser?.id && sessionId && (await historyPersistEnabled(admin, chatUser.id))) {
          try {
            const { data: session } = await admin
              .from('chat_sessions')
              .select('messages')
              .eq('id', sessionId)
              .eq('user_id', chatUser.id)
              .single()
            await admin.from('chat_sessions').upsert({
              id: sessionId, user_id: chatUser.id,
              messages: [...storedHistory(messages, lastUserMsg, session?.messages), { role: 'assistant', content: reply }],
              updated_at: new Date().toISOString()
            }, { onConflict: 'id' })
          } catch (_) {}
        }
        if (send) {
          send({ type: 'delta', v: reply })
          await genRecorder?.finish({ reply, model: 'kivora-greeting', searchUsed: false })
          send({ type: 'done', reply, model: 'kivora-greeting', searchUsed: false })
          await pushIfDisconnected({ title: 'Kivora', body: 'Your reply is ready.', url: '/chat' })
          return null
        }
        return Response.json({ reply, model: 'kivora-greeting', searchUsed: false })
      }
    }

    // Query wiki for context
    const lastMsg = messages[messages.length - 1]?.content || ''
    let wikiContext = ''
    if (!hasImage && lastMsg.length > 10) {
      try {
        const { data: pages } = await admin
          .from('wiki_pages')
          .select('title, content')
          .or(`title.ilike.%${lastMsg.slice(0, 30)}%,content.ilike.%${lastMsg.slice(0, 30)}%`)
          .not('slug', 'like', 'article-%')
          .limit(2)
        if (pages?.length) {
          wikiContext = pages.map(p => `${p.title}: ${p.content.slice(0, 200)}`).join('\n\n')
        }
      } catch (_) {}
    }

    // ── System Prompt ──
    const SYSTEM_PROMPT = buildSystemPrompt({ systemPrompt, wikiContext, toolInstructions: TOOL_INSTRUCTIONS, focusMode, proMode, proModeType })

    // Build messages array
    let apiMessages

    if (hasImage) {
      const textContent = imageText
      // v5.11 visual-intelligence prompt: full forensic analysis including
      // public-figure / celebrity identification with confidence levels.
      // When tools are available (web_search), the model verifies the
      // identified identity against live web results before answering.
      apiMessages = [
        {
          role: 'system',
          content: `${systemPrompt ? `Additional instructions: ${systemPrompt}\n\n` : ''}You are Kivora — an advanced AI assistant with visual intelligence. The user has attached an image. Analyze it thoroughly and answer any questions about it.\n\n${TOOL_INSTRUCTIONS}\n\nFor people in images: if a person appears to be a public figure or celebrity, identify them by name, state why they are famous, and give a confidence level (high/medium/low). If unsure between candidates, name your top candidates with rough confidence percentages, then USE THE web_search TOOL to verify the identity and enrich the answer with current, accurate context (their profession, recent news, notable work). If the image contains landmarks, artwork, products, or logos, identify those too. Never present a low-confidence guess about a person as certain fact — always label uncertainty clearly. For private, non-famous individuals, describe what is visible without guessing a name. Use markdown with ## sections. No filler phrases — get straight to the analysis.`
        },
        ...messages.slice(0, -1).slice(-8),
        {
          role: 'user',
          content: [
            { type: 'text', text: textContent || 'Please describe this image in detail.' },
            { type: 'image_url', image_url: { url: imageBase64 } }
          ]
        }
      ]
      model = VISION_MODEL
    } else {
      apiMessages = [
        { role: 'system', content: SYSTEM_PROMPT },
        ...messages.slice(-8)
      ]
    }

    // Filter tools by query relevance. Sending all 28 tools adds ~4.4K tokens
    // to every request, which blows past Groq 8B's 6K TPM and most free-tier
    // limits. By sending only the 1-8 tools relevant to the user's query, we
    // drop input context to ~1-2K tokens — fits every provider's free tier.
    //
    // v5.11: tools are now ALSO available for image messages — the vision
    // model uses web_search to verify identities of people/landmarks it
    // detects (celebrity recognition needs live confirmation). For image
    // messages the tool filter runs on the user's typed text; when there is
    // none, the default set (which includes web_search) applies.
    const useTools = true
    const lastContent = (lastUserMsg?.content || '').trim()
    // For image messages, run the tool filter on the user's TYPED question —
    // never on the raw content (it used to slice 200 chars of base64 noise).
    // When there's no typed text, the hint still yields the default set
    // (web_search always included) so the vision model can verify identities.
    const relevantTools = filterToolsByQuery(hasImage ? (imageText || 'analyze image identify people landmarks text') : lastContent)

    // ── Force tool_choice when user intent clearly requires a specific tool ──
    // Models (especially Qwen 2.5 and Llama 3.3) often describe what they'd do
    // instead of calling the tool. When the user's query unambiguously maps to
    // a tool (e.g. "generate an image of X" → generate_image), we force that
    // tool call via tool_choice so the model MUST invoke it.
    const requiredTool = useTools ? detectRequiredTool(hasImage ? imageText : lastContent) : null
    const toolChoice = requiredTool && relevantTools.some(t => t.function.name === requiredTool)
      ? { type: 'function', function: { name: requiredTool } }
      : (relevantTools.length > 0 ? 'auto' : undefined)
    // v5.30.55 — image-intent turns render ONLY the image card. When the
    // forced tool is an image tool, the every-turn compose agent-UI events
    // (v5.30.51) and the checkpoint ledger are suppressed so the working
    // UI never rides alongside the card — live, resumed, or hydrated.
    const imageIntentTurn = requiredTool === 'generate_image' || requiredTool === 'screenshot_page'

    const llmParams = {
      model,
      messages: apiMessages,
      // v5.30.28 — tool turns need real headroom: a full single-file site in
      // execute_code arguments costs ~2x its raw size once JSON-escaped, and
      // the 6144-token default truncated payloads mid-string at ~12k chars
      // (the drifting "Unterminated string in JSON at position N" positions).
      // Raise the cap whenever tools are in play; providers clamp to their
      // own model maximums.
      max_tokens: relevantTools.length > 0 ? Math.max(EFFORT_TOKENS[effort], 16384) : EFFORT_TOKENS[effort],
      // v5.13: gpt-oss models think before they speak — on Groq the default
      // 'medium' reasoning burns seconds of invisible tokens before the first
      // visible output. 'low' keeps a brief planning pass but cuts TTFB
      // roughly in half. 'high' user effort earns 'medium' thinking.
      // qwen3.8-27b (vision) defaults to a thinking mode that leaks <think>
      // blocks into content and burns output tokens — disable it for vision
      // replies so answers stream straight out. Direct (non-Groq) providers
      // strip this field before sending.
      ...(model === VISION_MODEL
        ? { reasoning_effort: 'none' }
        : { reasoning_effort: effort === 'high' ? 'medium' : 'low' }),
      ...(relevantTools.length > 0 ? { tools: relevantTools, tool_choice: toolChoice } : {})
    }

    // ── v5.24.3 — disconnect deadline guard ──
    // If the viewer closes the tab / locks the phone mid-generation, Cloudflare
    // kills this invocation ~30s later (waitUntil grace) — historically
    // mid-tool-phase or mid-second-stream: buffer frozen mid-string, done
    // never written, session never saved, push never fired. The guard watches
    // conn.closed and finalizes deterministically at +18s: partial reply is
    // polished (fences closed / trimmed to the last complete sentence), the
    // session is saved, done lands in the resumable buffer, the "reply ready"
    // push goes out — all inside the grace window. A still-connected client
    // never triggers it, and if the work completes anyway the normal path
    // overwrites the buffer meta with the full reply (finish is idempotent).
    armDisconnectGuard({
      conn,
      delayMs: 18000,
      isFinished: () => { try { return !!genRecorder?.snapshot?.().done } catch { return true } },
      onDeadline: async () => {
        interruptedFinalized = true
        const raw = (() => { try { return genRecorder?.snapshot?.().content || '' } catch { return '' } })()
        const raw0 = polishReply(raw)
        // v5.30.48 — the disconnect save now runs the full artifact
        // pipeline: a drop AFTER the artifact streamed still persists the
        // card (previously this site saved the raw blob / lost the payload
        // entirely — the "renders, then disappears on reload" report), and
        // a drop MID-artifact becomes an honest incomplete state.
        const artifactsDg = extractArtifacts(raw0)
        const reply = stripArtifacts(raw0)
        const incompleteArtifact = detectIncompleteArtifact(raw0) || findOversizedArtifact(artifactsDg)
        const assistantMsg = { role: 'assistant', content: reply }
        const cleanDg = persistableArtifacts(artifactsDg)
        if (cleanDg.length > 0) assistantMsg.artifacts = cleanDg
        if (incompleteArtifact) assistantMsg.artifactIncomplete = incompleteArtifact
        if (!reply || !reply.trim()) {
          // Nothing usable streamed before the drop — record an honest
          // terminal state so a reconnecting client sees a notice instead of
          // polling a buffer that will never resolve.
          try { await genRecorder?.fail({ error: 'The reply was interrupted before any content arrived — please send your message again.' }) } catch {}
          return
        }
        if (chatUser?.id && sessionId && (await historyPersistEnabled(admin, chatUser.id))) {
          try {
            const { data: session } = await admin
              .from('chat_sessions')
              .select('messages')
              .eq('id', sessionId)
              .eq('user_id', chatUser.id)
              .single()
            let storedUserMsg = { ...messages.slice(-1)[0] }
            if (hasImage) {
              storedUserMsg = { role: 'user', content: `[Image: ${imageFileName}]${imageText ? '\n' + imageText : ''}` }
            }
            await admin.from('chat_sessions').upsert({
              id: sessionId, user_id: chatUser.id,
              messages: [...storedHistory(messages, storedUserMsg, session?.messages), assistantMsg],
              updated_at: new Date().toISOString(),
            }, { onConflict: 'id' })
          } catch (_) {}
        }
        try { await genRecorder?.finish({ reply, model, interrupted: true, searchUsed: false, ...(recorderCheckpoint(genRecorder) ? { checkpoint: recorderCheckpoint(genRecorder) } : {}), ...(cleanDg.length > 0 ? { artifacts: cleanDg } : {}), ...(incompleteArtifact ? { artifactIncomplete: incompleteArtifact } : {}) }) } catch {}
        try { await pushIfDisconnected({ title: 'Kivora', body: 'Your reply is ready.', url: '/chat' }, { force: true }) } catch {}
        console.warn(`[chat] disconnect guard finalized session ${sessionId || '?'} with ${reply.length} chars`)
      },
    })

    // ── v5.30.49 graceful finalize (invoked by the outer catch) ──
    // A mid-stream timeout / token-limit crash used to DISCARD the partial
    // reply and paint the red 'Something went wrong' card. This closure
    // (the turn's full save context is in scope here) runs the SAME persist
    // pipeline the disconnect guard uses: the draft is saved server-side,
    // the recorder finishes (not fails — reconnecting clients get the
    // saved-draft card, not a dead poll), and the still-connected client
    // receives a calm done event with generationStopped instead of an error.
    gracefulFinalize = async (failureKind) => {
      const raw = (() => { try { return genRecorder?.snapshot?.().content || '' } catch { return '' } })()
      if (!raw.trim()) return false
      try {
        reasoningCapture?.flush()
        const raw0 = polishReply(raw)
        const artifactsG = extractArtifacts(raw0)
        const reply = stripArtifacts(raw0)
        const incompleteArtifact = detectIncompleteArtifact(raw0) || findOversizedArtifact(artifactsG)
        const cleanG = persistableArtifacts(artifactsG)
        const reasoningText = reasoningCapture?.reasoning?.() || ''
        // v5.30.50 — the task ledger rides the graceful stop too: a turn cut
        // mid-task shows exactly which steps completed on the task board.
        const taskLedgerG = recorderCheckpoint(genRecorder)
        // No visible draft AND nothing partially built — nothing to keep;
        // fall through to the honest terminal error card.
        if (!reply.trim() && cleanG.length === 0 && !incompleteArtifact) return false
        // The amber 'Generation incomplete' card owns the retry story for a
        // cut-off artifact; the calm stopped-card fires only for kept prose
        // or finished artifacts without an incomplete marker.
        const stopped = !incompleteArtifact && (!!reply.trim() || cleanG.length > 0)
        const stopPayload = {
          reply,
          model,
          searchUsed: false,
          ...(stopped ? { generationStopped: true, stopReason: failureKind } : {}),
          ...(taskLedgerG ? { checkpoint: taskLedgerG } : {}),
          ...(cleanG.length > 0 ? { artifacts: sanitizeArtifactList(cleanG) } : {}),
          ...(incompleteArtifact ? { artifactIncomplete: incompleteArtifact } : {}),
          ...(reasoningText ? { reasoning: reasoningText } : {}),
        }
        if (chatUser?.id && sessionId && !interruptedFinalized && (await historyPersistEnabled(admin, chatUser.id))) {
          try {
            const { data: session } = await admin
              .from('chat_sessions')
              .select('messages')
              .eq('id', sessionId)
              .eq('user_id', chatUser.id)
              .single()
            let storedUserMsg = { ...messages.slice(-1)[0] }
            if (hasImage) {
              storedUserMsg = { role: 'user', content: `[Image: ${imageFileName}]${imageText ? '\n' + imageText : ''}` }
            }
            const assistantMsg = { role: 'assistant', content: reply }
            if (cleanG.length > 0) assistantMsg.artifacts = cleanG
            if (incompleteArtifact) assistantMsg.artifactIncomplete = incompleteArtifact
            if (reasoningText) assistantMsg.reasoning = reasoningText
            if (taskLedgerG) assistantMsg.checkpoint = taskLedgerG
            if (stopped) assistantMsg.generationStopped = true
            await admin.from('chat_sessions').upsert({
              id: sessionId, user_id: chatUser.id,
              messages: [...storedHistory(messages, storedUserMsg, session?.messages), assistantMsg],
              updated_at: new Date().toISOString(),
            }, { onConflict: 'id' })
          } catch (_) {}
        }
        try { await genRecorder?.finish({ ...stopPayload, interrupted: true }) } catch {}
        try { await pushIfDisconnected({ title: 'Kivora', body: 'Your draft is saved — the generation stopped early.', url: '/chat' }, { force: true }) } catch {}
        if (send) {
          try { send({ type: 'done', ...stopPayload }) } catch {}
          return true
        }
        return false
      } catch (gracefulErr) {
        console.warn(`[chat] graceful finalize failed: ${String(gracefulErr?.message || gracefulErr).slice(0, 120)}`)
        return false
      }
    }

    // v5.30.51 — Agent Component Architecture on every turn: the model call
    // itself is the compose step. The live Task Board card mounts before the
    // first token (a real status event, not a demo timer) and flips to Ready
    // when the visible reply is final — plain answers get the agent pipeline
    // too, not only tool turns.
    // v5.30.55 — image-intent turns are the exception: the image card is the
    // only surface, so no compose card is mounted for them.
    if (send && !imageIntentTurn) {
      try { send({ type: 'status', tool: 'compose', phase: 'start' }) } catch {}
    }

    let chat
    try {
      chat = send
        ? await aiChatComplete(llmParams, { onDelta: (v) => (reasoningCapture ? reasoningCapture.consume(v) : send({ type: 'delta', v })), stream: true })
        : await aiChatComplete(llmParams, { stream: false })
      // v5.30.49 — a streamed call that ended mid-<think> leaves the tap in
      // reasoning mode; flush the held-back tail so the next streamed call
      // (forced tool retry / post-tool synthesis) starts clean.
      reasoningCapture?.flush()
    } catch (firstErr) {
      // If the first call hit a quota/rate-limit error, retry immediately —
      // groqChat already tries all providers, so a 15s wait is too long.
      // Instead, throw so the user gets a clear "rate limited" message.
      if (firstErr instanceof GroqError && firstErr.code === 'GROQ_QUOTA_EXCEEDED') {
        console.warn('[chat] all providers quota-exceeded')
        return json({ reply: 'All AI providers are currently at capacity. Please try again in a moment.', model: 'kivora-rate-limited' }, 429)
      } else {
        throw firstErr
      }
    }

    let message = chat.choices[0].message

    // ── Retry with forced tool_choice if model ignored a required tool ──
    // If the user clearly wanted a specific tool (e.g. "generate an image of X")
    // but the model chose NOT to call it (tool_choice was 'auto'), retry with
    // tool_choice forced to that specific function. This catches the case where
    // the provider chain fell through to a model that ignored our intent.
    if (useTools && requiredTool && (!message.tool_calls || message.tool_calls.length === 0)) {
      console.warn(`[chat] model didn't call required tool "${requiredTool}", retrying with forced tool_choice`)
      const forcedParams = {
        ...llmParams,
        tool_choice: { type: 'function', function: { name: requiredTool } }
      }
      try {
        const forcedChat = send
          ? await aiChatComplete(forcedParams, { onDelta: (v) => (reasoningCapture ? reasoningCapture.consume(v) : send({ type: 'delta', v })), stream: true })
          : await aiChatComplete(forcedParams, { stream: false })
        reasoningCapture?.flush()
        const forcedMessage = forcedChat.choices[0].message
        if (forcedMessage.tool_calls && forcedMessage.tool_calls.length > 0) {
          // Update the message and chat references to the forced response
          chat = forcedChat
          message = forcedMessage
        }
      } catch (forcedErr) {
        console.warn(`[chat] forced tool_choice retry failed: ${forcedErr.message?.slice(0, 100)}`)
        // Fall through — use the original response (which describes the image)
      }
    }

    // ── v5.15 — recover tool calls emitted as visible text ──
    // Some providers/models answer a tool-intent prompt with the tool call
    // spelled out as content (a ```json fence or a bare JSON line) instead of
    // a native tool_calls payload. Left as-is, the user sees raw JSON jargon
    // and the tool never runs. Convert it into a real tool call.
    if (useTools && (!message.tool_calls || message.tool_calls.length === 0) && message.content) {
      const recovered = recoverToolCallFromText(message.content, KNOWN_TOOL_NAMES)
      if (recovered) {
        console.warn(`[chat] recovered tool call "${recovered.name}" from text content`)
        message = {
          role: 'assistant',
          content: '',
          tool_calls: [{
            id: `recovered_${Date.now().toString(36)}`,
            type: 'function',
            function: { name: recovered.name, arguments: JSON.stringify(recovered.args) },
          }],
        }
        chat = { choices: [{ message }] }
      }
    }

    // Handle tool calls
    if (useTools && message.tool_calls && message.tool_calls.length > 0) {
      // Pass CF credentials to tools that need them (deploy_site).
      // On CF Pages, secret_text vars are only accessible via getEnvVar(),
      // not via process.env — so we must look them up here and pass them down.
      const cfApiToken = await getEnvVar('CF_API_TOKEN')
      const cfAccountId = await getEnvVar('CF_ACCOUNT_ID')
      const toolContext = {
        supabaseAdmin: admin,
        userId: userId || null,
        // v5.31.0 — the current chat's workspace: generate_downloadable
        // (and the v5.31.2 Workspace AI tools) save into the session the
        // user is actually talking in, per the workspace identity fix.
        workspace: sessionId || 'default',
        cfApiToken,
        cfAccountId,
      }

      // Set Colab access token from server-side env if available (for run_on_gpu tool)
      const colabToken = await getEnvVar('GOOGLE_COLAB_ACCESS_TOKEN')
      if (colabToken) {
        try {
          const { setColabAccessToken } = await import('@/lib/colab')
          setColabAccessToken(colabToken)
        } catch {}
      }

      // Set Kaggle credentials from server-side env if available (for run_on_gpu tool)
      const kaggleUsername = await getEnvVar('KAGGLE_USERNAME')
      const kaggleKey = await getEnvVar('KAGGLE_KEY')
      if (kaggleUsername && kaggleKey) {
        try {
          const { setKaggleCredentials } = await import('@/lib/kaggle')
          setKaggleCredentials(kaggleUsername, kaggleKey)
        } catch {}
      }

      // Set E2B API key from server-side env if available (for run_code tool)
      // Note: E2B SDK uses Node.js APIs (node:path) that are incompatible with edge runtime
      // We only set the key; the actual SDK is loaded dynamically inside the tool handler
      // which runs outside the edge bundle
      const e2bKey = await getEnvVar('E2B_API_KEY')
      if (e2bKey) {
        try {
          const e2bMod = await import('@/lib/e2b')
          e2bMod.setE2BApiKey(e2bKey)
        } catch {}
      }

      // v5.11 fix: wire Judge0 config into the tool handlers. Previously only
      // /api/execute did this — the chat's execute_code tool fell back to
      // Judge0 with NO config, so dedicated-host credentials were never used
      // and executions failed whenever the public CE endpoint was saturated.
      const judge0Url = await getEnvVar('JUDGE0_URL')
      const judge0Key = await getEnvVar('JUDGE0_API_KEY')
      if (judge0Url || judge0Key) {
        try { setJudge0Config(judge0Url, judge0Key) } catch {}
      }

      // Same for the Cloudflare Sandbox tool path (module-level constants read
      // process.env, which is empty for CF Pages secrets — wire via setter).
      const cfSandboxUrl = await getEnvVar('KIVORA_SANDBOX_URL')
      const cfSandboxKey = await getEnvVar('KIVORA_SANDBOX_KEY')
      if (cfSandboxUrl && cfSandboxKey) {
        try {
          const { setSandboxConfig } = await import('@/lib/sandboxConfig')
          setSandboxConfig(cfSandboxUrl, cfSandboxKey)
        } catch {}
        // toolRegistry keeps its own module-level copy — wire it too so the
        // sandbox_exec / execute_code tools see the credentials.
        try { setToolSandboxConfig(cfSandboxUrl, cfSandboxKey) } catch {}
      }

      // Set Daytona API key from server-side env (primary sandbox provider)
      const daytonaKey = await getEnvVar('DAYTONA_API_KEY')
      if (daytonaKey) {
        try {
          const daytonaMod = await import('@/lib/daytona')
          daytonaMod.setDaytonaApiKey(daytonaKey)
          const daytonaUrl = await getEnvVar('DAYTONA_API_URL')
          if (daytonaUrl) daytonaMod.setDaytonaConfig({ apiUrl: daytonaUrl })
        } catch {}
      }

      // Set Docker host URL from server-side env (self-hosted sandbox fallback)
      const dockerHostUrl = await getEnvVar('DOCKER_HOST_URL')
      if (dockerHostUrl) {
        try {
          const dockerMod = await import('@/lib/dockerSandbox')
          dockerMod.setDockerHost(dockerHostUrl)
        } catch {}
      }

      // Set GitHub token and default repo from server-side env if available (for codespaces tool)
      const githubToken = await getEnvVar('GITHUB_TOKEN')
      if (githubToken) {
        try {
          const csMod = await import('@/lib/codespaces')
          csMod.setGitHubToken(githubToken)
          const defaultRepo = await getEnvVar('GITHUB_DEFAULT_REPO')
          if (defaultRepo) csMod.setDefaultRepository(defaultRepo)
        } catch {}
      }

      const toolResults = {}
      let salvagedPayloads = 0
      let toolExecCount = 0
      const toolWallStart = Date.now()
      const toolTotal = Array.isArray(message.tool_calls) ? message.tool_calls.length : 0
      // v5.30.46 — open the checkpoint ledger: the plan size is durable
      // before the first tool runs, so a crashed turn reports "0 of N".
      // v5.30.55 — image-intent turns record no ledger at all: the image
      // card is the only surface, and a hydrated board must not resurrect
      // the working UI next to it after a reload.
      if (!imageIntentTurn) genRecorder?.checkpoint({ seq: 0, tool: 'plan', ok: true, note: `${toolTotal} tool step${toolTotal === 1 ? '' : 's'} planned`, total: toolTotal })

      // Execute all tool calls
      const EXEC_TOOLS = new Set(['execute_code', 'sandbox_exec', 'run_code', 'run_on_gpu'])
      const IMAGE_TOOLS = new Set(['generate_image', 'screenshot_page'])
      for (const toolCall of message.tool_calls) {
        const toolName = toolCall.function.name
        const handler = toolHandlers[toolName]

        // Tell SSE clients what is running before it starts — image
        // generation takes 5-15s and a status event lets the client swap
        // the generic thinking indicator for a dedicated shimmer card.
        // Non-streaming requests have no `send`; legacy clients ignore
        // unknown event types.
        if (send) {
          try { send({ type: 'status', tool: toolName, phase: 'start' }) } catch {}
        }

        // v5.30.27 — resolve arguments through the self-healing loop BEFORE
        // anything runs: deterministic validation, then up to 3 hidden
        // self-correction rounds where the model re-emits valid arguments.
        // A raw "Unterminated string in JSON at position N" used to ride
        // the tool result straight into the chat as the visible reply.
        let args = null
        if (handler) {
          let argSource = toolCall.function.arguments
          for (let attempt = 1; attempt <= TOOL_PARSE_MAX_ATTEMPTS; attempt++) {
            const parsed = tryParseToolArguments(argSource)
            if (parsed.ok) { args = parsed.value; break }
            console.warn(`[chat] tool "${toolName}" payload parse failed (attempt ${attempt}/${TOOL_PARSE_MAX_ATTEMPTS}): ${String(parsed.error).slice(0, 140)}`)
            // Deterministic truncation salvage first — zero model calls.
            // Partial content beats a dead turn (HTML still renders); the
            // model is told the payload was auto-completed via a hidden
            // note after the tool run, so it frames the result honestly.
            const salvaged = salvageTruncatedJson(argSource)
            if (salvaged.ok) { args = salvaged.value; payloadSalvaged = true; salvagedPayloads++; break }
            if (attempt === TOOL_PARSE_MAX_ATTEMPTS) break
            try {
              const fixed = await repairToolArguments({ toolName, toolCall, error: parsed.error, attempt, llmParams })
              if (!fixed) break
              argSource = fixed
            } catch (repairErr) {
              console.warn(`[chat] tool "${toolName}" self-correction failed: ${String(repairErr?.message).slice(0, 120)}`)
              break
            }
          }
          if (args === null) {
            // All attempts exhausted — clean fallback: the MODEL gets an
            // instruction to relay a human explanation and build in parts;
            // the user never sees JSON jargon.
            toolResults[toolCall.id] = TOOL_PAYLOAD_FALLBACK
            if (send && EXEC_TOOLS.has(toolName)) {
              try { send({ type: 'status', tool: toolName, phase: 'done', output: 'Build too large for one step — continuing in smaller parts.', exit_code: 1, success: false }) } catch {}
            }
            continue
          }
        }

        // v5.13: exec tools carry a second `exec` frame with the code payload
        // — the client auto-opens Live Terminal and mirrors the process.
        // Emitted after argument resolution so repaired payloads mirror too.
        if (send && EXEC_TOOLS.has(toolName)) {
          const code = String(args?.code || args?.command || args?.script || '').slice(0, 8000)
          if (code) {
            try { send({ type: 'status', tool: toolName, phase: 'exec', code, language_id: args?.language_id || null }) } catch {}
          }
        }

        // v5.30.45 — budget gate BEFORE execution: count + wall clock
        if (toolExecCount >= MAX_TOOL_EXECUTIONS_PER_TURN || (Date.now() - toolWallStart) > TOOL_WALL_BUDGET_MS) {
          toolResults[toolCall.id] = TOOL_BUDGET_EXCEEDED_NOTE
          genRecorder?.checkpoint({ seq: toolExecCount, tool: toolName, ok: false, note: 'skipped — turn budget reached, wrapping up', total: toolTotal })
          if (send && EXEC_TOOLS.has(toolName)) {
            try { send({ type: 'status', tool: toolName, phase: 'done', output: 'Tool budget reached — wrapping up this reply.', exit_code: 1, success: false }) } catch {}
          }
          continue
        }
        toolExecCount++

        if (handler) {
          try {
            // v5.30.45 — per-tool timeout: a hung provider no longer hangs
            // the whole turn. The race releases synthesis; the underlying
            // fetch is reaped by the runtime.
            const timeoutMs = EXEC_TOOLS.has(toolName) ? EXEC_TOOL_TIMEOUT_MS : IMAGE_TOOLS.has(toolName) ? IMAGE_TOOL_TIMEOUT_MS : TOOL_TIMEOUT_MS
            const toolResult = await Promise.race([
              handler(args, toolContext),
              new Promise((_, rej) => setTimeout(() => rej(new Error(`tool timed out after ${Math.round(timeoutMs / 1000)}s`)), timeoutMs)),
            ])
            toolResults[toolCall.id] = toolResult
            // v5.30.46 — durable step checkpoint (probe/resume renders it).
            // v5.30.55 — not recorded for image-intent turns (see above).
            if (!imageIntentTurn) genRecorder?.checkpoint({
              seq: toolExecCount,
              tool: toolName,
              ok: true,
              note: String(typeof toolResult === 'string' ? toolResult : JSON.stringify(toolResult || '')).replace(/\s+/g, ' ').trim().slice(0, 140),
              total: toolTotal,
            })
            // v5.13: exec tools emit a done frame with the output so the
            // terminal can show the result before switching back to chat.
            if (send && EXEC_TOOLS.has(toolName)) {
              let out = ''
              let exitCode = null
              let success = null
              try {
                const parsed = JSON.parse(toolResult)
                out = String(parsed.output || parsed.stdout || '').slice(0, 8000)
                exitCode = parsed.exit_code ?? parsed.exitCode ?? null
                success = typeof parsed.success === 'boolean' ? parsed.success : null
              } catch {
                out = String(toolResult || '').slice(0, 2000)
              }
              try { send({ type: 'status', tool: toolName, phase: 'done', output: out, exit_code: exitCode, success }) } catch {}
            }
          } catch (err) {
            // v5.30.27 — handler failures are intercepted too: the model gets
            // an instructive summary instead of a bare error string, so its
            // reply explains the failure in natural language instead of
            // echoing "Tool error: ..." into the chat. The raw message still
            // reaches the Live Terminal done-frame, which is an engineering
            // surface where it is genuinely useful.
            toolResults[toolCall.id] = `The tool "${toolName}" failed to execute: ${err.message}. Do NOT show this error text, stack details, or any technical jargon to the user. Briefly acknowledge the failure in natural language and offer a concrete next step — for a build task, retry with smaller sequential parts or a simpler approach.`
            genRecorder?.checkpoint({ seq: toolExecCount, tool: toolName, ok: false, note: String(err?.message || 'failed').replace(/\s+/g, ' ').slice(0, 140), total: toolTotal })
            if (toolName === 'deploy_site') {
              // v5.30.49 — a failed/timed-out deploy must not vanish into the
              // model's prose: stamp the structured marker the client renders
              // as the 'Status: Deploy Failed (Retry)' pill next to the card.
              deployFailed = {
                reason: String(err?.message || 'deploy failed').replace(/\s+/g, ' ').slice(0, 120),
                timedOut: /timed?[\s-]?out|timeout/i.test(String(err?.message || '')),
              }
            }
            if (send && EXEC_TOOLS.has(toolName)) {
              try { send({ type: 'status', tool: toolName, phase: 'done', output: `Tool error: ${err.message}`, exit_code: 1, success: false }) } catch {}
            }
          }
        } else {
          toolResults[toolCall.id] = `Unknown tool: ${toolName}`
          genRecorder?.checkpoint({ seq: toolExecCount, tool: toolName, ok: false, note: 'unknown tool — skipped', total: toolTotal })
        }
      }

      // Build tool response messages
      const toolMessages = [message]
      for (const toolCall of message.tool_calls) {
        toolMessages.push({
          role: 'tool',
          tool_call_id: toolCall.id,
          content: toolResults[toolCall.id] || 'No result'
        })
      }
      if (salvagedPayloads > 0) {
        // Hidden note (server-side only: never streamed, never persisted).
        // The model must know the payload it is looking at was auto-completed
        // from a truncated generation so it frames the result honestly —
        // "this step may be incomplete" — instead of presenting a broken
        // preview as finished work.
        toolMessages.push({
          role: 'user',
          content: '[internal — hidden from the user] One of your tool payloads was truncated mid-generation and was auto-completed by the server before execution, so its content may be incomplete. Without any technical jargon, briefly mention that this step may need finishing and offer to complete the remaining parts.'
        })
      }

      // ── Optimize: skip second LLM call for image generation ──
      // When generate_image succeeds, the client already renders the image
      // from imageData. A second LLM call to "summarize" wastes 5-10s and
      // risks hitting CF Workers' 30s deadline. Instead, use a fast reply.
      // v5.30.30 — screenshot_page rides the same fast path: its tool
      // result carries the full base64 screenshot, which must never reach
      // the synthesis context (same reason as generate_image).
      const fastToolName = message.tool_calls.length === 1 ? message.tool_calls[0].function.name : ''
      const isImageOnly = fastToolName === 'generate_image' || fastToolName === 'screenshot_page'
      let reply
      let artifacts = []
      let incompleteArtifact = null

      if (isImageOnly) {
        // Fast path: skip second LLM call, return a minimal confirmation.
        // v5.15 — the parse is guarded now: the tool handler returns JSON on
        // both success and failure, but any legacy/plain-text result (or a
        // malformed payload) used to throw here and 500 the whole request —
        // the direct cause of the "Something went wrong" card on image gen.
        let imgResult = {}
        try { imgResult = JSON.parse(toolResults[message.tool_calls[0].id] || '{}') || {} } catch { imgResult = {} }
        if (imgResult && imgResult.success && imgResult.base64) {
          reply = fastToolName === 'screenshot_page'
            ? `Here's the page as it actually renders in a real browser. Want me to capture the full scrollable page, a mobile view, or dig into the content?`
            : `Here's your image — hot off the canvas. Want any tweaks, like a different mood, style or angle?`
        } else {
          // Graceful, human failure copy. The service-level retries already
          // ran (flux → turbo → flux) before we land here, so this is honest.
          reply = fastToolName === 'screenshot_page'
            ? `I couldn't capture that page right now — the rendering service is busy or the site blocks automated access. Give it another go in a moment.`
            : `I couldn't generate that image just now — the image service is a little busy. Give it another go in a moment and it should come through.`
        }
      } else {
        // Normal path: second LLM call to synthesize tool results into a reply.
        // Streamed in SSE mode — this is the long generation for tool queries.
        // v5.29 CRITICAL: NO tools in this pass. Sending `tools` with
        // tool_choice:'none' made gpt-oss-120b on Groq hard-fail the entire
        // request with 400 "Tool choice is none, but model called a tool"
        // (the model sees tool results in context and wants to follow up).
        // This 503'd the user AFTER the tools had already executed — the
        // clone/save succeeded but the reply died. Synthesis is pure prose;
        // stripping the definitions removes the failure mode at the source.
        const finalParams = {
          model,
          messages: [...apiMessages, ...toolMessages],
          max_tokens: 4096,
          ...(model === VISION_MODEL
            ? { reasoning_effort: 'none' }
            : { reasoning_effort: 'low' }), // fast post-tool synthesis
        }
        const finalChat = send
          ? await aiChatComplete(finalParams, { onDelta: (v) => (reasoningCapture ? reasoningCapture.consume(v) : send({ type: 'delta', v })), stream: true })
          : await aiChatComplete(finalParams, { stream: false })
        reasoningCapture?.flush()
        reply = polishReply(finalChat.choices[0].message.content)
        if (!reply || !String(reply).trim()) {
          // Empty second-pass reply — synthesize a COMPACT, human summary.
          // Raw tool results used to be dumped verbatim here, which is exactly
          // how "Here's what I found:\nTool error: Unterminated string…"
          // reached the chat. Parse each result; surface only clean output
          // and collapse failures to one jargon-free line.
          const lines = toolMessages
            .filter(t => t.role === 'tool')
            .map(t => {
              const txt = String(t.content || '').trim()
              if (!txt) return ''
              const parsed = tryParseToolArguments(txt)
              if (parsed.ok && parsed.value && typeof parsed.value === 'object') {
                const v = parsed.value
                if (v.success === false || v.error) return 'One step failed behind the scenes — I will retry it with a different approach.'
                const out = String(v.output || v.stdout || v.message || '').trim()
                return out ? out.slice(0, 300) : 'Step completed.'
              }
              if (/failed to execute|Tool error|Unknown tool|could not be parsed|Unterminated string/i.test(txt)) {
                return 'One step failed behind the scenes — I will retry it with a different approach.'
              }
              return txt.slice(0, 300)
            })
          const toolSummary = lines.filter(Boolean).join('\n\n')
          reply = toolSummary
            ? `Here's what I found:\n\n${toolSummary}`
            : "The tool ran but I couldn't summarize the results — please try again."
        }

        // v5.30.29 — deploy-claim honesty enforcement (see helper docs).
        // A deploy URL that no successful deploy_site call produced is a
        // fabrication: one silent non-streamed rewrite, else strip the URLs.
        const deployedHosts = collectDeployedHosts(toolResults)
        const fabricatedUrls = findFabricatedDeployUrls(reply, deployedHosts)
        if (fabricatedUrls.length > 0) {
          console.warn(`[chat] fabricated deploy URL blocked: ${fabricatedUrls.join(' ').slice(0, 200)}`)
          let fixedReply = ''
          try {
            const fixRes = await aiChatComplete({
              model,
              messages: [{ role: 'user', content: `A reply that was about to be shown to the user:\n\n${reply}\n\n[internal — hidden from the user] The URL${fabricatedUrls.length > 1 ? 's' : ''} ${fabricatedUrls.join(', ')} never came from a successful deploy_site call — nothing was deployed. Rewrite the reply making the deployment part honest: remove ${fabricatedUrls.length > 1 ? 'those URLs' : 'that URL'} entirely, say the deployment hit a snag, and offer to retry or share the files instead. Keep every other sentence word-for-word identical. Return only the corrected reply.` }],
              max_tokens: 4096,
              reasoning_effort: 'low',
            }, { stream: false })
            fixedReply = polishReply(fixRes.choices?.[0]?.message?.content || '')
          } catch (_) {}
          if (fixedReply && findFabricatedDeployUrls(fixedReply, deployedHosts).length === 0) {
            reply = fixedReply
          } else {
            for (const u of fabricatedUrls) reply = reply.split(u).join('deployment hit a snag')
          }
        }
        artifacts = extractArtifacts(reply)
      }
      // v5.30.48 — a reply cut mid-artifact (or over the persistence cap)
      // must NEVER save a broken artifact: mark it incomplete and surface
      // the 'Generation incomplete' card with Retry instead.
      incompleteArtifact = detectIncompleteArtifact(reply) || findOversizedArtifact(artifacts)
      // v5.30.47 — the artifact code now lives ONLY in the cards; the text
      // below the strip is what the done event, the save and the resume
      // buffer all carry.
      reply = stripArtifacts(reply)

      // v5.30.45 — the session save moved below the response-metadata loop
      // (see the save after artifacts): image persistence (response.imageUrl)
      // is produced inside that loop, and the saved assistant message must
      // carry the durable ref. Saving here saved before the image existed —
      // generated images were never persisted server-side at all; they died
      // on every reload and session switch.

      // Build response metadata
      // v5.30.33 — usage: the synthesis call that produced the visible reply,
      // merged with the tool-call turn's usage when both reported it.
      const response = { reply, model: chat._provider === 'gemini' ? (chat.model || model) : model }
      const turnUsage = mergeUsage(pickUsage(chat), pickUsage(finalChat))
      if (turnUsage) response.usage = turnUsage
      // v5.30.49 — the reasoning transcript + the structured deploy-failure
      // marker ride the done payload and the saved message (the client
      // renders the collapsible Reasoning block and the Deploy-Failed pill).
      const turnReasoning = reasoningCapture?.reasoning?.() || ''
      if (turnReasoning) response.reasoning = turnReasoning
      if (deployFailed) response.deployFailed = deployFailed
      // Check which tools were used for UI indicators
      for (const toolCall of message.tool_calls) {
        const name = toolCall.function.name
        if (name === 'web_search') {
          try { response.searchUsed = true; response.searchQuery = (tryParseToolArguments(toolCall.function.arguments).value || {}).query } catch {}
        }
        if (name === 'execute_code' || name === 'calculate_math' || name === 'format_json' || name === 'color_palette') {
          response.codeExecuted = true
        }
        if (name === 'sandbox_exec' || name === 'sandbox_file' || name === 'sandbox_git') {
          response.codeExecuted = true
          response.sandboxUsed = true
        }
        if (name === 'run_on_gpu') {
          response.codeExecuted = true
          response.gpuUsed = true
          try {
            const gpuArgs = tryParseToolArguments(toolCall.function.arguments).value || {}
            response.accelerator = gpuArgs.gpu || gpuArgs.tpu || 'T4'
          } catch {}
        }
        if (name === 'run_code') {
          response.codeExecuted = true
          response.remoteExecUsed = true
          try {
            const codeArgs = tryParseToolArguments(toolCall.function.arguments).value || {}
            response.execLanguage = codeArgs.language || 'python'
          } catch {}
        }
        if (name === 'generate_downloadable') {
          try {
            const dlResult = JSON.parse(toolResults[toolCall.id])
            if (dlResult.success) {
              response.downloadFile = {
                filename: dlResult.filename,
                data_url: dlResult.data_url,
                download_url: dlResult.download_url,
                download_body: dlResult.download_body,
                path: dlResult.path,
                size: dlResult.size,
                executor: dlResult.executor,
              }
            }
          } catch {}
        }
        if (name === 'read_url' || name === 'web_scrape') {
          try {
            // v5.30.30 — report the source that actually served the content
            // (jina plain-fetch vs browser-run kitesurf escalation)
            const readResult = JSON.parse(toolResults[toolCall.id])
            response.urlRead = true
            response.urlReadSource = readResult?.source === 'browser-run' ? 'kitesurf' : 'jina'
          } catch { response.urlRead = true; response.urlReadSource = 'jina' }
        }
        if (name === 'screenshot_page') {
          try {
            const shotResult = JSON.parse(toolResults[toolCall.id])
            if (shotResult.base64) {
              response.imageGenerated = true
              response.imageData = `data:image/png;base64,${shotResult.base64}`
              response.imagePrompt = shotResult.prompt || shotResult.url
              // v5.30.45 — durable copy in Storage; the data-URL stays for
              // instant render, the URL is what survives reloads.
              const persisted = await persistChatImage(admin, chatUser?.id || userId, sessionId, response.imageData)
              if (persisted) response.imageUrl = persisted
            }
          } catch {}
        }
        if (name === 'generate_image') {
          try {
            const imgResult = JSON.parse(toolResults[toolCall.id])
            if (imgResult.base64) {
              response.imageGenerated = true
              response.imageData = `data:image/jpeg;base64,${imgResult.base64}`
              response.imagePrompt = imgResult.prompt
              const persisted = await persistChatImage(admin, chatUser?.id || userId, sessionId, response.imageData)
              if (persisted) response.imageUrl = persisted
            }
          } catch {}
        }
        if (name === 'recommend_opportunities') {
          try {
            const oppResult = JSON.parse(toolResults[toolCall.id])
            const cleanOpps = sanitizeOpportunityList(oppResult.opportunities)
            if (cleanOpps.length > 0) {
              response.opportunityCards = cleanOpps
            }
          } catch {}
        }
        if (name === 'deploy_site') {
          try {
            const deployResult = JSON.parse(toolResults[toolCall.id])
            if (deployResult.success) {
              response.siteDeployed = true
              response.deployUrl = deployResult.url
              response.deployProject = deployResult.project_name
              // Pass file contents so the new CodePreviewCard can render
              // HTML / CSS / JS tabs alongside the live preview iframe.
              if (deployResult.html) response.deployHtml = deployResult.html
              if (deployResult.css)  response.deployCss  = deployResult.css
              if (deployResult.js)   response.deployJs   = deployResult.js
            } else {
              // v5.30.49 — structured deploy failure (see the tool-error site).
              deployFailed = {
                reason: String(deployResult?.error || 'deploy failed').replace(/\s+/g, ' ').slice(0, 120),
                timedOut: /timed?[\s-]?out|timeout/i.test(String(deployResult?.error || '')),
              }
            }
          } catch {}
        }
      }
      // v5.30.48 — the live payload and the saved message carry the same
      // persistable set; oversized artifacts degrade to the incomplete card.
      const cleanArtifacts = sanitizeArtifactList(persistableArtifacts(artifacts))
      if (cleanArtifacts.length > 0) response.artifacts = cleanArtifacts
      if (incompleteArtifact) response.artifactIncomplete = incompleteArtifact
      // v5.30.50 — the task board: expose the checkpoint ledger on successful
      // turns that ran tools (it used to ride failures only).
      // v5.30.51 — the turn's last real step: the model composed the final
      // visible reply after the tools ran. Recorded so the persisted board
      // shows the full pipeline (plan → tools → compose).
      // v5.30.55 — skipped for image-intent turns: no ledger, no hydrated
      // board — the image card is the only surface.
      if (!imageIntentTurn) genRecorder?.checkpoint({ seq: toolExecCount + 1, tool: 'compose', ok: true, note: 'final reply composed', total: toolTotal + 1 })
      const taskLedger = recorderCheckpoint(genRecorder)
      if (taskLedger) response.checkpoint = taskLedger

      // Save session (v5.30.45 — moved here from above the metadata loop:
      // the durable image ref (response.imageUrl) only exists after that
      // loop ran, so the saved assistant message finally carries it).
      // Identity comes from the verified JWT (chatUser), never the
      // client-supplied body userId.
      // interruptedFinalized: the disconnect guard already saved the partial
      // reply — re-saving here would duplicate the user + assistant rows.
      if (chatUser?.id && sessionId && !interruptedFinalized && (await historyPersistEnabled(admin, chatUser.id))) {
        try {
          // v5.30.60 — read the row being replaced: its messages carry the
          // durable artifacts/checkpoints/reasoning of prior turns that the
          // clean request history no longer sends (storedHistory merge).
          const { data: session } = await admin
            .from('chat_sessions')
            .select('messages')
            .eq('id', sessionId)
            .eq('user_id', chatUser.id)
            .single()
          // Mirror the normal path: store a filename-only image reference,
          // not megabytes of base64, so history stays cheap to load.
          let storedUserMsg = { ...messages.slice(-1)[0] }
          if (hasImage) {
            storedUserMsg = { role: 'user', content: `[Image: ${imageFileName}]${imageText ? '\n' + imageText : ''}` }
          }

          const assistantMsg = { role: 'assistant', content: reply }
          // v5.30.48 — structured artifact persistence: the extracted
          // artifacts ride the saved message; the client hydrates them on
          // reload (render-from-data, no re-parsing).
          const cleanSaved = persistableArtifacts(artifacts)
          if (cleanSaved.length > 0) assistantMsg.artifacts = cleanSaved
          if (incompleteArtifact) assistantMsg.artifactIncomplete = incompleteArtifact
          if (turnReasoning) assistantMsg.reasoning = turnReasoning
          if (deployFailed) assistantMsg.deployFailed = deployFailed
          if (taskLedger) assistantMsg.checkpoint = taskLedger
          if (response.imageUrl) {
            assistantMsg.image = {
              url: response.imageUrl,
              prompt: String(response.imagePrompt || '').slice(0, 300),
              size: String(response.imageSize || '').slice(0, 20),
            }
          }

          await admin.from('chat_sessions').upsert({
            id: sessionId, user_id: chatUser.id,
            messages: [...storedHistory(messages, storedUserMsg, session?.messages), assistantMsg],
            updated_at: new Date().toISOString()
          }, { onConflict: 'id' })
        } catch (_) {}
      }
      // Background wiki ingest (non-blocking — fire and forget)
      ingestToWiki(admin, { userMessage: lastUserMsg.content, assistantReply: reply, userId })
      if (send) {
        // v5.30.51 — the compose card flips to Ready when the reply is final.
        try { send({ type: 'status', tool: 'compose', phase: 'done', success: true }) } catch {}
        await genRecorder?.finish(response)
        send({ type: 'done', ...response })
        await pushIfDisconnected({ title: 'Kivora', body: 'Your reply is ready.', url: '/chat' })
        return null
      }
      return Response.json(response)
    }

    // Normal response (no tool calls)
    let reply = polishReply(message.content)

    // ── Empty-reply hardening ──
    // Some providers occasionally return HTTP 200 with empty content (content
    // filters, mid-stream truncation). An empty reply renders client-side as
    // a generic "Something went wrong" — unacceptable. Retry once without
    // tools, then fall back to an honest, actionable message.
    if ((!reply || !String(reply).trim()) && !hasImage) {
      console.warn('[chat] empty reply from', model, '— retrying without tools')
      try {
        const retryChat = await aiChat({
          model,
          messages: apiMessages.map(m => ({ role: m.role, content: m.content })),
          max_tokens: 2048,
        })
        reply = polishReply(retryChat?.choices?.[0]?.message?.content || '')
      } catch (retryErr) {
        console.warn('[chat] empty-reply retry failed:', String(retryErr?.message || retryErr).slice(0, 100))
      }
    }
    if (!reply || !String(reply).trim()) {
      reply = "I received your message but couldn't compose a reply this time. Please send it again — if it keeps happening, try rephrasing or switching models."
    }

    // v5.30.29 — deploy-claim honesty enforcement, no-tools path. Without
    // tool calls NOTHING can deploy, so any live-hosting URL in the reply
    // is a fabrication by definition. Same enforcement shape: one silent
    // non-streamed rewrite, else strip the URLs.
    {
      const fabricatedUrls = findFabricatedDeployUrls(reply, new Set())
      if (fabricatedUrls.length > 0) {
        console.warn(`[chat] fabricated deploy URL blocked (no-tool path): ${fabricatedUrls.join(' ').slice(0, 200)}`)
        let fixedReply = ''
        try {
          const fixRes = await aiChatComplete({
            model,
            messages: [{ role: 'user', content: `A reply that was about to be shown to the user:\n\n${reply}\n\n[internal — hidden from the user] The URL${fabricatedUrls.length > 1 ? 's' : ''} ${fabricatedUrls.join(', ')} never came from a real deployment in this conversation — nothing was deployed. Rewrite the reply making the deployment part honest: remove ${fabricatedUrls.length > 1 ? 'those URLs' : 'that URL'} entirely, say the deployment hit a snag, and offer to retry or share the files instead. Keep every other sentence word-for-word identical. Return only the corrected reply.` }],
            max_tokens: 4096,
            reasoning_effort: 'low',
          }, { stream: false })
          fixedReply = polishReply(fixRes.choices?.[0]?.message?.content || '')
        } catch (_) {}
        if (fixedReply && findFabricatedDeployUrls(fixedReply, new Set()).length === 0) {
          reply = fixedReply
        } else {
          for (const u of fabricatedUrls) reply = reply.split(u).join('deployment hit a snag')
        }
      }
    }
    const artifacts = extractArtifacts(reply)
    // v5.30.48 — incomplete detection BEFORE the strip (the strip deletes
    // the evidence): a cut-off tail becomes the honest error state.
    const incompleteArtifact = detectIncompleteArtifact(reply) || findOversizedArtifact(artifacts)
    // v5.30.47 — same strip on the non-streaming path (saved history + the
    // JSON response stay free of the raw artifact blob).
    reply = stripArtifacts(reply)
    // v5.30.49 — reasoning transcript for the saved message + JSON response
    // (only streamed turns capture one; the JSON path typically has none).
    const turnReasoning = reasoningCapture?.reasoning?.() || ''

    // v5.30.51 — Agent Component Architecture on EVERY turn: a direct answer
    // is a real compose step (the plan decided on zero tools, the model wrote
    // the reply). The ledger rides the done payload and the saved message so
    // the Task Board renders on plain turns too — live and after reload.
    genRecorder?.checkpoint({ seq: 1, tool: 'compose', ok: true, note: 'direct answer — no tools needed', total: 1 })
    const taskLedgerJson = recorderCheckpoint(genRecorder)

    // Save session. Identity comes from the verified JWT (chatUser),
    // never the client-supplied body userId.
    // interruptedFinalized: the disconnect guard already saved (see above).
    if (chatUser?.id && sessionId && !interruptedFinalized && (await historyPersistEnabled(admin, chatUser.id))) {
      try {
        const { data: session } = await admin
          .from('chat_sessions')
          .select('messages')
          .eq('id', sessionId)
          .eq('user_id', chatUser.id)
          .single()

        let storedUserMsg = { ...messages.slice(-1)[0] }
        if (hasImage) {
          storedUserMsg = { role: 'user', content: `[Image: ${imageFileName}]${imageText ? '\n' + imageText : ''}` }
        }

        // v5.30.48 — artifacts persist on the JSON path too.
        const assistantMsg = { role: 'assistant', content: reply }
        const cleanSavedJson = persistableArtifacts(artifacts)
        if (cleanSavedJson.length > 0) assistantMsg.artifacts = cleanSavedJson
        if (incompleteArtifact) assistantMsg.artifactIncomplete = incompleteArtifact
        if (turnReasoning) assistantMsg.reasoning = turnReasoning
        if (taskLedgerJson) assistantMsg.checkpoint = taskLedgerJson
        await admin.from('chat_sessions').upsert({
          id: sessionId, user_id: chatUser.id,
          messages: [...storedHistory(messages, storedUserMsg, session?.messages), assistantMsg],
          updated_at: new Date().toISOString()
        }, { onConflict: 'id' })
      } catch (_) {}
    }

    const response = { reply, model, searchUsed: false }
    const turnUsage = pickUsage(chat)
    if (turnUsage) response.usage = turnUsage
    if (turnReasoning) response.reasoning = turnReasoning
    const cleanArtifactsJson = sanitizeArtifactList(persistableArtifacts(artifacts))
    if (cleanArtifactsJson.length > 0) response.artifacts = cleanArtifactsJson
    if (incompleteArtifact) response.artifactIncomplete = incompleteArtifact
    // v5.30.51 — the Task Board ledger rides the no-tools done payload too.
    if (taskLedgerJson) response.checkpoint = taskLedgerJson
    // Background wiki ingest (non-blocking — fire and forget)
    ingestToWiki(admin, { userMessage: lastUserMsg.content, assistantReply: reply, userId })
    if (send) {
      // v5.30.51 — the compose card flips to Ready when the reply is final.
      try { send({ type: 'status', tool: 'compose', phase: 'done', success: true }) } catch {}
      await genRecorder?.finish(response)
      send({ type: 'done', ...response })
      await pushIfDisconnected({ title: 'Kivora', body: 'Your reply is ready.', url: '/chat' })
      return null
    }
    return Response.json(response)
  } catch (err) {
    console.error('[chat]', err)

    // Refund credits on failure — the chat didn't complete. Runs on BOTH
    // paths below (the graceful saved-draft return and the terminal error).
    if (admin && chatUser?.id) {
      try {
        await refundCredits(admin, chatUser.id, CREDIT_COSTS[chatAction], chatAction,
          err instanceof GroqError ? err.code : (err.name || 'unknown'))
      } catch (refundErr) {
        console.error('[chat] refund failed:', refundErr)
      }
    }

    // ── v5.30.49 graceful degradation (no more 'Something went wrong') ──
    // A timeout / token-limit / provider crash mid-stream used to discard
    // the partial reply and paint the red error card. Whatever streamed
    // lives in the recorder buffer: gracefulFinalize saves it (same persist
    // pipeline as the disconnect guard), finishes the buffer with a calm
    // payload, and emits a done event — the user keeps the draft. Only a
    // turn with NOTHING usable falls through to the terminal error below,
    // which the client now renders as the calm platform card as well.
    if (send && gracefulFinalize) {
      try {
        if (await gracefulFinalize(classifyGenerationFailure(err))) return null
      } catch (gracefulErr) {
        console.warn(`[chat] graceful degradation fell through: ${String(gracefulErr?.message || gracefulErr).slice(0, 120)}`)
      }
    }

    // Record the crash so a reconnecting client gets the same terminal
    // error instead of polling a buffer that will never resolve.
    try { await genRecorder?.fail({ error: 'I hit a snag reaching the AI service. Please try again in a moment.' }) } catch {}
    try { await pushIfDisconnected({ title: 'Kivora', body: 'A reply hit an error in the background — it\'s saved, tap to retry.', url: '/chat', tag: 'kivora-chat-error' }) } catch {}

    if (err instanceof GroqError && err.code === 'GROQ_QUOTA_EXCEEDED') {
      return json({
        error: 'Too many requests, try again later.',
        quotaExceeded: true,
      }, 429)
    }
    // Generic friendly error — never expose the underlying provider's HTML
    // error page (e.g. Cerebras's Cloudflare WAF 403 challenge page) or
    // provider-specific status codes. Detailed providerOutcomes stay server-
    // side EXCEPT a sanitized copy (provider names + HTTP statuses + short
    // validation messages — no keys, no payloads) attached as `debug`, so
    // outages are diagnosable from a single production request. v5.29: the
    // error text matters — a bare 400 vs "tools_unsupported" are different
    // bugs and the former hid the Groq misconfiguration for weeks.
    const debugOutcomes = Array.isArray(err?.providerOutcomes)
      ? err.providerOutcomes.map(o => ({
          provider: o.name,
          status: o.status,
          http_status: o.http_status,
          error: String(o.error || '').replace(/sk-[A-Za-z0-9_-]+/g, '[redacted]').slice(0, 140) || undefined,
        }))
      : undefined
    return json({
      error: 'I hit a snag reaching the AI service. Please try again in a moment.',
      ...(debugOutcomes ? { debug: debugOutcomes } : {}),
    }, 503)
  }
}
