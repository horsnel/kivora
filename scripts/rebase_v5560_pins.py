#!/usr/bin/env python3
# ════════════════════════════════════════════════════════════════════
# rebase_v5560_pins.py — v5.56.0: rebase 6 suites whose pins anchored
# on the old geometry / literals this version intentionally replaced.
# Every pin's INTENT survives:
#   • v527/v528 — "panel + terminal share one auth pattern" → both now
#     share the LITERAL same stable callback (stronger than before).
#   • v53034 — sidebar geometry consistency (drawer ↔ chat sidebar) →
#     both move to the h-14 / w-6 geometry; the "no wordmark in
#     ChatClient" rule is inverted: the user's v5.56 spec explicitly
#     asks for the wordmark beside the mark.
#   • v53038 — structural order (header → Explore → Hub → list →
#     Settings) → anchors updated to the new comment strings.
#   • v5450/v5460 — "compass = Research Red active-state icon" → still
#     red when active; now gray-400 otherwise (user's color spec).
# ════════════════════════════════════════════════════════════════════

def edit(path, pairs):
    s = open(path).read()
    for old, new, cnt in pairs:
        c = s.count(old)
        assert c == cnt, f'{path}: match {c} != {cnt} for {old[:60]!r}'
        s = s.replace(old, new)
    open(path, 'w').write(s)
    print(f'{path}: {len(pairs)} edits applied')

edit('scripts/test_v527_workspace.mjs', [
    ("ok(has(chat, 'getToken={async () => user ? (await supabasePublic?.auth?.getSession())'), 'panel gets the access token')",
     "ok(has(chat, 'getToken={getAuthToken}'), 'panel gets the access token')\nok(has(chat, 'const getAuthToken = useCallback'), 'v5.56 — token getter identity stable (refresh-loop fix)')", 1),
])

edit('scripts/test_v528_git_terminal.mjs', [
    ("ok(/getToken=\\{async \\(\\) => user \\? \\(await supabasePublic\\?\\.auth\\?\\.getSession\\(\\)\\)\\?\\.data\\?\\.session\\?\\.access_token \\|\\| '' : ''\\}/.test(cc), 'same auth pattern as WorkspacePanel')",
     "ok(/getToken=\\{getAuthToken\\}/.test(cc), 'same auth pattern as WorkspacePanel (shared stable callback, v5.56)')", 1),
])

edit('scripts/test_v53034_responsive_branding.mjs', [
    ("ok('nav drawer: red K mark sized 32px (w-8 h-8)', !!drawerLink && drawerLink.includes('w-8 h-8 bg-[#dc2626]'))",
     "ok('nav drawer: red K mark sized 24px (w-6 h-6) — v5.56 user spec', !!drawerLink && drawerLink.includes('w-6 h-6 bg-[#dc2626]'))", 1),
    ("ok('nav drawer: inner K svg scaled to 16px', !!drawerLink && drawerLink.includes('width=\"16\" height=\"16\" viewBox=\"0 0 32 32\"'))",
     "ok('nav drawer: inner K svg scaled to 12px — v5.56 user spec', !!drawerLink && drawerLink.includes('width=\"12\" height=\"12\" viewBox=\"0 0 32 32\"'))", 1),
    ("ok('chat sidebar: real 64px K header replaces the invisible spacer', /v5\\.30\\.38 — real K-icon header[\\s\\S]{0,700}<div className=\"px-3 pt-3 pb-2 shrink-0\">\\n          <span className=\"w-8 h-8 mb-3 bg-\\[#dc2626\\] rounded-lg/.test(cc) && !cc.includes('aria-hidden=\"true\">\\n          <div className=\"h-8 mb-3\" />'))",
     "ok('chat sidebar: real h-14 K header (v5.56 geometry, replaces the old 64px spacer header)', /v5\\.56 — header locked to h-14[\\s\\S]{0,700}<div className=\"h-14 px-4 shrink-0 flex items-center justify-between\">\\n          <span className=\"w-6 h-6 bg-\\[#dc2626\\] rounded-lg/.test(cc) && !cc.includes('aria-hidden=\"true\">\\n          <div className=\"h-8 mb-3\" />'))", 1),
    ("ok('no wordmark anywhere in ChatClient', !cc.includes('Ki<span className=\"text-red-500\">vora</span>'))",
     "ok('v5.56 — Kivora wordmark IN the chat sidebar header (user spec: mark + wordmark centered together)', cc.includes('Ki<span className=\"text-red-500\">vora</span>'))", 1),
])

edit('scripts/test_v53038_search_hub_chat.mjs', [
    ("ok('Explore = compass in the CHAT sidebar (magnifier freed for search)', cc.includes('<IconCompass size={20} className=\"shrink-0 text-red-400\" />')",
     "ok('Explore = compass in the CHAT sidebar (magnifier freed for search)', cc.includes('<IconCompass size={20} className={`shrink-0 ${pathname ===')", 1),
    ("cc.indexOf('v5.30.38 — real K-icon header') < cc.indexOf('{/* ── Explore link ── */}') &&\n  cc.indexOf('{/* ── Explore link ── */}') < cc.indexOf('<SidebarSearchHub value={convSearch}') &&",
     "cc.indexOf('v5.56 — header locked to h-14') < cc.indexOf('Explore link — v5.56') &&\n  cc.indexOf('Explore link — v5.56') < cc.indexOf('<SidebarSearchHub value={convSearch}') &&", 1),
])

edit('scripts/test_v5450_square_hover.mjs', [
    ("ok(CC.includes('<IconCompass size={20} className=\"shrink-0 text-red-400\" />'), 'Explore compass = Research Red active-state icon (v5.46)')",
     "ok(CC.includes(\"pathname === '/explore' ? 'text-red-400' : 'text-gray-400 group-hover:text-white'\"), 'Explore compass = Research Red ONLY when /explore is active, gray-400 otherwise (v5.56 user spec)')", 1),
])

edit('scripts/test_v5460_sidebar_dna.mjs', [
    ("ok(CC.includes('<IconCompass size={20} className=\"shrink-0 text-red-400\" />'), 'compass = Research Red (active-state icon)')",
     "ok(CC.includes(\"pathname === '/explore' ? 'text-red-400' : 'text-gray-400 group-hover:text-white'\"), 'compass = Research Red active-state icon (red only when active — v5.56)')", 1),
])

print('v5.56.0 pin rebase complete')
