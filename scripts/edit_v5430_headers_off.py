#!/usr/bin/env python3
# ════════════════════════════════════════════════════════════════════
# edit_v5430_headers_off.py — v5.43.0 Action Card finalization:
#   • headers/titles deleted from all action cards (Kimi-clean seamless)
#   • row rhythm py-2 → py-2.5 (refined DNA)
#   • OutputMenu width w-52 → w-48
#   • every row text wrapped in <span className="flex-1">
# DNA rows: w-full flex items-center justify-between px-3 py-2.5 text-sm
#   text-[#737373] hover:text-white hover:bg-[#1a1a1a] transition-colors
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

# ── OutputMenu: w-48, header deleted, rows py-2.5 ──
edit('components/OutputMenu.jsx', [
    # width → w-48 (Task 2)
    ("w-52 bg-[#141414] border border-[#262626] rounded-xl shadow-2xl py-1 z-50 animate-scale-in overflow-hidden",
     "w-48 bg-[#141414] border border-[#262626] rounded-xl shadow-2xl py-1 z-50 animate-scale-in overflow-hidden", 1),
    # Task 1: header div + stale comment deleted — card starts with the first row
    ("""          {/* ── header: menu name only (v5.30.12 — X close removed; the menu
              closes on outside tap / Escape / action, like Claude) ── */}
          <div className="px-3 pt-2 pb-1.5">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#737373] truncate">{title}</span>
          </div>
""", "", 1),
    # refined DNA row rhythm
    ("const menuRow = 'w-full flex items-center justify-between px-3 py-2 text-sm text-[#737373] hover:text-white hover:bg-[#1a1a1a] transition-colors text-left disabled:opacity-50'",
     "const menuRow = 'w-full flex items-center justify-between px-3 py-2.5 text-sm text-[#737373] hover:text-white hover:bg-[#1a1a1a] transition-colors text-left disabled:opacity-50'", 1),
    # export back-row: same rhythm (kept — it is the export-view nav control)
    ('className="w-full flex items-center px-3 py-2 text-[10px] text-[#737373] hover:text-white font-medium uppercase tracking-wider transition-colors text-left"',
     'className="w-full flex items-center px-3 py-2.5 text-[10px] text-[#737373] hover:text-white font-medium uppercase tracking-wider transition-colors text-left"', 1),
])

# ── ChatClient bubble card: header deleted, rows py-2.5 + flex-1 text ──
edit('app/chat/ChatClient.jsx', [
    # Task 1: role label header deleted
    ("""          <div className="px-3 pt-2 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#525252]">
            {bubbleAction.role === 'user' ? 'Your message' : 'Assistant'}
          </div>
""", "", 1),
    # refined DNA row rhythm (all 6 rows)
    ('className="w-full flex items-center justify-between px-3 py-2 text-sm text-[#737373] hover:text-white hover:bg-[#1a1a1a] transition-colors text-left cursor-pointer"',
     'className="w-full flex items-center justify-between px-3 py-2.5 text-sm text-[#737373] hover:text-white hover:bg-[#1a1a1a] transition-colors text-left cursor-pointer"', 6),
])

# bubble row texts → flex-1 spans (anchored to each row's icon column)
s = open('app/chat/ChatClient.jsx').read()
rows = [
    ('IconCopy',     r"\{t\('chat\.actions\.copy'\)\}"),
    ('IconShare',    r"Share"),
    ('IconEdit',     r"Edit message"),
    ('IconSpeaker',  r"\{tts\.isSpeaking \? 'Stop reading' : 'Read aloud'\}"),
    ('IconLink',     r"Copy share link"),
    ('IconDownload', r"Export chat"),
]
for icon, textre in rows:
    pat = re.compile(r'(shrink-0"><' + icon + r' size=\{14\} className="text-\[#737373\]" /></span>\n)( +)(' + textre + r')(\n)')
    found = pat.findall(s)
    assert len(found) == 1, f'bubble row {icon}: {len(found)} matches'
    s = pat.sub(r'\1\2<span className="flex-1">\3</span>\4', s)
open('app/chat/ChatClient.jsx', 'w').write(s)
print('app/chat/ChatClient.jsx: 6 flex-1 text spans OK')

# ── Research history-pill card: rows py-2.5 + text-left + flex-1 spans ──
edit('app/research/page.jsx', [
    ('flex items-center justify-between w-full px-3 py-2 text-sm text-[#737373] hover:text-white hover:bg-[#1a1a1a] transition-colors cursor-pointer',
     'flex items-center justify-between w-full px-3 py-2.5 text-sm text-[#737373] hover:text-white hover:bg-[#1a1a1a] transition-colors text-left cursor-pointer', 2),
    ('flex items-center justify-between w-full px-3 py-2 text-sm text-red-500 hover:bg-red-500/10 transition-colors cursor-pointer',
     'flex items-center justify-between w-full px-3 py-2.5 text-sm text-red-500 hover:bg-red-500/10 transition-colors text-left cursor-pointer', 1),
    ('<span>Copy query</span>', '<span className="flex-1">Copy query</span>', 1),
    ('<span>Open research</span>', '<span className="flex-1">Open research</span>', 1),
    ('<span>Delete research</span>', '<span className="flex-1">Delete research</span>', 1),
])

# ── Browser kebab card: rows py-2.5 ──
edit('components/BrowserApp.jsx', [
    ('w-full flex items-center justify-between px-3 py-2 text-sm transition-colors',
     'w-full flex items-center justify-between px-3 py-2.5 text-sm transition-colors', 1),
])
print('v5.43.0 transform complete')
