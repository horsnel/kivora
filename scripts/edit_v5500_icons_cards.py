#!/usr/bin/env python3
# ════════════════════════════════════════════════════════════════════
# edit_v5500_icons_cards.py — v5.50.0  (rev 2: fresh-tree anchors +
# idempotency guard — safe to re-run; applied pairs are skipped)
#   1. Hamburger (drawer openers) → panels-top-left (lucide).
#   2. Composer Workspace pill icon → blocks (lucide).
#   3. Rename state of the session popover → compact seamless card
#      (bg-[#141414] rounded-2xl): title 'Edit name', input
#      bg-[#1a1a1a] rounded-xl, right-aligned Cancel (transparent) +
#      Save (solid white).
#   4. Delete card (ConfirmDialog, shared) → compact seamless, title
#      'Delete chat?', warning text, right-aligned Cancel (transparent)
#      + Delete (solid bg-red-500).
#   5. Chat nav link icon → workflow (lucide).
# ════════════════════════════════════════════════════════════════════

def edit(path, pairs):
    s = open(path).read()
    n = 0
    for old, new, cnt in pairs:
        if old not in s:
            # idempotency: already applied? the new text must be present
            assert new in s, f'{path}: neither old nor new for {old[:70]!r}'
            continue
        c = s.count(old)
        assert c == cnt, f'{path}: match {c} != {cnt} for {old[:70]!r}'
        s = s.replace(old, new)
        n += 1
    open(path, 'w').write(s)
    print(f'{path}: {n}/{len(pairs)} edits applied')

# ── new icon components (lucide geometry, 24-viewBox stroke idiom) ──
ICONS = '''

export function IconPanelsTopLeft({ size = 20, className = '' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <rect width="18" height="18" x="3" y="3" rx="2" />
      <path d="M3 9h18" />
      <path d="M9 21V9" />
    </svg>
  )
}

export function IconWorkflow({ size = 20, className = '' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <rect width="8" height="8" x="3" y="3" rx="2" />
      <path d="M7 11v4a2 2 0 0 0 2 2h4" />
      <rect width="8" height="8" x="13" y="13" rx="2" />
    </svg>
  )
}

export function IconBlocks({ size = 16, className = '' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M10 22V7a1 1 0 0 0-1-1H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5a1 1 0 0 0-1-1H2" />
      <rect x="14" y="2" width="8" height="8" rx="1" />
    </svg>
  )
}
'''
s = open('components/Icons.jsx').read()
if 'IconPanelsTopLeft' not in s:
    open('components/Icons.jsx', 'a').write(ICONS)
    print('components/Icons.jsx: +3 icons (panels-top-left, workflow, blocks)')
else:
    print('components/Icons.jsx: icons already present')

# ── ChatClient: hamburger, pill, session popover rename card ──
edit('app/chat/ChatClient.jsx', [
    # import line — add the two new icons, drop IconMenu (only use was the hamburger)
    ("IconBookmarkFill, IconQuote, IconTrending, IconVideo, IconEdit, IconShare, IconClock, IconTrash } from '@/components/Icons'",
     "IconBookmarkFill, IconQuote, IconTrending, IconVideo, IconEdit, IconShare, IconClock, IconTrash, IconPanelsTopLeft, IconBlocks } from '@/components/Icons'", 1),
    ("import { IconSend, IconSpinner, IconCopy, IconCheck, IconChat, IconMenu, IconClose,",
     "import { IconSend, IconSpinner, IconCopy, IconCheck, IconChat, IconClose,", 1),
    # hamburger → panels-top-left
    ('''              onClick={() => setHistoryOpen(true)}
              aria-label={t('chat.history')}
            >
              <IconMenu size={20} />''',
     '''              onClick={() => setHistoryOpen(true)}
              aria-label={t('chat.history')}
            >
              <IconPanelsTopLeft size={20} />''', 1),
    # composer Workspace pill: folder → blocks (v5.48 pill, 12px icon)
    ('<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" /></svg>',
     '<IconBlocks size={12} className="shrink-0" />', 1),
    # popover frame: compact seamless card in rename mode
    ('''            aria-label={sessionAction.title}
            className="hush-pop fixed z-[999] w-48 bg-[#141414] border border-[#262626] rounded-xl shadow-2xl py-1 overflow-hidden"''',
     '''            aria-label={sessionAction.title}
            className={sessionRenameMode
              ? 'hush-pop fixed z-[999] w-64 bg-[#141414] rounded-2xl shadow-2xl overflow-hidden'
              : 'hush-pop fixed z-[999] w-48 bg-[#141414] border border-[#262626] rounded-xl shadow-2xl py-1 overflow-hidden'}''', 1),
    # rename branch per spec (title / input / right-aligned buttons)
    ('''            {sessionRenameMode ? (
              <>
                <div className="px-2 pt-1.5 pb-1">
                  <input
                    autoFocus
                    type="text"
                    value={sessionRenameValue}
                    onChange={e => setSessionRenameValue(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); commitSessionRename() } }}
                    maxLength={120}
                    placeholder={t('chat.session.name_placeholder') || 'Conversation name'}
                    className="w-full h-8 rounded-lg border border-[#2a2a2a] bg-[#1a1a1a] px-2 text-[13px] text-white placeholder-[#525252] outline-none"
                  />
                </div>
                <button
                  onClick={commitSessionRename}
                  disabled={!sessionRenameValue.trim()}
                  className="w-full flex items-center px-3 py-2.5 text-[13px] text-[#737373] hover:text-white hover:bg-[#1a1a1a] transition-colors text-left disabled:opacity-50"
                >
                  <span className="w-6 flex justify-start shrink-0"><IconCheck size={14} className="text-[#737373]" /></span>
                  <span className="flex-1">{t('chat.session.rename_save') || 'Save'}</span>
                </button>
                <button onClick={closeSessionAction} className="w-full flex items-center px-3 py-2.5 text-[13px] text-[#737373] hover:text-white hover:bg-[#1a1a1a] transition-colors text-left">
                  <span className="w-6 flex justify-start shrink-0"><IconClose size={14} className="text-[#737373]" /></span>
                  <span className="flex-1">{t('common.cancel') || 'Cancel'}</span>
                </button>
              </>
            ) : (''',
     '''            {sessionRenameMode ? (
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
            ) : (''', 1),
])

