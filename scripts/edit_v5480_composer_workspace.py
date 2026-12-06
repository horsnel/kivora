#!/usr/bin/env python3
# ════════════════════════════════════════════════════════════════════
# edit_v5480_composer_workspace.py — v5.48.0
#   Task 1: swap composer controls — folder pill moves to the context
#           bar (where Add Context was); @ Add Context moves to the
#           toolbar (where the folder was).
#   Task 2: folder pill → Workspace FULL-SCREEN overlay (back arrow);
#           @ Add Context → Ghost Bottom Sheet (Model-Selector pattern).
#   Task 3: Workspace colors — every #FF3366 out; primary buttons
#           bg-red-600 hover:bg-red-500; active states Research Red
#           bg-red-400/10 text-red-400; folder icon text-red-600 chip;
#           shell card bg-[#0c0c0c] rounded-3xl border-white/5;
#           desktop rail → horizontal tab bar (all viewports).
# ════════════════════════════════════════════════════════════════════

import glob

def edit(path, pairs):
    s = open(path).read()
    for old, new, cnt in pairs:
        c = s.count(old)
        assert c == cnt, f'{path}: match {c} != {cnt} for {old[:70]!r}'
        s = s.replace(old, new)
    open(path, 'w').write(s)
    print(f'{path}: {len(pairs)} edits OK')

# ── 1. ChatClient: swap + sheet ──
edit('app/chat/ChatClient.jsx', [
    # latch state (next to the workspace state)
    ('const [wsOpen, setWsOpen] = useState(false)',
     '''const [wsOpen, setWsOpen] = useState(false)
  const [ctxSheetMounted, setCtxSheetMounted] = useState(false) // v5.48 — Add Context ghost sheet latch''', 1),
    # latch effect (mirrors the model sheet)
    ('  useEffect(() => { if (modelChipDropdownOpen) setModelSheetMounted(true) }, [modelChipDropdownOpen])',
     '''  useEffect(() => { if (modelChipDropdownOpen) setModelSheetMounted(true) }, [modelChipDropdownOpen])
  useEffect(() => { if (ctxMenuOpen) setCtxSheetMounted(true) }, [ctxMenuOpen]) // v5.48''', 1),
    # ── Task 1a: the context bar's @ pill becomes the Workspace pill ──
    ("""              <button
                onClick={toggleCtxMenu}
                aria-expanded={ctxMenuOpen}
                data-context-add="true"
                className="px-2.5 py-1 bg-[#1a1a1a] border border-white/5 rounded-md text-[11px] font-medium text-gray-400 flex items-center gap-1.5 hover:bg-[#222] transition-colors shrink-0 cursor-pointer"
                title={t('chat.context.add')}
              >
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0"><circle cx="12" cy="12" r="4" /><path d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-3.92 7.94" /></svg>
                <span>{t('chat.context.add')}</span>
              </button>""",
     """              {/* v5.48 — the folder (Workspace) pill now lives where the
                  @ Add-context pill was: opens the full-screen overlay */}
              <button
                onClick={() => setWsOpen(true)}
                data-workspace-pill="true"
                className="px-2.5 py-1 bg-[#1a1a1a] border border-white/5 rounded-md text-[11px] font-medium text-gray-400 flex items-center gap-1.5 hover:bg-[#222] transition-colors shrink-0 cursor-pointer"
                title={t('vfs.title')}
              >
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" /></svg>
                <span>{t('ws.title')}</span>
              </button>""", 1),
])

# The inline dropdown block (ctxMenuOpen && …) is excised by exact
# span match — read the current file span and cut it.
s = open('app/chat/ChatClient.jsx').read()
start = s.index('              {/* ── Context Tagger dropdown: the user\'s real workspace files ── */}')
end_marker = '                </>\n              )}\n'
end = s.index(end_marker, start) + len(end_marker)
block = s[start:end]
assert 'data-context-menu="true"' in block and 'data-context-upload="true"' in block and 'wsState' in block
open('app/chat/ChatClient.jsx', 'w').write(s[:start] + s[end:])
print(f'app/chat/ChatClient.jsx: inline ctx dropdown excised ({len(block)} chars)')

