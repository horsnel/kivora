#!/usr/bin/env python3
# ════════════════════════════════════════════════════════════════════
# edit_v5460_sidebar_dna.py — v5.46.0 Sidebar DNA finalization:
#   container bg-[#0a0a0a] + border-r border-white/5 (kept from follow-up
#   spec; #0c0c0c draft overridden), hover #161616 (profile-card grey, no
#   new greys), active = Research Red bg-red-400/10 text-red-400, all
#   sidebar icons monochrome (yellow star removed), search pill #1a1a1a,
#   spec typography (10px tracking-widest headers, 14px rows, gap-3 grid),
#   profile rows become full-width cards (initials · name · plan · dots).
# ════════════════════════════════════════════════════════════════════

def edit(path, pairs):
    s = open(path).read()
    for old, new, cnt in pairs:
        c = s.count(old)
        assert c == cnt, f'{path}: match {c} != {cnt} for {old[:70]!r}'
        s = s.replace(old, new)
    open(path, 'w').write(s)
    print(f'{path}: {len(pairs)} edits OK')

# ── Icons.jsx: horizontal dots for the profile card ──
# (applied in phase 1 — run 1 wrote Icons.jsx + Navbar.jsx successfully)


# ── ChatClient.jsx: chat sidebar ──
edit('app/chat/ChatClient.jsx', [
    # import the new icon
    ('import UserAvatar from \'@/components/UserAvatar\'',
     'import UserAvatar from \'@/components/UserAvatar\'\nimport { IconDotsHorizontal } from \'@/components/Icons\'', 1),
    # §1: chat aside → #0a0a0a + hairline border
    ('bg-[#0f0f0f] ghost-enter-shadow-left',
     'bg-[#0a0a0a] border-r border-white/5 ghost-enter-shadow-left', 1),
    # §2/§3/§4: Explore — #161616 hover, red-400 compass, gap-3
    ("""            className={`flex items-center gap-2.5 px-4 py-3 rounded-none text-sm font-medium transition-colors ${
              false
                ? 'bg-[#1a1a1a] text-white'
                : 'text-muted hover:text-white hover:bg-[#1a1a1a]'
            }`}
            onClick={() => setHistoryOpen(false)}
          >
            <IconCompass size={20} className="shrink-0 text-[#FF3366]" />""",
     """            className={`flex items-center gap-3 px-4 py-3 rounded-none text-sm font-medium transition-colors ${
              false
                ? 'bg-red-400/10 text-red-400'
                : 'text-muted hover:text-white hover:bg-[#161616]'
            }`}
            onClick={() => setHistoryOpen(false)}
          >
            <IconCompass size={20} className="shrink-0 text-red-400" />""", 1),
    # §5: header spacing comes from mt-6 on the labels
    ('<div className="flex-1 overflow-y-auto overscroll-behavior-contain min-h-0 mt-2">',
     '<div className="flex-1 overflow-y-auto overscroll-behavior-contain min-h-0">', 1),
    # §5: section headers — 10px bold tracking-widest
    ('<p className="text-caption text-muted2 px-4 mb-1 uppercase tracking-wider font-medium">',
     '<p className="text-[10px] font-bold text-gray-500 uppercase tracking-widest px-4 mb-1 mt-6">', 1),
    # §3: conversation row — red active, #161616 hover
    ("""                        className={`group relative flex items-center rounded-none transition-colors ${
                          s.id === sessionId ? 'bg-[#2f2f2f]' : 'hover:bg-[#1a1a1a]'
                        }`}""",
     """                        className={`group relative flex items-center rounded-none transition-colors ${
                          s.id === sessionId ? 'bg-red-400/10' : 'hover:bg-[#161616]'
                        }`}""", 1),
    # §3/§5: row button — 14px text, red-400 on active
    ("""                          className={`flex-1 min-w-0 text-left px-4 py-3 text-caption transition-colors truncate ${
                            s.id === sessionId
                              ? 'text-white'
                              : 'text-[#e5e7eb] hover:text-white'
                          }`}""",
     """                          className={`flex-1 min-w-0 text-left px-4 py-3 text-[14px] transition-colors truncate ${
                            s.id === sessionId
                              ? 'text-red-400'
                              : 'text-[#e5e7eb] hover:text-white'
                          }`}""", 1),
    # §3: Settings — red open-state, #161616 hover, gap-3
    ("""            className={`w-full flex items-center gap-2.5 px-4 py-3 rounded-none text-sm transition-colors font-medium ${
              settingsOpen
                ? 'bg-[#1a1a1a] text-white'
                : 'text-muted hover:text-white hover:bg-[#1a1a1a]'
            }`}""",
     """            className={`w-full flex items-center gap-3 px-4 py-3 rounded-none text-sm transition-colors font-medium ${
              settingsOpen
                ? 'bg-red-400/10 text-red-400'
                : 'text-muted hover:text-white hover:bg-[#161616]'
            }`}""", 1),
    # §6: floating avatar → full-width profile card (initials · name · plan · dots)
    ("""            <Link
              href="/profile"
              className="flex items-center justify-center transition-colors rounded-none hover:bg-[#1a1a1a] px-4 py-1.5"
              onClick={() => setHistoryOpen(false)}
            >
              <UserAvatar user={user} size={28} />
            </Link>""",
     """            <Link
              href="/profile"
              className="mx-2 flex items-center gap-3 bg-[#161616] border border-white/5 rounded-xl p-2 transition-colors hover:bg-[#1a1a1a]"
              onClick={() => setHistoryOpen(false)}
            >
              <UserAvatar user={user} size={28} />
              <span className="min-w-0 flex-1">
                <span className="block text-sm text-white font-medium truncate">
                  {user?.user_metadata?.full_name || user?.user_metadata?.name || user?.email?.split('@')[0] || 'You'}
                </span>
                <span className="block text-[10px] font-bold uppercase tracking-wide text-gray-500">{creditsPlan || 'Free'}</span>
              </span>
              <IconDotsHorizontal size={16} className="text-gray-500 shrink-0" />
            </Link>""", 1),
])

# ── SidebarSearchHub.jsx: pill, star, active red token ──
edit('components/SidebarSearchHub.jsx', [
    # §2: search pill → #1a1a1a, py-2.5 (pl-11 keeps the icon gutter; pr-4 = px-4 right)
    ('className="w-full rounded-full bg-[#161616] border border-transparent py-3.5 pl-11 pr-4 text-sm text-gray-200 placeholder-gray-500 outline-none"',
     'className="w-full rounded-full bg-[#1a1a1a] border border-transparent py-2.5 pl-11 pr-4 text-sm text-gray-200 placeholder-gray-500 outline-none"', 1),
    # §4: NO YELLOW — starred pill star → gray-400
    ('className="text-yellow-400 shrink-0"',
     'className="text-gray-400 shrink-0"', 1),
    # §3: Research Red token (red-400/10, not red-500/10)
    ("? 'bg-red-500/10 text-red-400'", "? 'bg-red-400/10 text-red-400'", 1),
])
print('v5.46.0 transform complete')
