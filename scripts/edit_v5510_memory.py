#!/usr/bin/env python3
# ════════════════════════════════════════════════════════════════════
# edit_v5510_memory.py — v5.51.0
#   1. Icons.jsx: +IconRefreshCw, +IconInfo (lucide geometry).
#   2. ChatClient: Memory Summary full-screen overlay (WorkspaceShell
#      idiom) + the 3-dot Ghost Bottom Sheet (v5.48 chat-sheet classes,
#      latched mount) + sidebar trigger row + conditional input bar.
#   Modes: view (default, NO bar) / edit (per-section pencil) / add
#   ("+ Add to memory") — the bar with the white send button renders
#   only in edit/add. No info callout anywhere (spec).
# ════════════════════════════════════════════════════════════════════

def edit(path, pairs):
    s = open(path).read()
    n = 0
    for old, new, cnt in pairs:
        if old not in s:
            assert new in s, f'{path}: neither old nor new for {old[:70]!r}'
            continue
        c = s.count(old)
        assert c == cnt, f'{path}: match {c} != {cnt} for {old[:70]!r}'
        s = s.replace(old, new)
        n += 1
    open(path, 'w').write(s)
    print(f'{path}: {n}/{len(pairs)} edits applied')

# ── 1. new icon components (lucide geometry) ──
ICONS = '''

export function IconRefreshCw({ size = 16, className = '' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" />
      <path d="M21 3v5h-5" />
      <path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" />
      <path d="M8 16H3v5" />
    </svg>
  )
}

export function IconInfo({ size = 16, className = '' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <circle cx="12" cy="12" r="10" />
      <path d="M12 16v-4" />
      <path d="M12 8h.01" />
    </svg>
  )
}
'''
s = open('components/Icons.jsx').read()
if 'IconRefreshCw' not in s:
    open('components/Icons.jsx', 'a').write(ICONS)
    print('components/Icons.jsx: +2 icons (refresh-cw, info)')
else:
    print('components/Icons.jsx: icons already present')

# ── 2. ChatClient: import + states + effect + trigger + overlay ──
OVERLAY_JSX = '''
      {/* ═══ v5.51.0 — Memory Summary full-screen overlay: WorkspaceShell
          shell idiom (backdrop + full-height card + header row). Header:
          back arrow / 'Memory summary' / more-horizontal (ghost sheet
          trigger). Content: large 'What Kivora remembers' + 'Updated just
          now' + three bold sections with soft grey body text. No info
          callout. The input bar (white send) renders ONLY in edit/add
          mode. ═══ */}
      {memOpen && (
        <div
          className="fixed inset-0 z-[9996] flex items-end sm:items-center justify-center"
          role="dialog"
          aria-modal="true"
          aria-label="Memory summary"
        >
          <div className="absolute inset-0 bg-black/65 backdrop-blur-[2px]" onClick={() => { setMemMode(null); setMemOpen(false) }} />

          <div className="relative w-full sm:max-w-2xl mx-0 sm:mx-4 h-full sm:h-[92dvh] sm:mb-[4dvh] flex flex-col rounded-none sm:rounded-2xl overflow-hidden bg-[#0e0e0e] border border-[#1f1f1f]">
            {/* header — back arrow / title / 3-dot sheet trigger */}
            <div className="shrink-0 flex items-center gap-2.5 px-4 py-3 border-b border-[#262626] bg-[#111111]">
              <button
                type="button"
                onClick={() => { setMemMode(null); setMemOpen(false) }}
                aria-label="Back"
                title="Back"
                className="w-8 h-8 rounded-full bg-[#1c1c1c] text-[#a3a3a3] hover:bg-[#262626] hover:text-white flex items-center justify-center transition-colors shrink-0"
              >
                <IconArrowLeft size={14} strokeWidth={2.2} />
              </button>
              <div className="min-w-0 flex-1">
                <h2 className="text-[14px] font-semibold text-white leading-tight">Memory summary</h2>
              </div>
              <button
                type="button"
                onClick={() => setMemSheetOpen(true)}
                aria-label="More options"
                title="More options"
                className="w-8 h-8 rounded-full bg-[#1c1c1c] text-[#a3a3a3] hover:bg-[#262626] hover:text-white flex items-center justify-center transition-colors shrink-0"
              >
                <IconDotsHorizontal size={14} strokeWidth={2.2} />
              </button>
            </div>

            {/* content — no info callout (v5.51 spec) */}
            <div className="flex-1 min-h-0 overflow-y-auto px-5 sm:px-8 py-6">
              <h1 className="text-[26px] sm:text-[30px] font-semibold text-white tracking-tight leading-tight">What Kivora remembers</h1>
              <p className="text-[12px] text-[#525252] mt-1 mb-7">Updated just now</p>

              {MEM_SECTIONS.map((sec) => (
                <div key={sec.id} className="mb-7 group">
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="text-[14px] font-semibold text-white leading-snug">{sec.label}</h3>
                    <button
                      type="button"
                      onClick={() => { setMemTarget(sec.id); setMemDraft(memSections[sec.id]); setMemMode('edit') }}
                      aria-label={`Edit ${sec.label}`}
                      title={`Edit ${sec.label}`}
                      className="opacity-0 group-hover:opacity-100 focus:opacity-100 w-6 h-6 rounded-md text-[#525252] hover:text-white hover:bg-[#1c1c1c] flex items-center justify-center transition-all shrink-0"
                    >
                      <IconEdit size={12} />
                    </button>
                  </div>
                  <p className="text-[14px] text-gray-400 leading-relaxed">{memSections[sec.id]}</p>
                </div>
              ))}

              <button
                type="button"
                onClick={() => { setMemTarget('about'); setMemDraft(''); setMemMode('add') }}
                className="text-[13px] text-[#737373] hover:text-white transition-colors font-medium"
              >
                + Add to memory
              </button>
            </div>

            {/* input bar — edit/add mode only (v5.51 spec) */}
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
                    onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); commitMemBar() } if (e.key === 'Escape') { setMemMode(null); setMemDraft('') } }}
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
          </div>

          {/* 3-dot Ghost Bottom Sheet (v5.48 chat-sheet classes, latched) */}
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
                <button
                  type="button"
                  onClick={() => setMemSheetOpen(false)}
                  className="w-full flex items-center px-4 py-3 text-[13px] text-[#737373] hover:text-white hover:bg-[#1a1a1a] transition-colors text-left"
                >
                  <span className="w-6 flex justify-start shrink-0"><IconInfo size={14} className="text-[#737373]" /></span>
                  <span className="flex-1">How memory works</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMemSheetOpen(false)}
                  className="w-full flex items-center px-4 py-3 text-[13px] text-[#737373] hover:text-white hover:bg-[#1a1a1a] transition-colors text-left"
                >
                  <span className="w-6 flex justify-start shrink-0"><IconRefreshCw size={14} className="text-[#737373]" /></span>
                  <span className="flex-1">Regenerate summary</span>
                </button>
                <button
                  type="button"
                  onClick={() => { setMemSheetOpen(false); setMemMode(null); setMemOpen(false) }}
                  className="w-full flex items-center px-4 py-3 text-[13px] text-red-500 hover:bg-red-500/10 transition-colors text-left"
                >
                  <span className="w-6 flex justify-start shrink-0"><IconTrash size={14} className="text-red-500" /></span>
                  <span className="flex-1">Disable memory</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}'''

