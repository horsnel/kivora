#!/usr/bin/env python3
# ════════════════════════════════════════════════════════════════════
# edit_v5560_fixes.py — v5.56.0: three bug fixes.
#
# Bug 1 — Explore icon color: the sidebar's compass was hardcoded
#   text-red-400 (and the Link's active branch was a dead `false`).
#   Now: gray-400 + group-hover:text-white, red ONLY when the route is
#   actually /explore (usePathname already in scope).
#
# Bug 2 — sidebar icon size & alignment: the sidebar's brand mark was a
#   static 32px (w-8) red square in a pt/pb-padded header (~64px), off
#   every neighboring geometry. Now: h-14 flex items-center justify-between
#   px-4 headers (chat sidebar + chat main top bar + Navbar sidebar logo
#   header + both mobile hamburger bars), mark locked to w-6 h-6 (12px
#   glyph), and the "Kivora" wordmark beside it — mark, wordmark and the
#   top-right hexagon-plus share one 56px centerline by construction.
#
# Bug 3 — Workspace infinite refresh loop: ChatClient passed getToken as
#   an INLINE ARROW (two sites) → new identity every parent render →
#   WorkspaceFiles/WorkspaceHome `load` useCallbacks (getToken in deps)
#   recreated → their [load, …] effects re-fired → setFiles(null) + fetch
#   → re-render → cascade. Fix: one stable getAuthToken useCallback
#   ([user] deps) shared by both props. Intervals audited: none uncleared.
# ════════════════════════════════════════════════════════════════════

def edit(path, pairs):
    s = open(path).read()
    for old, new, cnt in pairs:
        c = s.count(old)
        assert c == cnt, f'{path}: match {c} != {cnt} for {old[:70]!r}'
        s = s.replace(old, new)
    open(path, 'w').write(s)
    print(f'{path}: {len(pairs)} edits applied')

# ── ChatClient.jsx ──
CC = []

# Bug 3: stable getToken (after the user state declaration)
CC.append((
    "  const [user, setUser] = useState(null)",
    """  const [user, setUser] = useState(null)
  // v5.56 — stable auth-token getter. An inline arrow was passed as
  // getToken before: a new identity on every render made every effect
  // depending on it (workspace files load, terminal listing) re-fetch
  // forever — the Workspace panel was stuck in an infinite refresh loop.
  const getAuthToken = useCallback(async () => (user ? (await supabasePublic?.auth?.getSession())?.data?.session?.access_token || '' : ''), [user])""",
    1,
))

# Bug 3: both inline arrows → the stable callback (TerminalWorkspace + WorkspacePanel)
CC.append((
    "getToken={async () => user ? (await supabasePublic?.auth?.getSession())?.data?.session?.access_token || '' : ''}",
    "getToken={getAuthToken}",
    2,
))

# Bug 1 + Bug 2a: the sidebar header + Explore link block
CC.append((
    """        <div className="px-3 pt-3 pb-2 shrink-0">
          <span className="w-8 h-8 mb-3 bg-[#dc2626] rounded-lg flex items-center justify-center shrink-0">
            <svg width="16" height="16" viewBox="0 0 32 32" fill="none" aria-hidden="true">
              <path d="M16 4L6 24L16 18Z" fill="white" opacity="0.95" />
              <path d="M16 4L26 24L16 18Z" fill="white" opacity="0.55" />
              <rect x="6" y="26" width="20" height="3" rx="1.5" fill="white" opacity="0.3" />
            </svg>
          </span>
        </div>

        {/* ── Explore link ── */}
        <div className="shrink-0">
          <Link
            href="/explore"
            className={`flex items-center gap-2.5 px-4 py-2 rounded-none text-sm font-medium transition-colors ${
              false
                ? 'bg-red-400/10 text-red-400'
                : 'text-muted hover:text-white hover:bg-[#161616]'
            }`}
            onClick={() => setHistoryOpen(false)}
          >
            <IconCompass size={20} className="shrink-0 text-red-400" />
            {t('nav.explore') || 'Explore'}
          </Link>
        </div>""",
    """        {/* ── v5.56 — header locked to h-14 items-center justify-between
            px-4: the brand mark is w-6 h-6 (fixed size, previously a
            32px square that read as an oversized toggle), the "Kivora"
            wordmark sits beside it, and both bars share one 56px
            centerline with the main top bar's hexagon-plus. h-14 here
            and in the nav drawer's logo header keeps this sidebar's
            Explore link Y-aligned with the drawer's first link by
            construction (both headers are h-14, so
            both first links start at the same Y). ── */}
        <div className="h-14 px-4 shrink-0 flex items-center justify-between">
          <span className="w-6 h-6 bg-[#dc2626] rounded-lg flex items-center justify-center shrink-0">
            <svg width="12" height="12" viewBox="0 0 32 32" fill="none" aria-hidden="true">
              <path d="M16 4L6 24L16 18Z" fill="white" opacity="0.95" />
              <path d="M16 4L26 24L16 18Z" fill="white" opacity="0.55" />
              <rect x="6" y="26" width="20" height="3" rx="1.5" fill="white" opacity="0.3" />
            </svg>
          </span>
          <span className="font-bold text-[15px] tracking-tight text-white">
            Ki<span className="text-red-500">vora</span>
          </span>
        </div>

        {/* ── Explore link — v5.56: the compass is neutral gray-400 with
            hover:white and only goes red when /explore is the active
            route (the active branch was a dead `false` before) ── */}
        <div className="shrink-0">
          <Link
            href="/explore"
            className={`group flex items-center gap-2.5 px-4 py-2 rounded-none text-sm font-medium transition-colors ${
              pathname === '/explore'
                ? 'bg-red-400/10 text-red-400'
                : 'text-muted hover:text-white hover:bg-[#161616]'
            }`}
            onClick={() => setHistoryOpen(false)}
          >
            <IconCompass size={20} className={`shrink-0 ${pathname === '/explore' ? 'text-red-400' : 'text-gray-400 group-hover:text-white'}`} />
            {t('nav.explore') || 'Explore'}
          </Link>
        </div>""",
    1,
))

