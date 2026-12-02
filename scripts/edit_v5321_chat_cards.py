#!/usr/bin/env python3
# ════════════════════════════════════════════════════════════════════
# edit_v5321_chat_cards.py — v5.32.1: chat content blocks go borderless
# (Tier 3 feed/interactive: bg-[#0c0c0c] rounded-2xl, subtle content
# shadow). Accent-framed artifacts, modals, popovers, menus, the
# composer and all functionality are untouched. Count-asserted.
# ════════════════════════════════════════════════════════════════════
import sys

CARD = 'bg-[#0c0c0c] rounded-2xl'
SH = 'shadow-lg shadow-black/40'

def apply(path, edits):
    s = open(path).read()
    for old, new, want in edits:
        n = s.count(old)
        if n != want:
            print(f'FAIL {path}: {n} (want {want}) :: {old[:70]}')
            sys.exit(1)
        s = s.replace(old, new)
    open(path, 'w').write(s)
    print(f'OK {path}: {sum(w for _, _, w in edits)} replacements')

apply('app/chat/ChatClient.jsx', [
    # reasoning block (longest pattern first)
    (f'turn show bg-[#141414] border border-white/10 rounded-2xl overflow-hidden w-full',
     f'turn show {CARD} overflow-hidden w-full {SH}', 1),
    # task board block
    (f'bg-[#141414] border border-white/10 rounded-2xl p-4', f'{CARD} p-4 {SH}', 1),
    # artifact preview block (nested header border-b stays, per section 10)
    (f'bg-[#141414] border border-white/10 rounded-2xl overflow-hidden', f'{CARD} overflow-hidden {SH}', 1),
    # user bubble: borderless, keeps its fill + tail radius
    ('bg-white/[0.04] text-[#e2e2e2] text-[14px] border border-white/[0.06] rounded-tr-sm',
     'bg-white/[0.04] text-[#e2e2e2] text-[14px] rounded-tr-sm', 1),
])

apply('components/ChatNoticeCard.jsx', [
    (f'turn show bg-[#141414] border border-white/10 rounded-2xl p-4 mt-1 max-w-full',
     f'turn show {CARD} p-4 mt-1 max-w-full {SH}', 1),
])

print('v5.32.1 edits applied')
