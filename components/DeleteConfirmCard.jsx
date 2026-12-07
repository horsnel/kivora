'use client'

/**
 * DeleteConfirmCard — the compact seamless delete confirmation (v5.50).
 *
 * v5.44 replaced the giant ConfirmDialog modal with a two-row DNA
 * popover; v5.50 rebuilds it as a compact seamless card with the full
 * question on it: title ('Delete chat?'), the warning text, and
 * right-aligned buttons — Cancel (transparent) and Delete (solid
 * bg-red-500). Same surface DNA as the v5.50 rename card.
 *
 * Centered (no dimming backdrop — it is a popover, not a modal).
 * Outside tap and Escape both cancel.
 */

import { useEffect } from 'react'

export default function DeleteConfirmCard({
  open,
  onConfirm,
  onCancel,
  title,
  message,
  cancelLabel = 'Cancel',
  confirmLabel = 'Delete',
}) {
  // Escape closes the card (same rule as the action cards)
  useEffect(() => {
    if (!open) return
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); onCancel() }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, onCancel])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-[999] flex items-center justify-center"
      role="presentation"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onCancel() }}
    >
      <div
        role="menu"
        className="hush-pop w-64 bg-[#141414] rounded-2xl shadow-2xl overflow-hidden"
      >
        <div className="p-3">
          {title && <h3 className="text-[13px] font-semibold text-white leading-snug mb-1.5">{title}</h3>}
          {message && <p className="text-[12px] text-[#737373] leading-relaxed mb-3">{message}</p>}
          <div className="flex justify-end gap-2">
            <button onClick={onCancel} className="h-9 px-3 rounded-xl text-[13px] text-white font-medium hover:bg-white/5 transition-colors">
              {cancelLabel}
            </button>
            <button onClick={onConfirm} className="h-9 px-3 rounded-xl bg-red-500 text-white text-[13px] font-semibold hover:bg-red-400 transition-colors">
              {confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
