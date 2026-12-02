'use client'

import Link from 'next/link'

// ── Chat Notice Card ───────────────────────────────────────────
// In-chat notification card. v5.30.50 — reskinned onto the Kivora Hybrid
// Agent UI mockup's ACTION CARD (block 7): #141414 surface, white/10
// border, rounded-2xl, left-aligned tinted icon circle, white title,
// gray-400 body and the white pill CTA (bg-white text-black rounded-xl,
// active:scale-95). Used for upgrade nudges, quota / daily-limit notices,
// checkpoint resumes, graceful-stop cards and error messages inside the
// AI chat stream.
//
// v5.30.49 — the dedicated red error treatment is RETIRED. A failure reads
// on the platform's neutral card: calm surface, tinted icon badge only,
// white title, gray body and the platform's white pill CTA. The `error`
// tone keeps a faint red tint on the icon circle (the platform's single
// accent); the `stopped` tone (graceful saved-draft card) is fully neutral.

const ICON_PATHS = {
  bolt: (
    <path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z" />
  ),
  alert: (
    <>
      <circle cx="12" cy="12" r="10" />
      <line x1="12" y1="8" x2="12" y2="12" />
      <line x1="12" y1="16" x2="12.01" y2="16" />
    </>
  ),
  hourglass: (
    <>
      <path d="M5 22h14M5 2h14" />
      <path d="M17 22v-4.17a2 2 0 0 0-.59-1.42L12 12l-4.41 4.41A2 2 0 0 0 7 17.83V22" />
      <path d="M7 2v4.17a2 2 0 0 0 .59 1.42L12 12l4.41-4.41A2 2 0 0 0 17 6.17V2" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="10" />
      <path d="M12 6v6l4 2" />
    </>
  ),
  warning: (
    <>
      <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
      <line x1="12" y1="9" x2="12" y2="13" />
      <line x1="12" y1="17" x2="12.01" y2="17" />
    </>
  ),
  layers: (
    <>
      <path d="M12 2 2 7l10 5 10-5-10-5z" />
      <path d="m2 17 10 5 10-5" />
      <path d="m2 12 10 5 10-5" />
    </>
  ),
}

const TONES = {
  upgrade: { badge: 'bg-red-500/10 border-red-500/20', color: '#ef4444' },
  quota: { badge: 'bg-amber-500/10 border-amber-500/20', color: '#f59e0b' },
  // v5.30.49 — calm failure: neutral card, faint red tint on the badge only
  // (the platform's accent), white pill CTA below.
  error: { badge: 'bg-red-500/[0.07] border-red-500/20', color: '#f87171' },
  // v5.30.49 — graceful saved-draft card: fully neutral, nothing alarming.
  stopped: { badge: 'bg-white/[0.04] border-white/[0.06]', color: '#a3a3a3' },
  // v5.30.46 — checkpoint: calm, non-alarming surface for "stopped mid-task,
  // nothing lost". Deliberately NOT the red error treatment.
  checkpoint: { badge: 'bg-sky-500/10 border-sky-500/20', color: '#38bdf8' },
}

export default function ChatNoticeCard({
  tone = 'error',
  icon = 'warning',
  title,
  body,
  actionLabel,
  actionHref,
  onAction,
  steps = [],
}) {
  const t = TONES[tone] || TONES.error
  const glyph = ICON_PATHS[icon] || ICON_PATHS.warning
  const stepList = Array.isArray(steps) ? steps.filter(s => s && typeof s === 'object') : []
  return (
    <div
      // One calm neutral surface for every tone — the mockup's action card.
      className="turn show bg-[#0c0c0c] rounded-2xl p-4 mt-1 max-w-full shadow-lg shadow-black/40"
      data-chat-notice={tone}
    >
      <div className="flex items-center gap-3 mb-3">
        <div className={`w-8 h-8 rounded-full border flex items-center justify-center shrink-0 ${t.badge}`}>
          <svg
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="none"
            stroke={t.color}
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            {glyph}
          </svg>
        </div>
        <h3 className="text-[14px] font-semibold text-white">{title}</h3>
      </div>
      {body && <p className="text-[13px] text-gray-400 mb-4 leading-relaxed break-words">{body}</p>}
      {/* v5.30.46 — checkpoint step list: what completed / what failed
          (mockup step rows: green check / red spinner) */}
      {stepList.length > 0 && (
        <ul className="mb-4 space-y-2 text-left" data-checkpoint-steps="true">
          {stepList.slice(0, 8).map((s, idx) => (
            <li key={idx} className="flex items-start gap-2.5 text-[13px] leading-snug step-animate">
              {s.ok ? (
                <svg className="shrink-0 mt-0.5" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#22c55e" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" /><polyline points="22 4 12 14.01 9 11.01" /></svg>
              ) : (
                <svg className="animate-spin shrink-0 mt-0.5" width="16" height="16" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9" stroke="#404040" strokeWidth="2.5" /><path d="M21 12a9 9 0 0 0-9-9" stroke="#ef4444" strokeWidth="2.5" strokeLinecap="round" /></svg>
              )}
              <span className="text-gray-400 break-words min-w-0">
                <span className="text-gray-300 font-medium">{s.tool}</span>{s.note ? ` · ${s.note}` : ''}
              </span>
            </li>
          ))}
        </ul>
      )}
      {actionLabel && actionHref && (
        <Link
          href={actionHref}
          className="flex w-full py-2.5 bg-white text-black text-[13px] font-semibold rounded-xl active:scale-95 transition-transform items-center justify-center gap-1.5"
        >
          {actionLabel}
        </Link>
      )}
      {actionLabel && !actionHref && onAction && (
        <button
          onClick={onAction}
          className="w-full py-2.5 bg-white text-black text-[13px] font-semibold rounded-xl active:scale-95 transition-transform flex items-center justify-center"
        >
          {actionLabel}
        </button>
      )}
    </div>
  )
}