# remove the stale v5.30.38 geometry comment (describes the old 64px header)
CC.append((
    """        {/* ── v5.30.38 — real K-icon header (user: "Top: the Red Kivora
            Icon"), same geometry as the nav drawer's logo header (pt-3 +
            32px mark + mb-3 + pb-2 = 64px) so this sidebar's Explore link
            stays Y-aligned with the drawer's first link by construction —
            replaces the v5.30.36 invisible spacer. Static mark (no link);
            the drawer's logo remains the only brand link. ── */}
""",
    "        {/* Static brand header (no link) — v5.56 geometry below. */}\n",
    1,
))

# Bug 2b: chat main top bar — h-14 instead of py-3
CC.append((
    '        <div className="shrink-0 flex items-center justify-between px-[min(5vw,48px)] py-3">',
    '        {/* v5.56 — h-14: one 56px centerline shared with the sidebar header */}\n        <div className="h-14 shrink-0 flex items-center justify-between px-[min(5vw,48px)]">',
    1,
))

edit('app/chat/ChatClient.jsx', CC)

# ── Navbar.jsx ──
NB = []

# Bug 2c: nav drawer logo header — same h-14 / w-6 h-6 geometry (icon-only
# K mark kept per the earlier product decision; alignment is the invariant)
NB.append((
    """      <div className="px-3 pt-3 pb-2 shrink-0">
        <div className="flex items-center justify-between mb-3">
          <Link href="/research" className="flex items-center" onClick={onClose} title="Kivora" aria-label="Kivora research">
            <span className="w-8 h-8 bg-[#dc2626] rounded-lg flex items-center justify-center shrink-0">
              <svg width="16" height="16" viewBox="0 0 32 32" fill="none">""",
    """      {/* v5.56 — h-14 / w-6 h-6, same geometry as the chat sidebar header
          so the drawer's first link stays Y-aligned with its Explore link */}
      <div className="h-14 px-3 shrink-0 flex items-center justify-between">
        <div className="flex items-center justify-between">
          <Link href="/research" className="flex items-center" onClick={onClose} title="Kivora" aria-label="Kivora research">
            <span className="w-6 h-6 bg-[#dc2626] rounded-lg flex items-center justify-center shrink-0">
              <svg width="12" height="12" viewBox="0 0 32 32" fill="none">""",
    1,
))

# Bug 2d: both mobile hamburger bars h-12 → h-14 (the [toggle + Kivora] rows)
NB.append((
    '<div className="lg:hidden shrink-0 w-full h-12 flex items-center px-4 bg-[#0a0a0a] border-b',
    '<div className="lg:hidden shrink-0 w-full h-14 flex items-center px-4 bg-[#0a0a0a] border-b',
    2,
))

edit('components/Navbar.jsx', NB)
print('v5.56.0 transform complete')