edit('app/chat/ChatClient.jsx', [
    # import line — add the three icons the overlay needs
    ("IconPanelsTopLeft, IconBlocks } from '@/components/Icons'",
     "IconPanelsTopLeft, IconBlocks, IconDotsHorizontal, IconRefreshCw, IconInfo } from '@/components/Icons'", 1),
    # states — right after the workspace overlay state
    ("const [wsOpen, setWsOpen] = useState(false)",
     """const [wsOpen, setWsOpen] = useState(false)
  // v5.51 — Memory Summary overlay + 3-dot ghost sheet + edit/add modes
  const [memOpen, setMemOpen] = useState(false)
  const [memSheetOpen, setMemSheetOpen] = useState(false)
  const [memSheetMounted, setMemSheetMounted] = useState(false)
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
  function commitMemBar() {
    const v = memDraft.trim()
    if (!v) return
    setMemSections(s => ({ ...s, [memTarget]: memMode === 'edit' ? v : `${s[memTarget]} ${v}` }))
    setMemMode(null)
    setMemDraft('')
  }""", 1),
    # sheet latch effect — same pattern as the Add Context sheet
    ("useEffect(() => { if (ctxMenuOpen) setCtxSheetMounted(true) }, [ctxMenuOpen]) // v5.48",
     """useEffect(() => { if (ctxMenuOpen) setCtxSheetMounted(true) }, [ctxMenuOpen]) // v5.48
  useEffect(() => { if (memSheetOpen) setMemSheetMounted(true) }, [memSheetOpen]) // v5.51""",
    1),
    # trigger row — sidebar bottom cluster, above Settings
    ("""          <button
            onClick={() => { setSettingsOpen(!settingsOpen); if (!settingsOpen) settingsReset() }}""",
     """          <button
            onClick={() => setMemOpen(true)}
            className="w-full flex items-center gap-2.5 px-4 py-2 rounded-none text-sm transition-colors text-muted hover:text-white hover:bg-[#161616]"
          >
            <IconDatabase size={20} className="shrink-0" />
            Memory summary
          </button>

          <button
            onClick={() => { setSettingsOpen(!settingsOpen); if (!settingsOpen) settingsReset() }}""", 1),
    # overlay + sheet mount, right after the WorkspacePanel
    ("""      />
    </main>
  )""",
     """      />
""" + OVERLAY_JSX + """
    </main>
  )""", 1),
])

print('v5.51.0 transform complete')
