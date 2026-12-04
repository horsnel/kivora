#!/usr/bin/env python3
# ════════════════════════════════════════════════════════════════════
# edit_v5401_contrast.py — v5.40.1 patch.
# Live captures showed bg-[#0a0a0a]/80 surfaces are invisible on the
# #0a0a0a page → the stats band read as disconnected ghosts and Credits
# as a separate box. Give the borderless tier a VISIBLE subtle lift via
# the established #141414 neutral (no new accent): stats band + heatmap.
# ════════════════════════════════════════════════════════════════════
D = 'app/dashboard/page.jsx'
s = open(D).read()
pairs = [
    ('bg-[#0a0a0a]/80 backdrop-blur-xl rounded-2xl grid grid-cols-2 sm:grid-cols-4',
     'bg-[#141414]/60 rounded-2xl grid grid-cols-2 sm:grid-cols-4', 1,
     'stats band surface'),
    ('bg-[#0a0a0a]/80 backdrop-blur-xl rounded-2xl p-4 lg:col-span-2',
     'bg-[#141414]/60 rounded-2xl p-4 lg:col-span-2', 1,
     'heatmap surface'),
]
for old, new, cnt, name in pairs:
    assert s.count(old) == cnt, f'{name}: match {s.count(old)} != {cnt}'
    s = s.replace(old, new)
open(D, 'w').write(s)
print('dashboard surfaces fixed: 2')

# suite + pin assertions follow the new strings
t = open('scripts/test_v5400_dashboard_refinement.mjs').read()
t = t.replace("bg-[#0a0a0a]/80 backdrop-blur-xl rounded-2xl grid grid-cols-2 sm:grid-cols-4", "bg-[#141414]/60 rounded-2xl grid grid-cols-2 sm:grid-cols-4")
t = t.replace("'stats = one shared borderless surface'", "'stats = one shared surface (visible subtle lift, v5.40.1)'")
t = t.replace("bg-[#0a0a0a]/80 backdrop-blur-xl rounded-2xl p-4 lg:col-span-2", "bg-[#141414]/60 rounded-2xl p-4 lg:col-span-2")
t = t.replace("'heatmap = borderless glass on the wide side of the row'", "'heatmap = subtle glass on the wide side of the row'")
open('scripts/test_v5400_dashboard_refinement.mjs', 'w').write(t)
p = open('scripts/test_v5320_card_system.mjs').read()
p = p.replace("ok(D.includes('bg-[#0a0a0a]/80 backdrop-blur-xl rounded-2xl'), 'v5.40 adds the borderless tier (stats band + heatmap, no boundary)')",
              "ok(D.includes('bg-[#141414]/60 rounded-2xl'), 'v5.40 borderless tier: visible subtle lift, no boundary (v5.40.1)')")
assert 'bg-[#141414]/60 rounded-2xl' in p, 'v5320 pin not updated'
open('scripts/test_v5320_card_system.mjs', 'w').write(p)
print('suite + pin assertions updated')
