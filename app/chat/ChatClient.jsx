'use client'
import Link from 'next/link'
import { useState, useRef, useEffect, useCallback, useMemo } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { AnimatePresence, motion, useDragControls } from 'framer-motion'
import { IconSend, IconSpinner, IconCopy, IconCheck, IconChat, IconClose, IconUser, IconMoney, IconLightning, IconCode, IconBulb, IconBook, IconTool, IconGlobe, IconSearch, IconCompass, IconPaperclip, IconDownload, IconLock, IconFile, IconChevronDown, IconChevronRight, IconCpu, IconMicrophone, IconSliders, IconSettings, IconCopy as IconClipboard, IconWrite, IconFilter, IconRobot, IconTarget, IconDatabase, IconStack, IconSpeaker, IconArrowLeft, IconArrowRight, IconCube, IconLink, IconStar, IconThumbsUp, IconThumbsDown, IconRefresh, IconBookmark, IconBookmarkFill, IconQuote, IconTrending, IconVideo, IconEdit, IconShare, IconClock, IconTrash, IconBlocks, IconDotsHorizontal, IconRefreshCw, IconInfo, IconSidebarToggle } from '@/components/Icons'
import BackButton from '@/components/BackButton'
import { useSessionTracker } from '@/lib/useSessionTracker'
import { usePlan } from '@/lib/usePlan'
import { supabasePublic } from '@/lib/supabase'
import { streamSSE } from '@/lib/sseClient'
import MarkdownRenderer from '@/components/MarkdownRenderer'
import UserAvatar from '@/components/UserAvatar'
import KivoraAgentTrace from './components/KivoraAgentTrace'

import SidebarSearchHub from '@/components/SidebarSearchHub'
import ArtifactViewer from '@/components/ArtifactViewer'
import CodePreviewCard from '@/components/CodePreviewCard'
import VoiceSettings from '@/components/VoiceSettings'
import { useVoiceTTS } from '@/hooks/useVoiceTTS'
import { useTranslation } from '@/components/LanguageProvider'
import DeleteConfirmCard from '@/components/DeleteConfirmCard'
import ConfirmDialog from '@/components/ConfirmDialog'
import { showFeedback } from '@/components/FeedbackToast'
import { stripMarkdown } from '@/lib/stripMarkdown'
import { reportClientError } from '@/lib/reportClientError'
import dynamic from 'next/dynamic'
import { ComingSoonCard } from '@/components/ComingSoonPopup'
import ChatNoticeCard from '@/components/ChatNoticeCard'
import { parseActionSegments } from '@/lib/actionTags'
import AIActionCard from '@/components/chat/AIActionCard'
import Lightbox from '@/components/Lightbox'
import { createPortal } from 'react-dom'
import { authFetch } from '@/lib/authFetch'
import { pickQuoteSource, workspaceFilename, rerunTruncation, replyChipExcerpt, buildReplyContext, mentionLabel, splitUserQuote, canEditMessage, editMessageSource } from '@/lib/messageActions'
import { closeUnclosedFences } from '@/lib/textRepair'

// v5.11 — Live Terminal restored (client-only; xterm touches DOM)
const XTerminal = dynamic(() => import('@/components/XTerminal'), { ssr: false })
const WorkspacePanel = dynamic(() => import('@/components/chat/WorkspacePanel'), { ssr: false })
// v5.28 — workspace file listing inside the Live Terminal drawer
const TerminalWorkspace = dynamic(() => import('@/components/chat/TerminalWorkspace'), { ssr: false })



// v5.30.32 — ctx: model context window in tokens (real specs: all four run
// 131,072 on Groq; the Vision tag already said 131K) — powers the quota
// card's context-usage bar.
// v5.30.33 — QUOTA_PRICING: reference unit rates for the quota card's cost
// math (per the product spec): Input $0.15 / 1M tokens, Output $0.60 / 1M
// tokens, labelled "Estimated at off-peak rates" in the card. Amount =
// (tokens / 1,000,000) × price.
const QUOTA_PRICING = { inputPerM: 0.15, outputPerM: 0.6 }
const MODELS = [
  { id: 'openai/gpt-oss-120b', name: 'Nova 3', tag: 'Premium · Detailed', short: 'Nova 3', pro: false, Icon: IconStack, tint: '#10a37f', ctx: 131072 },
  { id: 'openai/gpt-oss-20b', name: 'Nova 1.9', tag: 'Free · Fast', short: 'Nova 1.9', pro: false, Icon: IconLightning, tint: '#38bdf8', ctx: 131072 },
  { id: 'qwen/qwen3.8-27b', name: 'Nova Vision', tag: 'Multimodal · 131K', short: 'Vision', pro: false, Icon: IconCube, tint: '#615CED', ctx: 131072 },
]

// Reasoning / specialty models — shown in the selectors with a Pro badge;
// the API rejects them for non-Pro plans (server-side gate).
const EXTRA_MODELS = [
  { id: 'deepseek-r1-distill-llama-70b', name: 'DeepSeek R1', tag: 'Reasoning · Pro', short: 'R1', pro: true, Icon: IconRobot, tint: '#4D6BFE', ctx: 131072 },
]

const ALL_MODELS = [...MODELS, ...EXTRA_MODELS]

const EFFORT_LEVELS = [
  { level: 'low', label: 'Low', desc: 'Faster responses, less depth' },
  { level: 'medium', label: 'Medium', desc: 'Balanced speed and depth' },
  { level: 'high', label: 'High', desc: 'Longer, more thorough responses' },
]

const DEFAULT_MODEL = 'openai/gpt-oss-120b'

const ALLOWED_TEXT_EXTENSIONS = ['.txt', '.md', '.json', '.csv', '.js', '.py', '.ts', '.jsx', '.tsx', '.css', '.html', '.sql']
const ALLOWED_IMAGE_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.gif', '.webp']
const MAX_FILE_SIZE = 10 * 1024 * 1024 // 10MB

// Morphing brand mark shapes — stroke-based, matching platform icon language (1.25 stroke, round caps)
// All use viewBox="0 0 32 32" with stroke="currentColor"
// Shape 0 (chat bubble) is the resting form — same icon as the sidebar nav link for the AI chat page
const MORPH_SHAPES = [
  // 0: Chat bubble — the sidebar nav icon for AI chat (resting form)
  <g key="chat" stroke="currentColor" strokeWidth="1.25" strokeLinejoin="round" strokeLinecap="round" fill="none">
    <path d="M4 6a2 2 0 012-2h20a2 2 0 012 2v14a2 2 0 01-2 2h-10l-6 6v-6H6a2 2 0 01-2-2V6z" />
    <path d="M10 12h12M10 17h6" />
  </g>,
  // 1: Open book — learning / knowledge
  <g key="book" stroke="currentColor" strokeWidth="1.25" strokeLinejoin="round" strokeLinecap="round" fill="none">
    <path d="M4 5.5h6a4 4 0 014 4v14a3 3 0 00-3-3H4z" />
    <path d="M28 5.5h-6a4 4 0 00-4 4v14a3 3 0 013-3h7z" />
  </g>,
  // 2: Stacked blocks — building / SaaS
  <g key="blocks" stroke="currentColor" strokeWidth="1.25" strokeLinejoin="round" strokeLinecap="round" fill="none">
    <rect x="6" y="4" width="8" height="8" rx="2" />
    <rect x="18" y="4" width="8" height="8" rx="2" />
    <rect x="6" y="16" width="20" height="8" rx="2" />
  </g>,
  // 3: Neural node — AI intelligence
  <g key="node" stroke="currentColor" strokeWidth="1.25" strokeLinejoin="round" strokeLinecap="round" fill="none">
    <circle cx="16" cy="8" r="3.5" />
    <circle cx="7" cy="24" r="3" />
    <circle cx="25" cy="24" r="3" />
    <line x1="16" y1="11.5" x2="7" y2="21" />
    <line x1="16" y1="11.5" x2="25" y2="21" />
    <line x1="7" y1="24" x2="25" y2="24" />
  </g>,
  // 4: Stacked layers — composition / depth
  <g key="layers" stroke="currentColor" strokeWidth="1.25" strokeLinejoin="round" strokeLinecap="round" fill="none">
    <polygon points="16,4 4,10 16,16 28,10" />
    <polyline points="4,16 16,22 28,16" />
    <polyline points="4,22 16,28 28,22" />
  </g>,
]

const FOCUS_MODES = [
  { id: 'All', labelKey: 'chat.focus.all', descKey: 'chat.focus.all.desc', Icon: IconSearch, tint: '#4a7fb5' },
  { id: 'Academic', labelKey: 'chat.focus.academic', descKey: 'chat.focus.academic.desc', Icon: IconBook, tint: '#a855f7' },
  { id: 'Writing', labelKey: 'chat.focus.writing', descKey: 'chat.focus.writing.desc', Icon: IconWrite, tint: '#00C9A7' },
  { id: 'Math', labelKey: 'chat.focus.math', descKey: 'chat.focus.math.desc', Icon: IconTarget, tint: '#facc15' },
  { id: 'Code', labelKey: 'chat.focus.code', descKey: 'chat.focus.code.desc', Icon: IconCode, tint: '#4ade80' },
]

const PRO_MODES = [
  { id: 'reasoning', labelKey: 'chat.focus.reasoning', descKey: 'chat.focus.reasoning.desc', Icon: IconBulb, tint: '#FF3366' },
  { id: 'prosearch', labelKey: 'chat.focus.prosearch', descKey: 'chat.focus.prosearch.desc', Icon: IconGlobe, tint: '#2AABEE' },
]

// v5.30.52 — Hybrid Agent mode pills (mockup bottom bar, exact labels and
// order). REAL behavior: each id maps to a FOCUS_PROMPTS entry in
// lib/systemPrompt.js injected through the same focusMode plumbing the
// toolbar dropdown uses. Tapping the active pill clears back to 'All'.
const AGENT_MODES = [
  { id: 'Fullstack', labelKey: 'chat.agent_modes.fullstack', Icon: IconStack },
  { id: 'Writing', labelKey: 'chat.agent_modes.writing', Icon: IconWrite },
  { id: 'Data', labelKey: 'chat.agent_modes.data', Icon: IconTrending },
  { id: 'PPT', labelKey: 'chat.agent_modes.ppt', Icon: IconVideo },
]

// v5.30.52 — Context Tagger: the selected workspace files ride the message
// as [File: name] blocks (the format the API and model already parse from
// the upload path). Pure + suite-eval'd: per-file and total caps keep a
// multi-file tag from flooding the model's context window; binary files
// (isBase64) are attached by reference only.
const CTX_FILE_CAP = 80000   // per-file characters inlined into the prompt
const CTX_TOTAL_CAP = 160000 // combined budget across all tagged files

function buildContextPrefix(files, contents) {
  if (!Array.isArray(files) || files.length === 0) return ''
  let total = 0
  const blocks = []
  for (const f of files) {
    if (!f || typeof f.name !== 'string' || !f.name) continue
    const raw = typeof contents?.[f.path] === 'string' ? contents[f.path] : ''
    if (!raw) {
      blocks.push(`[File: ${f.name}]\n(binary or unreadable file — attached by reference only)`)
      continue
    }
    let body = raw
    if (body.length > CTX_FILE_CAP) body = body.slice(0, CTX_FILE_CAP) + '\n…[truncated]'
    if (total + body.length > CTX_TOTAL_CAP) body = body.slice(0, Math.max(0, CTX_TOTAL_CAP - total)) + '\n…[truncated]'
    total += body.length
    blocks.push(`[File: ${f.name}]\n${body}`)
  }
  return blocks.length ? blocks.join('\n\n') + '\n\n' : ''
}

function fmtCtxSize(n) {
  if (!Number.isFinite(n) || n == null) return ''
  if (n >= 1048576) return `${(n / 1048576).toFixed(1)}MB`
  if (n >= 1024) return `${(n / 1024).toFixed(1)}KB`
  return `${n}B`
}

// ── Message normalization (crash defense) ──
// chat_sessions rows written by older/legacy code paths can carry messages
// (or per-message artifacts / opportunityCards) as JSON strings or objects
// instead of arrays. Rendering those crashed the whole chat page with
// "g.map is not a function". Coerce every field to its render-safe shape.
//
// Item-level defense: even a VALID array can carry garbage items (e.g.
// artifacts: [null, "leak"]) — the render path calls artifact.type.toUpperCase()
// and reads opp.url, which throws on non-objects. Filter to clean objects.
function sanitizeArtifactsList(v) {
  if (!Array.isArray(v)) return null
  const out = v
    .filter(a => a && typeof a === 'object' && !Array.isArray(a))
    .map(a => ({
      ...a,
      type: typeof a.type === 'string' ? a.type : 'unknown',
      title: typeof a.title === 'string' ? a.title : '',
    }))
  return out.length ? out : null
}

function sanitizeOpportunityCardsList(v) {
  if (!Array.isArray(v)) return null
  const out = v
    .filter(o => o && typeof o === 'object' && !Array.isArray(o))
    .map(o => ({
      ...o,
      title: typeof o.title === 'string' ? o.title : '',
      url: typeof o.url === 'string' ? o.url : '#',
    }))
  return out.length ? out : null
}

function normalizeMessage(m) {
  if (!m || typeof m !== 'object' || Array.isArray(m)) return null
  const msg = { ...m }
  if (typeof msg.content !== 'string') {
    if (msg.content == null) msg.content = ''
    else if (typeof msg.content === 'object') {
      try { msg.content = JSON.stringify(msg.content) } catch { msg.content = String(msg.content) }
    } else msg.content = String(msg.content)
  }
  for (const key of ['artifacts', 'opportunityCards']) {
    const v = msg[key]
    if (v == null) { delete msg[key]; continue }
    let arr = v
    if (!Array.isArray(v)) {
      // Legacy rows sometimes stored the array as a JSON string — repair it
      let parsed = null
      if (typeof v === 'string' && v.trim()) {
        try { parsed = JSON.parse(v) } catch {}
      }
      arr = Array.isArray(parsed) ? parsed : null
    }
    const clean = key === 'artifacts' ? sanitizeArtifactsList(arr) : sanitizeOpportunityCardsList(arr)
    if (clean) msg[key] = clean
    else delete msg[key]
  }
  // v5.30.48 — hydrate the persisted incomplete marker (stored rows), so a
  // cut-off artifact shows its Graceful Pause card after a reload too.
  // Shape-guarded: drifted rows drop the key instead of crashing.
  if (msg.artifactIncomplete != null) {
    if (typeof msg.artifactIncomplete === 'object' && !Array.isArray(msg.artifactIncomplete)) {
      msg.artifactIncomplete = {
        type: String(msg.artifactIncomplete.type || 'unknown'),
        title: String(msg.artifactIncomplete.title || ''),
        reason: String(msg.artifactIncomplete.reason || 'cut-off'),
      }
    } else delete msg.artifactIncomplete
  }
  // v5.30.49 — reasoning transcript + graceful-stop / deploy-failure
  // markers saved with the message. Same shape-guard discipline: a drifted
  // row drops the key instead of crashing the chat page.
  if (msg.reasoning != null) {
    if (typeof msg.reasoning === 'string' && msg.reasoning.trim()) msg.reasoning = msg.reasoning.slice(0, 8000)
    else delete msg.reasoning
  }
  if (msg.generationStopped != null) {
    if (msg.generationStopped === true) msg.stopReason = typeof msg.stopReason === 'string' ? msg.stopReason.slice(0, 20) : 'provider'
    else delete msg.generationStopped
  }
  if (msg.deployFailed != null) {
    if (typeof msg.deployFailed === 'object' && !Array.isArray(msg.deployFailed)) {
      msg.deployFailed = {
        reason: String(msg.deployFailed.reason || 'deploy failed').slice(0, 120),
        timedOut: msg.deployFailed.timedOut === true,
      }
    } else delete msg.deployFailed
  }
  // v5.30.52 — Context Tagger: tagged file names saved with the user message
  // (display-only metadata for the blue @ chips). Shape-guarded like every
  // saved-message key: a drifted row drops the key instead of crashing.
  if (msg.contextFiles != null) {
    if (Array.isArray(msg.contextFiles)) {
      const names = msg.contextFiles.map(n => (typeof n === 'string' ? n.slice(0, 120) : null)).filter(Boolean)
      if (names.length > 0 && names.length <= 10) msg.contextFiles = names
      else delete msg.contextFiles
    } else delete msg.contextFiles
  }
  // v5.30.50 — hydrate the persisted task ledger (checkpoint steps the
  // task board renders). Shape-guarded like every saved-message key.
  if (msg.checkpoint != null) {
    if (typeof msg.checkpoint === 'object' && !Array.isArray(msg.checkpoint) && Array.isArray(msg.checkpoint.steps)) {
      const steps = msg.checkpoint.steps.slice(0, 20).map(s => (s && typeof s === 'object' && !Array.isArray(s)) ? {
        seq: Number(s.seq) || 0,
        tool: String(s.tool || 'step').slice(0, 40),
        ok: s.ok !== false,
        note: String(s.note || '').slice(0, 160),
      } : null).filter(Boolean)
      if (steps.length > 0) {
        msg.checkpoint = { steps, total: Number(msg.checkpoint.total) || steps.length }
      } else delete msg.checkpoint
    } else delete msg.checkpoint
  }
  // v5.55 — hydrate the persisted agent trace with the same shape guard.
  if (msg.trace != null) {
    const ok = typeof msg.trace === 'object' && !Array.isArray(msg.trace)
      && (Number(msg.trace.toolsUsed) > 0
        || (msg.trace.sections && Array.isArray(msg.trace.sections.actionsTaken) && msg.trace.sections.actionsTaken.length > 0))
    if (!ok) delete msg.trace
  }
  // v5.30.45 — durable image refs (chat-images Storage bucket) saved in
  // chat_sessions render exactly like live-generated images after a reload
  // or session switch. The base64 copy is gone; the URL is the truth.
  if (msg.image && typeof msg.image === 'object' && typeof msg.image.url === 'string' && msg.image.url) {
    msg.isImage = true
    msg.imageUrl = msg.image.url
    msg.imagePrompt = typeof msg.image.prompt === 'string' ? msg.image.prompt : ''
    msg.imageSize = typeof msg.image.size === 'string' && msg.image.size ? msg.image.size : '1024x1024'
  }
  return msg
}

function normalizeMessages(list) {
  if (Array.isArray(list)) return list.map(normalizeMessage).filter(Boolean)
  if (typeof list === 'string' && list.trim()) {
    try {
      const parsed = JSON.parse(list)
      if (Array.isArray(parsed)) return normalizeMessages(parsed)
    } catch {}
  }
  return []
}

function groupByDate(sessions) {
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const yesterday = new Date(today - 86400000)
  const weekAgo = new Date(today - 7 * 86400000)

  const groups = { today: [], yesterday: [], week: [], older: [] }

  sessions.forEach(s => {
    const d = new Date(s.updated_at || s.created_at)
    if (d >= today) groups.today.push(s)
    else if (d >= yesterday) groups.yesterday.push(s)
    else if (d >= weekAgo) groups.week.push(s)
    else groups.older.push(s)
  })

  const result = []
  if (groups.today.length) result.push({ labelKey: 'chat.date.today', sessions: groups.today })
  if (groups.yesterday.length) result.push({ labelKey: 'chat.date.yesterday', sessions: groups.yesterday })
  if (groups.week.length) result.push({ labelKey: 'chat.date.this_week', sessions: groups.week })
  if (groups.older.length) result.push({ labelKey: 'chat.date.older', sessions: groups.older })
  return result
}

// ── v5.18 session meta mirror (rename / pin) ────────────────────
// Device-local store for conversation titles and pins. The DB write is
// attempted first (chat_sessions.title / .pinned once
// chat-session-meta-migration.sql has run); this mirror guarantees the
// features work even before that migration lands on the database.
const CHAT_META_KEY = 'kivora:chat-session-meta'
function readChatMeta() {
  try { return JSON.parse(localStorage.getItem(CHAT_META_KEY) || '{}') || {} } catch { return {} }
}
function writeChatMeta(meta) {
  try { localStorage.setItem(CHAT_META_KEY, JSON.stringify(meta)) } catch {}
}

// ── Instrumented messages-state writer ─────────────────────────
// Three rounds of static analysis proved every setMessages site produces
// an array, yet production still crashed with "g.map is not a function" /
// "e is not iterable" — meaning the messages state slot itself received a
// non-array from somewhere invisible. This wrapper does two things:
//   1. SELF-HEALS: any non-array value written to the messages state
//      (direct or returned from an updater, including a poisoned `prev`
//      handed back by React) is coerced to [] — the crash becomes
//      impossible regardless of the source.
//   2. NAMES THE CULPRIT: the writer's captured stack + a snippet of the
//      poisoned value is posted to /api/client-errors (once per shape),
//      so the exact offending call site lands on the server.
const POISON_REPORTED = new Set()

function reportMessagesPoison(value, via, writerStack) {
  try {
    const shape = Object.prototype.toString.call(value)
    if (POISON_REPORTED.has(shape + via)) return
    POISON_REPORTED.add(shape + via)
    let snippet = ''
    try { snippet = JSON.stringify(value)?.slice(0, 500) || String(value).slice(0, 500) } catch { snippet = String(value).slice(0, 500) }
    reportClientError({
      message: `messages-state-poison via=${via} shape=${shape}`,
      stack: `writer-stack:\n${writerStack || 'n/a'}\n\npoison-value: ${snippet}`,
    })
  } catch {}
}

function makeSafeMessagesSetter(rawSet) {
  return function setMessages(value) {
    const writerStack = new Error('setMessages writer').stack
    if (typeof value === 'function') {
      // Updater form — guard both the incoming prev and the returned next
      rawSet((prev) => {
        if (!Array.isArray(prev)) {
          reportMessagesPoison(prev, 'updater-prev', writerStack)
          prev = []
        }
        let next
        try { next = value(prev) } catch (err) {
          reportMessagesPoison({ threw: String(err?.message) }, 'updater-threw', writerStack)
          throw err
        }
        if (!Array.isArray(next)) {
          reportMessagesPoison(next, 'updater-out', writerStack)
          return []
        }
        return next
      })
      return
    }
    if (!Array.isArray(value)) {
      reportMessagesPoison(value, 'direct', writerStack)
      rawSet([])
      return
    }
    rawSet(value)
  }
}

// ── Image generation placeholder — v5.15 premium redesign ──
// Shown while the server runs the generate_image tool (status SSE event).
// Mirrors the finished AI-image card's design language (gradient accent
// frame, dark canvas) so the transition loading → image is seamless:
// the shimmer collapses into the very frame the picture lands in.
// Layers: breathing accent frame → drifting aurora glow → diagonal
// light sweep → pulsing spark badge → cycling stage copy → progress hairline.
const IMAGE_GEN_STAGES = ['Composing the scene', 'Painting the details', 'Refining the light']

