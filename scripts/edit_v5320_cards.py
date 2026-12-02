#!/usr/bin/env python3
# ════════════════════════════════════════════════════════════════════
# edit_v5320_cards.py — v5.32.0: Dashboard, Profile and Community cards
# adopt the AI Settings page's card system (the design reference):
#   glass bento   = bg-[#0a0a0a]/80 backdrop-blur-xl border-white/5 rounded-3xl shadow-lg
#   hero          = gradient from-[#1a1a1a] to-[#0a0a0a] border-white/10 rounded-3xl shadow-2xl
#   nested rows   = bg-[#0c0c0c] rounded-2xl, borderless
#   feed cards    = bg-[#0c0c0c] rounded-2xl borderless hover:bg-[#111]
#   modals        = border-white/10 rounded-3xl shadow-2xl (structural)
# Status borders (red/amber) are preserved. Controls (inputs, buttons,
# pills, avatars, tabs) keep their shapes.
# Every replacement asserts its expected count before applying.
# ════════════════════════════════════════════════════════════════════
import sys

GLASS = 'bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 rounded-3xl'
HERO = 'bg-gradient-to-br from-[#1a1a1a] to-[#0a0a0a] border border-white/10 rounded-3xl'
NEST = 'bg-[#0c0c0c] rounded-2xl'

def apply(path, edits):
    s = open(path).read()
    for old, new, want in edits:
        n = s.count(old)
        if n != want:
            print(f'FAIL {path}: {n} (want {want}) :: {old[:70]}')
            sys.exit(1)
        s = s.replace(old, new)
    open(path, 'w').write(s)
    total = sum(w for _, _, w in edits)
    print(f'OK {path}: {total} replacements')

# ── Dashboard ──
D = 'app/dashboard/page.jsx'
apply(D, [
    # widget containers → glass bento (AI Settings tile style)
    (f'bg-[#141414] border border-white/[0.06] rounded-xl p-5', f'{GLASS} p-5 shadow-lg', 9),
    (f'bg-[#141414] border border-white/[0.06] rounded-xl px-4 py-3 text-center', f'{GLASS} px-4 py-3 text-center shadow-lg', 1),
    # nested category tiles + list rows → borderless nested
    (f'bg-[#141414] border border-white/[0.06] rounded-xl p-4', f'{NEST} p-4', 1),
    (f'bg-[#141414] border border-white/[0.06] rounded-xl px-5 py-4 flex items-center justify-between gap-4',
     f'{NEST} px-5 py-4 flex items-center justify-between gap-4 hover:bg-[#111] transition-colors', 1),
    (f'bg-[#141414] border border-white/[0.06] rounded-xl px-5 py-4', f'{NEST} px-5 py-4', 1),
    (f'bg-[#141414] rounded-xl overflow-hidden', f'{NEST} overflow-hidden', 1),
    # modal opportunity rows inside the goal modal
    ('p-3 rounded-xl text-left transition-all bg-[#0a0a0a] hover:bg-[#1a1a1a]', f'p-3 {NEST} text-left transition-all hover:bg-[#161616]', 1),
    # empty state → glass
    (f'bg-[#141414] rounded-xl p-8 text-center', f'{GLASS} p-8 text-center shadow-lg', 1),
    # unread message card: borderless when read, red status border preserved
    ("bg-[#141414] border rounded-xl px-5 py-4 transition-colors ${msg.read ? 'border-white/[0.06]' : 'border-red-900/30 bg-red-950/10'}",
     "bg-[#0c0c0c] rounded-2xl px-5 py-4 transition-colors ${msg.read ? '' : 'border border-red-900/30 bg-red-950/10'}", 1),
    # goal modal → modal tier (structural border, larger radius, elevation)
    ('bg-[#141414] rounded-xl w-full max-w-lg max-h-[85vh] overflow-y-auto animate-scale-in',
     'bg-[#0c0c0c] border border-white/10 rounded-3xl w-full max-w-lg max-h-[85vh] overflow-y-auto animate-scale-in shadow-2xl', 1),
    # tab bar → control harmonisation (shape kept)
    ('bg-[#141414] border border-[#262626] p-1 rounded-xl mb-6 overflow-x-auto scrollbar-hide',
     'bg-[#0c0c0c] border border-white/5 p-1 rounded-2xl mb-6 overflow-x-auto scrollbar-hide', 1),
    # skeletons mirror the new shapes
    ('skeleton border border-[#262626] rounded-xl', 'skeleton border border-white/5 rounded-3xl', 6),
])

# ── Profile ──
P = 'app/profile/page.jsx'
apply(P, [
    # profile header → the AI Settings hero exactly
    (f'bg-[#141414] border border-white/[0.06] rounded-xl p-6 text-center', f'{HERO} p-6 text-center shadow-2xl', 1),
    # section cards → glass containers
    (f'bg-[#141414] border border-white/[0.06] rounded-xl p-6 space-y-5', f'{GLASS} p-6 space-y-5 shadow-2xl', 1),
    (f'bg-[#141414] border border-white/[0.06] rounded-xl p-6 mt-8', f'{GLASS} p-6 mt-8 shadow-2xl', 3),
    # danger card keeps its red status border on the glass surface
    ('bg-[#141414] border border-red-900/30 rounded-xl p-6 mt-8', f'bg-[#0a0a0a]/80 backdrop-blur-xl border border-red-900/30 rounded-3xl p-6 mt-8 shadow-2xl', 1),
    # nested input groups → borderless nested
    ('bg-[#0a0a0a] border border-[#262626] rounded-xl p-4 mb-3', f'{NEST} p-4 mb-3', 1),
    ('bg-[#0a0a0a] border border-[#1a1a1a] rounded-xl p-4 space-y-3', f'{NEST} p-4 space-y-3', 1),
    # nested confirm card keeps the red border (status)
    ('bg-red-950/20 border border-red-900/30 rounded-xl p-4', 'bg-red-950/20 border border-red-900/30 rounded-2xl p-4', 1),
    # skeleton mirrors
    ('skeleton border border-[#262626] rounded-xl p-6 h-96', 'skeleton border border-white/5 rounded-3xl p-6 h-96', 1),
])

# ── Community ──
C = 'app/community/page.jsx'
apply(C, [
    # feed cards → Tier 3: borderless, subtle hover, content shadow
    ('bg-[#141414] border border-white/[0.06] rounded-xl px-5 py-4 hover:border-white/[0.1] transition-all',
     'bg-[#0c0c0c] rounded-2xl px-5 py-4 hover:bg-[#111] transition-colors shadow-lg shadow-black/40', 1),
    # post composer → a distinct action surface (chat-composer identity)
    ('bg-[#141414] border border-white/[0.06] rounded-xl p-6 space-y-4',
     'bg-[#0c0c0c] border border-white/10 rounded-3xl p-6 space-y-4 shadow-lg', 1),
    # comment list container → borderless nested
    (f'bg-[#141414] border border-white/[0.06] rounded-xl p-4', f'{NEST} p-4', 1),
    # skeletons mirror
    ('skeleton border border-[#262626] rounded-xl p-5 h-24', 'skeleton border border-white/5 rounded-2xl p-5 h-24', 1),
])

print('v5.32.0 edits applied')
