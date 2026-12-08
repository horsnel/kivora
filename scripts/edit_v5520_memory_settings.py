#!/usr/bin/env python3
# ════════════════════════════════════════════════════════════════════
# edit_v5520_memory_settings.py — v5.52.0
#   Memory Summary moves INSIDE the Settings page as a 'memory' stack
#   sub-page (settingsPush/pop, back arrow, title bar) — the v5.51
#   full-screen overlay + sidebar row are removed.
#   3-dot menu → floating popover card (bg-[#141414] border-[#262626]
#   rounded-xl shadow-2xl w-56, anchored top-right, NO blur); rows keep
#   the rigid w-6 icon grid; Disable row text-red-500 hover:bg-red-500/10.
#   Each menu click opens the existing Ghost Bottom Sheet with that
#   action's content (mounted OUTSIDE the settings drawer so its fixed
#   positioning isn't trapped by the drawer's drag transform).
#   The bottom input bar is gone — the page is read-only (no edit/add).
# ════════════════════════════════════════════════════════════════════
import re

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

SHEET_BLOCK = '''      {/* ═══ v5.52.0 — Memory action Ghost Bottom Sheet: the existing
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
    </main>'''

MEMORY_PAGE = '''                {/* ══════ MEMORY SUMMARY — v5.52.0: the memory page now
                        lives INSIDE Settings (stack sub-page, back arrow
                        returns to Settings root). Read-only content, no
                        input bar. The 3-dot trigger opens a floating
                        popover card (no blur); its rows open the Ghost
                        Bottom Sheet for that action. ══════ */}
                {settingsCurrentPage === 'memory' && (
                  <div className="relative">
                    <div className="flex items-start justify-between gap-2 pt-2 pb-5">
                      <div className="min-w-0">
                        <h1 className="text-[26px] font-semibold text-white tracking-tight leading-tight">What Kivora remembers</h1>
                        <p className="text-[12px] text-[#525252] mt-1">Updated just now</p>
                      </div>
                      <div className="relative shrink-0">
                        <button
                          type="button"
                          onClick={() => setMemPopOpen(o => !o)}
                          aria-label="More options"
                          title="More options"
                          className="w-8 h-8 rounded-full bg-[#1c1c1c] text-[#a3a3a3] hover:bg-[#262626] hover:text-white flex items-center justify-center transition-colors"
                        >
                          <IconDotsHorizontal size={14} strokeWidth={2.2} />
                        </button>
                        {memPopOpen && (
                          <>
                            {/* transparent click-catcher — no blur, no dim */}
                            <div className="fixed inset-0 z-10" onClick={() => setMemPopOpen(false)} />
                            <div className="absolute right-0 top-9 z-20 w-56 bg-[#141414] border border-[#262626] rounded-xl shadow-2xl overflow-hidden py-1">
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

                    {MEM_SECTIONS.map((sec) => (
                      <div key={sec.id} className="mb-6">
                        <h3 className="text-[14px] font-semibold text-white leading-snug mb-2">{sec.label}</h3>
                        <p className="text-[14px] text-gray-400 leading-relaxed">{memSections[sec.id]}</p>
                      </div>
                    ))}
                  </div>
                )}

                {/* ══════ CHAT HISTORY — v5.33.0, the mockup's deferred row,'''

edit('app/chat/ChatClient.jsx', [
    # 1. states — v5.51 overlay states → v5.52 settings-page states
    ("""  // v5.51 — Memory Summary overlay + 3-dot ghost sheet + edit/add modes
  const [memOpen, setMemOpen] = useState(false)
  const [memSheetOpen, setMemSheetOpen] = useState(false)
  const [memSheetMounted, setMemSheetMounted] = useState(false)
  const [memMode, setMemMode] = useState(null) // null (view) | 'edit' | 'add'
  const [memTarget, setMemTarget] = useState('about')
  const [memDraft, setMemDraft] = useState('')""",
     """  // v5.52 — Memory Summary lives INSIDE Settings (stack sub-page):
  // floating 3-dot popover + per-action ghost bottom sheet. Read-only.
  const [memPopOpen, setMemPopOpen] = useState(false)
  const [memSheetOpen, setMemSheetOpen] = useState(false)
  const [memSheetMounted, setMemSheetMounted] = useState(false)
  const [memSheetAction, setMemSheetAction] = useState(null) // 'how' | 'regen' | 'disable'""", 1),
    # 2. drop commitMemBar (no input bar in v5.52)
    ("""  function commitMemBar() {
    const v = memDraft.trim()
    if (!v) return
    setMemSections(s => ({ ...s, [memTarget]: memMode === 'edit' ? v : `${s[memTarget]} ${v}` }))
    setMemMode(null)
    setMemDraft('')
  }""",
     """  function openMemSheet(action) {
    setMemSheetAction(action)
    setMemSheetOpen(true)
  }""", 1),
    # 3. settings title switch — the memory sub-page title
    ("                  {settingsCurrentPage === 'history' && 'Chat History'}",
     """                  {settingsCurrentPage === 'history' && 'Chat History'}
                  {settingsCurrentPage === 'memory' && 'Memory summary'}""", 1),
    # 4. root page — Memory row after the Chat History row (list close +
    #    Danger Zone comment is the unique anchor)
    ("""                      </button>
                    </div>

                    {/* v5.33.0 — Danger Zone (mockup): real clear-all-data,""",
     """                      </button>
                      {/* v5.52.0 — Memory summary row: the memory page
                          lives inside Settings now (stack sub-page) */}
                      <button
                        onClick={() => settingsPush('memory')}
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

                    {/* v5.33.0 — Danger Zone (mockup): real clear-all-data,""", 1),
    # 5. memory sub-page body — before the CHAT HISTORY page block
    ("                {/* ══════ CHAT HISTORY — v5.33.0, the mockup's deferred row,",
     MEMORY_PAGE, 1),
    # 6. sidebar — remove the v5.51 trigger row
    ("""          <button
            onClick={() => setMemOpen(true)}
            className="w-full flex items-center gap-2.5 px-4 py-2 rounded-none text-sm transition-colors text-muted hover:text-white hover:bg-[#161616]"
          >
            <IconDatabase size={20} className="shrink-0" />
            Memory summary
          </button>

          <button""",
     """          <button""", 1),
])

# 7. replace the whole v5.51 overlay block with the standalone action sheet
s = open('app/chat/ChatClient.jsx').read()
m = re.search(r'      \{/\* ═══ v5\.51\.0 — Memory Summary full-screen overlay.*?\n      \)\}\n    </main>', s, re.DOTALL)
assert m, 'v5.51 overlay block not found'
s = s[:m.start()] + SHEET_BLOCK + s[m.end():]
open('app/chat/ChatClient.jsx', 'w').write(s)
print('v5.51 overlay block → v5.52 action sheet (replaced)')

print('v5.52.0 transform complete')