function ImageGeneratingCard() {
  const [stage, setStage] = useState(0)
  useEffect(() => {
    const t = setInterval(() => setStage(s => (s + 1) % IMAGE_GEN_STAGES.length), 3400)
    return () => clearInterval(t)
  }, [])
  return (
    <div className="flex justify-start">
      <div
        className="image-gen-frame w-full max-w-md rounded-2xl p-[1px] bg-gradient-to-br from-[#FF3366]/45 via-[#FF3366]/10 to-white/[0.05]"
        data-image-generating="true"
      >
        <div className="relative overflow-hidden rounded-2xl bg-[#0d0d0d] border border-white/[0.04]">
          <div className="relative h-44 flex flex-col items-center justify-center gap-4">
            {/* drifting aurora */}
            <div className="image-gen-aurora absolute inset-0" aria-hidden="true" />
            {/* diagonal light sweep */}
            <div className="image-gen-sweep absolute inset-0" aria-hidden="true" />
            {/* spark badge */}
            <div className="relative z-10 w-14 h-14 rounded-2xl bg-[#FF3366]/10 border border-[#FF3366]/35 flex items-center justify-center shadow-[0_0_28px_-6px_rgba(255,51,102,0.55)]">
              <div className="image-gen-pulse flex items-center justify-center">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="#FF3366">
                  <path d="M12 2l1.8 6.2L20 10l-6.2 1.8L12 18l-1.8-6.2L4 10l6.2-1.8L12 2z" />
                </svg>
              </div>
            </div>
            {/* stage copy */}
            <div className="relative z-10 text-center px-8">
              <p className="text-[13px] font-semibold text-white tracking-tight">
                {IMAGE_GEN_STAGES[stage]}
                <span className="image-gen-dots" aria-hidden="true" />
              </p>
              <p className="text-[11px] text-[#737373] mt-1">Crafting in high definition: this usually takes a few seconds</p>
            </div>
            {/* progress hairline */}
            <div className="relative z-10 h-[3px] w-44 rounded-full bg-white/[0.07] overflow-hidden">
              <div className="image-gen-progress h-full w-1/3 rounded-full bg-gradient-to-r from-transparent via-[#FF3366] to-transparent" />
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

// ── v5.30.50 Reasoning block (Hybrid Agent UI mockup, block 1) ──
// The model's planning text (<think>/<thought> blocks, peeled off the
// stream server-side) and generic tool activity render as the mockup's
// reasoning CARD: #141414 surface, white/10 border, red left edge on the
// header button, transcript lines as step rows (green check for finished
// lines, red spinner + typing-dots for the live one). Open while the turn
// streams ('Thinking process...'), collapsed to 'View reasoning process'
// after the answer (v5.30.49 behavior kept). Exec tools and image
// generation keep their dedicated surfaces (terminal card / shimmer).
function ReasoningBlock({ text, streaming, tool }) {
  const [open, setOpen] = useState(!!streaming)
  useEffect(() => {
    if (streaming) setOpen(true)
  }, [streaming])
  const transcript = String(text || '')
  const hasText = !!transcript.trim()
  if (!hasText && !tool) return null
  // Transcript lines become mockup step rows; keep the tail (the newest
  // steps matter most) so a long chain-of-thought can't flood the card.
  const lines = hasText ? transcript.split('\n').map(l => l.trim()).filter(Boolean) : []
  const shown = lines.slice(-8)
  return (
    <div className="mb-1.5 max-w-full" data-reasoning-block={streaming ? 'live' : 'done'}>
      <div className="turn show bg-[#0c0c0c] rounded-2xl overflow-hidden w-full shadow-lg shadow-black/40">
        <button
          onClick={() => setOpen(o => !o)}
          className="w-full flex items-center justify-between p-3.5 hover:bg-white/5 transition-colors border-l-2 border-red-500 cursor-pointer"
          data-reasoning-toggle="true"
        >
          <div className="flex items-center gap-3 min-w-0">
            {streaming ? (
              <>
                <svg className="animate-spin shrink-0" width="16" height="16" viewBox="0 0 24 24" fill="none" data-reasoning-spinner="true">
                  <circle cx="12" cy="12" r="9" stroke="#404040" strokeWidth="2.5" />
                  <path d="M21 12a9 9 0 0 0-9-9" stroke="#ef4444" strokeWidth="2.5" strokeLinecap="round" />
                </svg>
                <span className="text-[13px] font-medium text-gray-300 truncate">{tool ? `Working · ${tool}` : 'Thinking process...'}</span>
              </>
            ) : (
              <>
                <svg className="shrink-0" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#ef4444" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 2l1.8 6.2L20 10l-6.2 1.8L12 18l-1.8-6.2L4 10l6.2-1.8L12 2z" />
                </svg>
                <span className="text-[13px] font-medium text-gray-300">View reasoning process</span>
              </>
            )}
          </div>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-gray-500 transition-transform duration-300 shrink-0" style={{ transform: open ? 'rotate(0deg)' : 'rotate(180deg)' }}>
            <polyline points="18 15 12 9 6 15" />
          </svg>
        </button>
        {open && hasText && (
          <div className="px-4 pb-4 pt-1 flex flex-col gap-3" data-reasoning-text="true">
            {shown.map((line, idx) => {
              const isActive = streaming && idx === shown.length - 1
              return isActive ? (
                <div key={idx} className="flex items-start gap-3">
                  <svg className="animate-spin shrink-0 mt-0.5" width="16" height="16" viewBox="0 0 24 24" fill="none">
                    <circle cx="12" cy="12" r="9" stroke="#404040" strokeWidth="2.5" />
                    <path d="M21 12a9 9 0 0 0-9-9" stroke="#ef4444" strokeWidth="2.5" strokeLinecap="round" />
                  </svg>
                  <p className="text-[13px] text-red-400 font-medium break-words min-w-0">
                    {line}
                    <span className="typing-dots" data-reasoning-pulse="true" />
                  </p>
                </div>
              ) : (
                <div key={idx} className="flex items-start gap-3 step-animate">
                  <svg className="shrink-0 mt-0.5" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#22c55e" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                    <polyline points="22 4 12 14.01 9 11.01" />
                  </svg>
                  <p className="text-[13px] text-gray-300 font-medium break-words min-w-0">{line}</p>
                </div>
              )
            })}
            {lines.length > shown.length && (
              <p className="text-[12px] text-gray-500">+{lines.length - shown.length} earlier steps</p>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

// ── v5.30.50 Hybrid Agent components (mockup blocks 2/3a/3b/4/5) ──
// Every block renders ONLY when its real data exists — the mockup's
// timed `.turn` reveal becomes data-driven mounting; `turn show` at
// mount keeps the fadeIn, display:none never applies.

// Block 2 — Replit task board. Data: the recorder checkpoint ledger
// (persisted msg.checkpoint.steps, merged server-side) or the live
// status-event pipeline while the turn streams.
function AgentTaskBoard({ tasks, streaming, total }) {
  const list = Array.isArray(tasks) ? tasks.filter(s => s && typeof s === 'object') : []
  if (list.length === 0) return null
  const activeCount = list.filter(s => s.active).length
  const okCount = list.filter(s => s.ok && !s.active).length
  const badge = streaming
    ? `${activeCount} Active`
    : `${list.length} step${list.length === 1 ? '' : 's'}`
  const grandTotal = Number(total) || list.length
  return (
    <div className="mb-1.5 max-w-full turn show" data-task-board={streaming ? 'live' : 'done'}>
      <div className="bg-[#0c0c0c] rounded-2xl p-4 shadow-lg shadow-black/40">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-[13px] font-semibold text-white flex items-center gap-2">
            <svg className="shrink-0" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#ef4444" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="7" height="7" /><rect x="14" y="3" width="7" height="7" /><rect x="14" y="14" width="7" height="7" /><rect x="3" y="14" width="7" height="7" /></svg>
            Project Tasks
          </h3>
          <span className="text-[10px] bg-red-500/10 text-red-500 px-2 py-0.5 rounded border border-red-500/20">{badge}</span>
        </div>
        <div className="flex gap-2 task-scroll pb-2">
          {list.slice(-8).map((s, idx) => {
            const label = s.active ? 'Active' : (s.ok ? 'Ready' : 'Failed')
            const labelColor = s.active ? 'text-red-400' : (s.ok ? 'text-green-400' : 'text-red-400')
            const progress = s.active && grandTotal > 0 ? Math.min(100, Math.max(8, Math.round(((Number(s.seq) || idx + 1) / grandTotal) * 100))) : null
            return (
              <div key={idx} className={`task-card w-40 bg-[#1a1a1a] border border-white/5 rounded-xl p-3 ${(!s.ok && !s.active) ? 'opacity-60' : ''}`}>
                <div className="flex items-center justify-between mb-2">
                  <span className={`text-[10px] font-bold uppercase tracking-wider ${labelColor}`}>{label}</span>
                  {s.active ? (
                    <svg className="animate-spin" width="12" height="12" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9" stroke="#404040" strokeWidth="2.5" /><path d="M21 12a9 9 0 0 0-9-9" stroke="#ef4444" strokeWidth="2.5" strokeLinecap="round" /></svg>
                  ) : s.ok ? (
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#22c55e" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" /><polyline points="22 4 12 14.01 9 11.01" /></svg>
                  ) : (
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-gray-500"><circle cx="12" cy="12" r="10" strokeDasharray="4 4" /></svg>
                  )}
                </div>
                <p className="text-[12px] font-medium text-white leading-tight break-words">{s.tool}</p>
                {s.note && <p className="text-[10px] text-gray-500 mt-1 leading-snug break-words line-clamp-2">{s.note}</p>}
                {progress != null && (
                  <div className="mt-2 h-1 w-full bg-white/10 rounded-full overflow-hidden">
                    <div className="h-full bg-red-500 transition-all duration-500" style={{ width: `${progress}%` }} />
                  </div>
                )}
              </div>
            )
          })}
        </div>
        {okCount > 0 && streaming && (
          <p className="text-[10px] text-gray-500 mt-1">{okCount} completed so far</p>
        )}
      </div>
    </div>
  )
}

// Block 3a — Bolt terminal (inline). Data: the real exec lifecycle events
// (code → output → exit code) for the live turn; the honest compact
// summary from the persisted flags after a reload. The full Live Terminal
// drawer keeps its auto-switch behavior — this card is the in-conversation
// record so the flow can switch back to cards/text seamlessly.
function AgentTerminalCard({ lines, running, lang }) {
  if (!running && (!Array.isArray(lines) || lines.length === 0)) return null
  return (
    <div className="mb-1.5 max-w-full turn show" data-agent-terminal="true">
      <div className="bg-[#0c0c0c] rounded-2xl overflow-hidden font-mono text-[11px] shadow-lg shadow-black/40">
        <div className="bg-[#1a1a1a] px-3 py-2 flex items-center gap-2 border-b border-white/5">
          <svg className="shrink-0" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: '#a3a3a3' }}><polyline points="4 17 10 11 4 5" /><line x1="12" y1="19" x2="20" y2="19" /></svg>
          <span className="text-gray-400 font-semibold">Terminal</span>
        </div>
        <div className="p-3 text-gray-400 leading-loose max-h-44 overflow-y-auto">
          {(lines || []).slice(-9).map((l, idx) => l.active ? (
            <div key={idx} className="text-red-500 flex items-center gap-1 mt-1">
              <svg className="animate-spin" width="12" height="12" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9" stroke="#404040" strokeWidth="2.5" /><path d="M21 12a9 9 0 0 0-9-9" stroke="#ef4444" strokeWidth="2.5" strokeLinecap="round" /></svg>
              {l.text}
              <span className="w-1.5 h-3 bg-gray-400 cursor-blink inline-block ml-1" />
            </div>
          ) : (
            <div key={idx} className="break-words">
              {l.ok && <span className="text-green-400">✓ </span>}
              {l.error ? <span className="text-red-500">{l.text}</span> : l.text}
            </div>
          ))}
          {running && lang && <span className="text-gray-500">({lang})</span>}
        </div>
      </div>
    </div>
  )
}

// Block 3b — Bolt file tree. Data: the real persistent workspace listing
// (/api/vfs — the same source the terminal drawer renders), fetched after
// a live exec auto-saves files server-side.
function AgentFileTree({ files }) {
  const list = Array.isArray(files) ? files.filter(f => f && f.path) : []
  if (list.length === 0) return null
  const shown = list.slice(0, 6)
  return (
    <div className="mb-1.5 max-w-full turn show" data-agent-files="true">
      <div className="bg-[#0c0c0c] rounded-2xl overflow-hidden shadow-lg shadow-black/40">
        <div className="px-3 py-2 flex items-center justify-between border-b border-white/5">
          <div className="flex items-center gap-2">
            <svg className="shrink-0" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: '#a3a3a3' }}><path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" /><polyline points="13 2 13 9 20 9" /></svg>
            <span className="text-[12px] font-medium text-gray-300">Files</span>
          </div>
          <span className="text-[10px] text-gray-500">{list.length} file{list.length === 1 ? '' : 's'}</span>
        </div>
        <div className="p-2 flex flex-col gap-0.5 text-[12px] font-mono text-gray-400">
          {shown.map((f, idx) => (
            <div key={idx} className="flex items-center gap-2 px-2 py-1 hover:bg-white/5 rounded cursor-pointer min-w-0">
              <svg className="shrink-0" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#ef4444" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="16 18 22 12 16 6" /><polyline points="8 6 2 12 8 18" /></svg>
              <span className="truncate min-w-0">{String(f.path).split('/').pop()}</span>
              {f.size > 0 && <span className="text-[10px] text-gray-500 ml-auto shrink-0">{f.size > 1024 ? `${(f.size / 1024).toFixed(1)} KB` : `${f.size} B`}</span>}
            </div>
          ))}
          {list.length > shown.length && (
            <div className="px-2 py-1 text-[10px] text-gray-500">+{list.length - shown.length} more in workspace</div>
          )}
        </div>
      </div>
    </div>
  )
}

// v5.30.50 — pure display diff between two artifact versions (module
// scope so tests can eval it). Prefix/suffix trim is O(n): the unchanged
// head/tail collapse and the middle is the replaced region — honest
// +/- counts without a full LCS on code that can be hundreds of KB.
function computeArtifactDiff(oldCode, newCode) {
  const a = String(oldCode || '').split('\n')
  const b = String(newCode || '').split('\n')
  let start = 0
  while (start < a.length && start < b.length && a[start] === b[start]) start++
  let endA = a.length - 1
  let endB = b.length - 1
  while (endA >= start && endB >= start && a[endA] === b[endB]) { endA--; endB-- }
  const removed = a.slice(start, endA + 1)
  const added = b.slice(start, endB + 1)
  return {
    removed,
    added,
    contextBefore: a.slice(Math.max(0, start - 2), start),
    contextAfter: a.slice(endA + 1, endA + 3),
    firstLine: Math.max(0, start - 2) + 1,
    same: removed.length === 0 && added.length === 0,
  }
}

// v5.30.50 — find the previous assistant artifact this one replaces (same
// title, earlier in the conversation, different code).
function findPrevArtifact(msgs, idx, artifact) {
  if (!artifact || typeof artifact.code !== 'string' || !artifact.code.trim()) return null
  const title = String(artifact.title || '')
  if (!Array.isArray(msgs)) return null
  for (let i = idx - 1; i >= 0; i--) {
    const m = msgs[i]
    if (!m || m.role !== 'assistant' || !Array.isArray(m.artifacts)) continue
    for (let j = m.artifacts.length - 1; j >= 0; j--) {
      const cand = m.artifacts[j]
      if (cand && typeof cand.code === 'string' && String(cand.title || '') === title && cand.code.trim()) return cand
    }
  }
  return null
}

// Block 4 — Cursor diff view. Real trigger: this turn's artifact replaces
// an earlier artifact with the same title. Accept keeps the new version
// and dismisses the review; Reject reruns the turn.
function ArtifactDiffCard({ title, diff, onAccept, onReject, canAct }) {
  if (!diff || diff.same) return null
  const CAP = 8
  const removedShown = diff.removed.slice(0, CAP)
  const addedShown = diff.added.slice(0, CAP)
  const addedTotal = diff.added.length
  const removedTotal = diff.removed.length
  return (
    <div className="mb-1.5 max-w-full turn show" data-artifact-diff="true">
      <div className="bg-[#0c0c0c] rounded-2xl overflow-hidden shadow-lg shadow-black/40">
        <div className="px-3 py-2 bg-[#1a1a1a] flex items-center justify-between border-b border-white/5">
          <div className="flex items-center gap-2 min-w-0">
            <svg className="shrink-0" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#ef4444" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="16 18 22 12 16 6" /><polyline points="8 6 2 12 8 18" /></svg>
            <span className="text-[12px] font-medium text-gray-300 font-mono truncate">{title || 'artifact'}</span>
          </div>
          <span className="text-[10px] text-gray-500 shrink-0 ml-2">+{addedTotal} -{removedTotal}</span>
        </div>
        <div className="p-3 font-mono text-[12px] leading-loose bg-[#0a0a0a] overflow-x-auto">
          {diff.contextBefore.map((line, idx) => (
            <div key={`cb${idx}`} className="text-gray-500 opacity-50 px-2 whitespace-pre">{line.length > 80 ? line.slice(0, 80) + '…' : line}</div>
          ))}
          {removedShown.map((line, idx) => (
            <div key={`r${idx}`} className="diff-line-remove px-2 text-red-300 whitespace-pre"><span className="opacity-50 mr-2">-</span>{line.length > 80 ? line.slice(0, 80) + '…' : line}</div>
          ))}
          {removedTotal > removedShown.length && <div className="px-2 text-gray-500 opacity-50">… {removedTotal - removedShown.length} more removed</div>}
          {addedShown.map((line, idx) => (
            <div key={`a${idx}`} className="diff-line-add px-2 text-green-300 whitespace-pre"><span className="opacity-50 mr-2">+</span>{line.length > 80 ? line.slice(0, 80) + '…' : line}</div>
          ))}
          {addedTotal > addedShown.length && <div className="px-2 text-gray-500 opacity-50">… {addedTotal - addedShown.length} more added</div>}
          {diff.contextAfter.map((line, idx) => (
            <div key={`ca${idx}`} className="text-gray-500 opacity-50 px-2 whitespace-pre">{line.length > 80 ? line.slice(0, 80) + '…' : line}</div>
          ))}
        </div>
        <div className="px-3 py-2 border-t border-white/5 flex items-center justify-end gap-2 bg-[#141414]">
          <button
            onClick={onReject}
            disabled={!canAct}
            className="px-3 py-1.5 bg-transparent hover:bg-white/5 text-gray-400 text-[11px] font-medium rounded transition-colors flex items-center gap-1 disabled:opacity-40 cursor-pointer"
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
            Reject
          </button>
          <button
            onClick={onAccept}
            disabled={!canAct}
            className="px-3 py-1.5 bg-green-500/10 hover:bg-green-500/20 border border-green-500/20 text-green-400 text-[11px] font-medium rounded transition-colors flex items-center gap-1 disabled:opacity-40 cursor-pointer"
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>
            Accept
          </button>
        </div>
      </div>
    </div>
  )
}

// Block 5 — Replit/Z.ai artifact preview. Real data: msg.artifacts (the
// saved artifact cards). HTML artifacts render a real sandboxed preview
// iframe; every other type gets the mockup's skeleton surface. The
// deploy-failure pill (v5.30.49) lives in the footer where the mockup
// puts its status line.
function ArtifactPreviewCard({ artifact, onOpen, deployFailed, onRetry, canRetry }) {
  const type = String(artifact?.type || 'unknown')
  const title = String(artifact?.title || '')
  const isHtml = type === 'html' && typeof artifact?.code === 'string' && artifact.code.trim()
  return (
    <div className="mb-1.5 max-w-full turn show" data-artifact-preview={type.toLowerCase()}>
      <div className="bg-[#0c0c0c] rounded-2xl overflow-hidden shadow-lg shadow-black/40">
        <div className="px-4 py-2.5 bg-[#1a1a1a] flex items-center justify-between border-b border-white/5">
          <div className="flex items-center gap-2 min-w-0">
            <svg className="shrink-0" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#ef4444" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="3" width="20" height="14" rx="2" ry="2" /><line x1="8" y1="21" x2="16" y2="21" /><line x1="12" y1="17" x2="12" y2="21" /></svg>
            <span className="text-[12px] font-medium text-gray-300 truncate">Live Preview: {title || type.toUpperCase()}</span>
          </div>
          <button
            onClick={onOpen}
            className="text-[11px] text-white bg-white/10 px-2 py-1 rounded hover:bg-white/20 transition-colors shrink-0 cursor-pointer"
          >
            Open
          </button>
        </div>
        {isHtml ? (
          <div className="h-32 overflow-hidden border-b border-white/5 bg-white relative">
            <iframe
              srcDoc={artifact.code}
              sandbox="allow-scripts"
              title={title || `${type} artifact preview`}
              className="w-[400%] h-[400%] origin-top-left scale-[0.25] border-0 pointer-events-none"
            />
          </div>
        ) : (
          <div className="h-32 bg-gradient-to-br from-gray-900 to-black flex items-center justify-center border-b border-white/5 relative">
            <div className="absolute top-4 left-4 w-8 h-8 rounded-full bg-red-500/20" />
            <div className="absolute top-4 left-14 h-2 w-20 bg-white/10 rounded" />
            <div className="text-center">
              <div className="w-24 h-2 bg-white/20 rounded mx-auto mb-2" />
              <div className="w-16 h-2 bg-white/10 rounded mx-auto" />
            </div>
          </div>
        )}
        <div className="px-4 py-3 flex items-center justify-between gap-2">
          {deployFailed ? (
            <span
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#0c0c0c] border border-white/10 text-[11px] text-gray-300 min-w-0"
              data-deploy-pill="true"
              title={deployFailed.timedOut
                ? 'Deployment timed out. The HTML artifact is saved, but the live preview could not be generated.'
                : 'The deployment failed, but the artifact is saved. Retry the turn to deploy again.'}
            >
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#ef4444" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" /><line x1="12" y1="9" x2="12" y2="13" /><line x1="12" y1="17" x2="12.01" y2="17" /></svg>
              <span className="truncate">Status: Deploy Failed{deployFailed.timedOut ? ' (timed out)' : ''}</span>
              <button
                onClick={onRetry}
                disabled={!canRetry}
                className="inline-flex items-center gap-1 font-medium text-white hover:text-white/80 disabled:opacity-50 transition-colors cursor-pointer shrink-0"
              >
                (Retry)
              </button>
            </span>
          ) : (
            <span className="text-[11px] text-gray-500 truncate min-w-0">{type.toUpperCase()} artifact{title ? ` · ${title}` : ''}</span>
          )}
          <button
            onClick={onOpen}
            className="text-[11px] font-medium text-white bg-white/10 px-3 py-1.5 rounded-lg hover:bg-white/20 transition-colors flex items-center gap-1 shrink-0 cursor-pointer"
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="18" cy="18" r="3" /><circle cx="6" cy="6" r="3" /><path d="M6 21V9a9 9 0 0 0 9 9" /></svg>
            Apply Changes
          </button>
        </div>
      </div>
    </div>
  )
}

// v5.30.15 — assistant text may carry pseudo-XML action blocks (<file
// type="json" title="…">…</file> and siblings — models spelling tool calls
// as visible text). Render those as system-action cards and everything else
// as markdown. Fenced code samples are never converted (lib/actionTags);
// during streaming an unclosed tag tail is hidden until its close arrives.
// ── v5.30.16 message action bar chrome (module scope: identical every row) ──
// v5.30.17 — bar buttons get an invisible expanded hit area (44px target on
// a 28px icon: `before:` pseudo extends the tap zone) and touch-action
// manipulation (no 300ms delay / double-tap-zoom interference on mobile).
const AB_HIT = "relative before:content-[''] before:absolute before:-inset-1.5 before:rounded-md [touch-action:manipulation]"
const AB_BTN = `w-7 h-7 flex items-center justify-center rounded-lg text-gray-500 hover:text-gray-300 hover:bg-white/[0.05] transition-colors disabled:opacity-40 ${AB_HIT}`
const AB_BTN_ACTIVE = `w-7 h-7 flex items-center justify-center rounded-lg text-gray-300 bg-white/[0.08] transition-colors ${AB_HIT}`

// v5.30.17 — sanitize a persisted feedback map (chat_sessions.feedback jsonb
// is keyed by message index as a STRING after a JSONB round-trip; indexes
// must also be revalidated against the loaded message count, since a rerun
// truncates the tail).
function normalizeFeedback(fb, msgs) {
  const max = Array.isArray(msgs) ? msgs.length : 0
  const out = {}
  if (fb && typeof fb === 'object' && !Array.isArray(fb)) {
    for (const [k, v] of Object.entries(fb)) {
      const idx = Number(k)
      if ((v === 'up' || v === 'down') && Number.isInteger(idx) && idx >= 0 && idx < max) out[idx] = v
    }
  }
  return out
}

// v5.30.20 — votes stored INSIDE the message objects (toggleFeedback embeds
// them in the messages jsonb — no migration needed). The index-keyed map is
// derived on load; the legacy maps (feedback column if it exists, device
// localStorage) fill gaps for votes taken before this change.
function deriveFeedbackFromMessages(msgs) {
  const out = {}
  if (Array.isArray(msgs)) {
    msgs.forEach((m, i) => {
      if (m && (m.feedback === 'up' || m.feedback === 'down')) out[i] = m.feedback
    })
  }
  return out
}

// v5.30.47 — display-side artifact guard: the server strips <artifact>
// blobs from new replies (they render as cards), but older saved messages
// still carry the raw blob — react-markdown does not render raw HTML, so
// the blob came out as a mangled wall instead of the card + viewer.
function stripArtifactBlocks(text) {
  if (!text || typeof text !== 'string') return text || ''
  return text
    .replace(/<artifact\s+type="\w+"\s+title="[^"]*">[\s\S]*?<\/artifact>/g, '')
    .replace(/<artifact\s+type="\w+"\s+title="[^"]*">[\s\S]*$/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function AssistantContent({ content, streaming }) {
  // v5.30.17 — self-healing render: a fence lost to a mid-stream drop (or a
  // partial reply saved by an older version, before the server polished on
  // interrupt) used to paint everything after it as code. Closing the fence
  // for DISPLAY is strictly better; the authoritative server reply replaces
  // the streamed buffer at done, and the janitor repairs the stored copy.
  const safeContent = useMemo(() => closeUnclosedFences(stripArtifactBlocks(content)), [content])
  const segments = useMemo(
    () => parseActionSegments(safeContent, { streaming }),
    [safeContent, streaming]
  )
  return (
    <>
      {segments.map((seg, si) =>
        seg.type === 'action' ? (
          <AIActionCard
            key={si}
            toolName={seg.toolName}
            title={seg.title}
            args={seg.args}
            rawJson={seg.rawJson}
            valid={seg.valid}
          />
        ) : (
          <MarkdownRenderer
            key={si}
            content={seg.text}
            streaming={streaming && si === segments.length - 1}
          />
        )
      )}
    </>
  )
}

export default function ChatClient() {
  // v5.17 — pending destructive action for the confirm card
  const [pendingDelete, setPendingDelete] = useState(null)
  const router = useRouter()
  const searchParams = useSearchParams()
  const [messages, setMessagesRaw] = useState([])
  const setMessages = useMemo(() => makeSafeMessagesSetter(setMessagesRaw), [setMessagesRaw])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  // Session ID is generated client-side only (in send()) — initializing
  // useState with crypto.randomUUID() would produce different values on
  // server vs client and throw a hydration error under React 19.
  const [sessionId, setSessionId] = useState('')
  const [copiedIndex, setCopiedIndex] = useState(null)
  // ── v5.30.16 message action bar state ──
  // msgFeedback: { [index]: 'up' | 'down' | null } — thumbs, persisted per
  //   session (chat_sessions.feedback, v5.30.17).
  // saveState:   { [index]: 'saving' | 'saved' | 'error' } — workspace save.
  const [msgFeedback, setMsgFeedback] = useState({})
  const [saveState, setSaveState] = useState({})
  // v5.30.17 — reply reference ("@-mention"): the message being replied to,
  // shown as a chip above the composer and prepended as blockquote context
  // on send. { index, excerpt }
  const [replyRef, setReplyRef] = useState(null)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [user, setUser] = useState(null)
  // v5.56 — stable auth-token getter. An inline arrow was passed as
  // getToken before: a new identity on every render made every effect
  // depending on it (workspace files load, terminal listing) re-fetch
  // forever — the Workspace panel was stuck in an infinite refresh loop.
  const getAuthToken = useCallback(async () => (user ? (await supabasePublic?.auth?.getSession())?.data?.session?.access_token || '' : ''), [user])
  // v5.22 — guest banner ("you're chatting as a guest") — dismissible, per-device
  const [guestBannerClosed, setGuestBannerClosed] = useState(() => {
    if (typeof window === 'undefined') return false
    try { return window.localStorage.getItem('kv_guest_banner_dismissed') === '1' } catch { return false }
  })
  const [effort, setEffort] = useState('low')
  const [showUpgrade, setShowUpgrade] = useState(null) // { name } — Pro model gate popup
  const [chatHistory, setChatHistory] = useState([])
  const [webSearch, setWebSearch] = useState(false)

  // Feature #54: Multi-Model Support
  const [model, setModel] = useState(DEFAULT_MODEL)
  const [modelDropdownOpen, setModelDropdownOpen] = useState(false)

  // Feature #6: File Upload
  const [attachedFile, setAttachedFile] = useState(null)
  const [attachedContent, setAttachedContent] = useState('')
  const [attachedIsImage, setAttachedIsImage] = useState(false)
  const fileInputRef = useRef(null)

  // v5.11 — attachment preview lightbox
  const [previewImage, setPreviewImage] = useState(null)

  // Feature: Voice Input
  const [isListening, setIsListening] = useState(false)
  const [voiceToast, setVoiceToast] = useState(null) // { type: 'error'|'info', message: string }
  const voiceToastTimer = useRef(null)
  const recognitionRef = useRef(null)

  // ── Voice TTS (Text-to-Speech) ──
  const tts = useVoiceTTS()
  // v5.27 — persistent agent workspace (files the AI saves live here)
  const [wsOpen, setWsOpen] = useState(false)
  // v5.52 — Memory Summary: floating 3-dot popover + per-action ghost
  // bottom sheet. v5.57 — presented in its own full-screen overlay.
  const [memPopOpen, setMemPopOpen] = useState(false)
  const [memSheetOpen, setMemSheetOpen] = useState(false)
  const [memSheetMounted, setMemSheetMounted] = useState(false)
  const [memSheetAction, setMemSheetAction] = useState(null) // 'how' | 'regen' | 'disable'
  // v5.53 — editing architecture: mode/target/draft drive the conditional
  // bottom text bar (hidden in view mode)
  const [memMode, setMemMode] = useState(null) // null (view) | 'edit' | 'add'
  const [memTarget, setMemTarget] = useState('about')
  const [memDraft, setMemDraft] = useState('')
  const [memSections, setMemSections] = useState({
    about: "You are a solo founder shipping Kivora, an AI workspace that bundles chat, files, research and planners. You prefer concise answers with a short 'why', you review work on Monday mornings, and you care that everything stays fast on mid-range laptops.",
    project: "Kivora's design system runs on near-black surfaces (#0a0a0a / #141414) with a red accent and rounded-2xl cards. Current focus: the chat composer and sidebar spacing polish; every UI change ships versioned and is verified against the baseline test grid.",
    workflow: "You start the day in /chat, pin the active conversation, keep context files in the Kivora Workspace, and run long jobs through Live Terminal. UI updates go out as v-numbered commits with a live capture before they are called done.",
  })
  const MEM_SECTIONS = [
    { id: 'about', label: 'About you' },
    { id: 'project', label: 'Kivora Project' },
    { id: 'workflow', label: 'Current Workflow' },
  ]
  // v5.57 — Memory Summary is a dedicated FULL-SCREEN overlay (Workspace
  // pattern): back button, floating 3-dot popover (Currency Card DNA) whose
  // rows open the per-action Ghost Bottom Sheet, conditional bottom text
  // bar. No longer a settings stack sub-page.
  const [memOverlayOpen, setMemOverlayOpen] = useState(false)
  function closeMemOverlay() {
    setMemOverlayOpen(false)
    setMemPopOpen(false)
    setMemMode(null)
    setMemDraft('')
  }
  // Escape exits active modes first (text bar → popover), then the overlay
  useEffect(() => {
    if (!memOverlayOpen) return
    function onKey(e) {
      if (e.key !== 'Escape') return
      if (memMode) { setMemMode(null); setMemDraft(''); return }
      if (memPopOpen) { setMemPopOpen(false); return }
      closeMemOverlay()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [memOverlayOpen, memMode, memPopOpen])
  function openMemSheet(action) {
    setMemSheetAction(action)
    setMemSheetOpen(true)
  }
  function commitMemBar() {
    const v = memDraft.trim()
    if (!v) return
    setMemSections(s => ({ ...s, [memTarget]: memMode === 'edit' ? v : `${s[memTarget]} ${v}` }))
    setMemMode(null)
    setMemDraft('')
  }
  const [ctxSheetMounted, setCtxSheetMounted] = useState(false) // v5.48 — Add Context ghost sheet latch

  function showVoiceToast(type, message) {
    if (voiceToastTimer.current) clearTimeout(voiceToastTimer.current)
    setVoiceToast({ type, message })
    voiceToastTimer.current = setTimeout(() => setVoiceToast(null), 4000)
  }

  // Feature: System Prompt Customization
  const [customSystemPrompt, setCustomSystemPrompt] = useState('')

  // Expandable chat bar states
  const [barExpanded, setBarExpanded] = useState(false)
  // v5.30.32 — tall editor: the widen toggle in the toolbar grows the
  // textarea to ~55% of the viewport so long drafts are actually writable.
  // The old bar had NO widen control — the only tall target was the send
  // button, which is why "widen" sent the message.  // v5.30.32 — per-turn quota card (portal-rendered, hush-pop pattern)
  const [quotaCard, setQuotaCard] = useState(null)
  const [focusMode, setFocusMode] = useState('All')
  const [focusDropdownOpen, setFocusDropdownOpen] = useState(false)
  const [proMode, setProMode] = useState(false)
  const [proModeType, setProModeType] = useState('reasoning') // 'reasoning' or 'prosearch'
  const [proTypeDropdownOpen, setProTypeDropdownOpen] = useState(false)
  const [modelChipDropdownOpen, setModelChipDropdownOpen] = useState(false)
  // v5.30.7 — sheet latch: once a menu has opened, its bottom sheet stays
  // mounted so the slide transition plays (same mount pattern as the Dev
  // tools Live Terminal in components/GlobalCodeRunner.jsx)
  const [focusSheetMounted, setFocusSheetMounted] = useState(false)
  const [proSheetMounted, setProSheetMounted] = useState(false)
  const [modelSheetMounted, setModelSheetMounted] = useState(false)

  // Chat sidebar search
  const [convSearch, setConvSearch] = useState('')

  // Morphing brand mark state
  const [morphIndex, setMorphIndex] = useState(0) // 0 = chat bubble (resting), settles on typing
  const [morphActive, setMorphActive] = useState(true)



  // Chat sidebar settings panel
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settingsStack, setSettingsStack] = useState(['root']) // Navigation stack: ['root'] | ['root', 'model'] | ['root', 'model', 'effort'] etc
  const [settingsCurrentPage, setSettingsCurrentPage] = useState('root')
  const [settingsSlideDir, setSettingsSlideDir] = useState('push') // 'push' | 'pop'
  // v5.33.0 — mockup completion: Usage tile (real balance + counts), Chat
  // History toggle (profiles.chat_history_enabled, honored by every save
  // path) and the Danger Zone clear-all-data flow.
  const [chatHistoryOn, setChatHistoryOn] = useState(true)
  const [creditsBalance, setCreditsBalance] = useState(null)
  const [creditsPlan, setCreditsPlan] = useState(null)
  const [usageStats, setUsageStats] = useState(null)
  const [confirmClearData, setConfirmClearData] = useState(false)
  const [settingsExportFormat, setSettingsExportFormat] = useState('md')
  const [settingsPromptSaved, setSettingsPromptSaved] = useState(false)
  const [settingsExported, setSettingsExported] = useState(false)
  // v5.30.44 — swipe-down-to-close for the settings sheet: drag is started
  // ONLY from the handle bar (dragListener false), so content scrolling and
  // inner interactions are untouched.
  const settingsDragControls = useDragControls()
  // v5.14 — long-press bubble action card (replaces the desktop-only hover
  // action row): { index, role, top, left, content, isImage, showExport }
  const [bubbleAction, setBubbleAction] = useState(null)
  const bubblePressRef = useRef({ timer: null, longFired: false, x: 0, y: 0 })

  // ── v5.18 session action card (long-press a conversation) ──
  // Same card design language as the delete-confirmation card, with four
  // options: Pin, Rename, Share, Delete. Meta (title/pinned) persists to
  // chat_sessions.title/pinned when those columns exist (see
  // chat-session-meta-migration.sql) and ALWAYS mirrors to localStorage so
  // rename/pin work today, device-locally, before the migration runs.
  const [sessionAction, setSessionAction] = useState(null) // { sid, title, pinned }
  const [sessionRenameMode, setSessionRenameMode] = useState(false)
  const [sessionRenameValue, setSessionRenameValue] = useState('')
  const [sessionMeta, setSessionMeta] = useState({})
  const sessionPressRef = useRef({ timer: null, longFired: false, x: 0, y: 0 })

  // ── Streaming presentation state ──
  // streaming: a reply is actively receiving SSE deltas (drives the typing
  // caret on the last message). imageGenerating: the server reported it is
  // running the generate_image tool (drives the shimmer placeholder card).
  const [streaming, setStreaming] = useState(false)
  const [imageGenerating, setImageGenerating] = useState(false)
  // v5.30.49 — live chain-of-thought + generic tool activity for the
  // Reasoning block (cleared the moment the turn settles; the persisted
  // transcript rides msg.reasoning afterwards). The ref mirror lets the
  // abort path preserve what already streamed without stale closures.
  const [liveReasoning, setLiveReasoning] = useState('')
  const liveReasoningRef = useRef('')
  const [liveToolName, setLiveToolName] = useState(null)
  // v5.30.50 — Hybrid Agent live surfaces for the streaming turn: task
  // cards (status events), the inline exec terminal (exec/done events)
  // and the workspace file listing (fetched after a live exec). Tasks and
  // exec hand over to their persisted equivalents when the turn settles;
  // files stay on the last row until the next send (no per-message
  // attribution exists — the card only claims the live truth).
  const [liveTasks, setLiveTasks] = useState([])
  const [liveExec, setLiveExec] = useState(null)
  // v5.55 — AgentTrace collector: accumulates REAL stream events into the
  // AgentTraceData contract (see components/KivoraAgentTrace.jsx header).
  // Mutable ref + tick counter: reasoning chunks arrive faster than
  // React state updates should; traceBump() schedules the re-render.
  const traceRef = useRef(null)
  const [traceTick, setTraceTick] = useState(0)
  const traceBump = () => setTraceTick(t => t + 1)
  const traceHasContent = t => !!(t && (Number(t.toolsUsed) > 0 || (t.sections && (
    (t.sections.actionsTaken || []).length || (t.sections.thoughts || []).length ||
    (t.sections.liveActivity || []).length || (t.sections.filesChanged || []).length ||
    (t.sections.todo || []).length))))
  // v5.55 — per-row trace: streaming rows read the live collector (only
  // once real agent activity exists); settled rows read msg.trace.
  const traceFor = (msg, streamingRow) => {
    void traceTick
    if (streamingRow) {
      const t = traceRef.current
      return t && traceHasContent(t) ? t : null
    }
    return msg.trace || null
  }
  const liveExecRef = useRef(null)
  useEffect(() => { liveExecRef.current = liveExec }, [liveExec])
  const [liveFiles, setLiveFiles] = useState(null)
  // v5.30.50 — artifact diff reviews the user dismissed (Accept): keyed
  // by message index; a rerun/refresh brings the review back with the
  // turn's next version.
  const [diffDismissed, setDiffDismissed] = useState({})

  // ── v5.30.52 Context Tagger ─────────────────────────────────────
  // The @ "Add context" button no longer opens the device file picker —
  // it opens a dropdown of the user's REAL workspace files (/api/vfs, the
  // same source the Live Terminal drawer lists). Tagging a file renders a
  // blue @ pill and inlines its content into the next send. ctxWorkspace
  // pins the workspace the list came from so the send-time content reads
  // hit the same workspace even when a fresh chat generated its session
  // id in between.
  const [ctxMenuOpen, setCtxMenuOpen] = useState(false)
  const [wsFiles, setWsFiles] = useState([])
  const [wsState, setWsState] = useState('idle') // idle|loading|ready|signedout|error
  const [contextFiles, setContextFiles] = useState([]) // [{path, name, mime, size}]
  const [ctxWorkspace, setCtxWorkspace] = useState('default')

  const loadContextFiles = useCallback(async () => {
    setWsState('loading')
    try {
      const token = user ? ((await supabasePublic?.auth?.getSession())?.data?.session?.access_token || '') : ''
      const ws = sessionId || 'default'
      setCtxWorkspace(ws)
      const res = await fetch('/api/vfs?workspace=' + encodeURIComponent(ws), { headers: token ? { Authorization: `Bearer ${token}` } : {} })
      if (res.status === 401) { setWsFiles([]); setWsState('signedout'); return }
      const d = await res.json()
      if (!d || !d.ok) { setWsFiles([]); setWsState('error'); return }
      setWsFiles(Array.isArray(d.files) ? d.files.slice(0, 50) : [])
      setWsState('ready')
    } catch {
      setWsFiles([]); setWsState('error')
    }
  }, [user, sessionId])

  const toggleCtxMenu = useCallback(() => {
    setCtxMenuOpen(open => {
      if (!open) loadContextFiles()
      return !open
    })
  }, [loadContextFiles])

  const toggleContextFile = useCallback((f) => {
    if (!f || typeof f.path !== 'string') return
    setContextFiles(prev => {
      if (prev.some(x => x.path === f.path)) return prev.filter(x => x.path !== f.path)
      return [...prev, { path: f.path, name: String(f.path).split('/').pop() || f.path, mime: f.mime, size: f.size }]
    })
  }, [])

  const removeContextFile = useCallback((path) => {
    setContextFiles(prev => prev.filter(x => x.path !== path))
  }, [])

  // Settings navigation helpers with slide direction
  // v5.33.0 — chat-history flag + credit balance for the settings mockup
  const loadSettingsExtras = useCallback(async (uid) => {
    if (!supabasePublic) return
    try {
      const { data } = await supabasePublic
        .from('profiles')
        .select('chat_history_enabled')
        .eq('id', uid)
        .single()
      if (data) setChatHistoryOn(data.chat_history_enabled !== false)
    } catch {}
    try {
      const { data: { session } } = await supabasePublic.auth.getSession()
      if (session?.access_token) {
        const res = await fetch('/api/credits/balance', {
          headers: { Authorization: `Bearer ${session.access_token}` },
        })
        if (res.ok) {
          const info = await res.json()
          setCreditsBalance(typeof info.balance?.total === 'number' ? info.balance.total : null)
          setCreditsPlan(info.plan?.name || null)
        }
      }
    } catch {}
  }, [])

  // v5.33.0 — real per-user counts for the Usage sub-page (no fakes)
  const loadUsageStats = useCallback(async (uid) => {
    if (!supabasePublic || !uid) return
    const tables = ['chat_sessions', 'saved_results', 'agent_files', 'projects', 'tasks', 'documents']
    const entries = await Promise.all(tables.map(async (tb) => {
      try {
        const { count } = await supabasePublic.from(tb).select('id', { count: 'exact', head: true }).eq('user_id', uid)
        return [tb, count ?? 0]
      } catch { return [tb, null] }
    }))
    setUsageStats(Object.fromEntries(entries))
  }, [])

  // v5.33.0 — Danger Zone: clear every user-owned row (two-step in UI)
  async function performClearData() {
    try {
      const { data: { session } } = await supabasePublic.auth.getSession()
      if (!session?.access_token) throw new Error('auth')
      const res = await fetch('/api/account/data', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${session.access_token}` },
      })
      if (!res.ok) throw new Error(await res.text().catch(() => 'failed'))
      showFeedback({ variant: 'toast', message: 'All data cleared. Reloading…' })
      setTimeout(() => { window.location.reload() }, 1200)
    } catch {
      showFeedback({ variant: 'toast', message: 'Could not clear data. Please try again.' })
    }
  }

  // v5.33.0 — persist the Chat History toggle (RLS: owner-scoped update)
  async function setChatHistoryPref(next) {
    if (!user || !supabasePublic) return
    const prev = chatHistoryOn
    setChatHistoryOn(next)
    try {
      const { error } = await supabasePublic
        .from('profiles')
        .update({ chat_history_enabled: next })
        .eq('id', user.id)
      if (error) throw error
      showFeedback({ variant: 'toast', message: next ? 'Chat history on. New chats will be saved.' : 'Chat history off. New chats will not be saved.' })
    } catch {
      setChatHistoryOn(prev)
      showFeedback({ variant: 'toast', message: 'Could not update the setting. Please try again.' })
    }
  }

  const settingsPush = useCallback((page) => {
    setSettingsSlideDir('push')
    setSettingsStack(prev => [...prev, page])
    setSettingsCurrentPage(page)
  }, [])
  const settingsPop = useCallback(() => {
    if (settingsStack.length <= 1) return
    setSettingsSlideDir('pop')
    const prevPage = settingsStack[settingsStack.length - 2]
    setSettingsStack(prev => prev.slice(0, -1))
    setSettingsCurrentPage(prevPage)
  }, [settingsStack])
  const settingsReset = useCallback(() => {
    setSettingsStack(['root'])
    setSettingsCurrentPage('root')
    setSettingsSlideDir('push')
  }, [])

  // Escape key + swipe-to-go-back for settings sheet
  useEffect(() => {
    if (!settingsOpen) return
    function handleKeyDown(e) {
      if (e.key === 'Escape') {
        if (settingsStack.length > 1) settingsPop()
        else { setSettingsOpen(false); settingsReset() }
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [settingsOpen, settingsStack, settingsPop, settingsReset])

  // v5.14 — bubble action card closes on any outside pointerdown or scroll
  // (capture phase, HistoryPill pattern — the card is portal-rendered)
  useEffect(() => {
    if (!bubbleAction) return
    const close = (e) => {
      const card = document.getElementById('bubble-action-card')
      if (card && card.contains(e.target)) return
      setBubbleAction(null)
    }
    const onScroll = () => setBubbleAction(null)
    document.addEventListener('pointerdown', close, true)
    const sc = scrollContainerRef.current
    sc?.addEventListener('scroll', onScroll)
    return () => {
      document.removeEventListener('pointerdown', close, true)
      sc?.removeEventListener('scroll', onScroll)
    }
  }, [bubbleAction])

  // ── Artifacts (Claude-style side panel) ──
  const [activeArtifact, setActiveArtifact] = useState(null) // { type, title, code }
  const [artifactPanelOpen, setArtifactPanelOpen] = useState(false)



  const bottomRef = useRef(null)
  const scrollContainerRef = useRef(null)
  // Whether the user is pinned to the bottom of the scroll area (drives
  // auto-scroll — never yank the view if they scrolled up to read)
  const pinnedToBottomRef = useRef(true)
  const textareaRef = useRef(null)
  const collapsedInputRef = useRef(null)
  const historyRef = useRef(null)
  // AbortController for the in-flight chat request — powers the stop button
  const abortRef = useRef(null)
  // v5.30.28 — synchronous double-send guard. `loading` is React state:
  // between a click/Enter and the next render, a second send() call still
  // sees loading=false and would append the user prompt twice (the
  // duplicated-prompt report). A ref updates synchronously, so the second
  // call bounces immediately.
  const sendingRef = useRef(false)
  // v5.30.46 — idempotency key of the current logical turn. Stable across
  // auto-retries of the same turn (the server refuses a duplicate parallel
  // run carrying the same key), fresh for every new send.
  const lastRequestIdRef = useRef('')
  // v5.20 — resumable streaming: chars already rendered for the in-flight
  // generation (the resume offset), the reconnect banner flag, and a guard
  // that keeps the resume loop and normal sends from interleaving.
  const accLenRef = useRef(0)
  const [reconnecting, setReconnecting] = useState(false)
  const resumingRef = useRef(false)
  const modelDropdownRef = useRef(null)
  const chatBarRef = useRef(null)
  const focusDropdownRef = useRef(null)
  const proTypeDropdownRef = useRef(null)
  const modelChipDropdownRef = useRef(null)
  const pathname = usePathname()
  const { startSession, endSession, markFollowUp } = useSessionTracker()
  const { allows: planAllows } = usePlan()

  // A model is selectable when it's not Pro-gated, or the user's plan allows Pro.
  const modelAllowed = (m) => !m?.pro || planAllows('pro')
  const studySessionRef = useRef(null)
  const firstMessageSent = useRef(false)
  const lastConvoRef = useRef(null)
  const emptyRetryRef = useRef(false)
  const { t } = useTranslation()

  useEffect(() => {
    if (!supabasePublic) return
    supabasePublic.auth.getUser().then(({ data: { user } }) => {
      setUser(user)
      if (user) { loadHistory(user.id); loadSettingsExtras(user.id) }
    })
    const { data: { subscription } } = supabasePublic.auth.onAuthStateChange((event, session) => {
      setUser(session?.user ?? null)
      if (session?.user) { loadHistory(session.user.id); loadSettingsExtras(session.user.id) }
      else setChatHistory([])
    })
    return () => subscription.unsubscribe()
  }, [])

  async function loadHistory(userId) {
    try {
      // Paginate through ALL sessions — the old hard `.limit(30)` silently
      // dropped every conversation past the 30 most recent, which read as
      // "history is missing most of my chats".
      const PAGE = 100
      const MAX_SESSIONS = 300
      let all = []
      let anyPageOk = false
      // Pull the meta columns straight from the DB: title/pinned exist once
      // chat-session-meta-migration.sql (v5.18) has run, feedback once
      // chat-message-feedback-migration.sql (v5.30.17) has. If the DB
      // predates a migration, PostgREST rejects the unknown columns — retry
      // with the newest column dropped so history still loads and the
      // device-local mirror keeps covering the missing pieces.
      let cols = 'id, messages, updated_at, title, pinned, feedback'
      while (all.length < MAX_SESSIONS) {
        const { data, error } = await supabasePublic
          .from('chat_sessions')
          .select(cols)
          .eq('user_id', userId)
          .order('updated_at', { ascending: false })
          .range(all.length, all.length + PAGE - 1)
        if (error) {
          if (cols.includes('feedback')) { cols = cols.replace(', feedback', ''); continue }
          if (cols.includes('title')) { cols = 'id, messages, updated_at'; continue }
          break
        }
        anyPageOk = true
        if (!data || data.length === 0) break
        all = all.concat(data)
        if (data.length < PAGE) break
      }
      if (anyPageOk) setChatHistory(all)
    } catch {}
  }

  // History reload — only after a reply has fully finished. During streaming
  // the content prefix changes on nearly every token, so this effect must NOT
  // key off raw content changes then (it used to fire a query per delta).
  const lastAssistantMsgId = useRef(null)
  useEffect(() => {
    if (loading) return
    if (user && messages.length > 0 && messages[messages.length - 1].role === 'assistant') {
      const lastId = messages[messages.length - 1].content?.slice(0, 50)
      if (lastId !== lastAssistantMsgId.current) {
        lastAssistantMsgId.current = lastId
        loadHistory(user.id)
      }
    }
  }, [messages, loading, user])

  // Auto-scroll: instant follow while pinned (a smooth animation restarted
  // per token is what made scrolling feel glitchy). Skipped when the user
  // scrolled up so reading isn't interrupted.
  useEffect(() => {
    if (!pinnedToBottomRef.current) return
    bottomRef.current?.scrollIntoView({ behavior: 'auto', block: 'end' })
  }, [messages])

  useEffect(() => {
    return () => { if (studySessionRef.current) endSession(studySessionRef.current) }
  }, [])

  useEffect(() => { setHistoryOpen(false); setFocusDropdownOpen(false); setProTypeDropdownOpen(false); setModelChipDropdownOpen(false) }, [pathname])

  // Overlay onClick handles closing — no separate mousedown listener needed

  // Close model dropdown on click outside
  useEffect(() => {
    if (!modelDropdownOpen) return
    function handleClick(e) {
      if (modelDropdownRef.current && !modelDropdownRef.current.contains(e.target)) {
        setModelDropdownOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [modelDropdownOpen])

  // Close focus dropdown on click outside (v5.30.7: clicks inside the
  // bottom sheet itself never close it — same as the Live Terminal)
  useEffect(() => {
    if (!focusDropdownOpen) return
    function handleClick(e) {
      if (e.target instanceof Element && e.target.closest('.chat-sheet-wrap')) return
      if (focusDropdownRef.current && !focusDropdownRef.current.contains(e.target)) {
        setFocusDropdownOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClick)
    function onKey(e) { if (e.key === 'Escape') setFocusDropdownOpen(false) }
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', handleClick); document.removeEventListener('keydown', onKey) }
  }, [focusDropdownOpen])

  // Close pro type dropdown on click outside (v5.30.7: sheet clicks excluded)
  useEffect(() => {
    if (!proTypeDropdownOpen) return
    function handleClick(e) {
      if (e.target instanceof Element && e.target.closest('.chat-sheet-wrap')) return
      if (proTypeDropdownRef.current && !proTypeDropdownRef.current.contains(e.target)) {
        setProTypeDropdownOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClick)
    function onKey(e) { if (e.key === 'Escape') setProTypeDropdownOpen(false) }
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', handleClick); document.removeEventListener('keydown', onKey) }
  }, [proTypeDropdownOpen])

  // Close model chip dropdown on click outside (v5.30.7: sheet clicks excluded)
  useEffect(() => {
    if (!modelChipDropdownOpen) return
    function handleClick(e) {
      if (e.target instanceof Element && e.target.closest('.chat-sheet-wrap')) return
      if (modelChipDropdownRef.current && !modelChipDropdownRef.current.contains(e.target)) {
        setModelChipDropdownOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClick)
    function onKey(e) { if (e.key === 'Escape') setModelChipDropdownOpen(false) }
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', handleClick); document.removeEventListener('keydown', onKey) }
  }, [modelChipDropdownOpen])

  // v5.30.7 — sheet latch (GlobalCodeRunner mount pattern): once a menu
  // opens, its bottom sheet stays mounted so slide transitions play both ways
  useEffect(() => { if (focusDropdownOpen) setFocusSheetMounted(true) }, [focusDropdownOpen])
  useEffect(() => { if (proTypeDropdownOpen) setProSheetMounted(true) }, [proTypeDropdownOpen])
  useEffect(() => { if (modelChipDropdownOpen) setModelSheetMounted(true) }, [modelChipDropdownOpen])
  useEffect(() => { if (ctxMenuOpen) setCtxSheetMounted(true) }, [ctxMenuOpen]) // v5.48
  useEffect(() => { if (memSheetOpen) setMemSheetMounted(true) }, [memSheetOpen]) // v5.51

  // Collapsing the bar closes any open sheet — the old inline menus unmounted
  // with the expanded bar; the latched sheets must be closed explicitly
  useEffect(() => {
    if (!barExpanded) { setFocusDropdownOpen(false); setProTypeDropdownOpen(false); setModelChipDropdownOpen(false) }
  }, [barExpanded])

  // Auto-collapse bar on click outside (only when input is empty)
  // v5.30.12 — taps inside any slide-up overlay (Focus/Pro/Model cards,
  // Settings sheet, HUSH feedback cards) must NOT collapse the chat bar:
  // the collapse unmounts the toolbar mid-tap, so the option button's click
  // event never fires and the selection silently dies (the cards felt
  // "not connected" to their actions). Same guard pattern as the three
  // dropdown close handlers below.
  useEffect(() => {
    if (!barExpanded) return
    function handleClick(e) {
      // v5.30.17 — the reply-reference chip lives ABOVE the bar container
      // (outside chatBarRef); dismissing it with an empty input must not
      // collapse the bar mid-tap — that unmounts nothing here but the
      // collapse still eats the click (same v5.30.12 overlay-tap bug class).
      if (e.target instanceof Element && e.target.closest('.chat-sheet-wrap, .animate-slide-up, [data-reply-chip]')) return
      if (showUpgrade || settingsOpen) return
      if (chatBarRef.current && !chatBarRef.current.contains(e.target)) {
        if (!input.trim() && !attachedFile) {
          setBarExpanded(false)
          setFocusDropdownOpen(false)
          setProTypeDropdownOpen(false)
          setModelChipDropdownOpen(false)
        }
      }
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [barExpanded, input, attachedFile, showUpgrade, settingsOpen])

  // Auto-expand bar when input is pre-filled (e.g. starter prompts)
  useEffect(() => {
    if (input.trim() && !barExpanded) {
      setBarExpanded(true)
    }
  }, [input])

  // Load custom system prompt from localStorage
  useEffect(() => {
    try {
      const savedEffort = localStorage.getItem('kivora-chat-effort')
      if (savedEffort && EFFORT_LEVELS.some(l => l.level === savedEffort)) setEffort(savedEffort)
    } catch {}
  }, [])
  useEffect(() => {
    try {
      const saved = localStorage.getItem('kivora-custom-system-prompt')
      if (saved) setCustomSystemPrompt(saved)
    } catch {}
  }, [])

  // ── Handle URL query parameter (pre-fill from homepage) ──
  const urlQueryHandled = useRef(false)
  const autoSendRef = useRef(false)
  useEffect(() => {
    if (urlQueryHandled.current) return
    const q = searchParams.get('q')
    if (q) {
      urlQueryHandled.current = true
      setInput(q)
      autoSendRef.current = true
      // Clean URL parameter after reading
      router.replace('/chat')
    }
  }, [searchParams, router])

  // Auto-send when input is pre-filled from URL
  useEffect(() => {
    if (autoSendRef.current && input.trim() && !loading) {
      autoSendRef.current = false
      // Small delay to let barExpanded state sync
      setTimeout(() => send(), 50)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [input])

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (voiceToastTimer.current) clearTimeout(voiceToastTimer.current)
    }
  }, [])

  // ── Morphing brand mark timer ──
  // Random 1.5–3s intervals between shape transitions
  useEffect(() => {
    if (!morphActive || messages.length > 0) return
    const delay = 1500 + Math.random() * 1500
    const timer = setTimeout(() => {
      setMorphIndex(prev => (prev + 1) % MORPH_SHAPES.length)
    }, delay)
    return () => clearTimeout(timer)
  }, [morphIndex, morphActive, messages.length])

  // Settle to chat bubble (shape 0) when user is typing; resume morphing when idle
  useEffect(() => {
    const isActive = barExpanded || input.trim().length > 0
    if (isActive) {
      setMorphActive(false)
      setMorphIndex(0) // Chat bubble — the page's identity icon
    } else {
      setMorphActive(true)
      setMorphIndex(0) // Stay on chat bubble; morphing will cycle from here
    }
  }, [barExpanded, input])

  function autoResize(el, max = 180) {
    el.style.height = 'auto'
    el.style.height = Math.min(el.scrollHeight, max) + 'px'
  }

  // v5.30.32 — textarea ceiling follows the tall-editor toggle

  function clearChat() {
    if (studySessionRef.current) {
      endSession(studySessionRef.current)
      studySessionRef.current = null
    }
    setMessages([])
    setInput('')
    setReplyRef(null)
    setMsgFeedback({}) // fresh chat — no messages to rate yet
    setSessionId(crypto.randomUUID())
    firstMessageSent.current = false
    setAttachedFile(null)
    setAttachedContent('')
    setAttachedIsImage(false)
    if (textareaRef.current) textareaRef.current.style.height = 'auto'
  }

  function loadSession(session) {
    if (studySessionRef.current) {
      endSession(studySessionRef.current)
      studySessionRef.current = null
    }
    setSessionId(session.id)
    setMessages(normalizeMessages(session.messages))
    // v5.30.17 — thumbs ride with the session: DB column when the migration
    // has run, device-local mirror otherwise (readChatMeta already overlays
    // title/pinned the same way).
    const localMeta = readChatMeta()[session.id] || {}
    setMsgFeedback({
      ...normalizeFeedback(localMeta.feedback, session.messages),
      ...normalizeFeedback(session.feedback, session.messages),
      ...deriveFeedbackFromMessages(session.messages), // v5.30.20 — embedded votes win
    })
    setReplyRef(null)
    firstMessageSent.current = true
    setHistoryOpen(false)
    setAttachedFile(null)
    setAttachedContent('')
    setAttachedIsImage(false)
    // v5.20 — a reload can happen while a reply is still streaming; probe
    // the server-side buffer and recover the generation if needed.
    probePendingGeneration(session.id)
  }

  // ── Delete a conversation ──
  // Goes straight through supabase-js against chat_sessions — RLS
  // (`users own chats`) enforces ownership server-side, and the extra
  // .eq('user_id') keeps the delete targeted even before that check.
  async function deleteSession(sid) {
    if (!user || !sid) return
    // v5.17 — gated behind the "Are you sure?" card (pendingDelete), no more
    // native window.confirm
    setPendingDelete({ sid })
  }

  async function performDeleteSession(sid) {
    if (!user || !sid) return
    removeSessionMeta(sid) // v5.18 — dropped conversations leave no ghost meta
    const prev = chatHistory
    setChatHistory(prevList => prevList.filter(s => s.id !== sid))
    if (sid === sessionId) clearChat()
    try {
      const { error } = await supabasePublic
        .from('chat_sessions')
        .delete()
        .eq('id', sid)
        .eq('user_id', user.id)
      if (error) throw error
    } catch {
      setChatHistory(prev) // optimistic removal failed — restore
    }
  }

  // ── Feature #6: File Upload Handler ──
  function handleFileSelect(e) {
    const file = e.target.files?.[0]
    if (!file) return

    const ext = '.' + file.name.split('.').pop().toLowerCase()
    const isImage = ALLOWED_IMAGE_EXTENSIONS.includes(ext)
    const isText = ALLOWED_TEXT_EXTENSIONS.includes(ext)

    if (!isImage && !isText) {
      alert(t('chat.error.unsupported_file'))
      e.target.value = ''
      return
    }

    if (file.size > MAX_FILE_SIZE) {
      alert(t('chat.error.file_too_large'))
      e.target.value = ''
      return
    }

    if (isImage) {
      // Read as base64 for vision model
      const reader = new FileReader()
      reader.onload = () => {
        setAttachedFile(file.name)
        setAttachedContent(reader.result) // data:image/...;base64,...
        setAttachedIsImage(true)
      }
      reader.readAsDataURL(file)
    } else {
      // Read as text
      const reader = new FileReader()
      reader.onload = () => {
        setAttachedFile(file.name)
        setAttachedContent(reader.result)
        setAttachedIsImage(false)
      }
      reader.readAsText(file)
    }
    e.target.value = ''
  }

  function removeAttachment() {
    setAttachedFile(null)
    setAttachedContent('')
    setAttachedIsImage(false)
  }

  // ── v5.14: long-press bubble actions ─────────────────────────────
  // Press and hold any bubble for 450ms → a premium action card pops open
  // (hush-pop, portal-rendered) with Copy / Read aloud / Share / Export.
  // Replaces the desktop-only hover row — touch and mouse behave the same
  // via pointer events. Same interaction language as the research page's
  // long-press pill delete card.
  const clearBubblePress = useCallback(() => {
    if (bubblePressRef.current.timer) { clearTimeout(bubblePressRef.current.timer); bubblePressRef.current.timer = null }
  }, [])
  useEffect(() => clearBubblePress, [clearBubblePress])

  const startBubblePress = useCallback((e, msg, index) => {
    if (e.button !== undefined && e.button !== 0) return
    const el = e.currentTarget
    bubblePressRef.current.longFired = false
    bubblePressRef.current.x = e.clientX
    bubblePressRef.current.y = e.clientY
    clearBubblePress()
    bubblePressRef.current.timer = setTimeout(() => {
      bubblePressRef.current.longFired = true
      const rect = el?.getBoundingClientRect()
      if (!rect) return
      const CARD_W = 224
      const estH = msg.role === 'user' ? 190 : 240
      const left = Math.max(8, Math.min(rect.left, window.innerWidth - CARD_W - 8))
      const below = rect.bottom + 8
      const top = below + estH > window.innerHeight ? Math.max(8, rect.top - estH - 8) : below
      setBubbleAction({ index, role: msg.role, top, left, content: msg.content, isImage: !!msg.isImage, showExport: false, editSource: editMessageSource(msg) })
      try { navigator.vibrate?.(15) } catch {}
    }, 450)
  }, [clearBubblePress])

  // v5.30.60 — right-click opens the same bubble action card at the cursor
  // (ChatGPT/Gemini-style context menu on message bubbles). Mobile long-press
  // also fires contextmenu AFTER the 450ms timer above — the longFired guard
  // keeps exactly one card open. The card contents stay the existing
  // bubbleAction portal; for user bubbles it now carries Copy / Edit message
  // / Share (see the portal block).
  const startBubbleContextMenu = useCallback((e, msg, index) => {
    e.preventDefault()
    if (bubblePressRef.current.longFired) return // long-press already opened it
    const CARD_W = 224
    const estH = msg.role === 'user' ? 190 : 240
    const left = Math.max(8, Math.min(e.clientX, window.innerWidth - CARD_W - 8))
    const top = Math.max(8, Math.min(e.clientY, window.innerHeight - estH - 8))
    setBubbleAction({ index, role: msg.role, top, left, content: msg.content, isImage: !!msg.isImage, showExport: false, editSource: editMessageSource(msg) })
    try { navigator.vibrate?.(15) } catch {}
  }, [])

  // Moving the pointer >8px cancels the hold (desktop drag-selection still works)
  const moveBubblePress = useCallback((e) => {
    const p = bubblePressRef.current
    if (!p.timer) return
    if (Math.abs(e.clientX - p.x) > 8 || Math.abs(e.clientY - p.y) > 8) clearBubblePress()
  }, [clearBubblePress])

  // After a long-press, swallow the click that follows pointer-up so the
  // image lightbox doesn't open on release.
  const bubbleClickGuard = useCallback(() => {
    if (bubblePressRef.current.longFired) { bubblePressRef.current.longFired = false; return true }
    return false
  }, [])

  const closeBubbleAction = useCallback(() => setBubbleAction(null), [])

  // ── v5.30.32/33 — per-turn quota card (portal hush-pop, same interaction
  // language as bubbleAction). Token counts come from the provider's usage
  // object when the backend captured one (msg.usage, v5.30.33) and fall
  // back to text-length estimates (~4 chars/token) otherwise. Costs use the
  // QUOTA_PRICING reference rates: (tokens / 1M) × price. ──
  const estTokens = (s) => Math.max(1, Math.round(String(s || '').length / 4))
  function openQuotaCard(e, msg, i) {
    const el = e.currentTarget
    const rect = el?.getBoundingClientRect()
    if (!rect) return
    const CARD_W = 320
    const estH = 380
    const left = Math.max(8, Math.min(rect.left - CARD_W / 2, window.innerWidth - CARD_W - 8))
    const below = rect.bottom + 8
    const top = below + estH > window.innerHeight ? Math.max(8, rect.top - estH - 8) : below
    // context as of this turn: every message up to and including this one
    const ctxChars = messages.slice(0, i + 1).reduce((n, m) => n + String(m.content || '').length, 0)
    const m = ALL_MODELS.find(x => x.id === (msg.model || model)) || ALL_MODELS[0]
    const ctxMax = m.ctx || 131072
    // Real usage beats estimates — the provider's own accounting for this turn
    const u = (msg.usage && Number(msg.usage.total_tokens) > 0) ? msg.usage : null
    const promptTokens = u ? (Number(u.prompt_tokens) || 0) : estTokens(ctxChars)
    const completionTokens = u ? (Number(u.completion_tokens) || 0) : estTokens(msg.content)
    const inputCost = (promptTokens / 1_000_000) * QUOTA_PRICING.inputPerM
    const outputCost = (completionTokens / 1_000_000) * QUOTA_PRICING.outputPerM
    setQuotaCard({
      index: i,
      top,
      left,
      model: m.short || m.name,
      ctxMax,
      ctxPct: Math.min(100, (estTokens(ctxChars) / ctxMax) * 100),
      promptTokens,
      completionTokens,
      realUsage: !!u,
      inputCost,
      outputCost,
      totalCost: inputCost + outputCost,
    })
  }

  function bubbleCopy() {
    if (!bubbleAction) return
    copy(bubbleAction.content, bubbleAction.index)
    closeBubbleAction()
  }
  // v5.30.60 — "Edit message": put the user's typed words back into the
  // composer and truncate the conversation at that bubble. The truncation is
  // immediate in client state (messages after the edit point leave the view,
  // like ChatGPT); nothing is deleted server-side until the user actually
  // sends — then the chat API replaces the whole session row with the
  // truncated history it received (storedHistory is derived from the request
  // array), which IS the requested backend truncation in Kivora's
  // single-JSONB-row storage. Cancel (reload / navigate away) reverts — the
  // DB row is untouched until send.
  //
  // Composer safety: this only calls setInput() — the same state the
  // textarea's value binding consumes — and then invokes the EXISTING
  // autoResize() exactly like the voice-input path does. The composer's
  // textarea/focus/expand systems are NOT touched.
  function bubbleEdit() {
    if (!bubbleAction || bubbleAction.role !== 'user') return
    if (loading || resumingRef.current || sendingRef.current) return
    const i = bubbleAction.index
    const src = typeof bubbleAction.editSource === 'string' ? bubbleAction.editSource : null
    if (src == null || i == null || i < 0 || i >= messages.length) { closeBubbleAction(); return }
    const msg = messages[i]
    if (!msg || msg.role !== 'user') { closeBubbleAction(); return }
    closeBubbleAction()
    setReplyRef(null) // a reply reference pointing past the edit point is stale
    setMessages(messages.slice(0, i)) // truncate the conversation at the edit point
    setInput(src)
    if (textareaRef.current) {
      setTimeout(() => autoResize(textareaRef.current), 0) // voice-input precedent
    }
  }
  function bubbleSpeak() {
    if (!bubbleAction) return
    if (tts.isSpeaking) tts.stop()
    else tts.speak(bubbleAction.content)
  }
  function bubbleShare() {
    if (!bubbleAction) return
    copy(`${window.location.origin}/chat?share=${encodeURIComponent(String(bubbleAction.content || '').slice(0, 100))}`, bubbleAction.index)
    closeBubbleAction()
  }
  function bubbleExport(format) {
    exportChat(format)
    closeBubbleAction()
  }

  // ── v5.18: long-press conversation actions ──────────────────────
  // Press and hold a conversation row for 450ms → the session action card
  // opens (same design DNA as the delete-confirmation card) with Pin /
  // Rename / Share / Delete. Same interaction language as the bubble
  // long-press above: pointer events, 450ms hold, >8px movement cancels,
  // the click that follows the hold is swallowed.
  const clearSessionPress = useCallback(() => {
    if (sessionPressRef.current.timer) { clearTimeout(sessionPressRef.current.timer); sessionPressRef.current.timer = null }
  }, [])
  useEffect(() => clearSessionPress, [clearSessionPress])

  // Hydrate the rename/pin mirror once on mount
  useEffect(() => { setSessionMeta(readChatMeta()) }, [])

  const startSessionPress = useCallback((e, session) => {
    if (e.button !== undefined && e.button !== 0) return
    sessionPressRef.current.longFired = false
    sessionPressRef.current.x = e.clientX
    sessionPressRef.current.y = e.clientY
    clearSessionPress()
    sessionPressRef.current.timer = setTimeout(() => {
      sessionPressRef.current.longFired = true
      // v5.44 — the menu must open no matter what the meta/title shapes do
      try {
        const meta = sessionMeta[session.id] || {}
        setSessionAction({
          sid: session.id,
          title: meta.title || session.title || chatTitle(session),
          pinned: !!(meta.pinned ?? session.pinned),
          starred: !!(meta.starred ?? session.starred),
          // anchored at the hold point, clamped inside the viewport
          top: Math.max(8, Math.min(sessionPressRef.current.y, (window.innerHeight || 800) - 240)),
          left: Math.max(8, Math.min(sessionPressRef.current.x, (window.innerWidth || 1200) - 200)),
        })
        setSessionRenameMode(false)
        setSessionRenameValue(meta.title || '')
        try { navigator.vibrate?.(15) } catch {}
      } catch (err) {
        console.error('[chat] conversation hold menu failed to open:', err)
      }
    }, 450)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clearSessionPress, sessionMeta])

  // Moving the pointer >8px cancels the hold (scrolling still works)
  const moveSessionPress = useCallback((e) => {
    const p = sessionPressRef.current
    if (!p.timer) return
    if (Math.abs(e.clientX - p.x) > 8 || Math.abs(e.clientY - p.y) > 8) clearSessionPress()
  }, [clearSessionPress])

  // After a long-press, swallow the click that follows pointer-up so the
  // conversation doesn't also load on release.
  const sessionClickGuard = useCallback(() => {
    if (sessionPressRef.current.longFired) { sessionPressRef.current.longFired = false; return true }
    return false
  }, [])

  function closeSessionAction() {
    setSessionAction(null)
    setSessionRenameMode(false)
    setSessionRenameValue('')
  }

  // Escape closes the card (same rule as ConfirmDialog)
  useEffect(() => {
    if (!sessionAction) return
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); closeSessionAction() }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [sessionAction])

  // Persist a meta patch: DB first (works once chat-session-meta-migration.sql
  // has added the columns — PostgREST rejects unknown columns before that,
  // which we swallow), localStorage always.
  async function persistSessionMeta(sid, patch) {
    const meta = { ...readChatMeta(), [sid]: { ...(readChatMeta()[sid] || {}), ...patch, ts: Date.now() } }
    writeChatMeta(meta)
    setSessionMeta(meta)
    if (chatHistoryOn && user && supabasePublic) {
      try {
        await supabasePublic
          .from('chat_sessions')
          .update(patch)
          .eq('id', sid)
          .eq('user_id', user.id)
      } catch {}
    }
  }

  function removeSessionMeta(sid) {
    const meta = readChatMeta()
    if (!meta[sid]) return
    delete meta[sid]
    writeChatMeta(meta)
    setSessionMeta(meta)
  }

  function commitSessionRename() {
    if (!sessionAction) return
    const v = sessionRenameValue.trim()
    if (v) persistSessionMeta(sessionAction.sid, { title: v.slice(0, 120) })
    closeSessionAction()
  }

  function toggleSessionPin() {
    if (!sessionAction) return
    const next = !sessionAction.pinned
    persistSessionMeta(sessionAction.sid, { pinned: next })
    setSessionAction(a => a ? { ...a, pinned: next } : a)
  }

  // v5.30.39 — Star toggle (the Search Hub's Starred pill filters on this)
  function toggleSessionStar() {
    if (!sessionAction) return
    const next = !sessionAction.starred
    persistSessionMeta(sessionAction.sid, { starred: next })
    setSessionAction(a => a ? { ...a, starred: next } : a)
  }

  // Share = hand the full transcript to the OS share sheet (mobile-first),
  // falling back to clipboard copy on desktop.
  async function shareSession() {
    if (!sessionAction) return
    const session = chatHistory.find(s => s.id === sessionAction.sid)
    const msgs = Array.isArray(session?.messages) ? session.messages : []
    const title = chatTitle(session)
    let text = `Kivora conversation: ${title}\n\n`
    msgs.forEach(m => {
      const c = typeof m.content === 'string' ? m.content : ''
      text += `${m.role === 'user' ? 'You' : 'Kivora'}: ${c.slice(0, 2000)}\n\n`
    })
    if (text.length > 12000) text = text.slice(0, 12000) + '…'
    const copiedFallback = async () => {
      try {
        await navigator.clipboard.writeText(text)
        showVoiceToast('info', t('chat.session.shared') || 'Conversation copied, paste it anywhere')
      } catch {}
    }
    try {
      if (typeof navigator !== 'undefined' && navigator.share) {
        await navigator.share({ title, text })
      } else {
        await copiedFallback()
      }
    } catch (err) {
      if (err?.name !== 'AbortError') await copiedFallback()
    }
    closeSessionAction()
  }

  // ── Feature #2: Chat Export ──
  async function exportChat(format) {
    if (messages.length === 0) return
    const now = new Date()
    const dateStr = now.toISOString().split('T')[0]
    const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    const currentModel = MODELS.find(m => m.id === model)
    const modelName = currentModel?.name || model

    try {
      // downloadBlob lives in fileExportClient (browser-safe lib) — it was
      // wrongly destructured from fileExportHeavy (which does not export it),
      // so EVERY chat export died with "TypeError: i is not a function".
      const { exportChatAsPDF, exportChatAsDOCX } = await import('@/lib/fileExportHeavy')
      const { exportChatAsHTML, downloadBlob } = await import('@/lib/fileExportClient')

      if (format === 'pdf') {
        const blob = await exportChatAsPDF(messages, modelName)
        downloadBlob(blob, `kivora-chat-${dateStr}.pdf`)
      } else if (format === 'docx') {
        const blob = await exportChatAsDOCX(messages, modelName)
        downloadBlob(blob, `kivora-chat-${dateStr}.docx`)
      } else if (format === 'html') {
        const blob = exportChatAsHTML(messages, modelName)
        downloadBlob(blob, `kivora-chat-${dateStr}.html`)
      } else {
        // MD and TXT — no external deps needed
        let content = ''
        if (format === 'md') {
          content = `# Kivora AI Chat Export\n\n`
          content += `**Date:** ${dateStr} ${timeStr}\n`
          content += `**Model:** ${modelName}\n\n`
          content += `---\n\n`
          messages.forEach(msg => {
            if (msg.role === 'user') {
              content += `### User\n\n${msg.content}\n\n`
            } else {
              content += `### Assistant\n\n${msg.content}\n\n`
            }
          })
        } else {
          content = `Kivora AI Chat Export\n`
          content += `Date: ${dateStr} ${timeStr}\n`
          content += `Model: ${modelName}\n`
          content += `${'='.repeat(50)}\n\n`
          messages.forEach(msg => {
            if (msg.role === 'user') {
              content += `[User]\n${msg.content}\n\n`
            } else {
              content += `[Assistant]\n${msg.content}\n\n`
            }
          })
        }
        const blob = new Blob([content], { type: format === 'md' ? 'text/markdown' : 'text/plain' })
        downloadBlob(blob, `kivora-chat-${dateStr}.${format}`)
      }
    } catch (err) {
      console.error('Export failed:', err)
    }
  }

  // ── v5.20 resumable streaming ────────────────────────────────
  // When the network drops mid-response the server keeps generating in the
  // background (ctx.waitUntil) and persists output to chat_generations.
  // These helpers reconnect and catch up from the last rendered character.

  // Shared post-processing: maps a final payload (done event, legacy JSON,
  // or a resumed buffer payload) onto the assistant message. Lives at
  // component scope so both the live path and the resume path share it.
  const applyChatMeta = (msg, data, res) => {
    // v5.55 — finalize the AgentTrace collector and stamp msg.trace (the
    // persisted form; restored history renders it via traceFor). Only
    // turns with real agent activity carry a trace.
    if (traceRef.current) {
      const t = traceRef.current
      const buf = String(t._thoughtsBuf || '').trim()
      if (buf) { t.sections.thoughts.push(...buf.split(/\n+/).map(x => x.trim()).filter(Boolean).slice(0, 6)); t.sections.thoughts = t.sections.thoughts.slice(-8) }
      t._thoughtsBuf = ''
      const failedTurn = !!(data && data.error)
      t.endTime = Date.now()
      t.status = failedTurn ? 'failed' : 'completed'
      if (failedTurn) t.failure = { copy: String((data && data.message) || 'The last action could not be completed.').slice(0, 200) }
      t.sections.actionsTaken.forEach(a => { if (a.status === 'active') a.status = failedTurn ? 'failed' : 'completed' })
      if (t.toolsUsed > 0 || t.sections.thoughts.length > 0 || t.sections.actionsTaken.length > 0) {
        t.finalResponse = { title: failedTurn ? 'The agent run hit an error.' : 'Agent run complete.', copy: null, outputs: [] }
        msg.trace = {
          status: t.status, startTime: t.startTime, endTime: t.endTime, toolsUsed: t.toolsUsed,
          sections: {
            thoughts: t.sections.thoughts.slice(-8),
            filesRead: [], filesChanged: t.sections.filesChanged.slice(-4), skills: [],
            actionsTaken: t.sections.actionsTaken.slice(-12).map(a => ({ command: a.command, status: a.status, output: a.output })),
            executionPlan: [], todo: [],
            liveActivity: t.sections.liveActivity.slice(-12),
          },
          finalResponse: t.finalResponse, failure: t.failure, approval: null,
        }
      }
      traceRef.current = null
    }
    // Classify gate/failure payloads into a notice kind so the renderer
    // can show the dedicated ChatNoticeCard variant (upgrade / quota /
    // daily-limit / rate-limit / error) instead of a generic bubble.
    const errStatus = data.status || (res && !res.ok && res.status >= 400 ? res.status : null)
    if (data.error && (errStatus || data.quotaExceeded)) {
      msg.quotaExceeded = true // legacy flag — keeps restored history rendering as a notice
      if (data.upgrade_url) msg.upgradeUrl = data.upgrade_url
      if (errStatus === 403 || (errStatus === 402 && data.needed_plan)) msg.notice = 'upgrade'
      else if (errStatus === 402 || data.anonLimitReached) {
        msg.notice = 'quota'
        if (data.anonLimitReached) msg.anonLimitReached = true
      } else if (errStatus === 429) msg.notice = 'rate'
      else if (data.checkpoint && Array.isArray(data.checkpoint.steps) && data.checkpoint.steps.length > 0) {
        // v5.30.46 — the turn failed AFTER completing steps: a real Resume
        // card, not a wall. (genRecorder.fail merges the checkpoint in.)
        msg.notice = 'checkpoint'
        msg.checkpoint = data.checkpoint
      }
      else msg.notice = 'error'
    }
    // v5.30.50 — successful turns carry the tool ledger for the Hybrid
    // Agent task board (failed turns attach it through the notice branch
    // above, which already renders the steps on the notice card).
    if (!msg.notice && data.checkpoint && typeof data.checkpoint === 'object' && Array.isArray(data.checkpoint.steps) && data.checkpoint.steps.length > 0) {
      msg.checkpoint = {
        steps: data.checkpoint.steps.slice(0, 20),
        total: Number(data.checkpoint.total) || data.checkpoint.steps.length,
      }
    }
    if (data.searchUsed) {
      msg.searchUsed = true
      msg.searchQuery = data.searchQuery || ''
    }
    if (data.codeExecuted) msg.codeExecuted = true
    if (data.sandboxUsed) msg.sandboxUsed = true
    if (data.gpuUsed) {
      msg.gpuUsed = true
      msg.accelerator = data.accelerator || 'T4'
    }
    if (data.remoteExecUsed) {
      msg.remoteExecUsed = true
      msg.execLanguage = data.execLanguage || 'python'
    }
    if (data.downloadFile) msg.downloadFile = data.downloadFile
    // v5.30.33 — real provider usage (prompt/completion/total tokens) when
    // the backend captured it; the quota card shows real numbers when this
    // exists and falls back to length-based estimates otherwise.
    if (data.usage && Number(data.usage.total_tokens) > 0) {
      msg.usage = {
        prompt_tokens: Number(data.usage.prompt_tokens) || 0,
        completion_tokens: Number(data.usage.completion_tokens) || 0,
        total_tokens: Number(data.usage.total_tokens) || 0,
      }
    }
    if (data.urlRead) {
      msg.urlRead = true
      msg.urlReadSource = data.urlReadSource || ''
    }
    if (data.imageGenerated) {
      msg.isImage = true
      msg.imageData = data.imageData
      msg.imagePrompt = data.imagePrompt
      msg.imageModel = 'flux'
      msg.imageSize = '1024x1024'
      // v5.30.45 — durable URL (Supabase Storage 'chat-images'): survives
      // app closes and session switches. imageData stays for instant
      // render; the ref rides in msg.image on every future request so the
      // server-side session save keeps the image alive across turns.
      if (data.imageUrl) {
        msg.imageUrl = data.imageUrl
        msg.image = { url: data.imageUrl, prompt: String(data.imagePrompt || '').slice(0, 300), size: '1024x1024' }
      }
    }
    const liveArtifacts = sanitizeArtifactsList(data.artifacts)
    if (liveArtifacts) msg.artifacts = liveArtifacts
    // v5.30.48 — incomplete-artifact error state (the server never saves a
    // broken artifact; the card offers Retry instead).
    if (data.artifactIncomplete && typeof data.artifactIncomplete === 'object' && !Array.isArray(data.artifactIncomplete)) {
      msg.artifactIncomplete = {
        type: String(data.artifactIncomplete.type || 'unknown'),
        title: String(data.artifactIncomplete.title || ''),
        reason: String(data.artifactIncomplete.reason || 'cut-off'),
      }
    }
    // v5.30.49 — reasoning transcript (collapsible block), the graceful-stop
    // marker (calm saved-draft card) and the structured deploy failure
    // (status pill) from the done payload / graceful finalize / resume meta.
    const liveReasoning = typeof data.reasoning === 'string' ? data.reasoning.trim().slice(0, 8000) : ''
    if (liveReasoning) msg.reasoning = liveReasoning
    if (data.generationStopped === true) {
      msg.generationStopped = true
      msg.stopReason = typeof data.stopReason === 'string' ? data.stopReason.slice(0, 20) : 'provider'
    }
    if (data.deployFailed && typeof data.deployFailed === 'object' && !Array.isArray(data.deployFailed)) {
      msg.deployFailed = {
        reason: String(data.deployFailed.reason || 'deploy failed').slice(0, 120),
        timedOut: data.deployFailed.timedOut === true,
      }
    }
    const liveCards = sanitizeOpportunityCardsList(data.opportunityCards)
    if (liveCards) msg.opportunityCards = liveCards
    if (data.siteDeployed && data.deployUrl) {
      msg.siteDeployed = true
      msg.deployUrl = data.deployUrl
      msg.deployProject = data.deployProject || ''
      msg.deployHtml = data.deployHtml || ''
      msg.deployCss = data.deployCss || ''
      msg.deployJs = data.deployJs || ''
    }
    return msg
  }

  // v5.23 — resume-path deltas buffer and flush at ~33Hz, same cadence as
  // the live stream path. This used to be per-token setState: a reconnect
  // catch-up (or a page-reload recovery replaying a large buffer) fired
  // hundreds of renders a second and froze the tab exactly when the user
  // was already having a bad network day.
  // NOTE: accLenRef (the resume offset) advances at FLUSH time, not at
  // receipt — it must only ever count characters that actually reached
  // state, or a mid-buffer disconnect would resume past unrendered text.
  const pendingDeltaRef = useRef('')
  const deltaFlushTimerRef = useRef(null)
  function flushAssistantDelta() {
    if (deltaFlushTimerRef.current) { clearTimeout(deltaFlushTimerRef.current); deltaFlushTimerRef.current = null }
    const buf = pendingDeltaRef.current
    if (!buf) return
    pendingDeltaRef.current = ''
    accLenRef.current += buf.length
    setMessages(prev => {
      const next = [...prev]
      const last = next[next.length - 1]
      if (last && last.role === 'assistant') next[next.length - 1] = { ...last, content: (last.content || '') + buf }
      return next
    })
  }
  function appendAssistantDelta(v) {
    if (!v) return
    pendingDeltaRef.current += v
    if (!deltaFlushTimerRef.current) deltaFlushTimerRef.current = setTimeout(flushAssistantDelta, 30)
  }

  function finalizeResumed(data, res) {
    flushAssistantDelta() // land buffered text before the authoritative replace
    setStreaming(false)
    setImageGenerating(false)
    const assistantMsg = { role: 'assistant', content: '' }
    if (data.error) {
      // v5.30.17 — resume-path failures are notices too: flag them so they
      // render the error card without an action bar.
      assistantMsg.content = data.error
      assistantMsg.isError = true
    } else {
      // done is authoritative — replaces the streamed bubble (covers the
      // discardable preamble the forced-tool retry can emit)
      assistantMsg.content = data.reply || "I couldn't generate a response for that. Please try sending it again."
      if (!data.reply) assistantMsg.isError = true
    }
    applyChatMeta(assistantMsg, data, res)
    setMessages(prev => { const next = [...prev]; next[next.length - 1] = assistantMsg; return next })
  }

  function resumeGiveUp() {
    flushAssistantDelta()
    setMessages(prev => {
      const next = [...prev]
      const last = next[next.length - 1]
      if (last && last.role === 'assistant') {
        // Empty bubble (nothing ever rendered) — turn it into the error card.
        if (!String(last.content || '').trim()) next[next.length - 1] = { role: 'assistant', content: t('chat.error.network'), isError: true }
      } else {
        // The drop happened before the response even opened — no bubble yet.
        next.push({ role: 'assistant', content: t('chat.error.network'), isError: true })
      }
      return next
    })
  }

  // Reconnect with backoff until the buffer hands over a terminal event.
  // Returns 'done' | 'aborted' | 'none' | 'stalled'.
  async function runResumeLoop(sid, offset) {
    const waits = [500, 1000, 2000, 3500, 5000]
    for (let attempt = 0; attempt < 10; attempt++) {
      if (attempt > 0) {
        await new Promise(r => setTimeout(r, waits[Math.min(attempt - 1, waits.length - 1)]))
        // v5.23 bugfix — the offset was never advanced between attempts, so
        // every retry re-fetched from the ORIGINAL position and the catch-up
        // deltas were appended a second time (duplicated text after a flaky
        // recovery). Resume from what has actually reached state instead.
        flushAssistantDelta()
        offset = accLenRef.current
      }
      if (abortRef.current?.signal?.aborted) return 'aborted'
      try {
        const token = user ? ((await supabasePublic?.auth?.getSession())?.data?.session?.access_token || '') : ''
        const res = await fetch(`/api/chat/resume?sid=${encodeURIComponent(sid)}&offset=${offset}`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          signal: abortRef.current?.signal,
        })
        if (res.status === 404 || res.status === 403) return 'none'
        const ct = res.headers.get('content-type') || ''
        if (ct.includes('text/event-stream') && res.body) {
          let finalEvent = null
          await streamSSE(res, (evt) => {
            if (evt.type === 'delta') appendAssistantDelta(evt.v)
            else if (evt.type === 'status' && evt.tool === 'generate_image') setImageGenerating(true)
            else if (evt.type === 'done' || evt.type === 'error') finalEvent = evt
          })
          if (finalEvent) { finalizeResumed(finalEvent, res); return 'done' }
          // stream ended without a terminal event — connection dropped
          // again mid-recovery; fall through to the next backoff attempt
        } else {
          const data = await res.json().catch(() => null)
          if (data?.status === 'done') {
            appendAssistantDelta(data.content || '')
            finalizeResumed(data, res)
            return 'done'
          }
          if (data?.status === 'error') { finalizeResumed({ ...data }, res); return 'done' }
          if (data?.status === 'forbidden' || data?.status === 'none') return 'none'
          // active row without an SSE body — retry
        }
      } catch (e) {
        if (e?.name === 'AbortError') { flushAssistantDelta(); return 'aborted' }
        // network error — next backoff attempt
      }
    }
    return 'stalled'
  }

  // Page reloaded while a reply was streaming? Ask the buffer. Called from
  // loadSession — the only path that repopulates an existing conversation.
  async function probePendingGeneration(sid) {
    try {
      if (resumingRef.current) return
      const token = user ? ((await supabasePublic?.auth?.getSession())?.data?.session?.access_token || '') : ''
      const authHeaders = token ? { Authorization: `Bearer ${token}` } : {}
      const res = await fetch(`/api/chat/resume?sid=${encodeURIComponent(sid)}&probe=1`, { headers: authHeaders })
      if (!res.ok) return
      const data = await res.json()
      if (data.status === 'active') {
        // Generation is still running server-side — open a fresh assistant
        // bubble and catch up from the very beginning of the buffer.
        resumingRef.current = true
        setReconnecting(true)
        setStreaming(true)
        setMessages(prev => [...prev, { role: 'assistant', content: '' }])
        accLenRef.current = 0
        const controller = new AbortController()
        abortRef.current = controller // stop button works during recovery too
        let outcome = 'failed'
        try { outcome = await runResumeLoop(sid, 0) } finally {
          resumingRef.current = false
          setReconnecting(false)
          if (abortRef.current === controller) abortRef.current = null
        }
        if (outcome === 'none' || outcome === 'stalled' || outcome === 'failed') {
          setStreaming(false)
          resumeGiveUp()
        }
      } else if (data.status === 'done') {
        // Finished while we were away. The final session save usually
        // landed in the loaded transcript already — only append when the
        // last assistant bubble does not already carry this exact reply.
        const full = await fetch(`/api/chat/resume?sid=${encodeURIComponent(sid)}&offset=0`, { headers: authHeaders })
        if (!full.ok) return
        const doneData = await full.json().catch(() => null)
        if (doneData?.status !== 'done') return
        const reply = doneData.reply || doneData.content || ''
        if (!String(reply).trim()) return
        setMessages(prev => {
          const next = [...prev]
          const last = next[next.length - 1]
          if (last && last.role === 'assistant' && String(last.content || '') === String(doneData.reply || '')) return next
          const assistantMsg = { role: 'assistant', content: reply }
          applyChatMeta(assistantMsg, doneData, full)
          next.push(assistantMsg)
          return next
        })
      }
    } catch { /* probe is best-effort */ }
  }

  async function send(retryConvo) {
    // ⚠️ Handler-reference guard: if send ever gets wired directly as an event
    // handler (onClick={send}), React passes the SyntheticEvent as retryConvo.
    // An event object would poison the messages state (the historic
    // "g.map is not a function" crash class) AND JSON.stringify(event) throws
    // "Converting circular structure to JSON", which surfaces as a bogus
    // "Network error" bubble before the fetch even fires. Treat any truthy
    // non-array retryConvo as a normal (non-retry) send instead.
    if (retryConvo && !Array.isArray(retryConvo)) retryConvo = null
    const q = input.trim()
    if (loading || resumingRef.current || sendingRef.current) return // resume loop owns the stream
    sendingRef.current = true
    // v5.30.46 — idempotency key: reused on auto-retry of the same turn,
    // fresh otherwise. The server 409s a second parallel turn with the
    // same key instead of double-charging and racing two generations.
    const requestId = (retryConvo && lastRequestIdRef.current) ? lastRequestIdRef.current : crypto.randomUUID()
    lastRequestIdRef.current = requestId
    if (!retryConvo && !q && !attachedFile && contextFiles.length === 0) return
    // v5.30.50 — a fresh turn resets the Hybrid Agent live surfaces: the
    // workspace listing belongs to the previous turn (cleared), and stale
    // diff dismissals must not hide the next turn's review.
    setLiveFiles(null)
    setDiffDismissed({})

    // Hoisted so the retry path (retryConvo set) skips straight to the fetch
    let newMessages = retryConvo || null
    let wasImage = false
    let sid = sessionId

    if (!retryConvo) {
    // Lazy-generate session ID on first send (avoids hydration mismatch
    // from generating it during render).
    // NOTE: read the id into a local — `setSessionId` alone would leave the
    // closure's `sessionId` still '' for THIS fetch, so the very first
    // message of every new conversation arrived at the API with
    // sessionId:'' and was silently never saved to history.
    if (!sid) {
      sid = crypto.randomUUID()
      setSessionId(sid)
    }

    // Build the message content with file attachment if present
    let messageContent = q
    // v5.30.17 — reply reference: the chip above the composer @-mentions the
    // message being replied to; its excerpt goes out as blockquote context so
    // the model sees exactly which prior message the new question continues.
    if (replyRef && q) {
      const ctx = buildReplyContext(replyRef.excerpt, messages[replyRef.index]?.role)
      if (ctx) messageContent = `${ctx}\n\n${q}`
    }
    if (attachedFile && attachedContent) {
      if (attachedIsImage) {
        // For images: [Image: filename]\n<base64 data>
        messageContent = `[Image: ${attachedFile}]\n${attachedContent}`
        if (q) messageContent += '\n' + q
      } else {
        // For text files: [File: filename]\n<file content>\n\n<user message>
        messageContent = `[File: ${attachedFile}]\n${attachedContent}`
        if (q) messageContent += '\n\n' + q
      }
    }
    // v5.30.52 — Context Tagger: fetch every tagged workspace file's real
    // content and prepend it as [File: …] blocks (the format the model
    // already parses). Content reads hit the SAME workspace the menu listed
    // (ctxWorkspace) even if a fresh chat generated its session id since.
    let taggedFiles = []
    if (contextFiles.length > 0) {
      taggedFiles = contextFiles.slice()
      try {
        const token = user ? ((await supabasePublic?.auth?.getSession())?.data?.session?.access_token || '') : ''
        const contents = {}
        await Promise.all(taggedFiles.map(async (f) => {
          try {
            const res = await fetch(`/api/vfs?path=${encodeURIComponent(f.path)}&workspace=${encodeURIComponent(ctxWorkspace || sid || 'default')}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
            const d = await res.json()
            if (d && d.ok && typeof d.content === 'string' && !d.isBase64) contents[f.path] = d.content
          } catch {}
        }))
        const prefix = buildContextPrefix(taggedFiles, contents)
        if (prefix) messageContent = prefix + messageContent
      } catch {}
    }

    const userMsg = { role: 'user', content: messageContent }
    // v5.30.52 — the tagged file names ride the message so the bubble
    // renders the blue @ chips after reload too (display-only metadata).
    if (taggedFiles.length > 0) {
      userMsg.contextFiles = taggedFiles.map(f => f.name).slice(0, 10)
      if (q) userMsg.fileQuestion = q
    }
    // Store image data separately for display rendering (avoids embedding base64 in content string for display)
    if (attachedIsImage && attachedContent) {
      userMsg.userImageData = attachedContent
    }
    // v5.14 — text-file attachments: `content` keeps the full [File: …]
    // payload for the API, but the typed question is remembered separately
    // so the conversation card renders ONLY the question — never the
    // mirrored file body (uploading an HTML file used to dump its entire
    // source into the bubble).
    if (attachedFile && attachedContent && !attachedIsImage) {
      userMsg.fileQuestion = q
    }
    newMessages = [...messages, userMsg]
    // Keep the exact conversation sent for this reply — an empty-response
    // auto-retry re-runs it verbatim (same sessionId, no re-append).
    lastConvoRef.current = newMessages
    emptyRetryRef.current = false
    setMessages(newMessages)
    setInput('')
    setReplyRef(null) // v5.30.17 — the reply reference rode along with this send
    if (textareaRef.current) textareaRef.current.style.height = 'auto'

    // Capture attachment state before clearing
    wasImage = attachedIsImage

    setLoading(true)

    // Collapse bar after sending
    setBarExpanded(false)

    // Clear attachment after sending
    setAttachedFile(null)
    setAttachedContent('')
    // v5.30.52 — the tagged files rode along with this send; clear the pills
    setContextFiles([])
    setAttachedIsImage(false)

    if (!firstMessageSent.current) {
      firstMessageSent.current = true
      studySessionRef.current = await startSession('chat', null, q.slice(0, 200))
    } else if (studySessionRef.current) {
      markFollowUp(studySessionRef.current)
    }
    } // end if (!retryConvo)

    if (!retryConvo) setLoading(true)
    else {
      setLoading(true)
      // Retry re-adds nothing — the conversation already ends with the user message
      setMessages(retryConvo)
    }

    try {
      // Wire the request to an AbortController so the stop button can cancel
      // it — the SSE stream (or legacy JSON response) ends immediately.
      const controller = new AbortController()
      abortRef.current = controller

      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(user ? { Authorization: `Bearer ${(await supabasePublic?.auth?.getSession())?.data?.session?.access_token || ''}` } : {}),
        },
        signal: controller.signal,
        body: JSON.stringify({
          // v5.30.45 — the request carries CLEAN conversation state: no
          // display-only base64 (imageData / userImageData rode along and
          // re-uploaded megabytes on every follow-up of an image chat).
          // The durable image ref (url only) rides along so server-side
          // session saves keep the image alive across turns.
          messages: newMessages.map(m => {
            const out = { role: m.role, content: m.content }
            if (m.fileQuestion) out.fileQuestion = m.fileQuestion
            // v5.30.52 — tagged-file names ride to the server so saved
            // history keeps the blue @ chips (display-only metadata).
            if (Array.isArray(m.contextFiles) && m.contextFiles.length > 0) out.contextFiles = m.contextFiles
            if (m.image && typeof m.image.url === 'string' && m.image.url) out.image = m.image
            return out
          }),
          sessionId: sid,
          requestId,
          userId: user?.id || null,
          model: wasImage ? undefined : model, // Vision model is auto-selected by API
          systemPrompt: customSystemPrompt || undefined,
          focusMode: focusMode || 'All',
          proMode: proMode || false,
          proModeType: proModeType || undefined,
          effort,
          stream: true, // SSE — tokens render as they arrive (server falls back to JSON transparently)
        })
      })

      // Shared post-processing moved to component scope (v5.20) — the
      // resumable-stream finalizer reuses it for recovered replies.

      const contentType = res.headers.get('content-type') || ''

      if (contentType.includes('text/event-stream') && res.body) {
        // ── Streaming path — buffered flushes keep rendering smooth ──
        // Per-delta setState re-rendered the whole client and re-parsed the
        // growing markdown per token (the streaming freeze/glitch). Deltas
        // now accumulate and flush to state at ~10Hz instead.
        accLenRef.current = 0
        setMessages(prev => [...prev, { role: 'assistant', content: '' }])
        setStreaming(true)
        let acc = ''
        let finalEvent = null
        // v5.55 — fresh AgentTrace collector per turn (drives the live
        // trace; applyChatMeta stamps the persisted msg.trace on settle)
        traceRef.current = { status: 'working', startTime: Date.now(), endTime: null, toolsUsed: 0, sections: { thoughts: [], filesRead: [], filesChanged: [], skills: [], actionsTaken: [], executionPlan: [], todo: [], liveActivity: [] }, finalResponse: null, failure: null, approval: null, _thoughtsBuf: '' }
        let flushTimer = null
        const flushNow = () => {
          if (flushTimer) { clearTimeout(flushTimer); flushTimer = null }
          setMessages(prev => {
            const next = [...prev]
            const last = next[next.length - 1]
            if (last && last.role === 'assistant') next[next.length - 1] = { ...last, content: acc }
            return next
          })
        }
        const scheduleFlush = () => {
          if (flushTimer) return
          // v5.23 — 30ms (~33Hz): continuous-motion cadence, halves the
          // worst-case display latency the v5.17 55ms tuning added. Memo'd
          // markdown carries the parse cost; 33Hz keeps it inside frame budget.
          flushTimer = setTimeout(flushNow, 30)
        }
        try {
          await streamSSE(res, (evt) => {
            if (evt.type === 'delta') {
              acc += evt.v
              accLenRef.current = acc.length // resume offset if the network drops
              scheduleFlush()
            } else if (evt.type === 'reasoning') {
              // v5.30.49 — chain-of-thought peeled off the stream server-side;
              // renders in the collapsible Reasoning block, never the bubble.
              liveReasoningRef.current = (liveReasoningRef.current + String(evt.v || '')).slice(-8000)
              setLiveReasoning(liveReasoningRef.current)
              if (traceRef.current) { traceRef.current._thoughtsBuf = (traceRef.current._thoughtsBuf + String(evt.v || '')).slice(-6000); traceBump() }
            } else if (evt.type === 'done') {
              finalEvent = evt
            } else if (evt.type === 'error') {
              finalEvent = evt
            } else if (evt.type === 'status' && evt.tool === 'generate_image') {
              // Server started the image tool — swap the generic thinking
              // indicator for a dedicated shimmer card.
              setImageGenerating(true)
              // v5.30.55 — the image card is the ONLY surface for image
              // turns: strip the compose agent-UI card + live activity line
              // (mounted by the v5.30.51 every-turn compose status) so the
              // working UI never rides alongside the card. This also covers
              // auto-detected image turns the server cannot gate up-front.
              setLiveToolName(null)
              liveReasoningRef.current = ''
              setLiveReasoning('')
              setLiveTasks(prev => prev.filter(t => t.tool !== 'compose'))
            } else if (evt.type === 'status' && evt.phase === 'start' && evt.tool) {
              // v5.30.49 — a generic tool is running: the Reasoning block
              // shows the live activity line (image tools keep their own
              // shimmer card; exec tools are handed to the terminal below).
              if (evt.tool !== 'screenshot_page') setLiveToolName(String(evt.tool).slice(0, 40))
              // v5.30.50 — its task board card (Active, spinner, progress)
              if (evt.tool !== 'screenshot_page' && evt.tool !== 'generate_image') {
                setLiveTasks(prev => [...prev.slice(-11), { tool: String(evt.tool).slice(0, 40), active: true, ok: null, note: '' }])
              }
              // v5.55 — compose is the reply pipeline itself, not an agent
              // tool: the trace renders only when REAL tools run.
              if (traceRef.current && evt.tool && evt.tool !== 'compose') {
                const t = traceRef.current
                const buf = String(t._thoughtsBuf || '').trim()
                if (buf) { t.sections.thoughts.push(...buf.split(/\n+/).map(x => x.trim()).filter(Boolean).slice(0, 6)); t.sections.thoughts = t.sections.thoughts.slice(-8) }
                t._thoughtsBuf = ''
                t.sections.actionsTaken.push({ command: String(evt.tool).slice(0, 40), status: 'active', output: '' })
                t.toolsUsed += 1
                t.sections.liveActivity.push({ label: `Tool started: ${String(evt.tool).slice(0, 40)}`, time: new Date().toTimeString().slice(0, 8) })
                traceBump()
              }
            } else if (evt.type === 'status' && evt.phase === 'exec') {
              // v5.13 — AI called an exec tool: auto-switch to Live Terminal
              // and mirror the process (code → executing → output).
              setLiveToolName(null) // the terminal card owns the surface now
              openTerminalForExec(evt)
              if (traceRef.current) {
                const t = traceRef.current
                t.sections.filesChanged.push({
                  name: `exec-${LANG_NAMES[evt.language_id] || 'code'}`,
                  meta: 'Executed · live',
                  lines: String(evt.code || '').split('\n').slice(0, 24).map(l => ['ctx', l]),
                })
                t.sections.liveActivity.push({ label: `Executing ${LANG_NAMES[evt.language_id] || 'code'}`, time: new Date().toTimeString().slice(0, 8) })
                traceBump()
              }
              // v5.30.50 — the inline Bolt terminal card mirrors the run
              setLiveExec({
                lang: LANG_NAMES[evt.language_id] || 'code',
                code: String(evt.code || '').split('\n').slice(0, 12).join('\n'),
                running: true,
                output: '',
                exitCode: null,
                success: true,
              })
            } else if (evt.type === 'status' && evt.phase === 'done') {
              // v5.13 — exec finished: show the output in the terminal, then
              // auto-return to the conversation after a short read window.
              setLiveToolName(null)
              finishTerminalExec(evt)
              // v5.30.50 — mark the task card done, attach the real output to
              // the inline terminal card, refresh the workspace listing when
              // an exec ran (its auto-save puts new files there).
              const okNow = evt.success !== false
              setLiveTasks(prev => {
                const next = prev.slice()
                for (let k = next.length - 1; k >= 0; k--) {
                  if (next[k].active && (!evt.tool || next[k].tool === evt.tool)) {
                    next[k] = { ...next[k], active: false, ok: okNow, note: okNow ? '' : String(evt.output || 'failed').replace(/\s+/g, ' ').slice(0, 120) }
                    break
                  }
                }
                return next
              })
              setLiveExec(prev => prev
                ? { ...prev, running: false, output: String(evt.output || ''), exitCode: evt.exit_code, success: okNow }
                : prev)
              if (liveExecRef.current) refreshAgentFiles()
              if (traceRef.current) {
                const t = traceRef.current
                const okDone = evt.success !== false
                const act = [...t.sections.actionsTaken].reverse().find(a => a.status === 'active' && (!evt.tool || a.command === evt.tool))
                if (act) {
                  act.status = okDone ? 'completed' : 'failed'
                  if (evt.output) act.output = String(evt.output).slice(0, 220)
                }
                const fc = t.sections.filesChanged.find(f => f.meta === 'Executed · live')
                if (fc) fc.meta = `Executed · exit ${evt.exit_code != null ? evt.exit_code : (okDone ? 0 : 1)}`
                t.sections.liveActivity.push({ label: `${okDone ? 'Completed' : 'Failed'}: ${String(evt.tool || 'tool').slice(0, 40)}`, time: new Date().toTimeString().slice(0, 8) })
                traceBump()
              }
            }
          })
        } finally {
          // Land whatever remains buffered (also covers abort mid-stream)
          flushNow()
        }
        setStreaming(false)
        setImageGenerating(false)
        // v5.30.49 — the turn settled: the live Reasoning block hands over to
        // the persisted transcript (msg.reasoning) rendered collapsed.
        liveReasoningRef.current = ''
        setLiveReasoning('')
        setLiveToolName(null)
        // v5.30.50 — the live task cards / exec terminal hand over to their
        // persisted equivalents (msg.checkpoint ledger / codeExecuted flags);
        // the workspace listing stays on the last row until the next send.
        setLiveTasks([])
        setLiveExec(null)
        // v5.55 — the live trace handed over to msg.trace (applyChatMeta)
        traceRef.current = null
        setTraceTick(0)
        const data = finalEvent || {}

        // ── Empty-response auto-retry ──
        // A provider can return HTTP 200 with zero content (rare, but it
        // renders as a useless "Something went wrong"). Retry the exact same
        // conversation once before giving the user an error.
        const emptyReply = !data.error && !String(data.reply || '').trim() && !acc.trim() && !data.imageGenerated
        if (emptyReply && lastConvoRef.current && !emptyRetryRef.current) {
          emptyRetryRef.current = true
          setMessages(prev => prev.slice(0, -1))
          // v5.30.28 — this early return skips the reset at the tail of send().
          // Leaving `loading` true left the composer stuck in its animated
          // "request in flight" visual forever (the stuck glowing bar), and
          // the stale-closure `if (!loading)` check silently dropped the
          // scheduled retry. Reset everything before handing off.
          setStreaming(false)
          setImageGenerating(false)
          liveReasoningRef.current = ''
          setLiveReasoning('')
          setLiveToolName(null)
          setLiveTasks([])
          setLiveExec(null)
          abortRef.current = null
          setLoading(false)
          sendingRef.current = false
          setTimeout(() => send(lastConvoRef.current), 400)
          return
        }
        const assistantMsg = { role: 'assistant', content: '' }
        if (data.error) {
          // Server error payloads are user-facing copy — surface verbatim on
          // the notice card; the action button (driven by upgrade_url) is the
          // way out instead of an appended text nudge.
          // v5.30.17 — also flag it as an error: unflagged failure texts used
          // to render as a normal bubble WITH an action bar underneath (the
          // "duplicate action bar under the error message" report).
          assistantMsg.content = data.error
          assistantMsg.isError = true
          // v5.30.46 — a turn that stopped mid-task with completed steps
          // renders the checkpoint card (progress + Resume) instead of a
          // bare error wall. Nothing the user paid for is lost silently.
          if (data.checkpoint && Array.isArray(data.checkpoint.steps) && data.checkpoint.steps.length > 0) {
            assistantMsg.notice = 'checkpoint'
            assistantMsg.checkpoint = data.checkpoint
          }
        } else {
          // `done` is authoritative — replaces the live buffer (covers forced
          // tool retries where the model streamed discardable preamble text)
          assistantMsg.content = data.reply || acc || "I couldn't generate a response for that. Please try sending it again."
          if (!data.reply && !acc.trim()) assistantMsg.isError = true
        }
        applyChatMeta(assistantMsg, data, res)
        setMessages(prev => { const next = [...prev]; next[next.length - 1] = assistantMsg; return next })
      } else {
        // ── Legacy JSON path (server without stream support / error JSON) ──
        const data = await res.json()
        // v5.30.46 — server refused this send as a duplicate of an in-flight
        // turn (same requestId). The original request owns the stream; drop
        // this one quietly and keep the optimistic user message.
        if (res.status === 409 && data?.duplicate) {
          setStreaming(false)
          setImageGenerating(false)
          setLoading(false)
          sendingRef.current = false
          return
        }
        const assistantMsg = { role: 'assistant', content: data.reply || data.error || "I couldn't generate a response for that. Please try sending it again." }
        // v5.30.17 — a server error payload is a notice, not content (used to
        // render as a normal bubble with an action bar). isError follows what
        // is actually displayed: reply > error > fallback.
        if (!data.reply) assistantMsg.isError = true
        applyChatMeta(assistantMsg, data, res)
        setMessages(prev => [...prev, assistantMsg])
      }
    } catch (err) {
      setStreaming(false)
      setImageGenerating(false)
      // v5.30.49 — a stopped turn keeps the reasoning it already thought
      // through: stamp the live transcript into the last assistant message
      // (the block collapses instead of vanishing), then clear the live state.
      const streamedReasoning = liveReasoningRef.current
      liveReasoningRef.current = ''
      setLiveReasoning('')
      setLiveToolName(null)
      // v5.30.50 — live task cards / exec terminal follow the same rule:
      // what the stop cut off is not claimed as persisted state.
      setLiveTasks([])
      setLiveExec(null)
      if (err?.name === 'AbortError') {
        flushAssistantDelta() // land the tail the stop button cut off
        if (streamedReasoning.trim()) {
          setMessages(prev => {
            const next = [...prev]
            const last = next[next.length - 1]
            if (last && last.role === 'assistant' && !last.reasoning) {
              next[next.length - 1] = { ...last, reasoning: streamedReasoning.slice(-8000) }
            }
            return next
          })
        }
        // User pressed stop — keep whatever already streamed. If nothing
        // arrived yet, drop the empty assistant bubble instead of showing it.
        setMessages(prev => {
          const next = [...prev]
          const last = next[next.length - 1]
          if (last && last.role === 'assistant' && !last.content) next.pop()
          return next
        })
      } else if (sid && !resumingRef.current) {
        // v5.20 — network drop mid-generation. The server keeps generating
        // in the background and buffers output; reconnect and catch up from
        // the last character we rendered.
        flushAssistantDelta() // offset must count everything already shown
        reportClientError(err)
        resumingRef.current = true
        setReconnecting(true)
        let outcome = 'failed'
        try { outcome = await runResumeLoop(sid, accLenRef.current) } finally {
          resumingRef.current = false
          setReconnecting(false)
        }
        if (outcome === 'none' || outcome === 'stalled' || outcome === 'failed') resumeGiveUp()
      } else {
        // Feed the forensics pipeline so real network/API failures arrive with
        // a full stack instead of being indistinguishable from silent bugs.
        reportClientError(err)
        setMessages(prev => [...prev, { role: 'assistant', content: t('chat.error.network'), isError: true }])
      }
    }
    abortRef.current = null
    sendingRef.current = false
    setLoading(false)
  }

  // Stop button — aborts the streaming request, keeping partial output
  function stopGeneration() {
    abortRef.current?.abort()
  }

  // ── Notice-card resolution ──────────────────────────────────────
  // Maps an assistant message's gate/failure metadata onto a ChatNoticeCard
  // variant, matching the ComingSoonPopup card design language. Falls back
  // to the legacy amber quota card for restored history that only carries
  // the old quotaExceeded flag.
  const noticeFor = (msg, i) => {
    if (msg.role !== 'assistant') return null
    // Body copy for the transient failure cards is deliberately short and
    // fixed — verbatim server payloads read as technical chatter inside a
    // compact card. The cards below use tight, professional, human copy.
    if (msg.notice === 'upgrade') {
      return { tone: 'upgrade', icon: 'bolt', title: 'Upgrade to continue', body: msg.content, actionLabel: 'Upgrade plan', actionHref: msg.upgradeUrl || '/pricing' }
    }
    if (msg.notice === 'quota') {
      return msg.anonLimitReached
        ? { tone: 'quota', icon: 'hourglass', title: 'Daily limit reached', body: msg.content, actionLabel: 'Sign in for more', actionHref: msg.upgradeUrl || '/auth' }
        : { tone: 'quota', icon: 'alert', title: user ? 'Credits used up' : 'Free usage limit reached', body: msg.content, actionLabel: 'Upgrade plan', actionHref: msg.upgradeUrl || '/pricing' }
    }
    if (msg.notice === 'rate') {
      return { tone: 'quota', icon: 'clock', title: 'Slow down there', body: 'Too many requests in a row, try again in a few seconds.', actionLabel: msg.upgradeUrl ? 'Sign in for more' : null, actionHref: msg.upgradeUrl || null }
    }
    if (msg.notice === 'checkpoint') {
      // v5.30.46 — "never lose a thought": the turn stopped mid-task, show
      // exactly what completed (with per-step status) and resume from there.
      const cp = msg.checkpoint && typeof msg.checkpoint === 'object' ? msg.checkpoint : {}
      const steps = Array.isArray(cp.steps) ? cp.steps.filter(s => s && typeof s === 'object') : []
      const doneCount = steps.filter(s => s.ok !== false).length
      const total = Number(cp.total) || steps.length
      return {
        tone: 'checkpoint',
        icon: 'layers',
        title: 'Stopped mid-task',
        body: `I completed ${doneCount} of ${total} step${total === 1 ? '' : 's'} before stopping. Nothing was lost.`,
        steps: steps.map(s => ({ ok: s.ok !== false, tool: s.tool || 'step', note: s.note || '' })),
        actionLabel: 'Resume',
        onAction: () => resumeFromCheckpoint(i),
      }
    }
    if (msg.generationStopped && !msg.isError) {
      // v5.30.49 — the graceful-degradation card: the turn died mid-stream
      // (timeout / token limit) but the partial draft is SAVED — both on the
      // server and in this bubble. Calm tone, retry one tap away. The
      // artifactIncomplete case never lands here (the amber card owns it).
      const isTimeout = msg.stopReason === 'timeout' || msg.stopReason === 'token-limit'
      const firstArtifact = Array.isArray(msg.artifacts) ? msg.artifacts.find(a => a && typeof a === 'object') : null
      const artifactWord = firstArtifact
        ? (firstArtifact.type === 'html' ? 'HTML page' : `${String(firstArtifact.type || 'artifact').toUpperCase()} artifact`)
        : 'reply'
      return {
        tone: 'stopped',
        icon: 'hourglass',
        title: isTimeout ? 'Still building' : 'Hit a snag',
        body: isTimeout
          ? `This ${artifactWord} is taking longer than usual to build. I saved the draft. Would you like to try again?`
          : "I hit a snag while building this. I've saved your progress so far. Would you like me to try again or continue from where I left off?",
        actionLabel: 'Try again',
        onAction: () => send(messages.slice(0, i)),
      }
    }
    if (msg.notice === 'error' || msg.isError) {
      // v5.30.45 — the server's graceful-degradation text is honest and
      // actionable; show it instead of a canned wall when it's card-sized.
      // v5.30.49 — the 'Something went wrong' headline is retired: the card
      // leads with the calm, human summary on the platform's neutral card.
      const serverDetail = typeof msg.content === 'string' ? msg.content.trim() : ''
      return { tone: 'error', icon: 'warning', title: 'Hit a snag', body: serverDetail && serverDetail.length <= 140 ? serverDetail : 'That request hit a snag on our side. One more try usually sorts it.', actionLabel: 'Try again', onAction: () => send(messages.slice(0, i)) }
    }
    if (msg.quotaExceeded) {
      return { tone: 'quota', icon: 'alert', title: user ? 'Credits used up' : 'Free usage limit reached', body: msg.content, actionLabel: user ? 'Upgrade plan' : 'Sign in for more', actionHref: msg.upgradeUrl || (user ? '/pricing' : '/auth') }
    }
    return null
  }

  // v5.30.46 — resume a turn that stopped mid-task: continue with a fresh
  // user message carrying the checkpoint context, so the model picks up
  // AFTER the completed steps instead of redoing (and re-charging) them.
  function resumeFromCheckpoint(i) {
    if (sendingRef.current || resumingRef.current || loading) return
    const cp = messages[i]?.checkpoint
    const steps = cp && Array.isArray(cp.steps) ? cp.steps.filter(s => s && typeof s === 'object') : []
    const doneNotes = steps
      .filter(s => s.ok !== false)
      .map(s => `${s.tool || 'step'} (${String(s.note || 'done').slice(0, 100)})`)
      .join('; ') || 'no completed steps recorded'
    const continuation = `Continue the task you stopped mid-way through. Steps already completed (do NOT redo them): ${doneNotes}. Pick up right after the last completed step and finish the remaining work.`
    send([...messages.slice(0, i), { role: 'user', content: continuation }])
  }



  function copy(content, i) {
    // v5.30.20 — clipboard writes fail on insecure contexts/older webviews
    // (unhandled rejection → pageerror); fall back to execCommand first.
    const text = stripMarkdown(content)
    const fallback = () => {
      try {
        const ta = document.createElement('textarea')
        ta.value = text
        ta.style.position = 'fixed'
        ta.style.opacity = '0'
        document.body.appendChild(ta)
        ta.select()
        document.execCommand('copy')
        document.body.removeChild(ta)
      } catch {}
    }
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch(fallback)
    } else fallback()
    setCopiedIndex(i)
    setTimeout(() => setCopiedIndex(null), 2000)
    // v5.30.20 — same global "Copied to clipboard" toast as the research
    // pages (OutputMenu); the icon flash stays for immediate feedback.
    showFeedback({ variant: 'toast', message: t('chat.actions.copied') })
  }

  // ── v5.30.16 message action bar handlers ────────────────────────
  // Reuses existing primitives: copy() above, showVoiceToast() for save
  // feedback, autoResize() for the composer, send(retryConvo) for rerun.
  function toggleFeedback(i, val) {
    // v5.30.20 — thumbs persist WITHOUT any migration: the vote is embedded
    // in the message object itself (messages jsonb already exists), and the
    // server's save path reads the stored array before appending the next
    // pair, so embedded fields survive every later save. The old
    // chat_sessions.feedback column (chat-message-feedback-migration.sql) is
    // now OPTIONAL — it stays supported on read for DBs where it was run.
    // persistSessionMeta keeps the device-local mirror (guests, offline).
    const next = { ...msgFeedback, [i]: msgFeedback[i] === val ? null : val }
    if (!next[i]) delete next[i]
    setMsgFeedback(next)
    if (sessionId) persistSessionMeta(sessionId, { feedback: next })
    if (user && sessionId && supabasePublic) {
      try {
        const stamped = (messages || []).map((m, idx) => {
          const hit = next[idx]
          if (!hit && !m?.feedback) return m
          const stampedMsg = { ...m }
          if (hit) stampedMsg.feedback = hit
          else delete stampedMsg.feedback
          return stampedMsg
        }).filter(Boolean)
        if (chatHistoryOn) supabasePublic
          .from('chat_sessions')
          .update({ messages: stamped })
          .eq('id', sessionId)
          .eq('user_id', user.id)
          .then(() => {}, () => {})
      } catch {}
    }
  }

  function quoteReply(content, index) {
    // The button's onMouseDown calls preventDefault() — that keeps the live
    // text selection alive until click (clicking a button would otherwise
    // clear it), so "select a phrase → tap quote" references exactly the
    // phrase. v5.30.17: the quote becomes an @-mention reply reference —
    // a chip above the composer names the message; on send the context is
    // prepended as a blockquote so the model knows what is being asked about.
    let sel = ''
    try { sel = window.getSelection ? window.getSelection().toString() : '' } catch {}
    const raw = pickQuoteSource(sel, content)
    if (!raw) return
    setReplyRef({ index, excerpt: replyChipExcerpt(raw) })
    requestAnimationFrame(() => {
      const el = textareaRef.current || collapsedInputRef.current
      if (!el) return
      el.focus()
    })
  }

  async function saveToWorkspace(i, content) {
    if (saveState[i] === 'saving') return
    if (!user) {
      showVoiceToast('info', t('chat.actions.signin_save') || 'Sign in to save to your workspace')
      return
    }
    setSaveState(s => ({ ...s, [i]: 'saving' }))
    try {
      const res = await authFetch('/api/vfs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: `notes/${workspaceFilename()}`, content: String(content || ''), mime: 'text/markdown', workspace: sessionId || 'default' }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.ok) throw new Error(data.detail || data.error || 'save failed')
      setSaveState(s => ({ ...s, [i]: 'saved' }))
      showVoiceToast('info', t('chat.actions.saved') || 'Saved to workspace')
    } catch {
      setSaveState(s => ({ ...s, [i]: 'error' }))
      showVoiceToast('error', t('chat.actions.save_failed') || "Couldn't save to workspace")
    } finally {
      setTimeout(() => setSaveState(s => ({ ...s, [i]: null })), 2500)
    }
  }

  function rerunFrom(i) {
    if (loading || resumingRef.current) return
    const truncated = rerunTruncation(messages, i)
    if (!truncated) return
    // Same contract as the empty-response auto-retry: the conversation ends
    // on the user message, lastConvoRef mirrors it, then send() replays it.
    lastConvoRef.current = truncated
    emptyRetryRef.current = false
    send(truncated)
  }

  // ── Voice Input (ASR) ──
  const [micPermModal, setMicPermModal] = useState(false)

  async function checkMicPermission() {
    try {
      const result = await navigator.permissions.query({ name: 'microphone' })
      return result.state // 'granted', 'denied', or 'prompt'
    } catch {
      // permissions.query not supported in some browsers — return null so we fall through to getUserMedia
      return null
    }
  }

  async function toggleListening(e) {
    // Do NOT call e.preventDefault() — it blocks the browser's permission popup
    // by cancelling the "user gesture" that the browser requires.
    if (e) { e.stopPropagation() }
    if (typeof window === 'undefined') return
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition

    if (!SpeechRecognition) {
      showVoiceToast('error', t('chat.voice_not_supported') || 'Voice input is not supported in this browser. Please use Chrome or Edge.')
      return
    }

    if (isListening) {
      if (recognitionRef.current) {
        recognitionRef.current.stop()
      }
      setIsListening(false)
      return
    }

    // Step 1: Check if permission is already permanently denied.
    // If so, getUserMedia will silently reject without showing a popup,
    // so we must show a modal with manual reset instructions instead.
    const permState = await checkMicPermission()
    if (permState === 'denied') {
      setMicPermModal(true)
      return
    }

    // Step 2: If permission is 'prompt' (never asked) or 'granted', proceed.
    // For 'prompt': getUserMedia will trigger the browser's permission popup.
    // For 'granted': getUserMedia will succeed immediately.
    // If permissions.query is unsupported (permState === null), try getUserMedia anyway.
    if (permState === 'prompt' || permState === null) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
        // Release the stream immediately — we only needed the permission grant
        stream.getTracks().forEach(track => track.stop())
      } catch (err) {
        if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
          // User just clicked "Block" on the popup, or it was auto-denied
          setMicPermModal(true)
        } else if (err.name === 'NotFoundError') {
          showVoiceToast('error', t('chat.voice_no_mic') || 'No microphone found. Please connect a microphone.')
        } else {
          showVoiceToast('error', t('chat.voice_error') || 'Voice input error. Please try again.')
        }
        return
      }
    }

    // Step 3: Permission is granted — start SpeechRecognition
    const recognition = new SpeechRecognition()
    recognition.continuous = true
    recognition.interimResults = true
    recognition.lang = 'en-US'

    let finalTranscript = ''

    recognition.onresult = (event) => {
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const transcript = event.results[i][0].transcript
        if (event.results[i].isFinal) {
          finalTranscript += transcript
        }
      }
      if (finalTranscript) {
        setInput(prev => prev ? prev + ' ' + finalTranscript : finalTranscript)
        finalTranscript = ''
        if (textareaRef.current) {
          setTimeout(() => autoResize(textareaRef.current), 0)
        }
      }
    }

    recognition.onerror = (event) => {
      setIsListening(false)
      if (event.error === 'not-allowed') {
        setMicPermModal(true)
      } else if (event.error === 'no-speech') {
        showVoiceToast('info', t('chat.voice_no_speech') || 'No speech detected. Please try again.')
      } else if (event.error === 'audio-capture') {
        showVoiceToast('error', t('chat.voice_no_mic') || 'No microphone found. Please connect a microphone.')
      } else {
        showVoiceToast('error', t('chat.voice_error') || 'Voice input error. Please try again.')
      }
    }

    recognition.onend = () => {
      setIsListening(false)
    }

    recognitionRef.current = recognition
    setIsListening(true)
    try {
      recognition.start()
      showVoiceToast('info', t('chat.voice_listening') || 'Listening... Speak now.')
    } catch (e) {
      setIsListening(false)
      showVoiceToast('error', t('chat.voice_error') || 'Voice input error. Please try again.')
    }
  }

  // ── System Prompt Customization ──
  function saveCustomSystemPrompt(value) {
    setCustomSystemPrompt(value)
    try {
      localStorage.setItem('kivora-custom-system-prompt', value)
    } catch {}
  }

  function resetCustomSystemPrompt() {
    setCustomSystemPrompt('')
    try {
      localStorage.removeItem('kivora-custom-system-prompt')
    } catch {}
  }

  // ── v5.18 history pipeline: meta merge → pin split → date groups ──
  // Renamed titles and pins come from sessionMeta (localStorage mirror,
  // later the DB columns); pinned conversations float above the date
  // groups under their own "Pinned" label.
  const isSessionPinned = useCallback(s => !!(sessionMeta[s.id]?.pinned ?? s.pinned), [sessionMeta])

  // ── v5.30.39 — functional Search Hub pills ──
  // Starred: sessionMeta flag (localStorage mirror always; a chat_sessions
  // column once the migration adds it — the exact pattern pinned used).
  // Toggled from the long-press action sheet; starred rows wear a small
  // yellow star so the Starred pill's filter result is traceable.
  const isSessionStarred = useCallback(s => !!(sessionMeta[s.id]?.starred ?? s.starred), [sessionMeta])
  // Coding: honest title heuristic — sessions carry no topic field, so a
  // conversation counts as coding when its title mentions dev keywords.
  const CODING_TITLE_RE = /\b(code|coding|bug|debug|error|python|javascript|typescript|react|next\.?js|node|api|css|html|sql|script|function|component|regex|git|github|docker)\b/
  const isCodingSession = s => CODING_TITLE_RE.test(chatTitle(s).toLowerCase())
  // Recent: last 7 days by updated_at — the same date source groupByDate
  // uses for its Today/This Week labels.
  const isRecentSession = s => {
    const ts = Date.parse(s.updated_at || s.created_at || '')
    return !!ts && (Date.now() - ts) < 7 * 86400000
  }
  // Which hub pill is active: null = show everything; pills toggle off.
  const [hubFilter, setHubFilter] = useState(null)

  function chatTitle(session) {
    // renamed title wins → future DB column → derived from first user msg
    const metaTitle = sessionMeta[session?.id]?.title
    if (metaTitle) return metaTitle
    if (session?.title) return session.title
    // rows can carry messages as strings/objects from legacy writes —
    // only array shapes are safe to .find() over
    const msgs = Array.isArray(session?.messages) ? session.messages : []
    const first = msgs.find(m => m?.role === 'user')
    // v5.30.17 — derive up to 80 chars: the header shows the full width of
    // the top bar (CSS truncate handles display); 40 chars read as if the
    // title was cut off long before the bar ran out of room.
    // v5.30.18 — a leading "> " quote (the reply chip's @-mention context)
    // titles the conversation with the user's actual QUESTION, not the
    // quoted excerpt; quote-only messages title from the quote.
    const raw = typeof first?.content === 'string' ? first.content : ''
    const { quote, body } = splitUserQuote(raw)
    // v5.30.19 — cap 120 (was 80): the desktop header box fits ~130 chars at
    // 13px, so an 80-char cap truncated titles that still had room; 120
    // matches the rename cap, and the drawer rows keep their own width-based
    // truncate + hover tooltip either way.
    return (body || quote || raw).slice(0, 120) || t('chat.new')
  }

  const filteredHistory = useMemo(() => {
    const q = convSearch.trim().toLowerCase()
    let base = q
      ? chatHistory.filter(s => chatTitle(s).toLowerCase().includes(q))
      : chatHistory
    // v5.30.39 — the hub pills narrow the list after search applies:
    // Recent (last 7 days), Starred, Coding (title heuristic).
    if (hubFilter === 'recent') base = base.filter(isRecentSession)
    else if (hubFilter === 'starred') base = base.filter(isSessionStarred)
    else if (hubFilter === 'coding') base = base.filter(isCodingSession)
    const pinned = base.filter(isSessionPinned)
    const rest = base.filter(s => !isSessionPinned(s))
    const groups = []
    if (pinned.length) groups.push({ labelKey: 'chat.date.pinned', sessions: pinned })
    groups.push(...groupByDate(rest))
    return groups
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chatHistory, convSearch, sessionMeta, isSessionPinned, hubFilter])

  // v5.30.39 — filter-aware empty state: each pill can legitimately
  // produce an empty list, so say which one and how to fill it.
  const historyEmptyLabel = convSearch.trim()
    ? (t('chat.no_results') || 'No conversations found')
    : hubFilter === 'starred'
      ? 'No starred conversations yet. Long-press one to star it'
      : hubFilter === 'coding'
        ? 'No coding conversations yet'
        : hubFilter === 'recent'
          ? 'Nothing in the last 7 days'
          : (t('chat.history.empty') || 'No conversations yet')

  // ── v5.30.16 — dynamic conversation title for the top bar ──
  // v5.57 — the centered conversation title (v5.30.16) was replaced by the
  // absolutely-centered Kivora wordmark on the top bar; the conversation
  // title still lives in the sidebar list, so the headerTitle machinery
  // (activeSession/chatTitle derivation) was removed with it.

  const hasInput = input.trim().length > 0 || attachedFile || contextFiles.length > 0

  const currentModel = ALL_MODELS.find(m => m.id === model) || MODELS[0]

  // ── v5.11 Live Terminal (restored) ──────────────────────────────
  // SANDBOX mode: Cloudflare Sandbox (internet, pip/npm, persistent fs).
  // JUDGE0 mode: /api/execute bash fallback when the sandbox isn't wired.
  const [terminalMode, setTerminalMode] = useState(false)
  // Ref mirror for non-reactive write paths (queued terminal writes run
  // outside the render cycle and must not read a stale closure value)
  const terminalModeRef = useRef(false)
  useEffect(() => { terminalModeRef.current = terminalMode }, [terminalMode])
  const [sandboxAvailable, setSandboxAvailable] = useState(false)
  const [aiSuggestion, setAiSuggestion] = useState(null)
  const xtermRef = useRef(null)
  // v5.28 — workspace listing inside the terminal drawer; bumping the key
  // re-fetches the listing after every executed command / exec auto-save
  const [termWsOpen, setTermWsOpen] = useState(false)
  const [termWsKey, setTermWsKey] = useState(0)
  const bumpTermWs = () => setTermWsKey((k) => k + 1)

  useEffect(() => {
    fetch('/api/sandbox?action=health')
      .then(r => r.json())
      .then(data => setSandboxAvailable(data.sandbox_available === true))
      .catch(() => setSandboxAvailable(false))
  }, [])

  // Helper to write to xterm with ANSI colors
  const termWrite = (text, color) => {
    const term = xtermRef.current
    if (!term) return
    if (color) {
      const colorMap = { green: '\x1b[32m', yellow: '\x1b[33m', red: '\x1b[31m', cyan: '\x1b[36m', gray: '\x1b[90m', reset: '\x1b[0m' }
      term.write(`${colorMap[color] || ''}${text}${colorMap.reset}`)
    } else {
      term.write(text)
    }
  }

  const termWriteln = (text, color) => {
    termWrite(text + '\r\n', color)
  }

  const termPrompt = () => {
    const term = xtermRef.current
    if (!term) return
    term.write('\r\n\x1b[32m$\x1b[0m ')
  }

  // ── v5.13: AI-driven terminal automation ────────────────────────
  // The terminal is no longer a manual tab — the AI "calls it": when code is
  // executed (execute_code tool, Run button on a code block) the chat view
  // switches to Live Terminal, mirrors the process (code → executing →
  // output), then automatically returns to the conversation when done.
  const termQueueRef = useRef([])      // writes buffered until xterm mounts
  const termAutoRef = useRef(false)    // terminal currently auto-opened by exec
  const termFinishingRef = useRef(false) // guards double done (server frame + Run button event)
  const termCloseTimerRef = useRef(null)
  const termRetryTimerRef = useRef(null)

  const LANG_NAMES = { 46: 'bash', 71: 'python', 63: 'javascript', 74: 'typescript', 82: 'sql', 62: 'java', 54: 'c++', 50: 'c', 60: 'go', 73: 'rust', 72: 'ruby', 68: 'php' }

  const flushTermQueue = () => {
    const q = termQueueRef.current
    termQueueRef.current = []
    for (const { text, color, nl } of q) {
      if (nl) termWriteln(text, color)
      else termWrite(text, color)
    }
  }

  // Ensure the terminal is mounted before writing; retries briefly because
  // the first open lazily loads the xterm chunk.
  const flushTermQueueWhenReady = (attempt = 0) => {
    if (termQueueRef.current.length === 0) return
    if (xtermRef.current) { flushTermQueue(); return }
    if (attempt > 16) { termQueueRef.current = []; return } // ~2s, give up
    if (termRetryTimerRef.current) clearTimeout(termRetryTimerRef.current)
    termRetryTimerRef.current = setTimeout(() => flushTermQueueWhenReady(attempt + 1), 120)
  }

  const queueTermWrite = (text, color, nl = false) => {
    if (xtermRef.current && terminalModeRef.current) {
      if (nl) termWriteln(text, color)
      else termWrite(text, color)
    } else {
      termQueueRef.current.push({ text, color, nl })
    }
  }

  // v5.30.50 — refresh the workspace listing for the inline Files card.
  // Same endpoint the terminal drawer renders (TerminalWorkspace); signed-in
  // users get the real files an exec auto-saved, anonymous ones 401 and the
  // card simply doesn't render (no invented data).
  const refreshAgentFiles = async () => {
    try {
      const token = user ? ((await supabasePublic?.auth?.getSession())?.data?.session?.access_token || '') : ''
      const res = await fetch('/api/vfs?workspace=' + encodeURIComponent(sessionId || 'default'), {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      })
      if (!res.ok) return
      const d = await res.json()
      if (d.ok && Array.isArray(d.files) && d.files.length) {
        setLiveFiles(d.files.slice(0, 12).map(f => ({
          path: String(f.path || f.name || '').slice(0, 120),
          size: Number(f.size) || 0,
        })))
      }
    } catch { /* listing is best-effort — the drawer remains the source of truth */ }
  }

  // Exec start: switch to terminal, echo the code being executed
  const openTerminalForExec = (evt = {}) => {
    if (termCloseTimerRef.current) { clearTimeout(termCloseTimerRef.current); termCloseTimerRef.current = null }
    termAutoRef.current = true
    termFinishingRef.current = false
    setTerminalMode(true)
    terminalModeRef.current = true
    const code = String(evt.code || '')
    const lang = LANG_NAMES[evt.language_id] || ''
    queueTermWrite('', null, true)
    queueTermWrite(`\x1b[90m── Kivora AI · running ${lang || 'code'} ──\x1b[0m`, null, true)
    if (code) {
      const lines = code.split('\n').slice(0, 40)
      queueTermWrite('\x1b[32m$\x1b[0m ', null)
      lines.forEach((l, i) => {
        queueTermWrite(l.length > 160 ? l.slice(0, 160) + '…' : l, 'cyan', i < Math.min(lines.length, 40) - 1 || lines.length > 1)
      })
      if (code.split('\n').length > 40) queueTermWrite(`… ${code.split('\n').length - 40} more lines`, 'gray', true)
    } else {
      queueTermWrite('Executing…', 'gray', true)
    }
    queueTermWrite('\x1b[90mexecuting, output will appear here\x1b[0m', null, true)
    flushTermQueueWhenReady()
  }

  // Exec done: print the output, pause, switch back to the conversation
  const finishTerminalExec = (evt = {}) => {
    if (!termAutoRef.current || termFinishingRef.current) return
    termFinishingRef.current = true
    const output = String(evt.output || '')
    if (output) {
      queueTermWrite('', null, true)
      const outLines = output.split('\n')
      const shown = outLines.slice(0, 60)
      shown.forEach((l, i) => queueTermWrite(l.length > 200 ? l.slice(0, 200) + '…' : l, null, i < shown.length - 1))
      if (outLines.length > 60) queueTermWrite(`… ${outLines.length - 60} more lines (full result in chat)`, 'gray', true)
    } else {
      queueTermWrite('(no output)', 'gray', true)
    }
    if (evt.exit_code != null && evt.exit_code !== 0 && evt.exit_code !== undefined) {
      queueTermWrite(`\x1b[31m[Exit code: ${evt.exit_code}]\x1b[0m`, null, true)
    } else if (evt.exitCode != null && evt.exitCode !== 0) {
      // Run-button bridge events carry `exitCode`
      queueTermWrite(`\x1b[31m[Exit code: ${evt.exitCode}]\x1b[0m`, null, true)
    } else {
      queueTermWrite('\x1b[32m[Done]\x1b[0m', null, true)
    }
    queueTermWrite('', null, true)
    flushTermQueueWhenReady()
    bumpTermWs() // v5.28 — chat-side exec runs auto-save files server-side
    // Switch back to the conversation once the user can read the tail
    if (termCloseTimerRef.current) clearTimeout(termCloseTimerRef.current)
    termCloseTimerRef.current = setTimeout(() => {
      termAutoRef.current = false
      setTerminalMode(false)
      terminalModeRef.current = false
    }, 2600)
  }

  // CodeBlock Run button bridge (MarkdownRenderer is decoupled from chat state)
  useEffect(() => {
    const onStart = (e) => openTerminalForExec(e.detail || {})
    const onDone = (e) => finishTerminalExec(e.detail || {})
    window.addEventListener('kivora:code-exec-start', onStart)
    window.addEventListener('kivora:code-exec-done', onDone)
    return () => {
      window.removeEventListener('kivora:code-exec-start', onStart)
      window.removeEventListener('kivora:code-exec-done', onDone)
    }
  }, [])

  // v5.16 — tell the global GlobalCodeRunner drawer to stand down: the chat
  // page mirrors exec runs inside its OWN embedded Live Terminal (open/close
  // dance timed to the conversation). Set on mount, cleared on unmount —
  // navigation to any other page re-arms the global drawer.
  useEffect(() => {
    window.__kivoraChatLive = true
    return () => { window.__kivoraChatLive = false }
  }, [])

  // Preload the xterm chunk so the first auto-open is instant
  useEffect(() => { try { XTerminal.preload?.() } catch {} }, [])

  const executeCommand = async (cmd) => {
    // ── Try Cloudflare Sandbox first ──
    if (sandboxAvailable) {
      try {
        const res = await fetch('/api/sandbox', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'exec', sandbox_id: 'terminal', command: cmd, timeout: 30000 })
        })
        const data = await res.json()
        if (data.sandbox_available && data.success !== undefined) {
          let output = data.stdout || ''
          if (data.stderr) output += (output ? '\n' : '') + data.stderr
          if (!output) output = '(no output)'
          if (data.exitCode && data.exitCode !== 0) {
            termWriteln(output)
            termWriteln(`[Exit code: ${data.exitCode}]`, 'red')
          } else {
            termWriteln(output)
          }
          bumpTermWs() // v5.28 — files the run created may have been auto-captured
          termPrompt()
          return
        }
      } catch {
        // Fall through to Judge0
      }
    }

    // ── Fallback: Judge0 (bash) ──
    try {
      const res = await fetch('/api/execute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source_code: cmd, language_id: 46 }) // Bash
      })
      const data = await res.json()

      let output = ''
      if (data.error && !data.status) {
        output = data.error
      } else {
        if (data.stdout) output += data.stdout
        if (data.compile_output) output += (output ? '\n' : '') + data.compile_output
        if (data.stderr) output += (output ? '\n' : '') + data.stderr
        if (!output) output = '(no output)'
        if (data.exit_code && data.exit_code !== 0) output += `\n[Exit code: ${data.exit_code}]`
        if (data.status?.id && data.status.id !== 3 && data.status.id !== 4) {
          output += `\n[${data.status.description}]`
        }
      }

      termWriteln(output)
    } catch {
      termWriteln('Execution failed. Check your connection.', 'red')
    }

    bumpTermWs() // v5.28 — refresh the workspace listing after each run
    termPrompt()
  }

  const askAIForCommand = async (query) => {
    termWriteln(`\x1b[90m# ${query}\x1b[0m`)

    try {
      const messages = [{ role: 'user', content: `I need a shell command for: ${query}\n\nRespond with ONLY the command, no explanation, no markdown, no code blocks. Just the raw command that can be pasted into a terminal.` }]

      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages, model: 'openai/gpt-oss-20b' })
      })
      const data = await res.json()

      if (data.reply) {
        let cmd = data.reply.trim()
        cmd = cmd.replace(/^```(?:bash|sh|shell)?\n?/, '').replace(/\n?```$/, '').trim()
        cmd = cmd.replace(/^`|`$/g, '').trim()

        if (cmd) {
          setAiSuggestion(cmd)
          termWriteln(`\x1b[33mAI suggests:\x1b[0m ${cmd}`)
          termWriteln('\x1b[90mPress Enter to run · Esc to dismiss\x1b[0m')
        }
      }
    } catch {
      termWriteln('AI request failed.', 'red')
    }

    termPrompt()
  }

  // Handle xterm input (command submitted via Enter)
  const handleXTermInput = async (cmd) => {
    // If there's an AI suggestion pending, execute it
    if (aiSuggestion) {
      const suggestion = aiSuggestion
      setAiSuggestion(null)
      await executeCommand(suggestion)
      return
    }

    // Check if this looks like a shell command
    const isCommand = /^[a-z]/.test(cmd) && (
      /^(ls|cd|pwd|cat|echo|mkdir|rm|cp|mv|grep|find|curl|wget|npm|npx|node|python|pip|git|docker|make|chmod|chown|export|source|sudo|apt|yum|brew|which|whoami|uname|df|du|ps|top|kill|clear|history)/.test(cmd)
    )

    if (isCommand) {
      await executeCommand(cmd)
    } else {
      await askAIForCommand(cmd)
    }
  }

  // Handle xterm key events for AI suggestion dismiss
  const handleXTermKey = (domEvent) => {
    if (domEvent.key === 'Escape') {
      setAiSuggestion(null)
    }
  }

  return (
    <main className="h-dvh flex bg-[#0a0a0a] overflow-hidden">
      {/* ── Artifact Side Panel (desktop) ── */}
      {artifactPanelOpen && activeArtifact && (
        <div className="w-[480px] shrink-0 hidden lg:block">
          <ArtifactViewer
            artifact={activeArtifact}
            onClose={() => { setArtifactPanelOpen(false); setActiveArtifact(null) }}
          />
        </div>
      )}
      {/* ── Artifact Side Panel (mobile overlay) ── */}
      {artifactPanelOpen && activeArtifact && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/60" onClick={() => { setArtifactPanelOpen(false); setActiveArtifact(null) }} />
          <div className="absolute inset-x-0 bottom-0 top-12 overflow-hidden">
            <ArtifactViewer
              artifact={activeArtifact}
              onClose={() => { setArtifactPanelOpen(false); setActiveArtifact(null) }}
            />
          </div>
        </div>
      )}
      {/* ── Chat Sidebar ── */}
      {historyOpen && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-40 lg:hidden" onClick={() => setHistoryOpen(false)} />
      )}
      <aside
        ref={historyRef}
        className={`fixed lg:relative z-50 lg:z-auto top-0 left-0 h-full w-[84%] max-w-[400px] lg:w-64 lg:max-w-none bg-[#0c0c0c] ghost-enter-shadow-left flex flex-col transition-transform duration-200 ${
          historyOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        {/* ── v5.30.35 — no close, no new-chat in this header: mobile
            closes via the overlay tap or picking a conversation (same
            pattern as the nav drawer's v5.30.21 decision); new chat lives
            in the main top bar's + button. ── */}
        {/* Static brand header (no link) — v5.57: icon-only K mark, matching
            the nav drawer's v5.30.34 Responsive Branding rule (sidebars carry
            the icon-only mark; the wordmark lives on the page top bar, now
            centered in the main chat top bar). h-14 geometry kept so this
            sidebar's Explore link stays Y-aligned with the drawer's first
            link by construction. */}
        <div className="h-14 px-4 shrink-0 flex items-center">
          <span className="w-6 h-6 bg-[#dc2626] rounded-lg flex items-center justify-center shrink-0">
            <svg width="12" height="12" viewBox="0 0 32 32" fill="none" aria-hidden="true">
              <path d="M16 4L6 24L16 18Z" fill="white" opacity="0.95" />
              <path d="M16 4L26 24L16 18Z" fill="white" opacity="0.55" />
              <rect x="6" y="26" width="20" height="3" rx="1.5" fill="white" opacity="0.3" />
            </svg>
          </span>
        </div>

        {/* ── Explore link — v5.57.3: hover-only Research Red. The compass
            keeps the nav drawer's icon grey #737373 and only turns Research
            Red #F87171 (= red-400) while hovered, over the subtle red-tinted
            bg-red-400/10; the route-active red branch is gone so the item
            never sits red permanently ── */}
        <div className="shrink-0">
          <Link
            href="/explore"
            className="group flex items-center gap-2.5 px-4 py-2 rounded-none text-sm font-medium transition-colors text-muted hover:text-red-400 hover:bg-red-400/10"
            onClick={() => setHistoryOpen(false)}
          >
            <IconCompass size={20} className="shrink-0 text-[#737373] group-hover:text-red-400" />
            {t('nav.explore') || 'Explore'}
          </Link>
        </div>

        {/* ── v5.30.38/39 — Search Hub (chat history sidebar ONLY): pill
            input wired to convSearch, functional pills driving hubFilter
            (Recent / Starred / Coding; second tap clears) ── */}
        <div className="px-4 pt-2.5 pb-1 shrink-0">
          <SidebarSearchHub value={convSearch} onChange={setConvSearch} activeFilter={hubFilter} onFilterChange={setHubFilter} />
        </div>

        {/* ── Conversation list ── */}
        <div className="flex-1 overflow-y-auto overscroll-behavior-contain min-h-0 mt-2">
          {user && filteredHistory.length > 0 ? (
            <div className="space-y-3">
              {filteredHistory.map(group => (
                <div key={group.labelKey}>
                  <p className="text-[10px] font-bold text-[#404040] uppercase tracking-widest px-4 mb-1">{t(group.labelKey)}</p>
                  <div className="space-y-0.5">
                    {group.sessions.map(s => (
                      // v5.57.4 — conversation rows hover Research Red like the
                      // nav rows: red-400 title + red-400/10 tint on the row,
                      // markers follow via group-hover; the selected state
                      // (bg-red-400/10 + red-400, grey markers) stays untouched.
                      <div
                        key={s.id}
                        className={`group relative flex items-center rounded-none transition-colors ${
                          s.id === sessionId ? 'bg-red-400/10' : 'hover:bg-red-400/10'
                        }`}
                      >
                        <button
                          onClick={() => { if (!sessionClickGuard()) loadSession(s) }}
                          title={chatTitle(s)}
                          onPointerDown={(e) => startSessionPress(e, s)}
                          onPointerUp={clearSessionPress}
                          onPointerLeave={clearSessionPress}
                          onPointerCancel={clearSessionPress}
                          onPointerMove={moveSessionPress}
                          onContextMenu={(e) => e.preventDefault()}
                          style={{ WebkitTouchCallout: 'none' }}
                          className={`flex-1 min-w-0 text-left px-4 py-2 text-[14px] transition-colors truncate ${
                            s.id === sessionId
                              ? 'text-red-400'
                              : 'text-[#737373] hover:text-red-400'
                          }`}
                        >
                          {(sessionMeta[s.id]?.pinned ?? s.pinned) ? (
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="inline-block mr-1 align-middle text-[#737373] group-hover:text-red-400 shrink-0" aria-hidden="true">
                              <path d="M12 17v5" />
                              <path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1Z" />
                            </svg>
                          ) : null}
                          {isSessionStarred(s) ? (
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" className="inline-block mr-1 align-middle text-[#737373] group-hover:text-red-400 shrink-0" aria-hidden="true">
                              <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
                            </svg>
                          ) : null}
                          {chatTitle(s)}
                        </button>
                        {/* v5.23 — row-inline delete icon removed: on touch devices the
                            sticky :hover state left a trash icon latched onto whichever row
                            was last tapped, which read as a UI glitch. Delete, pin, rename
                            and share all remain available via long-press → action sheet. */}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : user ? (
            <p className="text-caption text-[#404040] px-4 pt-2">{historyEmptyLabel}</p>
          ) : (
            <p className="text-caption text-[#404040] px-4 pt-2">{historyEmptyLabel}</p>
          )}
        </div>

        {/* ── Settings toggle + Profile avatar — pinned to bottom ── */}
        <div className="pt-2.5 pb-[max(10px,env(safe-area-inset-bottom))] border-t border-[#181818] shrink-0 space-y-0.5">
          <button
            onClick={() => { setSettingsOpen(!settingsOpen); if (!settingsOpen) settingsReset() }}
            className={`w-full flex items-center gap-2.5 px-4 py-2 rounded-none text-sm transition-colors font-medium ${
              settingsOpen
                ? 'bg-red-400/10 text-red-400'
                : 'text-muted hover:text-red-400 hover:bg-red-400/10'
            }`}
          >
            <IconSettings size={20} className="shrink-0" />
            {t('chat.settings') || 'Settings'}
          </button>

          {user ? (
            <Link
              href="/profile"
              className="flex items-center justify-center transition-colors rounded-none hover:bg-[#1a1a1a] px-4 py-1.5"
              onClick={() => setHistoryOpen(false)}
            >
              <UserAvatar user={user} size={28} />
            </Link>
          ) : (
            <Link
              href="/auth"
              className="flex items-center justify-center gap-1.5 bg-[#dc2626] hover:bg-red-700 text-white text-sm py-2 rounded-lg transition-colors font-semibold"
              onClick={() => setHistoryOpen(false)}
            >
              <IconUser size={20} />
              {t('nav.signin') || 'Sign in'}
            </Link>
          )}
        </div>
      </aside>

      {/* ── Settings bottom sheet (Claude AI style) — at root level so it's not constrained by sidebar ── */}
      <AnimatePresence>
      {settingsOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25, ease: 'easeOut' }}
          className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-[2px]"
          onClick={() => { setSettingsOpen(false); settingsReset() }}
        >
          <motion.div
            drag="y"
            dragListener={false}
            dragControls={settingsDragControls}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.55 }}
            onDragEnd={(e, info) => { if (info.offset.y > 110 || info.velocity.y > 700) { setSettingsOpen(false); settingsReset() } }}
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '110%' }}
            transition={{ duration: 0.3, ease: [0, 0, 0.2, 1] }}
            className="absolute bottom-0 left-0 right-0 h-[92vh] flex flex-col overflow-hidden"
            style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
            onClick={e => e.stopPropagation()}
          >
            {/* Header — Ghost Sheet (v5.36.0): no handle, no card surface;
                the header row drives the swipe-to-dismiss drag. No close X
                on the root header: swipe, tap the dimmed backdrop, or
                press Escape — no way to get trapped. */}
            <div
              className="flex items-center justify-center px-4 py-3 relative min-h-[44px] shrink-0 cursor-grab active:cursor-grabbing"
              style={{ touchAction: 'none' }}
              onPointerDown={e => settingsDragControls.start(e)}
            >
              {/* v5.30.44: the root page has NO close X — sub-pages keep
                  their back button for navigation */}
              {settingsCurrentPage !== 'root' && (
                <BackButton
                  onClick={settingsPop}
                  label={t('common.back') || 'Back'}
                  glyph={20}
                  className="absolute left-3 top-1/2 -translate-y-1/2"
                />
              )}
              {/* v5.30.43: the root page renders the mockup's large header
                  in-content — the centered bar title only shows on sub-pages */}
              {settingsCurrentPage !== 'root' && (
                <span className="text-[17px] font-semibold tracking-tight text-white">
                  {settingsCurrentPage === 'model' && 'Select model'}
                  {settingsCurrentPage === 'effort' && 'Effort'}
                  {settingsCurrentPage === 'more-models' && 'More models'}
                  {settingsCurrentPage === 'voice' && 'Voice'}
                  {settingsCurrentPage === 'usage' && 'Usage'}
                  {settingsCurrentPage === 'history' && 'Chat History'}
                  {settingsCurrentPage === 'prompt' && (t('chat.custom_prompt') || 'System Prompt')}
                </span>
              )}
            </div>

            {/* Content */}
            <div className="flex-1 overflow-y-auto px-4 py-3" style={{ scrollbarWidth: 'none' }}>
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.div
                  key={settingsCurrentPage}
                  initial={{ x: settingsSlideDir === 'push' ? 300 : -100, opacity: 0 }}
                  animate={{ x: 0, opacity: 1 }}
                  exit={{ x: settingsSlideDir === 'push' ? -100 : 300, opacity: 0 }}
                  transition={{ type: 'spring', stiffness: 300, damping: 30 }}
                >

                {/* ══════ ROOT — v5.30.43 redesign per user's HTML mockup:
                        Bento hero (active model card + Voice/Effort tiles)
                        over a glassmorphism Personalization list. The
                        mockup's Usage-tile / Chat-History-toggle / Clear-
                        all-data rows had no real backend counterpart, so
                        they are NOT faked — Effort (a real page) takes the
                        second tile. ══════ */}
                {settingsCurrentPage === 'root' && (
                  <div>
                    {/* Large header (mockup) */}
                    <div className="pt-2 pb-5 px-2">
                      <h1 className="text-3xl font-semibold text-white tracking-tight">{t('chat.settings') || 'Settings'}</h1>
                      <p className="text-[13px] text-gray-500 mt-1">Manage your Kivora experience.</p>
                    </div>

                    {/* Bento hero — Active Model card */}
                    <div className="bg-gradient-to-br from-[#1a1a1a] to-[#0a0a0a] border border-white/10 rounded-3xl p-5 shadow-2xl relative overflow-hidden mb-3">
                      <div className="absolute -top-10 -right-10 w-32 h-32 bg-red-500/10 blur-3xl rounded-full" />
                      <div className="flex justify-between items-start mb-4">
                        <div className="w-10 h-10 rounded-xl bg-red-500/10 border border-red-500/20 text-red-500 flex items-center justify-center">
                          <IconCpu size={20} />
                        </div>
                        <span className="text-[10px] font-bold text-green-400 bg-green-500/10 px-2 py-1 rounded-full border border-green-500/20 uppercase tracking-wide">Active</span>
                      </div>
                      <div className="text-[12px] text-gray-500 font-medium mb-1 uppercase tracking-wide">Current Engine</div>
                      <div className="text-xl font-bold text-white mb-4">{currentModel?.name || 'Default'}</div>
                      <button
                        onClick={() => settingsPush('model')}
                        className="w-full py-2.5 bg-white/5 hover:bg-white/10 border border-white/10 text-sm font-medium text-white rounded-xl transition-colors"
                      >
                        Switch Model
                      </button>
                    </div>

                    {/* Split row: Voice & Effort */}
                    <div className="flex gap-3 mb-6">
                      <button
                        onClick={() => settingsPush('voice')}
                        className="flex-1 bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 rounded-3xl p-4 flex flex-col items-center justify-center gap-2 hover:bg-[#111] transition-colors shadow-lg"
                      >
                        <div className="w-8 h-8 rounded-full bg-[#161616] flex items-center justify-center text-gray-400">
                          <IconSpeaker size={16} />
                        </div>
                        <div className="text-center">
                          <div className="text-[13px] font-medium text-white">Voice</div>
                          <div className="text-[10px] text-gray-500 mt-0.5 truncate max-w-full px-1">
                            {tts.currentEngine === 'browser' ? 'Browser TTS' : (tts.engines?.find(e => e.id === tts.currentEngine)?.name || 'Browser')} · {(tts.speed || 1.0).toFixed(1)}x
                          </div>
                        </div>
                      </button>
                      <button
                        onClick={() => { settingsPush('usage'); if (user) loadUsageStats(user.id) }}
                        className="flex-1 bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 rounded-3xl p-4 flex flex-col items-center justify-center gap-2 hover:bg-[#111] transition-colors shadow-lg"
                      >
                        <div className="w-8 h-8 rounded-full bg-[#161616] flex items-center justify-center text-gray-400">
                          <IconTarget size={16} />
                        </div>
                        <div className="text-center">
                          <div className="text-[13px] font-medium text-white">Usage</div>
                          <div className="text-[10px] text-gray-500 mt-0.5 truncate max-w-full px-1">
                            {creditsBalance != null ? `${creditsBalance} credits${creditsPlan ? ' · ' + creditsPlan : ''}` : 'Sign in for usage'}
                          </div>
                        </div>
                      </button>
                    </div>

                    {/* Glassmorphism list — Personalization */}
                    <p className="text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-2 ml-2">Personalization</p>
                    <div className="bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 rounded-3xl overflow-hidden shadow-2xl">
                      <button
                        onClick={() => settingsPush('prompt')}
                        className="w-full flex items-center justify-between p-4 active:bg-[#161616] transition-colors group"
                      >
                        <div className="flex items-center gap-4">
                          <div className="w-10 h-10 rounded-2xl bg-gradient-to-b from-[#1a1a1a] to-[#0a0a0a] border border-white/10 flex items-center justify-center shadow-inner group-hover:border-gray-500/30 transition-colors">
                            <IconSliders size={20} className="text-gray-400" />
                          </div>
                          <div className="text-left">
                            <div className="text-[15px] font-medium text-white">System Prompt</div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-[13px] text-gray-500">{customSystemPrompt ? 'Custom' : 'Default'}</span>
                          <IconChevronRight size={16} className="text-gray-600" />
                        </div>
                      </button>
                      {/* v5.33.0 — the mockup's Chat History row (was deferred
                          for lack of a backend; now real, see setChatHistoryPref) */}
                      <button
                        onClick={() => settingsPush('history')}
                        className="w-full flex items-center justify-between p-4 active:bg-[#161616] transition-colors group border-t border-white/5"
                      >
                        <div className="flex items-center gap-4">
                          <div className="w-10 h-10 rounded-2xl bg-gradient-to-b from-[#1a1a1a] to-[#0a0a0a] border border-white/10 flex items-center justify-center shadow-inner group-hover:border-gray-500/30 transition-colors">
                            <IconClock size={20} className="text-gray-400" />
                          </div>
                          <div className="text-left">
                            <div className="text-[15px] font-medium text-white">Chat History</div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-[13px] text-gray-500">{chatHistoryOn ? 'On' : 'Off'}</span>
                          <IconChevronRight size={16} className="text-gray-600" />
                        </div>
                      </button>
                      {/* v5.57 — Memory summary row: opens the dedicated
                          full-screen overlay (no longer a settings
                          sub-page). The settings sheet closes first so the
                          overlay owns the screen cleanly. */}
                      <button
                        onClick={() => { setMemMode(null); setMemDraft(''); setSettingsOpen(false); settingsReset(); setMemOverlayOpen(true) }}
                        className="w-full flex items-center justify-between p-4 active:bg-[#161616] transition-colors"
                      >
                        <div className="flex items-center gap-4">
                          <div className="w-10 h-10 rounded-2xl bg-gradient-to-b from-[#1a1a1a] to-[#0a0a0a] border border-white/10 flex items-center justify-center">
                            <IconDatabase size={20} className="text-gray-400" />
                          </div>
                          <div className="text-left">
                            <div className="text-[15px] font-medium text-white">Memory summary</div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <IconChevronRight size={16} className="text-gray-600" />
                        </div>
                      </button>
                    </div>

                    {/* v5.33.0 — Danger Zone (mockup): real clear-all-data,
                        double-confirmed via ConfirmDialog before the API call */}
                    <p className="text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-2 ml-2">Danger Zone</p>
                    <div className="bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 rounded-3xl overflow-hidden shadow-2xl">
                      <button
                        onClick={() => setConfirmClearData(true)}
                        className="w-full flex items-center justify-between p-4 active:bg-red-500/10 transition-colors text-red-500"
                      >
                        <div className="flex items-center gap-4">
                          <div className="w-10 h-10 flex items-center justify-center">
                            <IconTrash size={20} />
                          </div>
                          <div className="text-[15px] font-medium">Clear all data</div>
                        </div>
                      </button>
                    </div>
                  </div>
                )}

                {/* ══════ MODEL SELECTOR ══════ */}
                {settingsCurrentPage === 'model' && (
                  <div className="divide-y divide-[#2a2a2a]">
                    {ALL_MODELS.map(m => (
                      <button
                        key={m.id}
                        onClick={() => {
                          if (!modelAllowed(m)) {
                            setShowUpgrade({ name: m.name })
                            return
                          }
                          setModel(m.id)
                        }}
                        className="w-full py-4 text-left active:opacity-60 transition-opacity"
                      >
                        <div className="flex items-center gap-2.5 mb-1">
                          <span className={`text-[17px] font-medium ${model === m.id ? 'text-[#dc2626]' : 'text-white'}`}>{m.name}</span>
                          {m.pro && (
                            <span className="flex items-center gap-1 text-[10px] font-bold tracking-[0.5px] px-[7px] py-[2px] rounded-[5px] uppercase text-[#4a7fb5] bg-[rgba(74,127,181,0.12)]">
                              {!modelAllowed(m) && <IconLock size={9} />}
                              Pro
                            </span>
                          )}
                          {m.tag && !m.pro && (
                            <span className={`text-[10px] font-bold tracking-[0.5px] px-[7px] py-[2px] rounded-[5px] uppercase ${
                              m.tag.toLowerCase().includes('premium')
                                ? 'text-[#4a7fb5] bg-[rgba(74,127,181,0.12)]'
                                : m.tag.toLowerCase().includes('free') || m.tag.toLowerCase().includes('fast')
                                  ? 'text-[#4caf50] bg-[rgba(76,175,80,0.12)]'
                                  : 'text-[#888] bg-[rgba(255,255,255,0.06)]'
                            }`}>
                              {m.tag}
                            </span>
                          )}
                        </div>
                        <div className={`text-[14px] flex items-center justify-between ${model === m.id ? 'text-[#dc2626]' : 'text-[#888]'}`}>
                          <span>{m.id}</span>
                          {model === m.id && <span className="text-[20px]">✓</span>}
                        </div>
                      </button>
                    ))}

                    {/* Effort row */}
                    <div className="border-t border-[#2a2a2a]" />
                    <button
                      onClick={() => settingsPush('effort')}
                      className="w-full flex items-center py-3.5 text-left active:opacity-60 transition-opacity"
                    >
                      <div className="flex-1">
                        <div className="text-[16px] font-medium text-white">Effort</div>
                        <div className="text-[13px] text-[#888]">{(EFFORT_LEVELS.find(l => l.level === effort) || EFFORT_LEVELS[0]).label}</div>
                      </div>
                      <span className="text-[20px] text-[#888]">›</span>
                    </button>

                    {/* More models row */}
                    <button
                      onClick={() => settingsPush('more-models')}
                      className="w-full flex items-center py-3.5 text-left active:opacity-60 transition-opacity"
                    >
                      <div className="flex-1">
                        <div className="text-[16px] font-medium text-white">More models</div>
                      </div>
                      <span className="text-[20px] text-[#888]">›</span>
                    </button>
                  </div>
                )}

                {/* ══════ EFFORT SELECTOR ══════ */}
                {settingsCurrentPage === 'effort' && (
                  <div className="space-y-2 pt-2">
                    {EFFORT_LEVELS.map(opt => {
                      const selected = effort === opt.level
                      return (
                        <button
                          key={opt.level}
                          onClick={() => {
                            setEffort(opt.level)
                            try { localStorage.setItem('kivora-chat-effort', opt.level) } catch {}
                          }}
                          className={`w-full px-4 py-[18px] rounded-[14px] text-left transition-all active:scale-[0.98] ${
                            selected
                              ? 'bg-[rgba(220,38,38,0.08)] border-2 border-[#dc2626]'
                              : 'bg-[#141414] border-2 border-transparent'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-[16px] font-medium text-white">{opt.label}</span>
                            <span className={`text-[20px] text-[#dc2626] transition-opacity ${selected ? 'opacity-100' : 'opacity-0'}`}>✓</span>
                          </div>
                          <div className="text-[13px] text-[#888] mt-0.5">{opt.desc}</div>
                        </button>
                      )
                    })}
                  </div>
                )}

                {/* ══════ USAGE — v5.33.0, the mockup's deferred tile, now
                        backed by real data only: the credit balance from
                        /api/credits/balance and per-table row counts for
                        the signed-in user. Nothing here is estimated. ══════ */}
                {settingsCurrentPage === 'usage' && (
                  <div>
                    <div className="bg-gradient-to-br from-[#1a1a1a] to-[#0a0a0a] border border-white/10 rounded-3xl p-5 shadow-2xl relative overflow-hidden mb-3">
                      <div className="absolute -top-10 -right-10 w-32 h-32 bg-red-500/10 blur-3xl rounded-full" />
                      <div className="flex justify-between items-start mb-4">
                        <div className="w-10 h-10 rounded-xl bg-red-500/10 border border-red-500/20 text-red-500 flex items-center justify-center">
                          <IconTarget size={20} />
                        </div>
                        {creditsPlan && (
                          <span className="text-[10px] font-bold text-green-400 bg-green-500/10 px-2 py-1 rounded-full border border-green-500/20 uppercase tracking-wide">{creditsPlan}</span>
                        )}
                      </div>
                      <div className="text-[12px] text-gray-500 font-medium mb-1 uppercase tracking-wide">Credit balance</div>
                      <div className="text-xl font-bold text-white mb-1">{creditsBalance != null ? creditsBalance : 'Sign in to view usage'}</div>
                      <div className="text-[12px] text-gray-500">Credits refill with your plan. Workspace files, chats and saved items are counted below.</div>
                    </div>

                    <p className="text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-2 ml-2">Your data</p>
                    <div className="bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 rounded-3xl overflow-hidden shadow-2xl">
                      {[
                        ['Chats', 'chat_sessions'],
                        ['Saved items', 'saved_results'],
                        ['Workspace files', 'agent_files'],
                        ['Projects', 'projects'],
                        ['Tasks', 'tasks'],
                        ['Documents', 'documents'],
                      ].map(([label, key], i) => (
                        <div key={key} className={`w-full flex items-center justify-between p-4 ${i > 0 ? 'border-t border-white/5' : ''}`}>
                          <div className="text-[15px] font-medium text-white">{label}</div>
                          <div className="text-[13px] text-gray-500">{usageStats ? (usageStats[key] ?? '—') : '—'}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* v5.57 — the memory page moved to its own full-screen
                    overlay (see memOverlayOpen below); the settings stack
                    keeps only real sub-pages. */}

                {/* ══════ CHAT HISTORY — v5.33.0, the mockup's deferred row,
                        now real: the toggle persists to
                        profiles.chat_history_enabled and every session
                        save path (client and server) honors it. ══════ */}
                {settingsCurrentPage === 'history' && (
                  <div>
                    <div className="bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 rounded-3xl overflow-hidden shadow-2xl">
                      <div className="w-full flex items-center justify-between p-4">
                        <div className="flex items-center gap-4">
                          <div className="w-10 h-10 rounded-2xl bg-gradient-to-b from-[#1a1a1a] to-[#0a0a0a] border border-white/10 flex items-center justify-center shadow-inner">
                            <IconClock size={20} className="text-gray-400" />
                          </div>
                          <div>
                            <div className="text-[15px] font-medium text-white">Save chat history</div>
                            <div className="text-[12px] text-gray-500 mt-0.5">{chatHistoryOn ? 'New chats are saved to your account.' : 'New chats are not being saved.'}</div>
                          </div>
                        </div>
                        <button
                          role="switch"
                          aria-checked={chatHistoryOn}
                          aria-label="Save chat history"
                          disabled={!user}
                          onClick={() => setChatHistoryPref(!chatHistoryOn)}
                          className={`relative w-11 h-6 rounded-full transition-colors shrink-0 disabled:opacity-40 ${chatHistoryOn ? 'bg-red-600' : 'bg-[#2a2a2a]'}`}
                        >
                          <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white transition-transform ${chatHistoryOn ? 'translate-x-5' : ''}`} />
                        </button>
                      </div>
                    </div>
                    <p className="text-[12px] text-gray-500 mt-3 ml-2 leading-relaxed">
                      When off, new conversations stay on this device only and are not written to your account. Existing history is kept until you remove it — per-chat from the sidebar, or everything at once in the Danger Zone.
                    </p>
                  </div>
                )}

                {/* ══════ MORE MODELS ══════ */}
                {settingsCurrentPage === 'more-models' && (
                  <div className="divide-y divide-[#2a2a2a]">
                    {EXTRA_MODELS.map(m => (
                      <button
                        key={m.id}
                        onClick={() => {
                          if (!modelAllowed(m)) {
                            setShowUpgrade({ name: m.name })
                            return
                          }
                          setModel(m.id)
                        }}
                        className="w-full py-4 text-left active:opacity-60 transition-opacity"
                      >
                        <div className="flex items-center gap-2.5">
                          <span className={`text-[17px] font-medium ${model === m.id ? 'text-[#dc2626]' : 'text-white'}`}>{m.name}</span>
                          {m.pro && (
                            <span className="flex items-center gap-1 text-[10px] font-bold tracking-[0.5px] px-[7px] py-[2px] rounded-[5px] uppercase text-[#4a7fb5] bg-[rgba(74,127,181,0.12)]">
                              {!modelAllowed(m) && <IconLock size={9} />}
                              Pro
                            </span>
                          )}
                        </div>
                        <div className={`text-[14px] flex items-center justify-between mt-1 ${model === m.id ? 'text-[#dc2626]' : 'text-[#888]'}`}>
                          <span>{m.id}</span>
                          {model === m.id && <span className="text-[20px]">✓</span>}
                        </div>
                      </button>
                    ))}
                  </div>
                )}

                {/* ══════ VOICE — the exact same card the text-bar voice icon
                        used to open (v5.30 unification: one design, one
                        source of truth — components/ComingSoonPopup.jsx) ══════ */}
                {settingsCurrentPage === 'voice' && (
                  <div className="py-6 flex justify-center">
                    <div className="w-full max-w-[360px]">
                      <ComingSoonCard feature="Voice Settings" onClose={settingsPop} />
                    </div>
                  </div>
                )}

                {/* ══════ SYSTEM PROMPT — v5.30.43 redesign per mockup:
                        rounded-3xl inset editor with soft red focus-within
                        border, Reset Default + white pill Save Changes.
                        Auto-save on change stays (existing behavior); the
                        button is the explicit confirm. ══════ */}
                {settingsCurrentPage === 'prompt' && (
                  <div className="py-2 flex flex-col">
                    <label className="text-[12px] font-medium text-gray-500 mb-2 ml-1">{t('chat.custom_prompt.label') || 'Custom Instructions'}</label>
                    <div className="bg-[#0a0a0a] border border-white/10 rounded-3xl p-1 relative shadow-inner focus-within:border-red-500/50 transition-colors">
                      <textarea
                        rows={7}
                        className="w-full bg-transparent px-4 py-4 text-[15px] text-gray-200 placeholder-gray-600 focus:outline-none resize-none leading-relaxed"
                        placeholder="e.g., You are a senior developer. Do not explain basic concepts..."
                        value={customSystemPrompt}
                        onChange={e => {
                          saveCustomSystemPrompt(e.target.value)
                          setSettingsPromptSaved(true)
                          setTimeout(() => setSettingsPromptSaved(false), 1500)
                        }}
                      />
                    </div>
                    <div className="mt-6 flex justify-between items-center">
                      <button
                        onClick={() => { resetCustomSystemPrompt(); setSettingsPromptSaved(true); setTimeout(() => setSettingsPromptSaved(false), 1500) }}
                        className="text-[13px] text-gray-400 hover:text-white transition-colors px-2 py-1"
                      >
                        {t('chat.custom_prompt.reset') || 'Reset Default'}
                      </button>
                      {settingsPromptSaved ? (
                        <span className="text-[13px] text-emerald-400 flex items-center gap-1 pr-2">
                          <IconCheck size={12} /> Saved
                        </span>
                      ) : (
                        <button
                          onClick={() => { saveCustomSystemPrompt(customSystemPrompt); setSettingsPromptSaved(true); setTimeout(() => setSettingsPromptSaved(false), 1500) }}
                          className="px-6 py-2.5 bg-white text-black text-[13px] font-semibold rounded-full active:scale-95 transition-transform shadow-lg"
                        >
                          {t('chat.custom_prompt.save') || 'Save Changes'}
                        </button>
                      )}
                    </div>
                  </div>
                )}



                </motion.div>
              </AnimatePresence>
            </div>

            {/* v5.57 — the memory editing text bar moved with the memory
                page into its full-screen overlay (rendered there, pinned to
                the overlay's bottom edge). */}
          </motion.div>
        </motion.div>
      )}
      </AnimatePresence>

      {/* ═══ v5.57 — MEMORY SUMMARY: full-screen overlay (Workspace pattern,
          z-[9995] sits above every chrome layer but BELOW the memory Ghost
          Bottom Sheet stack at z-9996/9997 so per-action sheets slide over
          it). Back button exits modes first (text bar → popover), then
          closes. 3-dot menu = floating Currency-Card popover; body scrolls
          in a centered 480px column; the conditional text bar exists ONLY
          while editing/adding. ═══ */}
      <AnimatePresence>
      {memOverlayOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.22, ease: 'easeOut' }}
          className="fixed inset-0 z-[9995] bg-[#0a0a0a] flex flex-col"
          role="dialog"
          aria-modal="true"
          aria-label="Memory summary"
        >
          {/* Header — h-14, hairline: back / centered title / 3-dot popover */}
          <div className="h-14 shrink-0 relative flex items-center justify-between px-2 border-b border-white/5">
            <button
              type="button"
              onClick={() => {
                if (memMode) { setMemMode(null); setMemDraft(''); return }
                if (memPopOpen) { setMemPopOpen(false); return }
                closeMemOverlay()
              }}
              aria-label="Back"
              title="Back"
              className="w-10 h-10 rounded-full text-[#a3a3a3] hover:text-white hover:bg-[#161616] flex items-center justify-center transition-colors shrink-0"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6" /></svg>
            </button>
            <h1 className="absolute left-1/2 -translate-x-1/2 font-semibold text-[15px] tracking-tight text-white pointer-events-none select-none">Memory</h1>
            <div className="relative shrink-0 pr-1">
              <button
                type="button"
                onClick={() => setMemPopOpen(o => !o)}
                aria-label="More options"
                title="More options"
                className="w-10 h-10 rounded-full text-[#a3a3a3] hover:text-white hover:bg-[#161616] flex items-center justify-center transition-colors"
              >
                <IconDotsHorizontal size={18} strokeWidth={2.2} />
              </button>
              {memPopOpen && (
                <>
                  {/* transparent click-catcher — no blur, no dim */}
                  <div className="fixed inset-0 z-10" onClick={() => setMemPopOpen(false)} />
                  {/* Currency Card DNA: seamless rows, rigid w-6 icon column,
                      danger row in red-500; rows open the Ghost Bottom Sheet */}
                  <div className="absolute right-2 top-11 z-20 w-56 bg-[#141414] border border-[#262626] rounded-xl shadow-2xl overflow-hidden py-1">
                    <button
                      type="button"
                      onClick={() => { setMemPopOpen(false); openMemSheet('how') }}
                      className="w-full flex items-center px-3 py-2.5 text-[13px] text-[#737373] hover:text-white hover:bg-[#1a1a1a] transition-colors text-left"
                    >
                      <span className="w-6 flex justify-start shrink-0"><IconInfo size={14} className="text-[#737373]" /></span>
                      <span className="flex-1">How memory works</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => { setMemPopOpen(false); openMemSheet('regen') }}
                      className="w-full flex items-center px-3 py-2.5 text-[13px] text-[#737373] hover:text-white hover:bg-[#1a1a1a] transition-colors text-left"
                    >
                      <span className="w-6 flex justify-start shrink-0"><IconRefreshCw size={14} className="text-[#737373]" /></span>
                      <span className="flex-1">Regenerate summary</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => { setMemPopOpen(false); openMemSheet('disable') }}
                      className="w-full flex items-center px-3 py-2.5 text-[13px] text-red-500 hover:bg-red-500/10 transition-colors text-left"
                    >
                      <span className="w-6 flex justify-start shrink-0"><IconTrash size={14} className="text-red-500" /></span>
                      <span className="flex-1">Disable memory</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Body — centered 480px column */}
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain" style={{ scrollbarWidth: 'none' }}>
            <div className="max-w-[480px] mx-auto px-5 py-6">
              <div className="pt-1 pb-6">
                <h2 className="text-[26px] font-semibold text-white tracking-tight leading-tight">What Kivora remembers</h2>
                <p className="text-[12px] text-[#525252] mt-1">Updated just now</p>
              </div>

              {MEM_SECTIONS.map((sec) => (
                <div key={sec.id} className="mb-7 group">
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="text-[14px] font-semibold text-white leading-snug">{sec.label}</h3>
                    {/* v5.57 — pencil ALWAYS visible: the old hover-only
                        reveal left touch users with no edit affordance */}
                    <button
                      type="button"
                      onClick={() => { setMemTarget(sec.id); setMemDraft(memSections[sec.id]); setMemMode('edit') }}
                      aria-label={`Edit ${sec.label}`}
                      title={`Edit ${sec.label}`}
                      className="w-6 h-6 rounded-md text-[#525252] hover:text-white hover:bg-[#1c1c1c] flex items-center justify-center transition-colors shrink-0"
                    >
                      <IconEdit size={12} />
                    </button>
                  </div>
                  <p className="text-[14px] text-gray-400 leading-relaxed">{memSections[sec.id]}</p>
                </div>
              ))}

              {/* v5.57 — '+ Add to memory' is the page's Platform Red primary;
                  hidden while the conditional bar owns the bottom edge */}
              {!memMode && (
                <button
                  type="button"
                  onClick={() => { setMemTarget('about'); setMemDraft(''); setMemMode('add') }}
                  className="w-full h-11 rounded-full bg-[#dc2626] hover:bg-red-700 text-white text-[14px] font-medium flex items-center justify-center gap-2 transition-colors mt-2"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 5v14" /><path d="M5 12h14" /></svg>
                  Add to memory
                </button>
              )}
            </div>
          </div>

          {/* v5.53/v5.57 — conditional text bar: ONLY while editing/adding */}
          {memMode && (
            <div className="shrink-0 px-4 pt-2.5 pb-[max(12px,env(safe-area-inset-bottom))] bg-[#111111] border-t border-[#262626]">
              <p className="text-[10px] text-[#525252] mb-1.5">
                {memMode === 'edit' ? 'Editing' : 'Adding to'} {MEM_SECTIONS.find(x => x.id === memTarget)?.label}
              </p>
              <div className="flex items-center gap-2">
                <input
                  autoFocus
                  type="text"
                  value={memDraft}
                  onChange={e => setMemDraft(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); commitMemBar() } if (e.key === 'Escape') { e.stopPropagation(); setMemMode(null); setMemDraft('') } }}
                  maxLength={600}
                  placeholder={memMode === 'edit' ? 'Rewrite what Kivora remembers…' : 'Add something for Kivora to remember…'}
                  className="flex-1 min-w-0 h-10 rounded-full bg-[#1a1a1a] px-4 text-[13px] text-white placeholder-[#525252] outline-none"
                />
                <button
                  type="button"
                  onClick={commitMemBar}
                  disabled={!memDraft.trim()}
                  aria-label="Send"
                  className="w-9 h-9 rounded-full bg-white text-black flex items-center justify-center hover:bg-white/90 transition-colors disabled:opacity-40 shrink-0"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 19V5" />
                    <path d="m5 12 7-7 7 7" />
                  </svg>
                </button>
              </div>
            </div>
          )}
        </motion.div>
      )}
      </AnimatePresence>

      {/* Main chat area — h-full + min-h-0 to prevent scroll collapse (research page pattern, commit 40cd66c) */}
      <div className="flex-1 min-h-0 flex flex-col min-w-0">
        {/* Top bar */}
        {/* v5.57 — locked spec: one h-14 bar on the canvas with a hairline
            border as the only structural separation; the sidebar toggle
            (custom thick-rounded triangle) and the new-chat plus are BOTH
            w-5 h-5 inside identical h-10 w-10 rounded-full targets, and the
            Kivora wordmark sits absolutely centered so it stays centered at
            every viewport width regardless of button widths. */}
        <div className="h-14 shrink-0 relative flex items-center justify-between px-[min(5vw,48px)] border-b border-white/5">
          {/* Left: sidebar toggle (mobile) / spacer (desktop) */}
          <div className="w-10 flex items-center justify-center">
            <button
              className="lg:hidden w-10 h-10 flex items-center justify-center rounded-full text-[#525252] hover:text-[#e2e2e2] hover:bg-[#161616] transition-colors"
              onClick={() => setHistoryOpen(true)}
              aria-label={t('chat.history')}
            >
              <IconSidebarToggle size={20} />
            </button>
          </div>
          {/* Center: the Kivora wordmark (v5.57) — absolutely centered; the
              conversation title still lives in the sidebar list. */}
          <h1 className="absolute left-1/2 -translate-x-1/2 font-bold text-[15px] tracking-tight text-white pointer-events-none select-none">
            Ki<span className="text-red-500">vora</span>
          </h1>
          {/* Right: new conversation */}
          <button
            onClick={clearChat}
            className="w-10 h-10 flex items-center justify-center rounded-full text-[#525252] hover:text-[#e2e2e2] hover:bg-[#161616] transition-colors"
            aria-label={t('chat.new')}
            title={t('chat.new')}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 5v14" />
              <path d="M5 12h14" />
            </svg>
          </button>
        </div>

        {/* ── v5.22 guest banner — chat is open to everyone; this is the upgrade nudge ── */}
        {!user && !guestBannerClosed && (
          <div role="status" className="shrink-0 px-4 sm:px-6 py-2 bg-[#141414]/80 border-b border-white/[0.05] flex items-center gap-3">
            <span className="text-xs text-[#a3a3a3] flex-1 min-w-0 truncate">
              {t('chat.guest_banner') || "You're chatting as a guest: history stays on this device only."}
            </span>
            <Link
              href="/auth"
              className="shrink-0 text-xs font-semibold text-white bg-[#dc2626] hover:bg-red-700 px-3 py-1.5 rounded-lg transition-colors"
            >
              {t('nav.signin') || 'Sign in'}
            </Link>
            <button
              onClick={() => {
                setGuestBannerClosed(true)
                try { window.localStorage.setItem('kv_guest_banner_dismissed', '1') } catch {}
              }}
              className="shrink-0 w-6 h-6 flex items-center justify-center rounded-md text-[#525252] hover:text-white hover:bg-white/[0.06] transition-colors"
              aria-label={t('common.close') || 'Dismiss'}
            >
              <IconClose size={13} />
            </button>
          </div>
        )}

        {/* ── v5.11 Live Terminal (restored) ── */}
        {terminalMode ? (
          <div className="flex-1 min-h-0 flex flex-col">
            {/* Terminal header */}
            <div className="flex items-center gap-2 px-4 py-2 border-b border-white/[0.06] shrink-0">
              <span className={`w-2 h-2 rounded-full ${sandboxAvailable ? 'bg-amber-500' : 'bg-green-500'} animate-pulse`} />
              <span className="text-[12px] font-mono text-[#737373] uppercase tracking-wider">Live Terminal</span>
              <span className={`text-[10px] px-1.5 py-0.5 rounded font-mono ${sandboxAvailable ? 'bg-amber-500/10 text-amber-400/70 border border-amber-500/20' : 'bg-green-500/10 text-green-400/70 border border-green-500/20'}`}>
                {sandboxAvailable ? 'SANDBOX' : 'JUDGE0'}
              </span>
              {sandboxAvailable && (
                <span className="text-[10px] text-[#525252]">· internet · pip/npm · persistent</span>
              )}
              {aiSuggestion && (
                <span className="text-[10px] text-yellow-400 ml-auto animate-pulse">AI suggestion pending · Enter to run</span>
              )}
              {/* v5.28 — toggle the persistent-workspace listing inside the drawer */}
              <button
                onClick={() => setTermWsOpen((o) => !o)}
                className={`w-7 h-7 rounded-md flex items-center justify-center transition-colors ${termWsOpen ? 'text-[#FF3366] bg-[#FF3366]/10' : 'text-[#525252] hover:text-white hover:bg-white/[0.06]'} ${aiSuggestion ? '' : 'ml-auto'}`}
                title={t('vfs.title')}
                aria-label={t('vfs.title')}
                aria-pressed={termWsOpen}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
                </svg>
              </button>
              <button
                onClick={() => setTerminalMode(false)}
                className="w-7 h-7 rounded-md flex items-center justify-center text-[#525252] hover:text-white hover:bg-white/[0.06] transition-colors"
                title="Back to chat"
                aria-label="Back to chat"
              >
                <IconArrowLeft size={13} />
              </button>
            </div>

            {/* v5.28 — persistent workspace listing (real files, unlike the
                ephemeral `ls` a terminal command sees on Judge0) */}
            <TerminalWorkspace
              visible={terminalMode && termWsOpen}
              getToken={getAuthToken}
              t={t}
              refreshKey={termWsKey}
              workspace={sessionId || 'default'}
            />

            {/* xterm.js terminal */}
            <div className="flex-1 min-h-0 bg-[#0d0d0d] p-2 terminal-xterm-container">
              <XTerminal
                ref={xtermRef}
                onInput={handleXTermInput}
                onKey={handleXTermKey}
                welcomeMessage={'\x1b[32mWelcome to Live Terminal\x1b[0m\r\nType a shell command to execute it directly.\r\nOr type a natural language query and AI will suggest a command.' + (sandboxAvailable ? '\r\n\x1b[33mSandbox mode active: internet access, pip/npm install, and persistent filesystem available.\x1b[0m' : '')}
                className="terminal-xterm"
              />
            </div>
          </div>
        ) : (
        // Messages area — flex-1 + min-h-0 + overflow-y-auto for stable scrolling (research page pattern)
        <div
          ref={scrollContainerRef}
          onScroll={(e) => {
            const el = e.currentTarget
            pinnedToBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120
          }}
          className="flex-1 min-h-0 overflow-y-auto overscroll-behavior-contain"
          role="log"
          aria-live="polite"
          aria-label={t('chat.title') || 'Chat'}
        >
          <div className="max-w-[960px] mx-auto px-[min(5vw,48px)] pt-6 pb-12 space-y-4">
            {messages.length === 0 && (
              <div className="flex flex-col items-center min-h-[65vh]">
                {/* Morphing brand mark — the chat page's nav icon, ghosted and alive in the upper void */}
                <div className="flex-1 flex items-center justify-center">
                  <div className={`morph-logo-container ${!morphActive ? 'morph-logo-settled' : ''}`}>
                    <div className="relative w-[56px] h-[56px] sm:w-[64px] sm:h-[64px]">
                      {MORPH_SHAPES.map((shape, i) => (
                        <div key={i} className={`morph-shape ${i === morphIndex ? 'morph-shape-active' : ''}`}>
                          <svg width="44" height="44" viewBox="0 0 32 32" fill="none" className="sm:w-[52px] sm:h-[52px] text-[#525252]">
                            {shape}
                          </svg>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

              </div>
            )}

            {messages.map((msg, i) => {
              const notice = noticeFor(msg, i)
              // For display: NEVER mirror a file's raw body onto the card.
              // New sends carry `fileQuestion` (the typed question only);
              // legacy messages without it fall back to the parsed body,
              // capped so a whole HTML source can't flood the bubble again.
              let displayContent = msg.content
              let hasFileAttachment = false
              let hasImageAttachment = false
              let attachmentName = ''

              if (msg.role === 'user') {
                // v5.30.52 — a message can now carry MULTIPLE [File: …]
                // blocks (Context Tagger inlines every tagged workspace
                // file). Strip ALL leading file headers so no raw header
                // leaks into the bubble; the typed question (fileQuestion)
                // stays the preferred display text.
                const fileHeaders = [...msg.content.matchAll(/^\[File: ([^\]\n]+)\]\n/g)]
                if (fileHeaders.length > 0) {
                  hasFileAttachment = true
                  attachmentName = fileHeaders[0][1]
                  if (typeof msg.fileQuestion === 'string' && msg.fileQuestion.trim()) {
                    displayContent = msg.fileQuestion
                  } else {
                    const body = msg.content.replace(/^(?:\[File: [^\]\n]+\]\n?)+/, '').replace(/^\n+/, '')
                    displayContent = body.length > 400 ? `${body.slice(0, 400)}…` : body
                  }
                }
                const imageMatch = msg.content.match(/^\[Image: (.+?)\]/)
                if (imageMatch) {
                  hasImageAttachment = true
                  attachmentName = imageMatch[1]
                  // Strip [Image: ...] prefix and base64 data from display text, keep any user text
                  displayContent = msg.content.replace(/^\[Image: .+?\]\n?/, '').replace(/^data:image\/[^\n]+/, '').trim()
                  if (!displayContent) displayContent = ''
                }
              }

              // v5.30.28 — ghost-element guard: an assistant row with no
              // content, no notice, and no attachments renders as an empty
              // rounded shell (the "weird empty rectangle" under the header —
              // a placeholder row stranded by an interrupted stream or by
              // corrupt history). Skip it entirely; the live streaming row is
              // exempt because it legitimately shows the thinking indicator
              // while its content is still empty.
              const isStreamingRow = streaming && i === messages.length - 1
              if (
                msg.role !== 'user' &&
                !isStreamingRow &&
                !String(msg.content || '').trim() &&
                !msg.userImageData &&
                !notice
              ) return null

              return (
                <div key={i} data-msg-index={i} className={`flex msg-row ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                  <div
                    className={`group ${msg.role === 'user' ? 'max-w-[85%] sm:max-w-[65%]' : 'w-full'}`}
                    onPointerDown={(e) => startBubblePress(e, msg, i)}
                    onPointerUp={clearBubblePress}
                    onPointerLeave={clearBubblePress}
                    onPointerCancel={clearBubblePress}
                    onPointerMove={moveBubblePress}
                    onContextMenu={(e) => startBubbleContextMenu(e, msg, i)}
                    style={{ WebkitTouchCallout: 'none' }}
                  >
                    {/* File/Image attachment indicator */}
                    {hasFileAttachment && (
                      <div className="flex items-center gap-1.5 mb-1.5 justify-end">
                        <div className="flex items-center gap-1.5 bg-white/[0.04] border border-white/[0.06] rounded-lg px-2.5 py-1 text-[11px] text-muted">
                          <IconFile size={10} />
                          <span>{attachmentName}</span>
                        </div>
                      </div>
                    )}
                    {/* v5.30.52 — Context Tagger: the tagged workspace files
                        persist as names and render as the blue @ chips */}
                    {Array.isArray(msg.contextFiles) && msg.contextFiles.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 mb-1.5 justify-end" data-context-files="true">
                        {msg.contextFiles.map((n, k) => (
                          <span key={k} className="px-2 py-0.5 bg-sky-500/10 border border-sky-500/20 rounded-md text-[11px] font-mono text-sky-400 flex items-center gap-1 max-w-[180px]">
                            <span className="truncate min-w-0">@ {n}</span>
                          </span>
                        ))}
                      </div>
                    )}
                    {hasImageAttachment && !msg.userImageData && (
                      <div className="flex items-center gap-1.5 mb-1.5 justify-end">
                        <div className="flex items-center gap-1.5 bg-white/[0.04] border border-white/[0.06] rounded-lg px-2.5 py-1 text-[11px] text-muted">
                          <svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.25"><rect x="2" y="2" width="12" height="12" rx="2"/><circle cx="5.5" cy="5.5" r="1.5"/><path d="M2 11l3.5-3.5 2.5 2.5 2-2L14 11"/></svg>
                          <span>{attachmentName}</span>
                        </div>
                      </div>
                    )}
                    {msg.role === 'assistant' && msg.searchUsed && (
                      <div className="flex items-center gap-1.5 mb-1.5">
                        <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="#525252" strokeWidth="1.25" strokeLinecap="round">
                          <circle cx="7" cy="7" r="5"/><path d="M11 11l3 3"/>
                        </svg>
                        <span className="text-[11px] text-[#525252]">Searched: &quot;{msg.searchQuery}&quot;</span>
                      </div>
                    )}
                    {/* v5.30.50 — the compact "Code executed" pill retired: the
                        inline Bolt terminal card (below) carries the same
                        flags with the mockup's terminal surface. */}
                    {msg.role === 'assistant' && msg.downloadFile && (
                      <div className="mb-1.5">
                        <button
                          onClick={async () => {
                            const dl = msg.downloadFile
                            if (dl.data_url) {
                              // Base64 fallback — client-side download
                              const a = document.createElement('a')
                              a.href = dl.data_url
                              a.download = dl.filename
                              a.click()
                            } else if (dl.download_url) {
                              // Sandbox download URL (requires POST with path in body)
                              try {
                                const res = await fetch(dl.download_url, {
                                  method: 'POST',
                                  headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${dl.api_key || ''}` },
                                  body: dl.download_body || JSON.stringify({ path: dl.path || `/workspace/downloads/${dl.filename}` }),
                                })
                                if (res.ok) {
                                  const blob = await res.blob()
                                  const url = URL.createObjectURL(blob)
                                  const a = document.createElement('a')
                                  a.href = url
                                  a.download = dl.filename
                                  a.click()
                                  URL.revokeObjectURL(url)
                                } else {
                                  // Fallback: try GET
                                  const a = document.createElement('a')
                                  a.href = dl.download_url
                                  a.download = dl.filename
                                  a.target = '_blank'
                                  a.click()
                                }
                              } catch {
                                const a = document.createElement('a')
                                a.href = dl.download_url
                                a.download = dl.filename
                                a.target = '_blank'
                                a.click()
                              }
                            }
                          }}
                          className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-gradient-to-r from-emerald-500/10 to-teal-500/10 border border-emerald-500/20 hover:border-emerald-500/40 text-[12px] text-emerald-300 hover:text-emerald-200 transition-colors cursor-pointer"
                        >
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>
                          </svg>
                          <span>Download {msg.downloadFile.filename}</span>
                          <span className="text-emerald-400/40 text-[10px]">
                            {msg.downloadFile.size > 1024 ? `${(msg.downloadFile.size / 1024).toFixed(1)}KB` : `${msg.downloadFile.size}B`}
                          </span>
                        </button>
                      </div>
                    )}
                    {msg.role === 'assistant' && msg.urlRead && (
                      <div className="flex items-center gap-1.5 mb-1.5">
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#60a5fa" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>
                        </svg>
                        <span className="text-[11px] text-[#60a5fa]/70">Read URL via {msg.urlReadSource || 'Jina'}</span>
                      </div>
                    )}
                    {/* ── v5.55 — KivoraAgentTrace: the unified agent-workflow
                        surface, fed by the REAL /api/chat event stream
                        (reasoning → Thoughts, status start/exec/done →
                        Actions taken + Files changed, done → completion).
                        Renders only when the turn actually ran tools;
                        when it does, it supersedes the Reasoning block and
                        task board (subsets of the same data). The final
                        text response still renders below the trace in the
                        standard message bubble. ── */}
                    {msg.role === 'assistant' && traceFor(msg, isStreamingRow) && (
                      <KivoraAgentTrace data={traceFor(msg, isStreamingRow)} onRetry={() => rerunFrom(i)} />
                    )}
                    {/* ── v5.30.49 Reasoning block ──
                        Chain-of-thought + generic tool activity: open with a
                        pulsing dot while the turn streams, collapsed to
                        'View reasoning process' afterwards. Live text comes
                        from the reasoning SSE events; persisted turns render
                        msg.reasoning collapsed. ── */}
                    {msg.role === 'assistant' && !traceFor(msg, isStreamingRow) && (msg.reasoning || (isStreamingRow && (liveReasoning || liveToolName))) && (
                      <ReasoningBlock
                        text={msg.reasoning || (isStreamingRow ? liveReasoning : '')}
                        streaming={isStreamingRow && !msg.reasoning && !!(liveReasoning || liveToolName)}
                        tool={isStreamingRow && !msg.reasoning ? liveToolName : null}
                      />
                    )}
                    {/* ── v5.30.50 Hybrid Agent blocks (mockup order 2/3a/3b/4) ──
                        Each block mounts only when its real data exists: the
                        task board from the live status pipeline or the
                        persisted checkpoint ledger; the terminal from the
                        real exec lifecycle events (or the honest flags after
                        a reload); the Files card from the real workspace
                        listing; the diff review only when this turn's
                        artifact replaces an earlier same-titled one. ── */}
                    {msg.role === 'assistant' && !traceFor(msg, isStreamingRow) && (isStreamingRow
                      ? liveTasks.length > 0
                      : (!notice && msg.checkpoint && Array.isArray(msg.checkpoint.steps) && msg.checkpoint.steps.length > 0)) && (
                      <AgentTaskBoard
                        tasks={isStreamingRow ? liveTasks : msg.checkpoint.steps}
                        streaming={isStreamingRow}
                        total={isStreamingRow ? liveTasks.length : msg.checkpoint.total}
                      />
                    )}
                    {msg.role === 'assistant' && (isStreamingRow && liveExec ? (
                      <AgentTerminalCard
                        running={liveExec.running}
                        lang={liveExec.lang}
                        lines={(() => {
                          const ls = []
                          if (liveExec.code) ls.push({ text: `$ ${liveExec.code.split('\n')[0].slice(0, 120)}` })
                          if (!liveExec.running) {
                            String(liveExec.output || '').split('\n').filter(Boolean).slice(0, 8).forEach(l => ls.push({ text: l.slice(0, 160), ok: liveExec.success }))
                            if (liveExec.success === false) ls.push({ text: `[Exit code: ${liveExec.exitCode != null ? liveExec.exitCode : 1}]`, error: true })
                            else ls.push({ text: '[Done]', ok: true })
                          }
                          return ls
                        })()}
                      />
                    ) : (!isStreamingRow && msg.codeExecuted ? (
                      <AgentTerminalCard
                        running={false}
                        lang={null}
                        lines={[{
                          text: msg.gpuUsed
                            ? `Executed ${msg.execLanguage || 'code'} on ${msg.accelerator || 'T4'}`
                            : msg.remoteExecUsed
                              ? `Executed ${msg.execLanguage || 'python'} remotely`
                              : msg.sandboxUsed
                                ? 'Executed in sandbox'
                                : 'Executed code',
                          ok: true,
                        }]}
                      />
                    ) : null))}
                    {msg.role === 'assistant' && Array.isArray(liveFiles) && liveFiles.length > 0 && i === messages.length - 1 && (
                      <AgentFileTree files={liveFiles} />
                    )}
                    {msg.role === 'assistant' && !notice && !isStreamingRow && Array.isArray(msg.artifacts) && msg.artifacts.length > 0 && (() => {
                      for (const art of msg.artifacts) {
                        if (diffDismissed[i] === String(art.title || '')) continue
                        const prev = findPrevArtifact(messages, i, art)
                        if (!prev || prev.code === art.code) continue
                        const d = computeArtifactDiff(prev.code, art.code)
                        if (d && !d.same) {
                          return (
                            <ArtifactDiffCard
                              title={art.title}
                              diff={d}
                              canAct={!loading}
                              onAccept={() => setDiffDismissed(prev => ({ ...prev, [i]: String(art.title || '') }))}
                              onReject={() => rerunFrom(i)}
                            />
                          )
                        }
                      }
                      return null
                    })()}
                    {/* ── v5.30.51 Kivora Graceful Pause card ──
                        The server never saves a broken artifact: a reply cut
                        mid-artifact (or over the persistence cap) lands here
                        as an error state with a working Retry. The v5.30.48
                        amber warning is retired — the mockup's dark action
                        card (bg-[#0c0c0c], red icon, white CTA) owns this
                        surface. Never show the yellow default warning. ── */}
                    {msg.role === 'assistant' && msg.artifactIncomplete && !notice && !msg.isError && (
                      <div className="mb-1.5 max-w-full" data-incomplete-card="true" data-graceful-pause="true">
                        <div className="bg-[#0c0c0c] border border-white/10 rounded-2xl p-4">
                          <div className="flex items-center gap-3 mb-3">
                            <div className="w-8 h-8 rounded-full bg-red-500/10 border border-red-500/20 flex items-center justify-center shrink-0">
                              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#ef4444" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="6" y="4" width="4" height="16" rx="1" /><rect x="14" y="4" width="4" height="16" rx="1" /></svg>
                            </div>
                            <h3 className="text-[14px] font-semibold text-white">Generation paused</h3>
                          </div>
                          <p className="text-[13px] text-gray-400 mb-4 leading-relaxed break-words">
                            The {String(msg.artifactIncomplete.type || 'artifact').toUpperCase()} artifact{msg.artifactIncomplete.title ? ` &ldquo;${msg.artifactIncomplete.title}&rdquo;` : ''} was cut off before it finished{msg.artifactIncomplete.reason === 'artifact-too-large' ? ' and is too large to save' : ''}. Nothing broken was saved. Want me to try again?
                          </p>
                          <div className="flex gap-2">
                            <button
                              onClick={() => rerunFrom(i)}
                              disabled={loading}
                              className="flex-1 py-2.5 bg-white text-black text-[13px] font-semibold rounded-xl active:scale-95 transition-transform flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
                            >
                              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M1 4v6h6"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/></svg>
                              Retry
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                    {/* ── v5.30.50 Artifact preview card (mockup block 5) ──
                        Replaces the small artifact chips: real sandboxed
                        iframe for HTML artifacts, the mockup's skeleton for
                        other types, Open/Apply wired to the artifact panel,
                        and the v5.30.49 deploy-failure pill in the footer. ── */}
                    {msg.role === 'assistant' && Array.isArray(msg.artifacts) && msg.artifacts.length > 0 && (
                      <div className="flex flex-col gap-1.5 mb-1.5 w-full">
                        {msg.artifacts.slice(0, 3).map((artifact, aIdx) => (
                          <ArtifactPreviewCard
                            key={aIdx}
                            artifact={artifact}
                            onOpen={() => { setActiveArtifact(artifact); setArtifactPanelOpen(true) }}
                            deployFailed={aIdx === 0 ? msg.deployFailed : null}
                            onRetry={() => rerunFrom(i)}
                            canRetry={!loading}
                          />
                        ))}
                      </div>
                    )}
                    {/* ── v5.30.49 deploy-failure status pill (fallback) ──
                        Lives in the artifact preview footer when an artifact
                        card rendered; this standalone pill covers the rare
                        deployFailed row without artifacts. ── */}
                    {msg.role === 'assistant' && msg.deployFailed && !(Array.isArray(msg.artifacts) && msg.artifacts.length > 0) && (
                      <div className="flex items-center gap-1.5 mb-1.5" data-deploy-pill="true">
                        <span
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#0c0c0c] border border-white/10 text-[11px] text-gray-300"
                          title={msg.deployFailed.timedOut
                            ? 'Deployment timed out. The HTML artifact is saved, but the live preview could not be generated.'
                            : 'The deployment failed, but the artifact is saved. Retry the turn to deploy again.'}
                        >
                          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#ef4444" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
                          <span>Status: Deploy Failed{msg.deployFailed.timedOut ? ' (timed out)' : ''}</span>
                          <button
                            onClick={() => rerunFrom(i)}
                            disabled={loading}
                            className="inline-flex items-center gap-1 font-medium text-white hover:text-white/80 disabled:opacity-50 transition-colors cursor-pointer"
                          >
                            (Retry)
                          </button>
                        </span>
                      </div>
                    )}
                    {/* Premium preview card for deployed sites (Replit/Claude/Kimi-style) */}
                    {msg.role === 'assistant' && msg.siteDeployed && msg.deployUrl && (
                      <CodePreviewCard
                        url={msg.deployUrl}
                        projectName={msg.deployProject}
                        html={msg.deployHtml}
                        css={msg.deployCss}
                        js={msg.deployJs}
                      />
                    )}
                    {msg.role === 'assistant' && Array.isArray(msg.opportunityCards) && msg.opportunityCards.length > 0 && (
                      <div className="mt-2 space-y-1.5">
                        <p className="text-[10px] text-muted2 font-medium uppercase tracking-wider">Related Opportunities</p>
                        <div className="grid gap-1.5">
                          {msg.opportunityCards.map((opp, oi) => (
                            <Link key={oi} href={opp.url}
                              className="flex items-center gap-3 bg-[#111] border border-white/[0.05] rounded-lg px-3 py-2.5 hover:bg-[#181818] hover:border-[#333] transition-all group">
                              <div className="flex-1 min-w-0">
                                <h4 className="text-[13px] font-medium text-[#999] group-hover:text-white transition-colors line-clamp-1">{opp.title}</h4>
                                <div className="flex items-center gap-2.5 text-[10px] text-[#555] mt-0.5">
                                  <span className="flex items-center gap-0.5"><IconMoney size={9} />${opp.income_min?.toLocaleString()}-${opp.income_max?.toLocaleString()}/{opp.income_period}</span>
                                  <span className="flex items-center gap-0.5"><IconLightning size={9} />{opp.start_days}d</span>
                                  {opp.monthly_cost > 0 && <span className="flex items-center gap-0.5"><IconTool size={9} />${opp.monthly_cost}/mo</span>}
                                </div>
                              </div>
                              <svg width="12" height="12" viewBox="0 0 16 16" fill="none" className="text-[#333] group-hover:text-red-400 transition-colors shrink-0">
                                <path d="M6 4l4 4-4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                              </svg>
                            </Link>
                          ))}
                        </div>
                      </div>
                    )}
                    {msg.role === 'assistant' ? (
                      notice ? (
                        <ChatNoticeCard {...notice} />
                      ) : msg.isImage && (msg.imageData || msg.imageUrl) ? (
                        <div className="max-w-md" data-image-card="true">
                          {/* v5.14 premium preview — gradient accent frame,
                              header strip, Lightbox full view, HUSH actions */}
                          <div className="image-reveal rounded-2xl p-[1px] bg-gradient-to-br from-[#FF3366]/35 via-white/[0.08] to-white/[0.02] shadow-[0_10px_44px_rgba(255,51,102,0.10)]">
                            <div className="rounded-2xl overflow-hidden bg-[#101010] border border-white/[0.04]">
                              <div className="flex items-center justify-between px-3.5 py-2.5">
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#FF3366]">
                                    <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l1.8 6.2L20 10l-6.2 1.8L12 18l-1.8-6.2L4 10l6.2-1.8L12 2z"/></svg>
                                    AI Image
                                  </span>
                                  <span className="text-[10px] text-[#525252]">flux · 1024px</span>
                                </div>
                                <button
                                  onClick={() => { if (!bubbleClickGuard()) setPreviewImage(msg.imageData || msg.imageUrl) }}
                                  className="text-[#525252] hover:text-white transition-colors cursor-pointer"
                                  title="View full size"
                                >
                                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.35-4.35"/><path d="M11 8v6M8 11h6"/></svg>
                                </button>
                              </div>
                              <button
                                onClick={() => { if (!bubbleClickGuard()) setPreviewImage(msg.imageData || msg.imageUrl) }}
                                className="block w-full cursor-zoom-in"
                                title="View full size"
                              >
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={msg.imageData || msg.imageUrl} alt={msg.imagePrompt || 'AI Generated'} className="w-full h-auto" />
                              </button>
                              <div className="flex items-center gap-3 px-3.5 py-3 border-t border-white/[0.05]">
                                <p className="text-[11px] leading-[1.5] text-[#737373] line-clamp-2 min-w-0 flex-1">
                                  {msg.imagePrompt || 'AI generated image'}
                                </p>
                                <a
                                  href={msg.imageUrl || msg.imageData}
                                  target={msg.imageUrl ? '_blank' : undefined}
                                  rel="noopener noreferrer"
                                  download
                                  className="inline-flex items-center gap-1.5 shrink-0 bg-[#FF3366]/10 hover:bg-[#FF3366]/20 border border-[#FF3366]/25 hover:border-[#FF3366]/45 rounded-lg px-3 py-1.5 text-[11px] font-medium text-[#FF3366] transition-colors"
                                >
                                  <IconDownload size={11} />
                                  Download
                                </a>
                              </div>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <AssistantContent content={msg.content} streaming={streaming && i === messages.length - 1} />
                      )
                    ) : (
                      <div className="flex flex-col items-end gap-1.5">
                        {msg.userImageData && (
                          <div className="rounded-xl overflow-hidden border border-white/[0.06] max-w-full">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={msg.userImageData} alt="Uploaded" className="max-w-full max-h-64 w-auto h-auto object-contain" />
                          </div>
                        )}
                        {displayContent && (() => {
                          // v5.30.18 — leading "> " lines (@-mention context
                          // from the reply chip, or a typed quote) render as a
                          // styled quote block instead of raw markup; the wire
                          // format to the model is unchanged.
                          const { quote, body } = splitUserQuote(displayContent)
                          return (
                            <div className="rounded-2xl px-3.5 py-2 bg-white/[0.04] text-[#e2e2e2] text-[14px] rounded-tr-sm leading-[1.5] max-w-full break-words">
                              {quote && (
                                <div
                                  data-user-quote="true"
                                  className="border-l-[3px] border-l-white/[0.14] bg-white/[0.02] rounded-r-lg px-3 py-2 my-1 text-[13px] text-[#a3a3a3] whitespace-pre-wrap"
                                >
                                  {quote}
                                </div>
                              )}
                              {body && <span>{body}</span>}
                            </div>
                          )
                        })()}
                      </div>
                    )}
                    {/* ── v5.30.16 message action bar ──
                        Left: Copy / Quote-reply / Save-to-workspace.
                        Right: thumbs up+down / Rerun. Skips notice cards,
                        error notices (v5.30.17 — failed replies carry no
                        bar) and image cards (they carry their own actions),
                        and hides while the last reply is still streaming.
                        Rows other than the newest one stay subtle until
                        hover/focus. */}
                    {msg.role === 'assistant' && !notice && !msg.isError && !(msg.isImage && msg.imageData) &&
                      String(msg.content || '').trim() && !(streaming && i === messages.length - 1) && (
                      <div
                        data-action-bar={i}
                        // v5.30.17 — tap isolation: the bubble's long-press
                        // handler lives on the group wrapper AROUND this bar;
                        // a slightly slow touch on a button used to arm it,
                        // pop the full-screen action card over the tap, and
                        // swallow the click ("icons don't respond"). Bar
                        // presses never open that card, and clicks don't
                        // bubble into the bubble's own click surfaces.
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => e.stopPropagation()}
                        // v5.30.32 — pb-1 + overflow-visible: the bar rode the
                        // container edge and the bottom few px of the icons
                        // got shaved on tight scroll containers
                        className={`mt-2 pb-1.5 flex items-center gap-3 overflow-visible transition-opacity duration-200 ${i === messages.length - 1 ? '' : 'opacity-100 md:opacity-0 md:group-hover:opacity-100 md:focus-within:opacity-100'}`}
                      >
                        <div className="flex items-center gap-0.5">
                          <button
                            data-ab="copy"
                            onClick={() => copy(msg.content, i)}
                            title={t('chat.actions.copy')}
                            aria-label={t('chat.actions.copy')}
                            className={AB_BTN}
                          >
                            {copiedIndex === i ? <IconCheck size={14} /> : <IconCopy size={14} />}
                          </button>
                          <button
                            data-ab="quote"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => quoteReply(msg.content, i)}
                            title={t('chat.actions.quote')}
                            aria-label={t('chat.actions.quote')}
                            className={AB_BTN}
                          >
                            <IconQuote size={14} />
                          </button>
                          <button
                            data-ab="save"
                            onClick={() => saveToWorkspace(i, msg.content)}
                            disabled={saveState[i] === 'saving'}
                            title={t('chat.actions.save')}
                            aria-label={t('chat.actions.save')}
                            className={AB_BTN}
                          >
                            {saveState[i] === 'saved' ? <IconBookmarkFill size={14} /> : saveState[i] === 'error' ? <IconClose size={14} /> : <IconBookmark size={14} />}
                          </button>
                        </div>
                        <div className="flex items-center gap-0.5">
                          <button
                            data-ab="up"
                            onClick={() => toggleFeedback(i, 'up')}
                            aria-pressed={msgFeedback[i] === 'up'}
                            title={t('chat.actions.up')}
                            aria-label={t('chat.actions.up')}
                            className={msgFeedback[i] === 'up' ? AB_BTN_ACTIVE : AB_BTN}
                          >
                            <IconThumbsUp size={14} />
                          </button>
                          <button
                            data-ab="down"
                            onClick={() => toggleFeedback(i, 'down')}
                            aria-pressed={msgFeedback[i] === 'down'}
                            title={t('chat.actions.down')}
                            aria-label={t('chat.actions.down')}
                            className={msgFeedback[i] === 'down' ? AB_BTN_ACTIVE : AB_BTN}
                          >
                            <IconThumbsDown size={14} />
                          </button>
                          <button
                            data-ab="rerun"
                            onClick={() => rerunFrom(i)}
                            disabled={loading}
                            title={t('chat.actions.rerun')}
                            aria-label={t('chat.actions.rerun')}
                            className={AB_BTN}
                          >
                            <IconRefresh size={14} />
                          </button>
                          {/* v5.30.32 — per-turn quota: tokens (estimated from
                              text length) + context-usage bar, portal card */}
                          <button
                            data-ab="quota"
                            onClick={(e) => openQuotaCard(e, msg, i)}
                            title="Quota used this turn"
                            aria-label="Quota used this turn"
                            className={AB_BTN}
                          >
                            <IconDatabase size={14} />
                          </button>
                        </div>
                      </div>
                    )}
                    {/* v5.14 — hover action row removed: all bubble actions
                        (Copy / Read aloud / Share / Export) now live in the
                        long-press action card above. */}
                  </div>
                </div>
              )
            })}

            {reconnecting && (
              <div className="flex justify-start">
                <div className="flex items-center gap-2 rounded-full px-3 py-1.5 text-[12px] text-[#ffb84d] bg-[#ffb84d]/[0.08] border border-[#ffb84d]/[0.15]">
                  <span className="inline-block w-1.5 h-1.5 rounded-full bg-[#ffb84d] animate-pulse" />
                  {t('chat.reconnecting')}
                </div>
              </div>
            )}

            {loading && imageGenerating ? (
              <ImageGeneratingCard />
            ) : loading && !(
              messages.length > 0 &&
              messages[messages.length - 1].role === 'assistant' &&
              String(messages[messages.length - 1].content || '').trim()
            ) && (
              <div className="flex justify-start">
                <div className="ai-thinking-indicator">
                  <div className="ai-thinking-orb">
                    <svg width="16" height="16" viewBox="0 0 32 32" fill="none">
                      <circle cx="16" cy="8" r="3.5" stroke="currentColor" strokeWidth="1.25" strokeLinejoin="round" strokeLinecap="round" className="ai-orb-node ai-orb-top" />
                      <circle cx="7" cy="24" r="3" stroke="currentColor" strokeWidth="1.25" strokeLinejoin="round" strokeLinecap="round" className="ai-orb-node ai-orb-left" />
                      <circle cx="25" cy="24" r="3" stroke="currentColor" strokeWidth="1.25" strokeLinejoin="round" strokeLinecap="round" className="ai-orb-node ai-orb-right" />
                      <line x1="16" y1="11.5" x2="7" y2="21" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" className="ai-orb-line" />
                      <line x1="16" y1="11.5" x2="25" y2="21" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" className="ai-orb-line" />
                      <line x1="7" y1="24" x2="25" y2="24" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" className="ai-orb-line" />
                    </svg>
                  </div>
                  <span className="ai-thinking-label">Thinking</span>
                  <span className="ai-thinking-activity" />
                </div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>
        </div>
        )}

        {/* ── Expandable Chat Bar (hidden in terminal mode) ────────────────────── */}
        {!terminalMode && (
        <div className="shrink-0 px-[min(5vw,48px)] pb-[max(16px,env(safe-area-inset-bottom))] pt-2" style={{ overflow: 'visible' }}>
          <div className="max-w-[960px] mx-auto" style={{ overflow: 'visible' }}>
            {/* ── v5.30.52 Hybrid Agent composer chrome (mockup bottom bar) ──
                Mockup order, always visible: the @ context bar (Context
                Tagger — REAL workspace files, not the device picker), then
                the Mode pills, then the input. The old starter pills row is
                retired; blue @ pills mark every tagged file. ── */}
            <div className="mb-3 flex flex-wrap items-center gap-2 relative" data-context-bar="true">
              {contextFiles.map((cf) => (
                <div
                  key={cf.path}
                  data-context-pill="true"
                  className="px-2.5 py-1 bg-sky-500/10 border border-sky-500/20 rounded-md text-[11px] font-mono text-sky-400 flex items-center gap-1.5 max-w-[180px] min-w-0"
                >
                  <span className="truncate min-w-0">@ {cf.name}</span>
                  <button
                    onClick={() => removeContextFile(cf.path)}
                    className="ml-0.5 shrink-0 hover:text-white transition-colors cursor-pointer"
                    aria-label={`Remove ${cf.name} from context`}
                    title={`Remove ${cf.name}`}
                  >
                    <IconClose size={10} />
                  </button>
                </div>
              ))}
              {replyRef && (
                <div data-reply-chip="true" className="px-2.5 py-1 bg-red-500/10 border border-red-500/20 rounded-md text-[11px] font-mono text-red-500 flex items-center gap-1.5 max-w-full min-w-0">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0"><circle cx="12" cy="12" r="4" /><path d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-3.92 7.94" /></svg>
                  <span className="truncate min-w-0">
                    {t('chat.reply.mention')} {mentionLabel(messages[replyRef.index]?.role)} · {replyRef.excerpt}
                  </span>
                  <button
                    onClick={() => setReplyRef(null)}
                    className="ml-1 shrink-0 hover:text-white transition-colors cursor-pointer"
                    aria-label={t('chat.reply.cancel')}
                    title={t('chat.reply.cancel')}
                  >
                    <IconClose size={10} />
                  </button>
                </div>
              )}
              {/* v5.48 — the folder (Workspace) pill now lives where the
                  @ Add-context pill was: opens the full-screen overlay */}
              <button
                onClick={() => setWsOpen(true)}
                data-workspace-pill="true"
                className="px-2.5 py-1 bg-[#1a1a1a] border border-white/5 rounded-md text-[11px] font-medium text-gray-400 flex items-center gap-1.5 hover:bg-[#222] transition-colors shrink-0 cursor-pointer"
                title={t('vfs.title')}
              >
                <IconBlocks size={12} className="shrink-0" />
                <span>{t('ws.title')}</span>
              </button>

            </div>
            <div className="flex gap-2 mb-3 overflow-x-auto scrollbar-none pb-1" data-mode-pills="true">
                {AGENT_MODES.map((m) => {
                  const activeMode = focusMode === m.id
                  return (
                    <button
                      key={m.id}
                      onClick={() => setFocusMode(activeMode ? 'All' : m.id)}
                      className={`whitespace-nowrap px-3 py-1.5 rounded-full text-[11px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer border ${activeMode ? 'bg-red-600/10 border-red-500/20 text-red-500' : 'bg-[#1a1a1a] border border-white/5 text-gray-400 hover:bg-[#222]'}`}
                      title={t('chat.agent_modes.hint')}
                    >
                      <m.Icon size={12} className="shrink-0" />
                      <span>{t(m.labelKey)}</span>
                    </button>
                  )
                })}
              </div>
            {/* Voice toast notification */}
            {voiceToast && (
              <div className={`mb-2 flex items-center justify-center animate-slide-down`}>
                <div className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-medium ${
                  voiceToast.type === 'error'
                    ? 'bg-red-950/60 border border-red-900/40 text-red-400'
                    : 'bg-white/[0.04] border border-white/[0.06] text-[#a3a3a3]'
                }`}>
                  {voiceToast.type === 'info' && isListening ? (
                    <span className="relative flex items-center justify-center" style={{ width: 12, height: 12 }}>
                      <span className="absolute w-2.5 h-2.5 bg-red-500 rounded-full animate-pulse" />
                    </span>
                  ) : null}
                  {voiceToast.message}
                </div>
              </div>
            )}
            {/* File attachment chip — v5.11: real thumbnail for images,
                click opens the full-screen Lightbox preview */}
            {attachedFile && barExpanded && (
              <div className="mb-2 flex items-center justify-end">
                <div className="flex items-center gap-2 bg-white/[0.04] border border-white/[0.06] rounded-lg px-2.5 py-1.5 text-[12px] text-[#a3a3a3]">
                  {attachedIsImage ? (
                    <button
                      onClick={() => setPreviewImage(attachedContent)}
                      className="relative shrink-0 group/thumb"
                      title="Preview image"
                      aria-label="Preview attached image"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={attachedContent}
                        alt={attachedFile}
                        className="w-9 h-9 rounded-md object-cover border border-white/[0.08] group-hover/thumb:border-[#FF3366]/50 transition-colors"
                      />
                      <span className="absolute inset-0 flex items-center justify-center rounded-md bg-black/0 group-hover/thumb:bg-black/30 transition-colors">
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="opacity-0 group-hover/thumb:opacity-100 transition-opacity"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
                      </span>
                    </button>
                  ) : (
                    <IconFile size={14} className="shrink-0" />
                  )}
                  <span className="max-w-[120px] truncate">{attachedFile}</span>
                  <button
                    onClick={removeAttachment}
                    className="ml-0.5 text-[#525252] hover:text-[#e2e2e2] transition-colors"
                    aria-label="Remove attachment"
                  >
                    <IconClose size={10} />
                  </button>
                </div>
              </div>
            )}

            {/* Hidden file input */}
            <input
              ref={fileInputRef}
              type="file"
              accept={[...ALLOWED_TEXT_EXTENSIONS, ...ALLOWED_IMAGE_EXTENSIONS].join(',')}
              className="hidden"
              onChange={handleFileSelect}
            />

            {/* ═══ COLLAPSED STATE ═══ */}
            {!barExpanded && (
              <div className={`chat-bar-collapsed${loading ? ' bar-busy' : ''}`}>
                {/* v5.30.52 — the paperclip is retired: the @ "Add context"
                    Context Tagger is the primary attach surface now (workspace
                    files + upload-from-device inside its dropdown). */}

                {/* Input — v5.30.36: a real <textarea> (mobile Enter fix):
                    Enter inserts a newline, never sends. Focus still expands
                    the bar into the full editor; sending lives on the button. */}
                <div className="chat-collapsed-input-wrap">
                  <textarea
                    ref={collapsedInputRef}
                    rows={1}
                    placeholder={t('chat.placeholder')}
                    value={input}
                    onChange={e => setInput(e.target.value)}
                    onFocus={() => setBarExpanded(true)}
                    className="chat-collapsed-input resize-none overflow-hidden pt-[7px] leading-[22px]"
                    autoComplete="off"
                    spellCheck="false"
                  />
                </div>

                {/* Send / Stop button */}
                {loading ? (
                  <button
                    onClick={stopGeneration}
                    className="chat-collapsed-send chat-collapsed-send-active text-red-500 hover:text-red-400"
                    aria-label="Stop generating"
                    title={t('chat.stop')}
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24"><rect x="6" y="6" width="12" height="12" rx="2.5" fill="currentColor"/></svg>
                  </button>
                ) : (
                  <button
                    onClick={() => send()}
                    disabled={!hasInput}
                    className={`chat-collapsed-send ${hasInput ? 'chat-collapsed-send-active' : ''}`}
                    aria-label="Send message"
                  >
                    {/* v5.30.32 — empty state shows the paper plane (grey) now:
                        the old 4-bar icon read as "expand/voice" and was the
                        other half of the widen-sends confusion */}
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={hasInput ? '' : 'opacity-40'}><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>
                  </button>
                )}
              </div>
            )}

            {/* ═══ EXPANDED STATE ═══ */}
            {barExpanded && (
              <div className={`chat-container-expanded${loading ? ' bar-busy' : ''}`} ref={chatBarRef}>
                {/* Textarea — v5.30.36: Enter inserts a newline, never sends
                    (mobile fix); sending happens only via the send button */}
                <textarea
                  ref={textareaRef}
                  rows={1}
                  className="chat-textarea-expanded scrollbar-none"
                  placeholder={t('chat.placeholder')}
                  value={input}
                  onChange={e => { setInput(e.target.value); autoResize(e.target) }}
                  autoFocus
                />

                {/* Toolbar */}
                <div className="chat-toolbar-expanded">
                  {/* Left actions */}
                  <div className="chat-toolbar-left">
                    {/* Focus mode */}
                    <div className="relative" ref={focusDropdownRef}>
                      <button
                        className={`chat-toolbar-btn ${focusMode !== 'All' ? 'chat-toolbar-btn-active' : ''}`}
                        onClick={() => { setFocusDropdownOpen(!focusDropdownOpen); setProTypeDropdownOpen(false); setModelChipDropdownOpen(false) }}
                        title="Focus mode"
                      >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="3"/></svg>
                      </button>
                    </div>

                    {/* v5.30.52 — attach icon removed: the @ Context Tagger
                        (workspace files + upload from device) owns attaching */}

                    {/* v5.48 — Add Context (@ Context Tagger) now lives in
                        the toolbar where the folder was; opens the Ghost
                        Bottom Sheet (same slide-up sheet as the Model
                        Selector). The folder moved to the context bar and
                        opens the full-screen Workspace overlay. */}
                    <button
                      className={`chat-toolbar-btn ${ctxMenuOpen ? 'chat-toolbar-btn-active' : ''}`}
                      onClick={toggleCtxMenu}
                      aria-expanded={ctxMenuOpen}
                      data-context-add="true"
                      title={t('chat.context.add')}
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="4" /><path d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-3.92 7.94" /></svg>
                    </button>

                    {/* v5.13 — terminal icon removed: the AI opens Live Terminal
                        automatically when it runs code, and returns to chat
                        when the process finishes */}

                    {/* v5.30 — voice icon removed: Voice settings live in
                        Chat Settings → Voice (same card, always available).
                        The AI reads aloud via the TTS engine without this chip. */}

                    {/* Model chip — model selector dropdown (logged in only) */}
                    {user && (
                    <div className="relative" ref={modelChipDropdownRef}>
                      <button
                        className="chat-model-chip"
                        onClick={() => { setModelChipDropdownOpen(!modelChipDropdownOpen); setFocusDropdownOpen(false); setProTypeDropdownOpen(false) }}
                        title={`Model: ${currentModel.name}`}
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2z"/><path d="M2 12h20"/><path d="M12 2a15 15 0 0 1 4 10 15 15 0 0 1-4 10 15 15 0 0 1-4-10A15 15 0 0 1 12 2z"/></svg>
                        <span>{currentModel.short}</span>
                        <svg width="10" height="10" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><path d="M3 5l3 3 3-3"/></svg>
                      </button>
                    </div>
                    )}
                  </div>

                  {/* Right actions */}
                  <div className="chat-toolbar-right">

                    {/* Pro toggle with dropup */}
                    <div className="relative" ref={proTypeDropdownRef}>
                      <div className="chat-pro-toggle">
                        <span className="chat-pro-label flex items-center gap-1">
                          Pro
                        </span>
                        <label className="chat-switch">
                          <input
                            type="checkbox"
                            checked={proMode}
                            onChange={() => {
                              const newPro = !proMode
                              setProMode(newPro)
                              if (newPro) {
                                setProTypeDropdownOpen(true)
                                setFocusDropdownOpen(false)
                                setModelChipDropdownOpen(false)
                              } else {
                                setProTypeDropdownOpen(false)
                              }
                            }}
                          />
                          <span className="chat-slider round" />
                        </label>
                      </div>

                    </div>

                    {/* Submit / Stop button */}
                    {loading ? (
                      <button
                        onClick={stopGeneration}
                        className="chat-submit-btn chat-submit-btn-active text-red-500 hover:text-red-400"
                        aria-label="Stop generating"
                        title={t('chat.stop')}
                      >
                        <svg width="16" height="16" viewBox="0 0 24 24"><rect x="6" y="6" width="12" height="12" rx="2.5" fill="currentColor"/></svg>
                      </button>
                    ) : (
                      <button
                        onClick={() => send()}
                        disabled={!hasInput}
                        className={`chat-submit-btn ${hasInput ? 'chat-submit-btn-active' : ''}`}
                        aria-label="Send message"
                      >
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}


          </div>
        </div>
        )}

      </div>

      {/* ── v5.30 — ComingSoonPopup removed with the text-bar voice icon:
              the exact same card now lives in Chat Settings → Voice ══ */}

      {/* ═══ v5.30.7 — Focus / Pro / Model menus: bottom sheets that SLIDE UP
          exactly like the Dev tools Live Terminal (components/GlobalCodeRunner.jsx):
          fixed inset-x-0 bottom-0 wrapper, translateY(110%) → translateY(0) over
          300ms ease-out with pointer-events gated, max-w-4xl card with
          mx-3 sm:mx-auto mb-3, 300px body. Latched after first open so the
          slide plays both ways — same mount pattern as the terminal. ═══ */}
{focusSheetMounted && (
        <div
          className="chat-sheet-backdrop"
          style={{ opacity: focusDropdownOpen ? 1 : 0, pointerEvents: focusDropdownOpen ? 'auto' : 'none' }}
          aria-hidden="true"
          onClick={() => setFocusDropdownOpen(false)}
        />
        )}
{focusSheetMounted && (
        <div
          className="chat-sheet-wrap"
          style={{ transform: focusDropdownOpen ? 'translateY(0)' : 'translateY(110%)', pointerEvents: focusDropdownOpen ? 'auto' : 'none' }}
          aria-hidden={!focusDropdownOpen}
        >
          <div className="chat-dd-card">
            <div className="chat-dd-title">{t('chat.dd.focus')}</div>
            <div className="chat-dd-grid">
              {FOCUS_MODES.map(m => {
                const Icon = m.Icon
                const active = m.id === focusMode
                return (
                  <button
                    key={m.id}
                    onClick={() => { setFocusMode(m.id); setFocusDropdownOpen(false) }}
                    className="chat-dd-item"
                  >
                    <span className={`chat-dd-tile${active ? ' chat-dd-tile-active' : ''}`} style={{ background: '#1a1a1a' }}>
                      <Icon size={26} />
                      {active && (
                        <span className="chat-dd-badge">
                          <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>
                        </span>
                      )}
                    </span>
                    <span className={`chat-dd-label${active ? ' chat-dd-label-active' : ''}`}>{t(m.labelKey)}</span>
                    <span className="chat-dd-sub">{t(m.descKey)}</span>
                  </button>
                )
              })}
            </div>
            <div className="chat-dd-actions">
              <button type="button" className="chat-dd-action" onClick={() => { setFocusMode('All'); setFocusDropdownOpen(false) }}>
                <span className="chat-dd-action-circle"><IconSliders size={18} /></span>
                <span className="chat-dd-action-label">{t('chat.dd.reset')}</span>
              </button>
              <button type="button" className="chat-dd-action" onClick={() => { setFocusDropdownOpen(false) }}>
                <span className="chat-dd-action-circle"><IconCheck size={18} /></span>
                <span className="chat-dd-action-label">{t('chat.dd.done')}</span>
              </button>
            </div>
          </div>
        </div>
      )}

{/* ═══ v5.48 — Add Context Ghost Bottom Sheet: the exact slide-up
        sheet pattern the Model Selector uses (chat-sheet-backdrop +
        chat-sheet-wrap + chat-dd-card, latched mount so the slide plays
        both ways). Body = the Context Tagger's real workspace files. ═══ */}
{ctxSheetMounted && (
        <div
          className="chat-sheet-backdrop"
          style={{ opacity: ctxMenuOpen ? 1 : 0, pointerEvents: ctxMenuOpen ? 'auto' : 'none' }}
          aria-hidden="true"
          onClick={() => setCtxMenuOpen(false)}
        />
        )}
{ctxSheetMounted && (
        <div
          className="chat-sheet-wrap"
          style={{ transform: ctxMenuOpen ? 'translateY(0)' : 'translateY(110%)', pointerEvents: ctxMenuOpen ? 'auto' : 'none' }}
          aria-hidden={!ctxMenuOpen}
        >
          <div className="chat-dd-card">
            <div className="chat-dd-title">{t('chat.context.add')}</div>
            <div className="px-3 pb-2 max-h-[300px] overflow-y-auto">
            {wsState === 'loading' && (
              <div className="flex items-center gap-2 px-2.5 py-3 text-[12px] text-gray-500">
                <IconSpinner size={14} /> Loading workspace files…
              </div>
            )}
            {wsState === 'signedout' && (
              <div className="px-2.5 py-3 text-[12px] text-gray-400">{t('chat.context.signin')}</div>
            )}
            {wsState === 'error' && (
              <div className="px-2.5 py-3 text-[12px] text-gray-400">{t('chat.context.error')}</div>
            )}
            {wsState === 'ready' && wsFiles.length === 0 && (
              <div className="px-2.5 py-3 text-[12px] text-gray-500">{t('chat.context.empty')}</div>
            )}
            {wsState === 'ready' && wsFiles.map((f) => {
              const selected = contextFiles.some(x => x.path === f.path)
              return (
                <button
                  key={f.path}
                  data-context-file={f.path}
                  onClick={() => toggleContextFile(f)}
                  className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-[12px] cursor-pointer transition-colors text-left ${selected ? 'bg-sky-500/10 text-sky-300' : 'text-gray-300 hover:bg-white/5'}`}
                >
                  <IconFile size={12} className="shrink-0" />
                  <span className="truncate min-w-0 flex-1 font-mono">{String(f.path).split('/').pop()}</span>
                  {f.size != null && <span className="text-[10px] text-gray-600 shrink-0">{fmtCtxSize(f.size)}</span>}
                  {selected && <IconCheck size={12} className="shrink-0 text-sky-400" />}
                </button>
              )
            })}
            </div>
            <div className="chat-dd-actions">
              <button type="button" className="chat-dd-action" data-context-upload="true" onClick={() => { setCtxMenuOpen(false); fileInputRef.current?.click() }}>
                <span className="chat-dd-action-circle"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg></span>
                <span className="chat-dd-action-label">{t('chat.context.upload')}</span>
              </button>
              <button type="button" className="chat-dd-action" onClick={() => setCtxMenuOpen(false)}>
                <span className="chat-dd-action-circle"><IconCheck size={18} /></span>
                <span className="chat-dd-action-label">{t('chat.dd.done')}</span>
              </button>
            </div>
          </div>
        </div>
        )}
{user && modelSheetMounted && (
        <div
          className="chat-sheet-backdrop"
          style={{ opacity: modelChipDropdownOpen ? 1 : 0, pointerEvents: modelChipDropdownOpen ? 'auto' : 'none' }}
          aria-hidden="true"
          onClick={() => setModelChipDropdownOpen(false)}
        />
        )}
{user && modelSheetMounted && (
        <div
          className="chat-sheet-wrap"
          style={{ transform: modelChipDropdownOpen ? 'translateY(0)' : 'translateY(110%)', pointerEvents: modelChipDropdownOpen ? 'auto' : 'none' }}
          aria-hidden={!modelChipDropdownOpen}
        >
          <div className="chat-dd-card">
            <div className="chat-dd-title">{t('chat.dd.model')}</div>
            <div className="chat-dd-grid">
              {ALL_MODELS.map(m => {
                const Icon = m.Icon
                const active = m.id === model
                const locked = m.pro && !modelAllowed(m)
                return (
                  <button
                    key={m.id}
                    onClick={() => {
                      if (locked) {
                        setShowUpgrade({ name: m.name })
                        setModelChipDropdownOpen(false)
                        return
                      }
                      setModel(m.id); setModelChipDropdownOpen(false)
                    }}
                    className="chat-dd-item"
                  >
                    <span className={`chat-dd-tile${active ? ' chat-dd-tile-active' : ''}${locked ? ' chat-dd-tile-locked' : ''}`} style={{ background: '#1a1a1a' }}>
                      <Icon size={26} />
                      {locked ? (
                        <span className="chat-dd-badge-lock"><IconLock size={9} /></span>
                      ) : active ? (
                        <span className="chat-dd-badge">
                          <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>
                        </span>
                      ) : null}
                    </span>
                    <span className={`chat-dd-label${active ? ' chat-dd-label-active' : ''}`}>{m.name}</span>
                    <span className="chat-dd-sub">{m.tag}</span>
                  </button>
                )
              })}
            </div>
            <div className="chat-dd-actions">
              <button type="button" className="chat-dd-action" onClick={() => { setModel(DEFAULT_MODEL); setModelChipDropdownOpen(false) }}>
                <span className="chat-dd-action-circle"><IconStar size={18} /></span>
                <span className="chat-dd-action-label">{t('chat.dd.default')}</span>
              </button>
              <button type="button" className="chat-dd-action" onClick={() => { setModelChipDropdownOpen(false) }}>
                <span className="chat-dd-action-circle"><IconCheck size={18} /></span>
                <span className="chat-dd-action-label">{t('chat.dd.done')}</span>
              </button>
            </div>
          </div>
        </div>
      )}

{proSheetMounted && (
        <div
          className="chat-sheet-backdrop"
          style={{ opacity: proTypeDropdownOpen ? 1 : 0, pointerEvents: proTypeDropdownOpen ? 'auto' : 'none' }}
          aria-hidden="true"
          onClick={() => setProTypeDropdownOpen(false)}
        />
        )}
{proSheetMounted && (
        <div
          className="chat-sheet-wrap"
          style={{ transform: proTypeDropdownOpen ? 'translateY(0)' : 'translateY(110%)', pointerEvents: proTypeDropdownOpen ? 'auto' : 'none' }}
          aria-hidden={!proTypeDropdownOpen}
        >
          <div className="chat-dd-card">
            <div className="chat-dd-title">{t('chat.dd.pro')}</div>
            <div className="chat-dd-grid">
              {PRO_MODES.map(m => {
                const Icon = m.Icon
                const active = m.id === proModeType
                return (
                  <button
                    key={m.id}
                    onClick={() => { setProModeType(m.id); setProTypeDropdownOpen(false) }}
                    className="chat-dd-item"
                  >
                    <span className={`chat-dd-tile${active ? ' chat-dd-tile-active' : ''}`} style={{ background: '#1a1a1a' }}>
                      <Icon size={26} />
                      {active && (
                        <span className="chat-dd-badge">
                          <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>
                        </span>
                      )}
                    </span>
                    <span className={`chat-dd-label${active ? ' chat-dd-label-active' : ''}`}>{t(m.labelKey)}</span>
                    <span className="chat-dd-sub">{t(m.descKey)}</span>
                  </button>
                )
              })}
            </div>
            <div className="chat-dd-actions">
              <button type="button" className="chat-dd-action" onClick={() => { setProMode(false); setProTypeDropdownOpen(false) }}>
                <span className="chat-dd-action-circle"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2v10" /><path d="M18.4 6.6a9 9 0 1 1-12.8 0" /></svg></span>
                <span className="chat-dd-action-label">{t('chat.dd.turnoff')}</span>
              </button>
              <button type="button" className="chat-dd-action" onClick={() => { setProTypeDropdownOpen(false) }}>
                <span className="chat-dd-action-circle"><IconCheck size={18} /></span>
                <span className="chat-dd-action-label">{t('chat.dd.done')}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Pro model gate — upgrade prompt ── */}
      {showUpgrade && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/70 backdrop-blur-sm px-4" onClick={() => setShowUpgrade(null)}>
          <div
            className="w-full max-w-[380px] bg-[#141414] border border-[#2a2a2a] rounded-2xl p-6 sm:p-8 shadow-2xl text-center"
            onClick={e => e.stopPropagation()}
          >
            <div className="w-12 h-12 bg-[rgba(74,127,181,0.12)] border border-[rgba(74,127,181,0.25)] rounded-xl flex items-center justify-center mx-auto mb-4 text-[#4a7fb5]">
              <IconLock size={20} />
            </div>
            <h3 className="text-white font-bold text-lg mb-2">{showUpgrade.name} is a Pro model</h3>
            <p className="text-sm text-[#a3a3a3] leading-relaxed mb-5">
              DeepSeek R1 and Qwen QwQ are advanced reasoning models reserved for the Pro plan and above.
              Upgrade to unlock deeper thinking, longer responses and priority compute.
            </p>
            <div className="flex gap-2.5">
              <Link href="/pricing" className="flex-1 text-center py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-sm font-medium transition-colors">
                Upgrade to Pro
              </Link>
              <button
                onClick={() => setShowUpgrade(null)}
                className="px-4 py-2.5 rounded-xl bg-[#1a1a1a] border border-[#262626] hover:border-[#3a3a3a] text-[#ccc] text-sm transition-colors"
              >
                Later
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Microphone Permission Modal ── */}
      {micPermModal && (
        <div className="fixed inset-0 bg-black/60 z-[100] flex items-center justify-center p-4" onClick={() => setMicPermModal(false)}>
          <div
            className="bg-[#141414] border border-[#262626] rounded-2xl shadow-2xl max-w-md w-full p-6 animate-scale-in"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 bg-red-500/10 rounded-xl flex items-center justify-center shrink-0">
                <IconMicrophone size={20} className="text-[#737373]" />
              </div>
              <div>
                <h3 className="font-semibold text-white text-[15px]">Microphone Access Required</h3>
                <p className="text-[12px] text-muted">Permission was previously denied</p>
              </div>
            </div>

            <p className="text-[13px] text-[#a3a3a3] mb-4 leading-relaxed">
              Your browser blocked microphone access for this site. You need to manually reset the permission to use voice input.
            </p>

            <div className="bg-[#0a0a0a] border border-[#1f1f1f] rounded-xl p-4 mb-5">
              <p className="text-[11px] text-[#525252] uppercase tracking-wider font-medium mb-3">How to fix it</p>
              <div className="space-y-3 text-[13px] text-[#a3a3a3]">
                <div className="flex gap-3">
                  <span className="w-5 h-5 bg-[#1a1a1a] rounded-full flex items-center justify-center text-[11px] font-semibold text-white shrink-0">1</span>
                  <span>Click the <strong className="text-white">lock icon</strong> (or site settings) in your browser address bar</span>
                </div>
                <div className="flex gap-3">
                  <span className="w-5 h-5 bg-[#1a1a1a] rounded-full flex items-center justify-center text-[11px] font-semibold text-white shrink-0">2</span>
                  <span>Find <strong className="text-white">Microphone</strong> in the permissions list</span>
                </div>
                <div className="flex gap-3">
                  <span className="w-5 h-5 bg-[#1a1a1a] rounded-full flex items-center justify-center text-[11px] font-semibold text-white shrink-0">3</span>
                  <span>Change it from <strong className="text-red-400">Block</strong> to <strong className="text-green-400">Allow</strong></span>
                </div>
                <div className="flex gap-3">
                  <span className="w-5 h-5 bg-[#1a1a1a] rounded-full flex items-center justify-center text-[11px] font-semibold text-white shrink-0">4</span>
                  <span>Click <strong className="text-white">Reload</strong> or refresh the page, then try again</span>
                </div>
              </div>
            </div>

            <button
              onClick={() => setMicPermModal(false)}
              className="w-full bg-[#1a1a1a] hover:bg-[#222222] text-white text-[13px] font-medium py-2.5 rounded-xl transition-colors"
            >
              Got it
            </button>
          </div>
        </div>
      )}

      {/* ── Perplexity-style chat bar CSS ── */}
      <style jsx>{`
        /* ═══════════════════════════════════════
           COLLAPSED STATE — Floating pill bar
           ═══════════════════════════════════════ */
        .chat-bar-collapsed {
          display: flex;
          align-items: center;
          background: rgba(255,255,255,0.04);
          border-radius: 28px;
          padding: 8px 12px;
          gap: 8px;
          border: 1px solid rgba(255,255,255,0.06);
          min-height: 56px;
          transition: border-color 0.3s ease;
          position: relative;
        }
        .chat-bar-collapsed:focus-within {
          border-color: transparent;
        }
        /* v5.30.36 — the gradient ring spins ONLY while a task runs
            (.bar-busy is applied while loading); idle, the ring sits still
            as a static border */
        .chat-bar-collapsed.bar-busy::before,
        .chat-container-expanded.bar-busy::before {
          animation: bar-angle-spin 1.5s linear infinite;
        }
        /* Gradient border ring */
        .chat-bar-collapsed::before {
          content: '';
          position: absolute;
          inset: 0;
          border-radius: 28px;
          padding: 3px;
          background: conic-gradient(from var(--bar-angle), #ef4444, #a855f7, #4c1d95, #ef4444);
          -webkit-mask:
            linear-gradient(#fff 0 0) content-box,
            linear-gradient(#fff 0 0);
          -webkit-mask-composite: xor;
          mask-composite: exclude;
          pointer-events: none;
        }
        .chat-collapsed-btn-circle {
          width: 36px;
          height: 36px;
          border-radius: 50%;
          border: none;
          background: rgba(255,255,255,0.04);
          color: #525252;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
          transition: background 0.15s ease, color 0.15s ease;
          padding: 0;
        }
        .chat-collapsed-btn-circle:hover {
          background: rgba(255,255,255,0.08);
          color: #e2e2e2;
        }
        .chat-collapsed-btn-active {
          background-color: rgba(220, 38, 38, 0.15) !important;
          color: #ef4444 !important;
        }

        .chat-collapsed-model-pill {
          display: none;
        }

        .chat-collapsed-input-wrap {
          flex: 1;
          min-width: 0;
          display: flex;
          align-items: center;
        }
        .chat-collapsed-input {
          width: 100%;
          height: 36px;
          border: none !important;
          outline: none !important;
          box-shadow: none !important;
          background: transparent;
          font-size: 16px;
          color: #e2e2e2;
          padding: 0 4px;
          /* v5.30.18 — explicit Inter (not inherit): the composer must never
             drift to whatever font an ancestor happens to carry. */
          font-family: var(--font-inter), Inter, system-ui, sans-serif;
        }
        .chat-collapsed-input::placeholder {
          color: #525252;
          opacity: 1;
        }

        .chat-collapsed-send {
          width: 40px;
          height: 40px;
          border-radius: 50%;
          border: none;
          background: rgba(255,255,255,0.06);
          color: #737373;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
          transition: background 0.15s ease, transform 0.1s ease, opacity 0.15s ease, color 0.15s ease;
          padding: 0;
        }
        .chat-collapsed-send:disabled {
          cursor: not-allowed;
          opacity: 0.5;
        }
        .chat-collapsed-send-active {
          background: #e2e2e2;
          color: #0a0a0a;
        }
        .chat-collapsed-send-active:hover {
          background: #ffffff;
          transform: scale(1.05);
        }
        .chat-collapsed-send-active:active {
          transform: scale(0.95);
        }

        /* ═══════════════════════════════════════
           EXPANDED STATE — Floating pill with chips
           ═══════════════════════════════════════ */
        .chat-container-expanded {
          width: 100%;
          background-color: rgba(255,255,255,0.03);
          border: 1px solid rgba(255,255,255,0.06);
          border-radius: 20px;
          padding: 16px 16px 10px 16px;
          display: flex;
          flex-direction: column;
          transition: border-color 0.3s ease;
          animation: expandBar 0.25s ease-out;
          overflow: visible;
          position: relative;
        }
        @keyframes expandBar {
          from {
            opacity: 0.7;
            transform: scaleY(0.95);
            transform-origin: bottom;
          }
          to {
            opacity: 1;
            transform: scaleY(1);
            transform-origin: bottom;
          }
        }
        .chat-container-expanded:focus-within {
          border-color: transparent;
        }
        /* Gradient border ring */
        .chat-container-expanded::before {
          content: '';
          position: absolute;
          inset: 0;
          border-radius: 20px;
          padding: 3px;
          background: conic-gradient(from var(--bar-angle), #ef4444, #a855f7, #4c1d95, #ef4444);
          -webkit-mask:
            linear-gradient(#fff 0 0) content-box,
            linear-gradient(#fff 0 0);
          -webkit-mask-composite: xor;
          mask-composite: exclude;
          pointer-events: none;
        }

        .chat-textarea-expanded {
          width: 100%;
          background: transparent;
          border: none !important;
          outline: none !important;
          box-shadow: none !important;
          color: #e2e2e2;
          font-size: 16px;
          line-height: 1.6;
          resize: none;
          max-height: 240px;
          min-height: 56px;
          /* v5.30.18 — explicit Inter (not inherit), same guarantee as the
             collapsed input above. */
          font-family: var(--font-inter), Inter, system-ui, sans-serif;
          padding: 4px 2px;
          margin-bottom: 12px;
        }
        .chat-textarea-expanded:focus {
          border: none !important;
          outline: none !important;
          box-shadow: none !important;
          border-color: transparent !important;
        }
        .chat-textarea-expanded::placeholder {
          color: #525252;
        }

        .chat-toolbar-expanded {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 6px;
          min-height: 38px;
        }
        .chat-toolbar-left, .chat-toolbar-right {
          display: flex;
          align-items: center;
          gap: 4px;
          flex-shrink: 0;
        }
        .chat-toolbar-left {
          flex-wrap: nowrap;
          gap: 2px;
        }

        .chat-toolbar-btn {
          background: transparent;
          border: none;
          outline: none;
          color: #525252;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 5px;
          padding: 6px;
          border-radius: 50%;
          cursor: pointer;
          font-size: 13px;
          font-weight: 500;
          transition: background 0.2s, color 0.2s;
          white-space: nowrap;
          flex-shrink: 0;
          width: 32px;
          height: 32px;
        }
        .chat-toolbar-btn:hover {
          background-color: rgba(255,255,255,0.06);
          color: #e2e2e2;
        }
        .chat-toolbar-btn-active {
          background-color: rgba(220, 38, 38, 0.12) !important;
          color: #ef4444 !important;
        }
        .chat-toolbar-btn-active:hover {
          background-color: rgba(220, 38, 38, 0.18) !important;
          color: #f87171 !important;
        }

        /* ── Model chip (visible button with model name) ── */
        .chat-model-chip {
          display: flex;
          align-items: center;
          gap: 5px;
          padding: 4px 10px;
          border-radius: 20px;
          border: 1px solid rgba(255,255,255,0.06);
          background: rgba(255,255,255,0.04);
          color: #737373;
          cursor: pointer;
          font-size: 12px;
          font-weight: 500;
          font-family: inherit;
          transition: all 0.15s ease;
          white-space: nowrap;
        }
        .chat-model-chip:hover {
          border-color: rgba(255,255,255,0.12);
          color: #e2e2e2;
          background: rgba(255,255,255,0.06);
        }
        .chat-model-chip span {
          line-height: 1;
        }

        /* ── v5.30.11 — menus SLIDE UP as share-popup style cards ──
           Same entrance as before (components/GlobalCodeRunner.jsx mount
           pattern: fixed inset-x-0 bottom-0 wrapper, z-[9997], translateY(110%)
           ⇄ 0 over 300ms, pointer-events gated, latched after first open).
           Card face rebuilt from the user-supplied share-popup reference:
           drag handle, centered title, 3-col grid of saturated tint tiles
           (60px, radius 16) with label + 2-line sub-label, white ring +
           green check badge on the active tile, lock badge on gated Pro
           models, bottom action bar with circular icon buttons. #111 card,
           500px max, flush bottom, rounded top corners only. */

        .chat-sheet-wrap {
          position: fixed;
          left: 0;
          right: 0;
          bottom: 0;
          z-index: 9997;
          transition: transform 300ms cubic-bezier(0, 0, 0.2, 1);
        }

        /* v5.36.0 — Ghost Sheet backdrop: dark + subtle blur, fades with the
           sheet's slide. Sits below the sheet wrapper, dismisses on tap. */
        .chat-sheet-backdrop {
          position: fixed;
          inset: 0;
          z-index: 9996;
          background: rgba(0, 0, 0, 0.6);
          backdrop-filter: blur(2px);
          -webkit-backdrop-filter: blur(2px);
          transition: opacity 300ms cubic-bezier(0, 0, 0.2, 1);
        }

        .chat-dd-card {
          /* v5.36.0 Ghost Sheet: the drawer itself is invisible — no card
             surface, no border, no radius, no shadow. Content sits directly
             on the dimmed backdrop; items carry their own neutral surfaces. */
          position: static;
          width: 100%;
          max-width: 500px;
          margin: 0 auto;
          background: transparent;
          border: 0;
          box-shadow: none;
          padding: 18px 20px calc(22px + env(safe-area-inset-bottom));
          overflow: hidden;
        }
        .chat-dd-title {
          text-align: center;
          font-size: 16px;
          font-weight: 600;
          color: #fafafa;
          margin-bottom: 22px;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .chat-dd-grid {
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          gap: 20px 16px;
          margin-bottom: 22px;
        }
        .chat-dd-item {
          display: flex;
          flex-direction: column;
          align-items: center;
          background: none;
          border: 0;
          padding: 0;
          cursor: pointer;
          min-width: 0;
          font-family: inherit;
        }
        .chat-dd-item:active { opacity: 0.7; }
        .chat-dd-tile {
          width: 60px;
          height: 60px;
          display: flex;
          align-items: center;
          justify-content: center;
          border-radius: 16px;
          color: #ffffff;
          position: relative;
          margin-bottom: 10px;
          flex-shrink: 0;
          transition: transform 0.15s ease-out;
        }
        .chat-dd-item:hover .chat-dd-tile { transform: translateY(-2px); }
        .chat-dd-tile-active {
          box-shadow: 0 0 0 2px #111111, 0 0 0 4px rgba(255,255,255,0.65);
        }
        .chat-dd-tile-locked { opacity: 0.55; }
        .chat-dd-badge {
          position: absolute;
          top: -5px;
          right: -5px;
          width: 18px;
          height: 18px;
          border-radius: 50%;
          background: #4ade80;
          color: #052e12;
          display: flex;
          align-items: center;
          justify-content: center;
          border: 2px solid #111111;
        }
        .chat-dd-badge-lock {
          position: absolute;
          top: -5px;
          right: -5px;
          width: 18px;
          height: 18px;
          border-radius: 50%;
          background: #1a1a1a;
          color: #a3a3a3;
          display: flex;
          align-items: center;
          justify-content: center;
          border: 2px solid #2a2a2a;
        }
        .chat-dd-label {
          font-size: 13px;
          color: #e5e5e5;
          text-align: center;
          line-height: 1.2;
          max-width: 100%;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .chat-dd-label-active { color: #ffffff; font-weight: 600; }
        .chat-dd-sub {
          font-size: 10px;
          color: #737373;
          text-align: center;
          line-height: 1.25;
          margin-top: 2px;
          max-width: 100%;
          display: -webkit-box;
          -webkit-line-clamp: 2;
          -webkit-box-orient: vertical;
          overflow: hidden;
        }
        .chat-dd-actions {
          display: flex;
          justify-content: center;
          gap: 40px;
          border-top: 1px solid #1f1f1f;
          padding-top: 16px;
        }
        .chat-dd-action {
          display: flex;
          flex-direction: column;
          align-items: center;
          background: none;
          border: 0;
          padding: 0;
          cursor: pointer;
          font-family: inherit;
        }
        .chat-dd-action-circle {
          width: 50px;
          height: 50px;
          background: #1c1c1c;
          border-radius: 50%;
          display: flex;
          align-items: center;
          justify-content: center;
          margin-bottom: 8px;
          color: #e5e5e5;
          transition: background 0.15s, color 0.15s;
        }
        .chat-dd-action:hover .chat-dd-action-circle { background: #262626; color: #ffffff; }
        .chat-dd-action-label { font-size: 13px; color: #a3a3a3; }

        /* ── Pro toggle ── */
        .chat-pro-toggle {
          display: flex;
          align-items: center;
          gap: 6px;
          padding: 4px 8px 4px 0;
          flex-shrink: 0;
        }
        .chat-pro-label {
          font-size: 13px;
          font-weight: 600;
          color: #525252;
        }
        .chat-switch {
          position: relative;
          display: inline-block;
          width: 38px;
          height: 22px;
        }
        .chat-switch input {
          opacity: 0;
          width: 0;
          height: 0;
        }
        .chat-slider {
          position: absolute;
          cursor: pointer;
          top: 0;
          left: 0;
          right: 0;
          bottom: 0;
          background-color: rgba(255,255,255,0.08);
          transition: 0.2s;
          border-radius: 34px;
        }
        .chat-slider:before {
          position: absolute;
          content: "";
          height: 16px;
          width: 16px;
          left: 3px;
          bottom: 3px;
          background-color: #525252;
          transition: 0.2s;
          border-radius: 50%;
        }
        .chat-switch input:checked + .chat-slider {
          background-color: #1d9bf0;
        }
        .chat-switch input:checked + .chat-slider:before {
          transform: translateX(16px);
          background-color: white;
        }

        /* ── Submit button ── */
        .chat-submit-btn {
          background-color: rgba(255,255,255,0.06);
          color: #737373;
          border: none;
          outline: none;
          width: 38px;
          height: 38px;
          border-radius: 50%;
          display: flex;
          justify-content: center;
          align-items: center;
          cursor: pointer;
          flex-shrink: 0;
          transition: background-color 0.2s, color 0.2s, transform 0.15s;
        }
        .chat-submit-btn:disabled {
          cursor: not-allowed;
          opacity: 0.6;
        }
        .chat-submit-btn-active {
          background-color: #e2e2e2;
          color: #0a0a0a;
        }
        .chat-submit-btn-active:hover {
          background-color: #ffffff;
          transform: scale(1.05);
        }
        .chat-submit-btn-active:active {
          transform: scale(0.95);
        }

        /* ═══════════════════════════════════════
           MORPHING BRAND MARK — Pencil Sketch Style
           ═══════════════════════════════════════ */
        .morph-logo-container {
          animation: morphBreathe 6s ease-in-out infinite;
          transition: opacity 0.6s ease;
        }
        .morph-logo-settled {
          animation: none;
          opacity: 0.5;
        }
        @keyframes morphBreathe {
          0%, 100% { transform: scale(1); opacity: 1; }
          50% { transform: scale(1.06); opacity: 1; }
        }

        /* Shape containers */
        .morph-shape {
          position: absolute;
          inset: 0;
          display: flex;
          align-items: center;
          justify-content: center;
          opacity: 0;
          pointer-events: none;
          transition: opacity 0.5s ease;
        }
        .morph-shape-active {
          opacity: 1;
          animation: sketchWobble 1.8s cubic-bezier(0.25, 0.46, 0.45, 0.94);
        }
        /* Wobble: subtle hand-drawn shake as the pencil draws */
        @keyframes sketchWobble {
          0%   { transform: scale(0.92) rotate(-3deg); opacity: 0; }
          8%   { opacity: 1; }
          15%  { transform: scale(1.02) rotate(1.5deg); }
          25%  { transform: scale(0.98) rotate(-0.8deg); }
          40%  { transform: scale(1.01) rotate(0.4deg); }
          60%  { transform: scale(0.995) rotate(-0.15deg); }
          80%  { transform: scale(1.002) rotate(0.05deg); }
          100% { transform: scale(1) rotate(0deg); }
        }

        /* ── Pencil stroke-draw on all SVG elements ── */
        /* Hidden by default — full dashoffset hides the stroke */
        .morph-shape :global(path),
        .morph-shape :global(rect),
        .morph-shape :global(circle),
        .morph-shape :global(line),
        .morph-shape :global(polygon),
        .morph-shape :global(polyline) {
          stroke-dasharray: 200;
          stroke-dashoffset: 200;
          transition: none;
        }

        /* When active — pencil draws each stroke in with staggered delays */
        .morph-shape-active :global(path) {
          animation: pencilStroke 1.4s ease-out forwards;
        }
        .morph-shape-active :global(path:nth-child(1)) {
          animation-delay: 0s;
        }
        .morph-shape-active :global(path:nth-child(2)) {
          animation-delay: 0.3s;
        }
        .morph-shape-active :global(path:nth-child(3)) {
          animation-delay: 0.55s;
        }

        .morph-shape-active :global(rect) {
          animation: pencilStroke 1s ease-out forwards;
        }
        .morph-shape-active :global(rect:nth-child(1)) {
          animation-delay: 0s;
        }
        .morph-shape-active :global(rect:nth-child(2)) {
          animation-delay: 0.25s;
        }
        .morph-shape-active :global(rect:nth-child(3)) {
          animation-delay: 0.5s;
        }

        .morph-shape-active :global(circle) {
          animation: pencilStroke 0.8s ease-out forwards;
        }
        .morph-shape-active :global(circle:nth-child(1)) {
          animation-delay: 0s;
        }
        .morph-shape-active :global(circle:nth-child(2)) {
          animation-delay: 0.3s;
        }
        .morph-shape-active :global(circle:nth-child(3)) {
          animation-delay: 0.55s;
        }

        .morph-shape-active :global(line) {
          animation: pencilStroke 0.7s ease-out forwards;
          animation-delay: 0.6s;
        }

        .morph-shape-active :global(polygon) {
          animation: pencilStroke 1.2s ease-out forwards;
          animation-delay: 0s;
        }

        .morph-shape-active :global(polyline:nth-child(2)) {
          animation: pencilStroke 1s ease-out forwards;
          animation-delay: 0.3s;
        }

        .morph-shape-active :global(polyline:nth-child(3)) {
          animation: pencilStroke 1s ease-out forwards;
          animation-delay: 0.55s;
        }

        /* The actual stroke-drawing keyframe */
        @keyframes pencilStroke {
          0%   { stroke-dashoffset: 200; }
          100% { stroke-dashoffset: 0; }
        }

        /* ═══════════════════════════════════════
           MOBILE RESPONSIVE — Fit toolbar on small screens
           ═══════════════════════════════════════ */
        @media (max-width: 640px) {
          .chat-toolbar-expanded {
            gap: 2px;
            min-height: 34px;
          }
          .chat-toolbar-left {
            gap: 1px;
            flex-wrap: nowrap;
            overflow: visible;
          }
          .chat-toolbar-right {
            gap: 3px;
          }
          .chat-toolbar-btn {
            width: 28px;
            height: 28px;
            padding: 4px;
          }
          .chat-toolbar-btn svg {
            width: 14px;
            height: 14px;
          }
          .chat-pro-toggle {
            gap: 3px;
            padding: 2px 4px 2px 0;
          }
          .chat-pro-label {
            font-size: 11px;
          }
          .chat-switch {
            width: 30px;
            height: 18px;
          }
          .chat-slider:before {
            height: 12px;
            width: 12px;
          }
          .chat-switch input:checked + .chat-slider:before {
            transform: translateX(12px);
          }
          .chat-submit-btn {
            width: 30px;
            height: 30px;
          }
          .chat-container-expanded {
            padding: 12px 10px 8px 10px;
            border-radius: 16px;
          }
          .chat-textarea-expanded {
            font-size: 15px;
            min-height: 48px;
            margin-bottom: 8px;
          }
          /* Settings voice speed slider */
          input[type="range"].settings-voice-slider::-webkit-slider-thumb {
            -webkit-appearance: none;
            width: 12px;
            height: 12px;
            border-radius: 50%;
            background: linear-gradient(135deg, #a855f7, #ef4444);
            cursor: pointer;
            box-shadow: 0 0 4px rgba(168,85,247,0.3);
            border: 2px solid #1a1a1a;
          }
          input[type="range"].settings-voice-slider::-moz-range-thumb {
            width: 12px;
            height: 12px;
            border-radius: 50%;
            background: linear-gradient(135deg, #a855f7, #ef4444);
            cursor: pointer;
            border: 2px solid #1a1a1a;
          }
        }

        /* ── AI Thinking Indicator — Compact Claude/Replit-style (chat page only) ──
           Restored from commits affa609 (2026-05-19) + 6e8e42d (refinement).
           This is the original chat-page-only thinking animation. Other pages
           (DevTools / Study / ReelPen / Explore) still use components/ThinkingState.jsx. */
        .ai-thinking-indicator {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 6px 10px;
          border-radius: 16px;
          background: rgba(255,255,255,0.02);
          border: 1px solid rgba(255,255,255,0.05);
        }
        .ai-thinking-orb {
          position: relative;
          display: flex;
          align-items: center;
          justify-content: center;
          color: #525252;
          animation: aiOrbSpin 3s linear infinite;
        }
        @keyframes aiOrbSpin {
          0% { transform: rotate(0deg); }
          100% { transform: rotate(360deg); }
        }
        .ai-orb-node {
          animation: aiOrbGlow 1.2s ease-in-out infinite;
        }
        .ai-orb-top { animation-delay: 0s; }
        .ai-orb-left { animation-delay: 0.15s; }
        .ai-orb-right { animation-delay: 0.3s; }
        @keyframes aiOrbGlow {
          0%, 100% { stroke: #525252; }
          50% { stroke: #dc2626; }
        }
        .ai-orb-line {
          animation: aiLinePulse 1.2s ease-in-out infinite;
        }
        .ai-orb-line:nth-child(4) { animation-delay: 0.1s; }
        .ai-orb-line:nth-child(5) { animation-delay: 0.2s; }
        .ai-orb-line:nth-child(6) { animation-delay: 0.3s; }
        @keyframes aiLinePulse {
          0%, 100% { opacity: 0.2; }
          50% { opacity: 0.7; }
        }
        .ai-thinking-label {
          font-size: 11px;
          font-weight: 500;
          color: #525252;
          letter-spacing: 0.01em;
        }
        .ai-thinking-activity {
          font-size: 11px;
          font-style: italic;
          color: #404040;
          letter-spacing: 0.02em;
          animation: aiActivityCycle 4s ease-in-out infinite;
        }
        @keyframes aiActivityCycle {
          0%, 14%   { opacity: 0; }
          2%, 12%   { opacity: 1; }
          16%, 30%  { opacity: 0; }
          18%, 28%  { opacity: 1; }
          32%, 46%  { opacity: 0; }
          34%, 44%  { opacity: 1; }
          50%, 64%  { opacity: 0; }
          52%, 62%  { opacity: 1; }
          66%, 80%  { opacity: 0; }
          68%, 78%  { opacity: 1; }
          82%, 96%  { opacity: 0; }
          84%, 94%  { opacity: 1; }
        }
        .ai-thinking-activity::after {
          content: 'reasoning';
          animation: aiActivityText 8s steps(1) infinite;
        }
        @keyframes aiActivityText {
          0%    { content: 'reasoning'; }
          20%   { content: 'analyzing'; }
          40%   { content: 'processing'; }
          60%   { content: 'thinking'; }
          80%   { content: 'considering'; }
        }

        /* ── v5.11 Live Terminal ── */
        .terminal-xterm-container {
          height: 100%;
          overflow: hidden;
        }
        .terminal-xterm-container .terminal-xterm {
          height: 100%;
        }
        .terminal-xterm-container .xterm {
          height: 100%;
        }
        .terminal-xterm-container .xterm-viewport {
          background: transparent !important;
        }
        .terminal-xterm-container .xterm-viewport::-webkit-scrollbar { width: 3px; }
        .terminal-xterm-container .xterm-viewport::-webkit-scrollbar-thumb { background: #262626; border-radius: 2px; }
        .terminal-xterm-container .xterm-viewport::-webkit-scrollbar-track { background: transparent; }

      `}</style>

      {/* ── v5.11 attachment preview lightbox ── */}
      {previewImage && (
        <Lightbox src={previewImage} alt={attachedFile || 'Attachment preview'} onClose={() => setPreviewImage(null)} />
      )}

      {/* ── v5.14 long-press bubble action card ──
          v5.30.60 — shell carries the spec card classes (bg-[#161616] border-white/10
          rounded-2xl shadow-2xl — the same Kivora dark card, subtly lifted) and the
          user-message menu gains Share + Edit message (right-click or long-press). */}
      {bubbleAction && createPortal(
        <div
          id="bubble-action-card"
          role="menu"
          className="hush-pop fixed z-[999] w-[224px] bg-[#141414] border border-[#262626] rounded-xl shadow-2xl overflow-hidden"
          style={{ top: bubbleAction.top, left: bubbleAction.left }}
        >
          <button
            onClick={bubbleCopy}
            className="w-full flex items-center justify-between px-3 py-2.5 text-sm text-[#737373] hover:text-white hover:bg-[#1a1a1a] transition-colors text-left cursor-pointer"
          >
            {/* v5.30.20 — no inline "Copied" swap: bubbleCopy closes the card
                and the global toast (copy()) confirms it, matching research */}
            <span className="w-6 flex justify-start shrink-0"><IconCopy size={14} className="text-[#737373]" /></span>
            <span className="flex-1">{t('chat.actions.copy')}</span>
          </button>
          {bubbleAction.role === 'user' && (
            <button
              onClick={bubbleShare}
              className="w-full flex items-center justify-between px-3 py-2.5 text-sm text-[#737373] hover:text-white hover:bg-[#1a1a1a] transition-colors text-left cursor-pointer"
            >
              <span className="w-6 flex justify-start shrink-0"><IconShare size={14} className="text-[#737373]" /></span>
              <span className="flex-1">Share</span>
            </button>
          )}
          {bubbleAction.role === 'user' && bubbleAction.editSource != null && (
            <button
              onClick={bubbleEdit}
              className="w-full flex items-center justify-between px-3 py-2.5 text-sm text-[#737373] hover:text-white hover:bg-[#1a1a1a] transition-colors text-left cursor-pointer"
            >
              <span className="w-6 flex justify-start shrink-0"><IconEdit size={14} className="text-[#737373]" /></span>
              <span className="flex-1">Edit message</span>
            </button>
          )}
          {bubbleAction.role === 'assistant' && !bubbleAction.isImage && (
            <button
              onClick={bubbleSpeak}
              className="w-full flex items-center justify-between px-3 py-2.5 text-sm text-[#737373] hover:text-white hover:bg-[#1a1a1a] transition-colors text-left cursor-pointer"
            >
              <span className="w-6 flex justify-start shrink-0"><IconSpeaker size={14} className="text-[#737373]" /></span>
              <span className="flex-1">{tts.isSpeaking ? 'Stop reading' : 'Read aloud'}</span>
            </button>
          )}
          {bubbleAction.role === 'assistant' && (
            <button
              onClick={bubbleShare}
              className="w-full flex items-center justify-between px-3 py-2.5 text-sm text-[#737373] hover:text-white hover:bg-[#1a1a1a] transition-colors text-left cursor-pointer"
            >
              <span className="w-6 flex justify-start shrink-0"><IconLink size={14} className="text-[#737373]" /></span>
              <span className="flex-1">Copy share link</span>
            </button>
          )}
          {bubbleAction.role === 'assistant' && (
            <>
              <button
                onClick={() => setBubbleAction(a => ({ ...a, showExport: !a.showExport }))}
                className="w-full flex items-center justify-between px-3 py-2.5 text-sm text-[#737373] hover:text-white hover:bg-[#1a1a1a] transition-colors text-left cursor-pointer"
              >
                <span className="w-6 flex justify-start shrink-0"><IconDownload size={14} className="text-[#737373]" /></span>
                <span className="flex-1">Export chat</span>
                <svg width="12" height="12" viewBox="0 0 16 16" fill="none" className={`ml-auto text-[#525252] transition-transform ${bubbleAction.showExport ? 'rotate-180' : ''}`}><path d="M4 6l4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
              </button>
              {bubbleAction.showExport && (
                <div className="grid grid-cols-5 gap-1 px-3 pb-3">
                  {['md', 'pdf', 'docx', 'html', 'txt'].map(fmt => (
                    <button
                      key={fmt}
                      onClick={() => bubbleExport(fmt)}
                      className="py-2 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] hover:text-white border border-white/[0.05] hover:border-white/[0.12] text-[10px] font-semibold uppercase text-[#999] transition-colors cursor-pointer"
                    >
                      {fmt}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </div>,
        document.body
      )}

      {/* ── v5.18 session action card — long-press a conversation ──
          Same card design as the delete-confirmation card (same overlay,
          same shell, same icon circle, same button treatment): Pin /
          Rename / Share, then Delete in accent red. */}
      {/* ── v5.30.33 — per-turn quota card (portal) — full spec: header with
          total USD, Free + off-peak note, Input/Output stats grid (unit
          price / usage / amount), context-usage footer. Token counts are
          real provider usage when available, estimates otherwise. ── */}
      {quotaCard && createPortal(
        <>
          <div className="fixed inset-0 z-[998]" onClick={() => setQuotaCard(null)} />
          <div
            id="quota-card"
            role="dialog"
            aria-label="Quota used this turn"
            className="fixed z-[999] w-80 bg-[#1e1e1e] rounded-xl p-4 shadow-2xl text-sm text-[#d4d4d4]"
            style={{ top: quotaCard.top, left: quotaCard.left }}
          >
            {/* Header: database icon + title + total for the turn */}
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-6 h-6 rounded-md bg-white/[0.06] flex items-center justify-center shrink-0 text-[#a3a3a3]">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <ellipse cx="12" cy="5" rx="9" ry="3" />
                    <path d="M3 5v14A9 3 0 0 0 21 19V5" />
                    <path d="M3 12a9 3 0 0 0 18 0" />
                  </svg>
                </span>
                <div className="min-w-0">
                  <p className="text-[13px] font-semibold text-white leading-tight truncate">Quota used this turn</p>
                  <p className="text-[10px] text-[#737373] leading-tight mt-0.5">{quotaCard.model}</p>
                </div>
              </div>
              <div className="text-right shrink-0">
                <p className="text-[13px] font-semibold text-white tabular-nums leading-tight">${quotaCard.totalCost.toFixed(7)} <span className="text-[10px] font-normal text-[#737373]">USD</span></p>
              </div>
            </div>

            {/* Tier + rate basis */}
            <div className="mt-2.5 mb-3">
              <p className="text-[11px] text-[#e2e2e2] font-medium leading-tight">Free</p>
              <p className="text-[10px] text-[#737373] leading-tight mt-0.5">Estimated at off-peak rates</p>
            </div>

            {/* Stats grid — Input / Output × unit price / usage / amount */}
            <div className="rounded-lg bg-black/[0.25] border border-white/[0.05] p-2.5 text-[11px]">
              <div className="grid grid-cols-[64px_1fr_auto] gap-y-1.5 gap-x-2">
                <span className="text-[#e2e2e2] font-medium">Input</span>
                <span className="text-[#737373]">Unit price</span>
                <span className="text-[#e2e2e2] tabular-nums text-right">$0.15 / 1M tokens</span>

                <span />
                <span className="text-[#737373]">Usage</span>
                <span className="text-[#e2e2e2] tabular-nums text-right">{quotaCard.promptTokens.toLocaleString()} tokens{!quotaCard.realUsage && <span className="text-[#737373]"> (est.)</span>}</span>

                <span />
                <span className="text-[#737373]">Amount</span>
                <span className="text-[#e2e2e2] tabular-nums text-right">${quotaCard.inputCost.toFixed(7)}</span>

                <span className="text-[#e2e2e2] font-medium pt-1">Output</span>
                <span className="text-[#737373] pt-1">Unit price</span>
                <span className="text-[#e2e2e2] tabular-nums text-right pt-1">$0.6 / 1M tokens</span>

                <span />
                <span className="text-[#737373]">Usage</span>
                <span className="text-[#e2e2e2] tabular-nums text-right">{quotaCard.completionTokens.toLocaleString()} tokens{!quotaCard.realUsage && <span className="text-[#737373]"> (est.)</span>}</span>

                <span />
                <span className="text-[#737373]">Amount</span>
                <span className="text-[#e2e2e2] tabular-nums text-right">${quotaCard.outputCost.toFixed(7)}</span>
              </div>
            </div>

            {/* Footer: context usage as of this turn */}
            <div className="mt-3">
              <div className="flex items-center justify-between text-[10px] text-[#737373] mb-1">
                <span className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full border border-[#525252] inline-block" />
                  Context usage as of this turn
                </span>
                <span className="tabular-nums">{Math.round(quotaCard.ctxPct)}%</span>
              </div>
              <div className="h-1.5 rounded-full bg-white/[0.08] overflow-hidden">
                <div className="h-full rounded-full bg-[#FF3366]" style={{ width: `${quotaCard.ctxPct}%` }} />
              </div>
              {!quotaCard.realUsage && (
                <p className="mt-2 text-[10px] leading-[1.5] text-[#525252]">
                  Token counts estimated from text length (~4 chars/token). The provider did not report usage for this turn.
                </p>
              )}
            </div>
          </div>
        </>,
        document.body
      )}
      {sessionAction && createPortal(
        <>
          {/* invisible outside-tap catcher — no dimming, this is a popover */}
          <div className="fixed inset-0 z-[998]" onPointerDown={closeSessionAction} role="presentation" />
          <div
            id="session-action-card"
            role="menu"
            aria-label={sessionAction.title}
            className={sessionRenameMode
              ? 'hush-pop fixed z-[999] w-64 bg-[#141414] rounded-2xl shadow-2xl overflow-hidden'
              : 'hush-pop fixed z-[999] w-48 bg-[#141414] border border-[#262626] rounded-xl shadow-2xl py-1 overflow-hidden'}
            style={{ top: sessionAction.top, left: sessionAction.left }}
          >
            {sessionRenameMode ? (
              <div className="p-3">
                <h3 className="text-[13px] font-semibold text-white leading-snug mb-2.5">{t('chat.session.rename_title') || 'Edit name'}</h3>
                <input
                  autoFocus
                  type="text"
                  value={sessionRenameValue}
                  onChange={e => setSessionRenameValue(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); commitSessionRename() } }}
                  maxLength={120}
                  placeholder={t('chat.session.name_placeholder') || 'Conversation name'}
                  className="w-full h-9 rounded-xl bg-[#1a1a1a] px-2.5 text-[13px] text-white placeholder-[#525252] outline-none mb-3"
                />
                <div className="flex justify-end gap-2">
                  <button
                    onClick={closeSessionAction}
                    className="h-9 px-3 rounded-xl text-[13px] text-white font-medium hover:bg-white/5 transition-colors"
                  >
                    {t('common.cancel') || 'Cancel'}
                  </button>
                  <button
                    onClick={commitSessionRename}
                    disabled={!sessionRenameValue.trim()}
                    className="h-9 px-3 rounded-xl bg-white text-black text-[13px] font-semibold hover:bg-white/90 transition-colors disabled:opacity-60"
                  >
                    {t('chat.session.rename_save') || 'Save'}
                  </button>
                </div>
              </div>
            ) : (
              <>
                <button onClick={toggleSessionPin} className="w-full flex items-center px-3 py-2.5 text-[13px] text-[#737373] hover:text-white hover:bg-[#1a1a1a] transition-colors text-left">
                  <span className="w-6 flex justify-start shrink-0">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-[#737373]" aria-hidden="true">
                      <path d="M12 17v5" />
                      <path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1Z" />
                    </svg>
                  </span>
                  <span className="flex-1">{sessionAction.pinned ? (t('chat.session.unpin') || 'Unpin') : (t('chat.session.pin') || 'Pin')}</span>
                </button>
                <button onClick={toggleSessionStar} className="w-full flex items-center px-3 py-2.5 text-[13px] text-[#737373] hover:text-white hover:bg-[#1a1a1a] transition-colors text-left">
                  <span className="w-6 flex justify-start shrink-0">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-[#737373]" aria-hidden="true">
                      <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
                    </svg>
                  </span>
                  <span className="flex-1">{sessionAction.starred ? (t('chat.session.unstar') || 'Unstar') : (t('chat.session.star') || 'Star')}</span>
                </button>
                <button onClick={() => setSessionRenameMode(true)} className="w-full flex items-center px-3 py-2.5 text-[13px] text-[#737373] hover:text-white hover:bg-[#1a1a1a] transition-colors text-left">
                  <span className="w-6 flex justify-start shrink-0">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-[#737373]" aria-hidden="true">
                      <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
                    </svg>
                  </span>
                  <span className="flex-1">{t('chat.session.rename') || 'Rename'}</span>
                </button>
                <button onClick={shareSession} className="w-full flex items-center px-3 py-2.5 text-[13px] text-[#737373] hover:text-white hover:bg-[#1a1a1a] transition-colors text-left">
                  <span className="w-6 flex justify-start shrink-0">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-[#737373]" aria-hidden="true">
                      <path d="M12 2v13" />
                      <path d="m16 6-4-4-4 4" />
                      <path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7" />
                    </svg>
                  </span>
                  <span className="flex-1">{t('chat.session.share') || 'Share'}</span>
                </button>
                <button
                  onClick={() => { const sid = sessionAction.sid; closeSessionAction(); deleteSession(sid) }}
                  className="w-full flex items-center px-3 py-2.5 text-[13px] text-red-500 hover:bg-red-500/10 transition-colors text-left"
                >
                  <span className="w-6 flex justify-start shrink-0">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                      <path d="M10 11v6M14 11v6" />
                    </svg>
                  </span>
                  <span className="flex-1">{t('chat.session.delete') || 'Delete'}</span>
                </button>
              </>
            )}
          </div>
        </>,
        document.body
      )}

      {/* v5.17 — delete confirmation card (v5.44: compact DNA card) */}
      <DeleteConfirmCard
        open={!!pendingDelete}
        title={t('chat.history.delete_confirm')}
        message={t('common.delete_confirm_body')}
        onConfirm={() => { const p = pendingDelete; setPendingDelete(null); if (p?.sid) performDeleteSession(p.sid) }}
        onCancel={() => setPendingDelete(null)}
        cancelLabel={t('common.cancel')}
        confirmLabel={t('common.delete_confirm_action')}
      />

      {/* v5.27 — agent workspace panel (persistent AI file system).
          v5.31.0 — opens on the CURRENT chat's workspace (identity fix):
          files saved in this conversation are right here; the in-panel
          scope switch reaches the global view. */}
      {/* v5.33.0 — Danger Zone confirm: the mockup's "Clear all data" row,
          double-confirmed here before DELETE /api/account/data runs */}
      <ConfirmDialog
        open={confirmClearData}
        title="Clear all data?"
        message="This permanently deletes your chats, saved items, workspace files, projects, tasks and documents. Your account, plan and credits stay. This cannot be undone."
        confirmLabel="Clear everything"
        cancelLabel="Cancel"
        onConfirm={() => { setConfirmClearData(false); performClearData() }}
        onCancel={() => setConfirmClearData(false)}
      />

      <WorkspacePanel
        open={wsOpen}
        onClose={() => setWsOpen(false)}
        t={t}
        workspace={sessionId || 'default'}
        getToken={getAuthToken}
      />

      {/* ═══ v5.52.0 — Memory action Ghost Bottom Sheet: the existing
          slide-up sheet (chat-sheet-backdrop blur + chat-sheet-wrap +
          chat-dd-card, latched mount), mounted OUTSIDE the settings
          drawer so position:fixed isn't trapped by its drag transform.
          Content switches on memSheetAction. ═══ */}
      {memSheetMounted && (
        <div
          className="chat-sheet-backdrop"
          style={{ opacity: memSheetOpen ? 1 : 0, pointerEvents: memSheetOpen ? 'auto' : 'none' }}
          aria-hidden="true"
          onClick={() => setMemSheetOpen(false)}
        />
      )}
      {memSheetMounted && (
        <div
          className="chat-sheet-wrap"
          style={{ transform: memSheetOpen ? 'translateY(0)' : 'translateY(110%)', pointerEvents: memSheetOpen ? 'auto' : 'none' }}
          aria-hidden={!memSheetOpen}
        >
          <div className="chat-dd-card">
            {memSheetAction === 'how' && (
              <>
                <div className="chat-dd-title">How memory works</div>
                <div className="px-4 pb-4 text-[13px] text-gray-400 leading-relaxed space-y-3">
                  <p>Kivora saves the important details from your conversations — who you are, what you&apos;re building, and how you like to work — into a living summary.</p>
                  <p>Every chat can update it, and the summary carries across sessions, so you never re-explain yourself. You can review it here at any time.</p>
                </div>
                <div className="chat-dd-actions">
                  <button type="button" className="chat-dd-action" onClick={() => setMemSheetOpen(false)}>
                    <span className="chat-dd-action-circle"><IconCheck size={18} /></span>
                    <span className="chat-dd-action-label">Got it</span>
                  </button>
                </div>
              </>
            )}
            {memSheetAction === 'regen' && (
              <>
                <div className="chat-dd-title">Regenerate summary</div>
                <div className="px-4 pb-4 text-[13px] text-gray-400 leading-relaxed">
                  <p>Kivora will rebuild this summary from your recent conversations. Any edits you made here will be replaced.</p>
                </div>
                <div className="chat-dd-actions">
                  <button type="button" className="chat-dd-action" onClick={() => setMemSheetOpen(false)}>
                    <span className="chat-dd-action-circle"><IconRefreshCw size={18} /></span>
                    <span className="chat-dd-action-label">Regenerate</span>
                  </button>
                  <button type="button" className="chat-dd-action" onClick={() => setMemSheetOpen(false)}>
                    <span className="chat-dd-action-circle"><IconCheck size={18} /></span>
                    <span className="chat-dd-action-label">Cancel</span>
                  </button>
                </div>
              </>
            )}
            {memSheetAction === 'disable' && (
              <>
                <div className="chat-dd-title">Disable memory</div>
                <div className="px-4 pb-4 text-[13px] text-gray-400 leading-relaxed">
                  <p>Kivora will stop remembering details from new conversations, and this summary will be cleared. This can&apos;t be undone.</p>
                </div>
                <div className="chat-dd-actions">
                  <button type="button" className="chat-dd-action" onClick={() => setMemSheetOpen(false)}>
                    <span className="chat-dd-action-circle text-red-500"><IconTrash size={18} /></span>
                    <span className="chat-dd-action-label text-red-500">Disable memory</span>
                  </button>
                  <button type="button" className="chat-dd-action" onClick={() => setMemSheetOpen(false)}>
                    <span className="chat-dd-action-circle"><IconCheck size={18} /></span>
                    <span className="chat-dd-action-label">Cancel</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </main>
  )
}
