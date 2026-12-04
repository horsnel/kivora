'use client'

/**
 * DeleteConfirmCard — the compact Currency-DNA delete confirmation (v5.44).
 *
 * Replaces the giant ConfirmDialog modal for action-card delete flows:
 * no trash-icon stage, no title, no question text — just two seamless
 * DNA rows on the compact card surface:
 *
 *   Cancel  — X icon, muted → white on hover
 *   Delete  — trash icon, text-red-500 + hover:bg-red-500/10
 *
 * Centered (no dimming backdrop — it is a popover, not a modal).
 * Outside tap and Escape both cancel.
 */

import { useEffect } from 'react'
import { IconClose, IconTrash } from '@/components/Icons'

const ROW = 'w-full flex items-center px-3 py-2.5 text-[13px] transition-colors text-left'

export default function DeleteConfirmCard({
  open,
  onConfirm,
  onCancel,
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
        className="hush-pop w-[180px] bg-[#141414] border border-[#262626] rounded-xl shadow-2xl py-1 overflow-hidden"
      >
        <button onClick={onCancel} className={`${ROW} text-[#737373] hover:text-white hover:bg-[#1a1a1a]`}>
          <span className="w-6 flex justify-start shrink-0"><IconClose size={14} className="text-[#737373]" /></span>
          <span className="flex-1">{cancelLabel}</span>
        </button>
        <button onClick={onConfirm} className={`${ROW} text-red-500 hover:bg-red-500/10`}>
          <span className="w-6 flex justify-start shrink-0"><IconTrash size={14} className="text-red-500" /></span>
          <span className="flex-1">{confirmLabel}</span>
        </button>
      </div>
    </div>
  )
}
