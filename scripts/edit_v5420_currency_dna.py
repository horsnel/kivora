#!/usr/bin/env python3
# ════════════════════════════════════════════════════════════════════
# edit_v5420_currency_dna.py — v5.42.0 Action Cards adopt the Currency
# Card DNA (Navbar InlineCurrencyToggle), platform-wide.
#
# DNA (extracted from components/Navbar.jsx:332-352):
#   container: bg-[#141414] border border-[#262626] rounded-xl
#              overflow-hidden shadow-2xl py-1 animate-scale-in z-50
#   rows:      w-full flex items-center justify-between px-3 py-2
#              text-sm hover:bg-[#1a1a1a] transition-colors
#              text-[#737373] hover:text-white  (selected → red-400 + check)
#   icon grid: fixed-width leading column → w-6 flex justify-start shrink-0
#   danger:    same layout, text-red-500 hover:bg-red-500/10
# ════════════════════════════════════════════════════════════════════
def edit(path, pairs):
    s = open(path).read()
    for old, new, cnt in pairs:
        c = s.count(old)
        assert c == cnt, f'{path}: match {c} != {cnt} for {old[:70]!r}'
        s = s.replace(old, new)
    open(path, 'w').write(s)
    print(f'{path}: {len(pairs)} edits OK')

# ── A. Landing page: remove the "Free for everyone · No credit card required" pill ──
edit('app/page.jsx', [
    ("""          {/* badge */}
          <div className="inline-flex items-center gap-2 bg-[#111111] border border-[#1f1f1f] rounded-full px-3 sm:px-4 py-1.5 mb-6 sm:mb-8 animate-fade-up">
            <span className="w-1.5 h-1.5 bg-red-500 rounded-full pulse-dot" />
            <span className="text-[11px] sm:text-xs text-muted font-medium">{t('welcome.badge')}</span>
          </div>

          <h1""",
     """          <h1""", 1),
])

# ── B. OutputMenu (SHARED ⋮ menu: research reports, ReelPen, DevTools,
#      StudyDesk, explore cards) → Currency DNA ──
edit('components/OutputMenu.jsx', [
    # container: currency card surface (py-1.5 → py-1 breathing)
    ("w-52 bg-[#1a1a1a] rounded-2xl shadow-2xl py-1.5 z-50 animate-scale-in overflow-hidden",
     "w-52 bg-[#141414] border border-[#262626] rounded-xl shadow-2xl py-1 z-50 animate-scale-in overflow-hidden", 1),
    # header: borderless label, currency padding rhythm
    ('<div className="pl-4 pr-4 pt-1.5 pb-2 mb-1 border-b border-white/[0.06]">',
     '<div className="px-3 pt-2 pb-1.5">', 1),
    # menuRow → currency row (px-3 py-2 text-sm, neutral hover, muted→white text)
    ("const menuRow = 'w-full flex items-center gap-2.5 px-3.5 py-2 text-xs text-[#d4d4d4] hover:text-white hover:bg-[#FF3366]/[0.07] transition-colors text-left disabled:opacity-50'",
     "const menuRow = 'w-full flex items-center justify-between px-3 py-2 text-sm text-[#737373] hover:text-white hover:bg-[#1a1a1a] transition-colors text-left disabled:opacity-50'", 1),
    # icons → rigid w-6 leading column (no arbitrary gap)
    ("<IconShare size={14} className=\"shrink-0 text-[#737373]\" />",
     "<span className=\"w-6 flex justify-start shrink-0\"><IconShare size={14} className=\"text-[#737373]\" /></span>", 1),
    ("""                    ? <IconCheck size={14} className="shrink-0 text-[#FF3366]" />
                    : <IconCopy size={14} className="shrink-0 text-[#737373]" />}""",
     """                    ? <IconCheck size={14} className="shrink-0 text-red-400" />
                    : <IconCopy size={14} className="shrink-0 text-[#737373]" />}""", 1),
    ("<IconDownloadReport size={14} className=\"shrink-0 text-[#737373]\" />",
     "<span className=\"w-6 flex justify-start shrink-0\"><IconDownloadReport size={14} className=\"text-[#737373]\" /></span>", 1),
    # export back row: seamless, currency rhythm
    ('className="w-full flex items-center gap-2.5 px-3.5 pt-0.5 pb-2 mb-1 text-[10px] text-[#737373] hover:text-white font-medium uppercase tracking-wider border-b border-white/[0.06] transition-colors text-left"',
     'className="w-full flex items-center px-3 py-2 text-[10px] text-[#737373] hover:text-white font-medium uppercase tracking-wider transition-colors text-left"', 1),
])

