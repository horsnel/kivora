#!/usr/bin/env python3
# ════════════════════════════════════════════════════════════════════
# edit_v5490_restore_spacing.py — v5.49.0
#   1. Restore sidebar + default platform spacing to the pre-v5.46
#      rhythm: gap-2.5/gap-2, list container mt-2, header without mt-6,
#      search pill py-3.5. Colors (Research Red, #161616, #0a0a0a,
#      #1a1a1a pill) all stay — spacing only.
#   2. Research Red hover height thinner: red-capable rows py-3 → py-2
#      (chat sidebar nav/session/settings + navbar drawer links/rows).
#   3. Profile nav link: card container removed, plain avatar-only
#      link restored verbatim from the pre-v5.46 form (both sidebars).
# ════════════════════════════════════════════════════════════════════

def edit(path, pairs):
    s = open(path).read()
    for old, new, cnt in pairs:
        c = s.count(old)
        assert c == cnt, f'{path}: match {c} != {cnt} for {old[:70]!r}'
        s = s.replace(old, new)
    open(path, 'w').write(s)
    print(f'{path}: {len(pairs)} edits OK')

# ── 1+2. ChatClient sidebar ──
edit('app/chat/ChatClient.jsx', [
    # explore link — gap restored, red hover height thinned
    ('className={`flex items-center gap-3 px-4 py-3 rounded-none text-sm font-medium transition-colors ${',
     'className={`flex items-center gap-2.5 px-4 py-2 rounded-none text-sm font-medium transition-colors ${', 1),
    # conversation list container — v5.46 dropped the mt-2 offset
    ('<div className="flex-1 overflow-y-auto overscroll-behavior-contain min-h-0">',
     '<div className="flex-1 overflow-y-auto overscroll-behavior-contain min-h-0 mt-2">', 1),
    # group header — mt-6 removed (typography stays per v5.46 spec)
    ('text-[10px] font-bold text-gray-500 uppercase tracking-widest px-4 mb-1 mt-6',
     'text-[10px] font-bold text-gray-500 uppercase tracking-widest px-4 mb-1', 1),
    # session rows — thinner red hover height
    ('className={`flex-1 min-w-0 text-left px-4 py-3 text-[14px] transition-colors truncate ${',
     'className={`flex-1 min-w-0 text-left px-4 py-2 text-[14px] transition-colors truncate ${', 1),
    # settings button — gap restored + thinner
    ('className={`w-full flex items-center gap-3 px-4 py-3 rounded-none text-sm transition-colors font-medium ${',
     'className={`w-full flex items-center gap-2.5 px-4 py-2 rounded-none text-sm transition-colors font-medium ${', 1),
    # profile card → plain avatar-only link (pre-v5.46 form, verbatim)
    ('''              className="mx-2 flex items-center gap-3 bg-[#161616] border border-white/5 rounded-xl p-2 transition-colors hover:bg-[#1a1a1a]"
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
            </Link>''',
     '''              className="flex items-center justify-center transition-colors rounded-none hover:bg-[#1a1a1a] px-4 py-1.5"
              onClick={() => setHistoryOpen(false)}
            >
              <UserAvatar user={user} size={28} />
            </Link>''', 1),
])

# ── 1+2. Navbar drawer (default platform spacing) ──
edit('components/Navbar.jsx', [
    # nav links — gap restored, thinner
    ('return `flex items-center gap-3 px-4 py-3 rounded-none text-sm font-medium transition-colors ${',
     'return `flex items-center gap-2.5 px-4 py-2 rounded-none text-sm font-medium transition-colors ${', 1),
    # dashboard row
    ('className={`flex items-center gap-3 px-4 py-3 rounded-none text-sm transition-colors font-medium ${',
     'className={`flex items-center gap-2 px-4 py-2 rounded-none text-sm transition-colors font-medium ${', 1),
    # currency + language triggers (×2)
    ('className="w-full flex items-center gap-3 px-4 py-3 rounded-none text-sm text-[#737373] hover:text-white hover:bg-[#161616] transition-colors font-medium"',
     'className="w-full flex items-center gap-2 px-4 py-2 rounded-none text-sm text-[#737373] hover:text-white hover:bg-[#161616] transition-colors font-medium"', 2),
    # profile card → plain row (pre-v5.46 form, verbatim)
    ('''            className="mx-2 flex items-center gap-3 bg-[#161616] border border-white/5 rounded-xl p-2 transition-colors hover:bg-[#1a1a1a]"
            onClick={onClose}
          >
            <UserAvatar user={user} size={28} />
            <span className="min-w-0 flex-1">
              <span className="block text-sm text-white font-medium truncate">{displayName}</span>
            </span>
            <IconDotsHorizontal size={16} className="text-gray-500 shrink-0" />
          </Link>''',
     '''            className={`flex items-center gap-2 px-4 py-3 rounded-none transition-colors ${
              isActive('/profile')
                ? 'bg-[#1a1a1a]'
                : 'hover:bg-[#1a1a1a]'
            }`}
            onClick={onClose}
          >
            <UserAvatar user={user} size={28} />
          </Link>''', 1),
])

# ── 1. SidebarSearchHub — pill height restored (bg stays #1a1a1a per spec) ──
edit('components/SidebarSearchHub.jsx', [
    ('rounded-full bg-[#1a1a1a] border border-transparent py-2.5 pl-11 pr-4',
     'rounded-full bg-[#1a1a1a] border border-transparent py-3.5 pl-11 pr-4', 1),
])

print('v5.49.0 transform complete')