# ── 1b/2b: toolbar folder → @ Add Context toolbar button ──
edit('app/chat/ChatClient.jsx', [
    ("""                    {/* v5.27 — Workspace: files the AI creates persist here */}
                    <button
                      className="chat-toolbar-btn"
                      onClick={() => setWsOpen(true)}
                      title={t('vfs.title')}
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>
                      </svg>
                    </button>""",
     """                    {/* v5.48 — Add Context (@ Context Tagger) now lives in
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
                    </button>""", 1),
    # ── 2b: the Ghost Bottom Sheet (Model-Selector pattern) with the tagger content ──
    ("""{user && modelSheetMounted && (
        <div
          className="chat-sheet-backdrop\"""",
     """{/* ═══ v5.48 — Add Context Ghost Bottom Sheet: the exact slide-up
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
          className="chat-sheet-backdrop\"""", 1),
])

# ── 2. WorkspaceShell: full-screen overlay + back arrow + tab bar ──
edit('components/workspace/WorkspaceShell.jsx', [
    # card → full-screen on mobile, near-full rounded-3xl card on desktop
    ('<div className="relative w-full sm:max-w-3xl mx-0 sm:mx-4 mb-0 sm:mb-8 h-[92dvh] sm:h-[80dvh] flex flex-col rounded-none sm:rounded-2xl bg-transparent sm:bg-[#0d0d0d] border-0 sm:border sm:border-[#262626] shadow-none sm:shadow-2xl overflow-hidden">',
     '<div className="relative w-full sm:max-w-3xl mx-0 sm:mx-4 h-full sm:h-[96dvh] sm:mb-[2dvh] flex flex-col rounded-none sm:rounded-3xl bg-[#0c0c0c] border-0 sm:border sm:border-white/5 shadow-none sm:shadow-2xl overflow-hidden">', 1),
    # header: back arrow + folder chip (Platform Red), X removed
    ("""        {/* header */}
        <div className="shrink-0 flex items-center gap-2.5 px-4 py-3 border-b border-[#262626] bg-[#111111]">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#FF3366" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
            <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
          </svg>
          <div className="min-w-0">""",
     """        {/* header — v5.48: back arrow returns to the chat (full-screen
            overlay); folder icon in the Platform Red chip */}
        <div className="shrink-0 flex items-center gap-2.5 px-4 py-3 border-b border-[#262626] bg-[#111111]">
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.back')}
            title={t('common.back')}
            className="w-8 h-8 rounded-full bg-[#1c1c1c] text-[#a3a3a3] hover:bg-[#262626] hover:text-white flex items-center justify-center transition-colors shrink-0"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M19 12H5" /><path d="m12 19-7-7 7-7" /></svg>
          </button>
          <span className="w-8 h-8 rounded-xl bg-red-600/10 border border-red-600/20 flex items-center justify-center shrink-0">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="text-red-600">
              <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
            </svg>
          </span>
          <div className="min-w-0">""", 1),
    # remove the old X close (back arrow + backdrop + Escape now close)
    ("""          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.close')}
            className="w-8 h-8 rounded-full bg-[#1c1c1c] text-[#a3a3a3] hover:bg-[#262626] hover:text-white flex items-center justify-center transition-colors shrink-0"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M6 18L18 6M6 6l12 12" /></svg>
          </button>
        </div>""",
     '        </div>', 1),
    # Workspace navigation: desktop rail removed — one horizontal tab bar for all viewports
    ("""        <div className="flex-1 min-h-0 flex">
          {/* desktop rail */}
          <nav className="hidden sm:flex sm:flex-col w-[148px] shrink-0 border-r border-[#262626] bg-[#111111] px-2 py-3 gap-1" aria-label={t('ws.title')}>
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`flex items-center gap-2.5 px-3 h-9 rounded-xl text-[12.5px] font-medium transition-colors ${section === item.id ? 'bg-[#FF3366]/12 text-[#FF3366]' : 'text-[#a3a3a3] hover:text-white hover:bg-white/[0.04]'}`}
              >
                {item.icon}
                {item.label}
              </button>
            ))}
          </nav>

          {/* body */}
          <div className="flex-1 min-w-0 flex flex-col">
            {/* mobile tab bar */}
            <div className="sm:hidden shrink-0 flex gap-1 px-2 pt-2 overflow-x-auto">
              {navItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSection(item.id)}
                  className={`flex items-center gap-1.5 px-3 h-8 rounded-lg text-[11.5px] font-medium transition-colors whitespace-nowrap ${section === item.id ? 'bg-[#FF3366]/12 text-[#FF3366]' : 'bg-[#141414] text-[#a3a3a3]'}`}
                >
                  {item.icon}
                  {item.label}
                </button>
              ))}
            </div>
            <div className="flex-1 min-h-0 relative">
              <Section />
            </div>
          </div>
        </div>""",
     """        {/* v5.48 — Workspace navigation: one horizontal scrolling tab bar
            for all viewports (the desktop-style rail is gone) */}
        <div className="flex-1 min-h-0 flex flex-col">
          <div className="shrink-0 flex gap-1 px-2 py-2 overflow-x-auto" aria-label={t('ws.title')}>
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`flex items-center gap-1.5 px-3 h-8 rounded-lg text-[11.5px] font-medium transition-colors whitespace-nowrap ${section === item.id ? 'bg-red-400/10 text-red-400' : 'bg-[#141414] text-[#a3a3a3] hover:text-white'}`}
              >
                {item.icon}
                {item.label}
              </button>
            ))}
          </div>
          <div className="flex-1 min-h-0 relative">
            <Section />
          </div>
        </div>""", 1),
])

