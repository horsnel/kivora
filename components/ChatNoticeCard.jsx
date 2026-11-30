'use client'

import Link from 'next/link'

// ── Chat Notice Card ───────────────────────────────────────────
// In-chat notification card that mirrors the ComingSoonPopup design
// language: dark neutral surface (#111 / #262626 border, rounded-2xl),
// centered tinted icon badge, bold title, muted body and a full-width
// action button. Used for upgrade nudges, quota / daily-limit notices
// and error messages inside the AI chat stream.
//
// v5.30.49 — the dedicated red error treatment is RETIRED. A failure now
// reads on the platform's neutral card (matching the Kivora Offline
// mockup): calm surface, muted icon, white title, #a3a3a3 body and the
// platform's white pill CTA. The `error` tone keeps a faint red tint on
// the icon badge only (the platform's single accent), and the new
// `stopped` tone (graceful saved-draft card) is fully neutral.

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
  upgrade: { badge: 'bg-red-950/30 border-red-900/30', color: '#ef4444' },
  quota: { badge: 'bg-amber-950/30 border-amber-900/30', color: '#f59e0b' },
  // v5.30.49 — calm failure: neutral card, faint red tint on the badge only
  // (the platform's accent), white pill CTA below.
  error: { badge: 'bg-red-500/[0.07] border-red-500/20', color: '#f87171' },
  // v5.30.49 — graceful saved-draft card: fully neutral, nothing alarming.
  stopped: { badge: 'bg-white/[0.04] border-white/[0.06]', color: '#a3a3a3' },
  // v5.30.46 — checkpoint: calm, non-alarming surface for "stopped mid-task,
  // nothing lost". Deliberately NOT the red error treatment.
  checkpoint: { badge: 'bg-sky-950/30 border-sky-900/40', color: '#38bdf8' },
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
  // v5.30.49 — failure-family tones (error / stopped) use the platform's
  // white pill CTA (Kivora Offline mockup language); the other tones keep
  // the existing dark action button.
  const pillCta = tone === 'error' || tone === 'stopped'
  const stepList = Array.isArray(steps) ? steps.filter(s => s && typeof s === 'object') : []
  return (
    <div
      // One calm neutral surface for every tone — the platform card.
      className="bg-[#111] border border-[#262626] rounded-2xl px-6 py-6 max-w-sm text-center shadow-2xl"
      data-chat-notice={tone}
    >
      <div className={`w-14 h-14 border rounded-2xl flex items-center justify-center mx-auto mb-4 ${t.badge}`}>
        <svg
          width="26"
          height="26"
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
      <h3 className="text-white text-[15px] font-bold mb-2">{title}</h3>
      {body && <p className="text-[13px] leading-relaxed mb-4 break-words text-[#a3a3a3]">{body}</p>}
      {/* v5.30.46 — checkpoint step list: what completed / what failed */}
      {stepList.length > 0 && (
        <ul className="mb-4 space-y-1.5 text-left" data-checkpoint-steps="true">
          {stepList.slice(0, 8).map((s, idx) => (
            <li key={idx} className="flex items-start gap-2 text-[12px] leading-snug">
              <span className={`mt-0.5 shrink-0 inline-flex w-3.5 h-3.5 rounded-full border items-center justify-center text-[9px] font-bold ${s.ok ? 'border-emerald-500/60 text-emerald-400' : 'border-amber-500/60 text-amber-400'}`}>{s.ok ? '✓' : '!'}</span>
              <span className="text-[#a3a3a3] break-words">
                <span className="text-[#e5e5e5] font-medium">{s.tool}</span>{s.note ? ` — ${s.note}` : ''}
              </span>
            </li>
          ))}
        </ul>
      )}
      {actionLabel && actionHref && (
        <Link
          href={actionHref}
          className={
            pillCta
              ? 'block w-full py-2.5 bg-white hover:bg-[#e5e5e5] text-black rounded-full text-sm font-semibold transition-colors'
              : 'block w-full py-2.5 bg-[#1a1a1a] border border-[#262626] hover:border-[#3a3a3a] text-white rounded-xl text-sm font-medium transition-colors'
          }
        >
          {actionLabel}
        </Link>
      )}
      {actionLabel && !actionHref && onAction && (
        <button
          onClick={onAction}
          className={
            pillCta
              ? 'w-full py-2.5 bg-white hover:bg-[#e5e5e5] text-black rounded-full text-sm font-semibold transition-colors active:scale-[0.98]'
              : 'w-full py-2.5 bg-[#1a1a1a] border border-[#262626] hover:border-[#3a3a3a] text-white rounded-xl text-sm font-medium transition-colors'
          }
        >
          {actionLabel}
        </button>
      )}
    </div>
  )
}
