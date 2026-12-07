#!/usr/bin/env python3
# v5.50.0 — rebase test_v5440's DeleteConfirmCard pins to the rebuilt
# compact seamless card (title 'Delete chat?' + warning + right-aligned
# transparent Cancel / solid red-500 Delete).

def patch(path, pairs):
    s = open(path).read()
    for old, new in pairs:
        assert s.count(old) == 1, f'{path}: {old[:60]!r} found {s.count(old)}'
        s = s.replace(old, new)
    open(path, 'w').write(s)
    print(f'{path}: {len(pairs)} updated')

patch('scripts/test_v5440_conversation_menus.mjs', [
    ("ok(DC.includes('w-[180px] bg-[#141414] border border-[#262626] rounded-xl shadow-2xl py-1 overflow-hidden'), 'compact w-[180px] DNA container')",
     "ok(DC.includes('w-64 bg-[#141414] rounded-2xl shadow-2xl overflow-hidden') && DC.includes('{title &&') && DC.includes('{message &&'), 'compact seamless card with title/warning slots (v5.50)')"),
    ("ok(DC.includes('<IconClose size={14} className=\"text-[#737373]\" />'), 'Cancel row: X icon in the w-6 column')",
     "ok(!DC.includes('IconClose') && DC.includes('hover:bg-white/5'), 'Cancel: transparent button (v5.50)')"),
    ("ok(DC.includes('<IconTrash size={14} className=\"text-red-500\" />'), 'Delete row: trash icon, red-500')",
     "ok(DC.includes('bg-red-500 text-white text-[13px] font-semibold'), 'Delete CTA: solid red-500 (v5.50)')"),
    ("ok(DC.includes('text-red-500 hover:bg-red-500/10'), 'Delete row: danger hover')",
     "ok(DC.includes('hover:bg-red-400'), 'Delete CTA: red-400 hover (v5.50)')"),
    ("ok(!DC.includes('title='), 'no title prop — no text explaining the action')",
     "ok(DC.includes('title,'), 'title prop present — the card asks before it deletes (v5.50)')"),
])