# ── 3. The pink-red sweep across every workspace file ──
RULES = [
    ('bg-[#FF3366]/15 border-[#FF3366]/40 text-[#FF3366]', 'bg-red-400/10 border-red-400/40 text-red-400'),
    ('bg-[#FF3366]/15 border-[#FF3366]/50', 'bg-red-400/10 border-red-400/50'),
    ('bg-[#FF3366]/15 text-[#FF3366] border border-[#FF3366]/40', 'bg-red-400/10 text-red-400 border border-red-400/40'),
    ('bg-[#FF3366]/12 text-[#FF3366]', 'bg-red-400/10 text-red-400'),
    ('bg-[#FF3366]/15 text-[#FF3366]', 'bg-red-400/10 text-red-400'),
    ('focus:border-[#FF3366]/60', 'focus:border-red-400/60'),
    ('hover:bg-[#ff4d78]', 'hover:bg-red-500'),
    ('bg-[#FF3366]', 'bg-red-600'),
    ('text-[#FF3366]', 'text-red-400'),
    ('border-[#FF3366]', 'border-red-400'),
    ('stroke="#FF3366"', 'stroke="currentColor"'),
    ("style={{ background: kind === 'task' ? '#FF3366'", "style={{ background: kind === 'task' ? '#ef4444'"),
]
total = 0
for f in sorted(glob.glob('components/workspace/*.jsx')):
    s = open(f).read()
    n = s.count('FF3366')
    if not n:
        continue
    for old, new in RULES:
        s = s.replace(old, new)
    assert 'FF3366' not in s, f'{f}: {s.count("FF3366")} #FF3366 left'
    open(f, 'w').write(s)
    total += n
    print(f'{f}: {n} pink-red tokens swept')
print(f'pink-red sweep complete: {total} tokens eliminated')
