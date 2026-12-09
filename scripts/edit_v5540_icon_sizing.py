#!/usr/bin/env python3
# ════════════════════════════════════════════════════════════════════
# edit_v5540_icon_sizing.py — v5.54.0
#   Icon sizing audit fix. The conversation-history pin/star indicators
#   were 10px inline SVGs in a text-[14px] row (nav rows carry 20px,
#   menu rows 14px) — undersized and baseline-nudged (-mt-0.5), so they
#   sat misaligned. Bumped to 14px (matches the row's text scale) and
#   aligned with align-middle. The audit cleared every other ≤12px
#   glyph: they live inside 9-11px chips/badges at their own scale
#   (deploy-failed dots, plan locks, model-tile checkmarks, chevrons).
# ════════════════════════════════════════════════════════════════════

def edit(path, pairs):
    s = open(path).read()
    n = 0
    for old, new, cnt in pairs:
        c = s.count(old)
        assert c == cnt, f'{path}: match {c} != {cnt} for {old[:70]!r}'
        s = s.replace(old, new)
        n += 1
    open(path, 'w').write(s)
    print(f'{path}: {n}/{len(pairs)} edits applied')

edit('app/chat/ChatClient.jsx', [
    # 1. pin indicator 10 → 14
    ('<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="inline-block mr-1 -mt-0.5 text-gray-500 shrink-0" aria-hidden="true">',
     '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="inline-block mr-1 align-middle text-gray-500 shrink-0" aria-hidden="true">', 1),
    # 2. star indicator 10 → 14
    ('<svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor" className="inline-block mr-1 -mt-0.5 text-gray-500 shrink-0" aria-hidden="true">',
     '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" className="inline-block mr-1 align-middle text-gray-500 shrink-0" aria-hidden="true">', 1),
])

print('v5.54.0 transform complete')
