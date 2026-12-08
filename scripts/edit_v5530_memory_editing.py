#!/usr/bin/env python3
# ════════════════════════════════════════════════════════════════════
# edit_v5530_memory_editing.py — v5.53.0
#   Restores the editing architecture on the memory settings sub-page:
#     1. per-section pencil (edit mode) next to each header
#     2. '+ Add to memory' at the bottom of the list (add mode)
#     3. the bottom text bar — pinned in the settings sheet — renders
#        ONLY when settingsCurrentPage === 'memory' && memMode; hidden
#        in view mode. White circular send, caption, Enter commits,
#        Escape cancels (stopPropagation so the sheet's Escape-pop
#        doesn't fire while typing).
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

BAR_JSX = '''
            {/* v5.53.0 — memory editing text bar: pinned to the bottom of
                the settings sheet; renders ONLY while the memory page is
                in edit (pencil) or add ('+ Add to memory') mode — hidden
                when just viewing the page */}
            {settingsCurrentPage === 'memory' && memMode && (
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
                    onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); commitMemBar() } if (e.key === 'Escape') { e.stopPropagation(); setMemMode(null); setMemDraft('') } }}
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
            )}'''

edit('app/chat/ChatClient.jsx', [
    # 1. states — editing mode returns (v5.53)
    ("  const [memSheetAction, setMemSheetAction] = useState(null) // 'how' | 'regen' | 'disable'",
     """  const [memSheetAction, setMemSheetAction] = useState(null) // 'how' | 'regen' | 'disable'
  // v5.53 — editing architecture: mode/target/draft drive the conditional
  // bottom text bar (hidden in view mode)
  const [memMode, setMemMode] = useState(null) // null (view) | 'edit' | 'add'
  const [memTarget, setMemTarget] = useState('about')
  const [memDraft, setMemDraft] = useState('')""", 1),
    # 2. commitMemBar returns (edit replaces, add appends)
    ("""  function openMemSheet(action) {
    setMemSheetAction(action)
    setMemSheetOpen(true)
  }""",
     """  function openMemSheet(action) {
    setMemSheetAction(action)
    setMemSheetOpen(true)
  }
  function commitMemBar() {
    const v = memDraft.trim()
    if (!v) return
    setMemSections(s => ({ ...s, [memTarget]: memMode === 'edit' ? v : `${s[memTarget]} ${v}` }))
    setMemMode(null)
    setMemDraft('')
  }""", 1),
    # 3. section header row + pencil
    ("""                      <div key={sec.id} className="mb-6">
                        <h3 className="text-[14px] font-semibold text-white leading-snug mb-2">{sec.label}</h3>""",
     """                      <div key={sec.id} className="mb-6 group">
                        <div className="flex items-center justify-between mb-2">
                          <h3 className="text-[14px] font-semibold text-white leading-snug">{sec.label}</h3>
                          {/* v5.53 — per-section edit: pencil opens edit mode */}
                          <button
                            type="button"
                            onClick={() => { setMemTarget(sec.id); setMemDraft(memSections[sec.id]); setMemMode('edit') }}
                            aria-label={`Edit ${sec.label}`}
                            title={`Edit ${sec.label}`}
                            className="opacity-0 group-hover:opacity-100 focus:opacity-100 w-6 h-6 rounded-md text-[#525252] hover:text-white hover:bg-[#1c1c1c] flex items-center justify-center transition-all shrink-0"
                          >
                            <IconEdit size={12} />
                          </button>
                        </div>""", 1),
    # 4. '+ Add to memory' at the bottom of the list
    ("""                    ))}
                  </div>
                )}

                {/* ══════ CHAT HISTORY — v5.33.0, the mockup's deferred row,""",
     """                    ))}

                    {/* v5.53 — '+ Add to memory': opens add mode (empty bar) */}
                    <button
                      type="button"
                      onClick={() => { setMemTarget('about'); setMemDraft(''); setMemMode('add') }}
                      className="text-[13px] text-[#737373] hover:text-white transition-colors font-medium"
                    >
                      + Add to memory
                    </button>
                  </div>
                )}

                {/* ══════ CHAT HISTORY — v5.33.0, the mockup's deferred row,""", 1),
    # 5. arriving on the page always lands in view mode
    ("                        onClick={() => settingsPush('memory')}",
     "                        onClick={() => { setMemMode(null); settingsPush('memory') }}", 1),
    # 6. the bar — pinned between the scroll region and the drag panel edge
    ("""              </AnimatePresence>
            </div>
          </motion.div>
        </motion.div>
      )}
      </AnimatePresence>""",
     """              </AnimatePresence>
            </div>
""" + BAR_JSX + """
          </motion.div>
        </motion.div>
      )}
      </AnimatePresence>""", 1),
])

# ── suite rebase: the v5.52 read-only inverse pins become v5.53 pins ──
p = 'scripts/test_v5520_memory_settings.mjs'
s = open(p).read()
s = s.replace("""ok(!CC.includes('commitMemBar') && !CC.includes('memDraft') && !CC.includes("memMode"), 'input bar + edit/add modes removed (read-only page)')
ok(!CC.includes('+ Add to memory'), 'no add affordance on the read-only page')""",
"""// v5.53 — editing architecture restored; the bar stays conditional
ok(CC.includes("settingsCurrentPage === 'memory' && memMode"), 'v5.53: text bar gated to memory edit/add (hidden in view mode)')
ok((memBlock.match(/aria-label="Edit /g) || []).length === 3, 'v5.53: per-section pencils restored (edit mode triggers)')
ok(CC.includes('+ Add to memory'), "v5.53: '+ Add to memory' restored (add mode trigger)")""")
# memBlock must be defined before those pins — move it up next to CC
s = s.replace("""const memBlock = CC.slice(CC.indexOf('v5.52.0: the memory page'), CC.indexOf('CHAT HISTORY — v5.33.0'))
ok((memBlock.match(/<span className="w-6 flex justify-start shrink-0">/g) || []).length === 3, 'three seamless rows on the w-6 icon grid (memory page block only)')""",
"""ok((memBlock.match(/<span className="w-6 flex justify-start shrink-0">/g) || []).length === 3, 'three seamless rows on the w-6 icon grid (memory page block only)')""")
s = s.replace("const CC = read('app/chat/ChatClient.jsx')",
"""const CC = read('app/chat/ChatClient.jsx')
const memBlock = CC.slice(CC.indexOf('v5.52.0: the memory page'), CC.indexOf('CHAT HISTORY — v5.33.0'))""")
open(p, 'w').write(s)
print(f'{p}: inverse pins rebased to v5.53')

print('v5.53.0 transform complete')