# ── Navbar: both drawer-opener hamburgers + Chat nav icon ──
edit('components/Navbar.jsx', [
    ("import { IconMenu, IconDashboard, IconUser, IconChevronDown, IconCheck, IconCompass, IconChat, IconBook,",
     "import { IconPanelsTopLeft, IconWorkflow, IconDashboard, IconUser, IconChevronDown, IconCheck, IconCompass, IconBook,", 1),
    ('<IconMenu size={20} />', '<IconPanelsTopLeft size={20} />', 2),
    ("{ labelKey: 'nav.chat',           href: '/chat',           Icon: IconChat,        tour: 'chat' },",
     "{ labelKey: 'nav.chat',           href: '/chat',           Icon: IconWorkflow,    tour: 'chat' },", 1),
])

# ── ConfirmDialog: compact seamless delete card (shared) ──
edit('components/ConfirmDialog.jsx', [
    ("import { useEffect, useRef } from 'react'\nimport { IconClose } from '@/components/Icons'",
     "import { useEffect, useRef } from 'react'", 1),
    ('''        className="w-full max-w-[360px] bg-[#141414] border border-[#2a2a2a] rounded-2xl p-5 shadow-[0_24px_64px_rgba(0,0,0,0.6)] animate-scale-in"
      >
        <div className="flex items-start justify-between gap-3 mb-2">
          <div className="w-9 h-9 rounded-full bg-red-500/10 border border-red-500/25 flex items-center justify-center shrink-0" aria-hidden="true">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#ef4444" strokeWidth="2" strokeLinecap="round">
              <path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
              <path d="M10 11v6M14 11v6" />
            </svg>
          </div>
          <button
            onClick={onCancel}
            className="text-[#525252] hover:text-white transition-colors p-1 -m-1"
            aria-label="Close"
            tabIndex={-1}
          >
            <IconClose size={16} />
          </button>
        </div>
        <h3 className="text-body text-white font-semibold leading-snug mb-1.5">{title}</h3>
        {message && <p className="text-caption text-muted leading-relaxed mb-4">{message}</p>}
        <div className={!message ? 'mt-4' : ''}>
          <div className="flex gap-2.5">
            <button
              ref={cancelRef}
              onClick={onCancel}
              disabled={busy}
              className="flex-1 h-10 rounded-xl border border-[#2a2a2a] bg-[#1a1a1a] text-caption text-white font-medium hover:border-[#404040] transition-colors disabled:opacity-50"
            >
              {cancelLabel || 'Cancel'}
            </button>
            <button
              ref={confirmRef}
              onClick={onConfirm}
              disabled={busy}
              className="flex-1 h-10 rounded-xl bg-red-500 text-caption text-white font-semibold hover:bg-red-600 transition-colors disabled:opacity-60 flex items-center justify-center gap-2"
            >''',
     '''        className="w-full max-w-[320px] bg-[#141414] rounded-2xl p-4 shadow-[0_24px_64px_rgba(0,0,0,0.6)] animate-scale-in"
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
            >''', 1),
])

# ── en.json: spec strings ──
edit('lib/i18n/en.json', [
    ('"chat.session.rename_title": "Rename conversation"', '"chat.session.rename_title": "Edit name"', 1),
    ('"chat.history.delete_confirm": "Delete this conversation permanently?"', '"chat.history.delete_confirm": "Delete chat?"', 1),
])

print('v5.50.0 transform complete')
