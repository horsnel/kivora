#!/usr/bin/env python3
# ════════════════════════════════════════════════════════════════════
# edit_v5450_square_hover.py — v5.45.0 Sidebar hover system:
#   1. containers px-0 (hover touches sidebar edges)
#   2. rows rounded-none (square highlight)
#   3. rows carry px-4 py-3
#   4. hover:bg-[#1a1a1a] edge-to-edge
#   5. history-list Pin/Star icons → gray-500 (only the active-state
#      compass keeps color)
# Surfaces: nav drawer links, auth rows, currency/language triggers +
# rows, chat sidebar (Explore, conversations, Settings, avatar).
# ════════════════════════════════════════════════════════════════════

def edit(path, pairs):
    s = open(path).read()
    for old, new, cnt in pairs:
        c = s.count(old)
        assert c == cnt, f'{path}: match {c} != {cnt} for {old[:70]!r}'
        s = s.replace(old, new)
    open(path, 'w').write(s)
    print(f'{path}: {len(pairs)} edits OK')

# ── Navbar: drawer nav links, auth rows, currency/language ──
edit('components/Navbar.jsx', [
    # linkClass — minimal variant
    ("""      return `flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
        active ? 'bg-[#1a1a1a] text-white' : 'text-[#737373] hover:text-white hover:bg-[#141414]'
      }`""",
     """      return `flex items-center gap-1.5 px-4 py-3 rounded-none text-sm font-medium transition-colors ${
        active ? 'bg-[#1a1a1a] text-white' : 'text-[#737373] hover:text-white hover:bg-[#1a1a1a]'
      }`""", 1),
    # linkClass — full variant
    ("""    return `flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
      active ? 'bg-[#1a1a1a] text-white' : 'text-[#737373] hover:text-white hover:bg-[#141414]'
    }`""",
     """    return `flex items-center gap-2.5 px-4 py-3 rounded-none text-sm font-medium transition-colors ${
      active ? 'bg-[#1a1a1a] text-white' : 'text-[#737373] hover:text-white hover:bg-[#1a1a1a]'
    }`""", 1),
    # rule 1: nav links container → px-0
    ('<div className="flex-1 overflow-y-auto overscroll-behavior-contain px-2.5 min-h-0">\n        <div className="space-y-0.5">\n          <NavLinks pathname={pathname} onClose={onClose} user={user} />',
     '<div className="flex-1 overflow-y-auto overscroll-behavior-contain min-h-0">\n        <div className="space-y-0.5">\n          <NavLinks pathname={pathname} onClose={onClose} user={user} />', 1),
    # rule 1: currency/language container → px-0
    ('<div className="px-2.5 pb-1.5 shrink-0 space-y-0.5">',
     '<div className="pb-1.5 shrink-0 space-y-0.5">', 1),
    # rule 1: auth container → horizontal 0
    ('<div className="p-2.5 border-t border-[#181818] space-y-1 shrink-0">',
     '<div className="py-2.5 border-t border-[#181818] space-y-1 shrink-0">', 1),
    # rules 2-4: dashboard link
    ("""className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm transition-colors font-medium ${
              isActive('/dashboard')
                ? 'bg-[#1a1a1a] text-white'
                : 'text-[#737373] hover:text-white hover:bg-[#141414]'
            }`}""",
     """className={`flex items-center gap-2 px-4 py-3 rounded-none text-sm transition-colors font-medium ${
              isActive('/dashboard')
                ? 'bg-[#1a1a1a] text-white'
                : 'text-[#737373] hover:text-white hover:bg-[#1a1a1a]'
            }`}""", 1),
    # rules 2-4: profile link
    ("""className={`flex items-center gap-2 px-3 py-2 rounded-lg transition-colors ${
              isActive('/profile')
                ? 'bg-[#1a1a1a]'
                : 'hover:bg-[#141414]'
            }`}""",
     """className={`flex items-center gap-2 px-4 py-3 rounded-none transition-colors ${
              isActive('/profile')
                ? 'bg-[#1a1a1a]'
                : 'hover:bg-[#1a1a1a]'
            }`}""", 1),
    # rules 2-4: currency + language trigger buttons (identical class)
    ('className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-[#737373] hover:text-white hover:bg-[#141414] transition-colors font-medium"',
     'className="w-full flex items-center gap-2 px-4 py-3 rounded-none text-sm text-[#737373] hover:text-white hover:bg-[#1a1a1a] transition-colors font-medium"', 2),
    # rules 2-3: currency + language popup rows (square, px-4 py-3)
    ('w-full flex items-center justify-between px-3 py-2 text-sm hover:bg-[#1a1a1a] transition-colors',
     'w-full flex items-center justify-between px-4 py-3 text-sm hover:bg-[#1a1a1a] transition-colors', 2),
])

