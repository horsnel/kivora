'use client'

import { useEffect, useRef } from 'react'

// ── ConfirmDialog — "Are you sure you want to delete?" card ─────────
// v5.17 — every destructive action in the app routes through this card:
// community posts/replies, research history, dashboard saves/messages/
// goals, chat conversations. No more instant, irreducible deletes.
//
// Styled in the HUSH theme (dark card, red-500 confirm (v5.38.0 — confirmation red)), keyboard-
// accessible: Escape cancels, focus lands on the cancel button first
// (destructive actions should never confirm on a stray Enter).
export default function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  cancelLabel,
  busy = false,
  onConfirm,
  onCancel,
}) {
  const cancelRef = useRef(null)
  const confirmRef = useRef(null)

  useEffect(() => {
    if (!open) return
    // Cancel takes focus first — a stray Enter must never delete.
    cancelRef.current?.focus?.()
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); onCancel?.() }
      if (e.key === 'Tab') {
        // Simple focus trap between the two buttons
        const order = [cancelRef.current, confirmRef.current]
        const idx = order.indexOf(document.activeElement)
        e.preventDefault()
        const next = e.shiftKey
          ? order[(idx - 1 + order.length) % order.length]
          : order[(idx + 1) % order.length]
        next?.focus?.()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, onCancel])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-[999] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onCancel?.() }}
      role="presentation"
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-label={title}
        className="w-full max-w-[320px] bg-[#141414] rounded-2xl p-4 shadow-[0_24px_64px_rgba(0,0,0,0.6)] animate-scale-in"
      >
        <h3 className="text-body text-white font-semibold leading-snug mb-1.5">{title}</h3>
        {message && <p className="text-caption text-muted leading-relaxed mb-4">{message}</p>}
        <div className={!message ? 'mt-4' : ''}>
          <div className="flex justify-end gap-2">
            <button
              ref={cancelRef}
              onClick={onCancel}
              disabled={busy}
              className="h-10 px-4 rounded-xl text-caption text-white font-medium hover:bg-white/5 transition-colors disabled:opacity-50"
            >
              {cancelLabel || 'Cancel'}
            </button>
            <button
              ref={confirmRef}
              onClick={onConfirm}
              disabled={busy}
              className="h-10 px-4 rounded-xl bg-red-500 text-caption text-white font-semibold hover:bg-red-400 transition-colors disabled:opacity-60 flex items-center justify-center gap-2"
            >
              {busy && (
                <span className="w-3.5 h-3.5 border-2 border-white/40 border-t-white rounded-full animate-spin" aria-hidden="true" />
              )}
              {confirmLabel || 'Delete'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