# ── C. Chat long-press bubble action card → Currency DNA ──
edit('app/chat/ChatClient.jsx', [
    ("""          className="hush-pop fixed z-[999] w-[224px] bg-[#1a1a1a] rounded-2xl shadow-[0_16px_48px_rgba(0,0,0,0.6)] overflow-hidden\"""",
     """          className="hush-pop fixed z-[999] w-[224px] bg-[#141414] border border-[#262626] rounded-xl shadow-2xl overflow-hidden\"""", 1),
    ('<div className="px-4 pt-3 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#525252]">',
     '<div className="px-3 pt-2 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#525252]">', 1),
    # 6 rows: gap-3 px-4 py-3 → w-6 grid + currency row classes
    ("""className="w-full flex items-center gap-3 px-4 py-3 text-[13px] font-medium text-[#e2e2e2] hover:bg-white/[0.05] transition-colors text-left cursor-pointer\"""",
     """className="w-full flex items-center justify-between px-3 py-2 text-sm text-[#737373] hover:text-white hover:bg-[#1a1a1a] transition-colors text-left cursor-pointer\"""", 6),
    # icons 15 → 14 in the rigid w-6 column
    ('<IconCopy size={15} className="text-[#737373]" />',
     '<span className="w-6 flex justify-start shrink-0"><IconCopy size={14} className="text-[#737373]" /></span>', 1),
    ('<IconShare size={15} className="text-[#737373]" />',
     '<span className="w-6 flex justify-start shrink-0"><IconShare size={14} className="text-[#737373]" /></span>', 1),
    ('<IconEdit size={15} className="text-[#737373]" />',
     '<span className="w-6 flex justify-start shrink-0"><IconEdit size={14} className="text-[#737373]" /></span>', 1),
    ('<IconSpeaker size={15} className="text-[#737373]" />',
     '<span className="w-6 flex justify-start shrink-0"><IconSpeaker size={14} className="text-[#737373]" /></span>', 1),
    ('<IconLink size={15} className="text-[#737373]" />',
     '<span className="w-6 flex justify-start shrink-0"><IconLink size={14} className="text-[#737373]" /></span>', 1),
    ('<IconDownload size={15} className="text-[#737373]" />',
     '<span className="w-6 flex justify-start shrink-0"><IconDownload size={14} className="text-[#737373]" /></span>', 1),
    # seamless rows: divider before "Export chat" removed
    ("""              <div className="h-px bg-white/[0.06]" />
              <button
                onClick={() => setBubbleAction(a => ({ ...a, showExport: !a.showExport }))}""",
     """              <button
                onClick={() => setBubbleAction(a => ({ ...a, showExport: !a.showExport }))}""", 1),
    # export chips: neutral hover (red hover → card language)
    ('className="py-2 rounded-lg bg-white/[0.04] hover:bg-[#FF3366]/15 hover:text-[#FF3366] border border-white/[0.05] hover:border-[#FF3366]/30 text-[10px] font-semibold uppercase text-[#999] transition-colors cursor-pointer"',
     'className="py-2 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] hover:text-white border border-white/[0.05] hover:border-white/[0.12] text-[10px] font-semibold uppercase text-[#999] transition-colors cursor-pointer"', 1),
])

# ── D. Research history-pill action card → Currency DNA (+ danger spec) ──
edit('app/research/page.jsx', [
    ('className="hush-pop fixed z-[999] min-w-[148px] bg-[#1a1a1a] rounded-xl shadow-2xl overflow-hidden"',
     'className="hush-pop fixed z-[999] min-w-[148px] bg-[#141414] border border-[#262626] rounded-xl shadow-2xl overflow-hidden py-1"', 1),
    # Copy + Open rows
    ('className="flex items-center gap-2 w-full px-3.5 py-2.5 text-[12px] text-[#d4d4d4] hover:bg-[#1f1f1f] cursor-pointer tracking-[-0.01em]"',
     'className="flex items-center justify-between w-full px-3 py-2 text-sm text-[#737373] hover:text-white hover:bg-[#1a1a1a] transition-colors cursor-pointer"', 2),
    # icons → rigid w-6 column
    ('<IconCopy size={13} />',
     '<span className="w-6 flex justify-start shrink-0"><IconCopy size={14} className="text-[#737373]" /></span>', 1),
    ('<IconMicroscope size={13} />',
     '<span className="w-6 flex justify-start shrink-0"><IconMicroscope size={14} className="text-[#737373]" /></span>', 1),
    # DANGER row: exact spec — same layout, red-500 text/icon + red-500/10 hover
    ('className="flex items-center gap-2 w-full px-3.5 py-2.5 text-[12px] text-red-400 hover:bg-[#1f1f1f] cursor-pointer tracking-[-0.01em]"',
     'className="flex items-center justify-between w-full px-3 py-2 text-sm text-red-500 hover:bg-red-500/10 transition-colors cursor-pointer"', 1),
    ('<IconTrash size={13} />',
     '<span className="w-6 flex justify-start shrink-0"><IconTrash size={14} className="text-red-500" /></span>', 1),
])

# ── E. Browser kebab action card → Currency DNA (HUSH active state kept) ──
edit('components/BrowserApp.jsx', [
    ('<div className="absolute right-0 top-11 z-40 w-60 rounded-2xl bg-[#1a1a1a] shadow-2xl shadow-black/70 py-1.5 overflow-hidden">',
     '<div className="absolute right-0 top-11 z-40 w-60 bg-[#141414] border border-[#262626] rounded-xl shadow-2xl shadow-black/70 py-1 overflow-hidden">', 1),
    # seamless rows: both group dividers removed
    ('{ divider: true },\n                      {\n                        icon: isBookmarked',
     '{\n                        icon: isBookmarked', 1),
    ('{ divider: true },\n                      { icon: <IconTrash size={17} />',
     '{ icon: <IconTrash size={17} />', 1),
    # row → currency rhythm + w-6 icon grid (muted → white; active keeps HUSH identity)
    ("""                          className={`w-full flex items-center gap-3.5 px-4 py-3 text-[13.5px] transition-colors ${
                            item.on ? 'text-[#FF3366]' : 'text-[#d4d4d4]'
                          } ${item.disabled ? 'opacity-40' : 'hover:bg-white/[0.06]'}`}
                        >
                          {item.icon}""",
     """                          className={`w-full flex items-center justify-between px-3 py-2 text-sm transition-colors ${
                            item.on ? 'text-[#FF3366]' : 'text-[#737373] hover:text-white'
                          } ${item.disabled ? 'opacity-40' : 'hover:bg-[#1a1a1a]'}`}
                        >
                          <span className="w-6 flex justify-start shrink-0">{item.icon}</span>""", 1),
])
print('v5.42.0 transform complete')