# ── ChatClient: chat sidebar ──
edit('app/chat/ChatClient.jsx', [
    # Explore container → px-0
    ('<div className="px-2.5 shrink-0">\n          <Link\n            href="/explore"',
     '<div className="shrink-0">\n          <Link\n            href="/explore"', 1),
    # rules 2-4 + rule 5 (red compass = the active-state colour)
    ("""            className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
              false
                ? 'bg-[#1a1a1a] text-white'
                : 'text-muted hover:text-white hover:bg-[#141414]'
            }`}
            onClick={() => setHistoryOpen(false)}
          >
            <IconCompass size={20} className="shrink-0" />""",
     """            className={`flex items-center gap-2.5 px-4 py-3 rounded-none text-sm font-medium transition-colors ${
              false
                ? 'bg-[#1a1a1a] text-white'
                : 'text-muted hover:text-white hover:bg-[#1a1a1a]'
            }`}
            onClick={() => setHistoryOpen(false)}
          >
            <IconCompass size={20} className="shrink-0 text-[#FF3366]" />""", 1),
    # rule 1: conversation list container → px-0
    ('<div className="flex-1 overflow-y-auto overscroll-behavior-contain px-2.5 min-h-0 mt-2">',
     '<div className="flex-1 overflow-y-auto overscroll-behavior-contain min-h-0 mt-2">', 1),
    # group label aligns with the new row padding
    ('<p className="text-caption text-muted2 px-1 mb-1 uppercase tracking-wider font-medium">',
     '<p className="text-caption text-muted2 px-4 mb-1 uppercase tracking-wider font-medium">', 1),
    # rules 2+4: row wrapper — square, edge-to-edge currency hover
    ("""className={`group relative flex items-center rounded-full transition-colors ${
                          s.id === sessionId ? 'bg-[#2f2f2f]' : 'hover:bg-[#2f2f2f]'
                        }`}""",
     """className={`group relative flex items-center rounded-none transition-colors ${
                          s.id === sessionId ? 'bg-[#2f2f2f]' : 'hover:bg-[#1a1a1a]'
                        }`}""", 1),
    # rule 3: row button padding
    ('className={`flex-1 min-w-0 text-left px-3 py-2 text-caption transition-colors truncate',
     'className={`flex-1 min-w-0 text-left px-4 py-3 text-caption transition-colors truncate', 1),
    # rule 5: pin icon monochrome
    ('className="inline-block mr-1 -mt-0.5 text-[#FF3366] shrink-0"',
     'className="inline-block mr-1 -mt-0.5 text-gray-500 shrink-0"', 1),
    # rule 5: star icon monochrome (no yellow)
    ('className="inline-block mr-1 -mt-0.5 text-[#facc15] shrink-0"',
     'className="inline-block mr-1 -mt-0.5 text-gray-500 shrink-0"', 1),
    # empty states align with row padding
    ('<p className="text-caption text-[#2e2e2e] px-1 pt-2">{historyEmptyLabel}</p>',
     '<p className="text-caption text-[#2e2e2e] px-4 pt-2">{historyEmptyLabel}</p>', 2),
    # Settings container → px-0
    ('<div className="px-2.5 pt-2.5 pb-[max(10px,env(safe-area-inset-bottom))] border-t border-[#181818] shrink-0 space-y-0.5">',
     '<div className="pt-2.5 pb-[max(10px,env(safe-area-inset-bottom))] border-t border-[#181818] shrink-0 space-y-0.5">', 1),
    # rules 2-4: Settings button
    ("""className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm transition-colors font-medium ${
              settingsOpen
                ? 'bg-[#1a1a1a] text-white'
                : 'text-muted hover:text-white hover:bg-[#141414]'
            }`}""",
     """className={`w-full flex items-center gap-2.5 px-4 py-3 rounded-none text-sm transition-colors font-medium ${
              settingsOpen
                ? 'bg-[#1a1a1a] text-white'
                : 'text-muted hover:text-white hover:bg-[#1a1a1a]'
            }`}""", 1),
    # rules 2-4: profile avatar row
    ('className="flex items-center justify-center transition-colors rounded-lg hover:bg-[#141414] py-1.5"',
     'className="flex items-center justify-center transition-colors rounded-none hover:bg-[#1a1a1a] px-4 py-1.5"', 1),
])
print('v5.45.0 transform complete')
