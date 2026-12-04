#!/usr/bin/env python3
# ════════════════════════════════════════════════════════════════════
# edit_v5440_conversation_menus.py — v5.44.0
#   • Hold-menu open paths hardened (try/catch — a data/geometry hiccup
#     can never again swallow the menu) + chat popover anchored at the
#     hold point.
#   • Task 1: Chat Conversation Menu — giant modal → compact w-48 DNA
#     popover (no title/subtitle/icon/X, seamless rows, red-500 Delete).
#   • Task 2: Delete Confirmation — ConfirmDialog modal → compact
#     w-[180px] DNA card (Cancel X + Delete trash only), chat + research.
# ════════════════════════════════════════════════════════════════════
import re

def edit(path, pairs):
    s = open(path).read()
    for old, new, cnt in pairs:
        c = s.count(old)
        assert c == cnt, f'{path}: match {c} != {cnt} for {old[:70]!r}'
        s = s.replace(old, new)
    open(path, 'w').write(s)
    print(f'{path}: {len(pairs)} edits OK')

ROW  = 'w-full flex items-center px-3 py-2.5 text-[13px] text-[#737373] hover:text-white hover:bg-[#1a1a1a] transition-colors text-left'
DROW = 'w-full flex items-center px-3 py-2.5 text-[13px] text-red-500 hover:bg-red-500/10 transition-colors text-left'

# ── 1. ChatClient: harden + anchor the hold timer ──
edit('app/chat/ChatClient.jsx', [
    ("""    sessionPressRef.current.timer = setTimeout(() => {
      sessionPressRef.current.longFired = true
      const meta = sessionMeta[session.id] || {}
      setSessionAction({
        sid: session.id,
        title: meta.title || session.title || chatTitle(session),
        pinned: !!(meta.pinned ?? session.pinned),
        starred: !!(meta.starred ?? session.starred),
      })
      setSessionRenameMode(false)
      setSessionRenameValue(meta.title || '')
      try { navigator.vibrate?.(15) } catch {}
    }, 450)""",
     """    sessionPressRef.current.timer = setTimeout(() => {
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
    }, 450)""", 1),
    # ConfirmDialog import → DeleteConfirmCard
    ("import ConfirmDialog from '@/components/ConfirmDialog'",
     "import DeleteConfirmCard from '@/components/DeleteConfirmCard'", 1),
    # ConfirmDialog instance → compact DNA card
    ("""      {/* v5.17 — delete confirmation card */}
      <ConfirmDialog
        open={!!pendingDelete}
        title={t('chat.history.delete_confirm') || t('common.delete_confirm_title')}
        message={t('common.delete_confirm_body')}
        confirmLabel={t('common.delete_confirm_action')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => { const p = pendingDelete; setPendingDelete(null); if (p?.sid) performDeleteSession(p.sid) }}
        onCancel={() => setPendingDelete(null)}
      />""",
     """      {/* v5.17 — delete confirmation card (v5.44: compact DNA card) */}
      <DeleteConfirmCard
        open={!!pendingDelete}
        onConfirm={() => { const p = pendingDelete; setPendingDelete(null); if (p?.sid) performDeleteSession(p.sid) }}
        onCancel={() => setPendingDelete(null)}
        cancelLabel={t('common.cancel')}
        confirmLabel={t('common.delete_confirm_action')}
      />""", 1),
])

# ── 2. ChatClient: session modal → compact anchored DNA popover ──
s = open('app/chat/ChatClient.jsx').read()
start = '      {sessionAction && createPortal('
i = s.index(start)
tail = '        document.body\n      )}\n'
j = s.index(tail, i) + len(tail)
old_block = s[i:j]
assert 'What would you like to do' in old_block and old_block.count('document.body') == 1

new_block = """      {sessionAction && createPortal(
        <>
          {/* invisible outside-tap catcher — no dimming, this is a popover */}
          <div className="fixed inset-0 z-[998]" onPointerDown={closeSessionAction} role="presentation" />
          <div
            id="session-action-card"
            role="menu"
            aria-label={sessionAction.title}
            className="hush-pop fixed z-[999] w-48 bg-[#141414] border border-[#262626] rounded-xl shadow-2xl py-1 overflow-hidden"
            style={{ top: sessionAction.top, left: sessionAction.left }}
          >
            {sessionRenameMode ? (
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
                  className="{ROW} disabled:opacity-50"
                >
                  <span className="w-6 flex justify-start shrink-0"><IconCheck size={14} className="text-[#737373]" /></span>
                  <span className="flex-1">{t('chat.session.rename_save') || 'Save'}</span>
                </button>
                <button onClick={closeSessionAction} className="{ROW}">
                  <span className="w-6 flex justify-start shrink-0"><IconClose size={14} className="text-[#737373]" /></span>
                  <span className="flex-1">{t('common.cancel') || 'Cancel'}</span>
                </button>
              </>
            ) : (
              <>
                <button onClick={toggleSessionPin} className="{ROW}">
                  <span className="w-6 flex justify-start shrink-0">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-[#737373]" aria-hidden="true">
                      <path d="M12 17v5" />
                      <path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1Z" />
                    </svg>
                  </span>
                  <span className="flex-1">{sessionAction.pinned ? (t('chat.session.unpin') || 'Unpin') : (t('chat.session.pin') || 'Pin')}</span>
                </button>
                <button onClick={toggleSessionStar} className="{ROW}">
                  <span className="w-6 flex justify-start shrink-0">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-[#737373]" aria-hidden="true">
                      <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
                    </svg>
                  </span>
                  <span className="flex-1">{sessionAction.starred ? (t('chat.session.unstar') || 'Unstar') : (t('chat.session.star') || 'Star')}</span>
                </button>
                <button onClick={() => setSessionRenameMode(true)} className="{ROW}">
                  <span className="w-6 flex justify-start shrink-0">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-[#737373]" aria-hidden="true">
                      <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
                    </svg>
                  </span>
                  <span className="flex-1">{t('chat.session.rename') || 'Rename'}</span>
                </button>
                <button onClick={shareSession} className="{ROW}">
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
                  className="{DROW}"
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
"""
new_block = new_block.replace('className="{ROW}"', f'className="{ROW}"').replace('className="{ROW} disabled:opacity-50"', f'className="{ROW} disabled:opacity-50"').replace('className="{DROW}"', f'className="{DROW}"')
s = s[:i] + new_block + s[j:]
open('app/chat/ChatClient.jsx', 'w').write(s)
print('app/chat/ChatClient.jsx: session modal → compact DNA popover')

# ── 3. Research page: harden the pill hold timer + swap the confirm ──
edit('app/research/page.jsx', [
    ("""    pressTimer.current = setTimeout(() => {
      longPressed.current = true
      const rect = btnRef.current?.getBoundingClientRect()
      if (rect) {
        const CARD_W = 148
        const left = Math.max(8, Math.min(rect.right - CARD_W, window.innerWidth - CARD_W - 8))
        // Prefer opening below the pill; flip above when clipped at the bottom
        const below = rect.bottom + 6
        const top = below + 96 > window.innerHeight ? Math.max(8, rect.top - 96) : below
        setMenuPos({ top, left })
      }
      setMenuOpen(true)
      try { navigator.vibrate?.(15) } catch {}
    }, LONG_PRESS_MS)""",
     """    pressTimer.current = setTimeout(() => {
      longPressed.current = true
      // v5.44 — never let a geometry hiccup swallow the menu
      try {
        const rect = btnRef.current?.getBoundingClientRect()
        if (rect) {
          const CARD_W = 148
          const left = Math.max(8, Math.min(rect.right - CARD_W, window.innerWidth - CARD_W - 8))
          // Prefer opening below the pill; flip above when clipped at the bottom
          const below = rect.bottom + 6
          const top = below + 96 > window.innerHeight ? Math.max(8, rect.top - 96) : below
          setMenuPos({ top, left })
        }
        setMenuOpen(true)
        try { navigator.vibrate?.(15) } catch {}
      } catch (err) {
        setMenuOpen(true)
        console.error('[research] hold menu failed to position:', err)
      }
    }, LONG_PRESS_MS)""", 1),
    ("import ConfirmDialog from '@/components/ConfirmDialog'",
     "import DeleteConfirmCard from '@/components/DeleteConfirmCard'", 1),
    ("""      {/* v5.17 — delete confirmation card */}
      <ConfirmDialog
        open={!!pendingDelete}
        title={t('common.delete_confirm_title')}
        message={t('common.delete_confirm_body')}
        confirmLabel={t('common.delete_confirm_action')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => { const it = pendingDelete; setPendingDelete(null); if (it) performDeleteResearchItem(it) }}
        onCancel={() => setPendingDelete(null)}
      />""",
     """      {/* v5.17 — delete confirmation card (v5.44: compact DNA card) */}
      <DeleteConfirmCard
        open={!!pendingDelete}
        onConfirm={() => { const it = pendingDelete; setPendingDelete(null); if (it) performDeleteResearchItem(it) }}
        onCancel={() => setPendingDelete(null)}
        cancelLabel={t('common.cancel')}
        confirmLabel={t('common.delete_confirm_action')}
      />""", 1),
])
print('v5.44.0 transform complete')
