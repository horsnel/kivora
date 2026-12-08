#!/usr/bin/env python3
# v5.51.0 — rebase three suite pins:
#   v5350: ghost backdrop count 4 → 5 (Memory Summary sheet joins)
#   v5460: dots icon retired from profile cards (v5.49) — the ONE legit
#          use now is the Memory Summary more-horizontal trigger (v5.51)
#   v53060: import tail grew by the three memory icons

def patch(path, pairs):
    s = open(path).read()
    for old, new in pairs:
        assert s.count(old) == 1, f'{path}: {old[:60]!r} found {s.count(old)}'
        s = s.replace(old, new)
    open(path, 'w').write(s)
    print(f'{path}: {len(pairs)} updated')

patch('scripts/test_v5350_sheet.mjs', [
    ("ok((C.match(/className=\"chat-sheet-backdrop\"/g) || []).length === 4, 'all four menus gained the Ghost backdrop element (v5.48: Add C",
     "ok((C.match(/className=\"chat-sheet-backdrop\"/g) || []).length === 5, 'all five menus gained the Ghost backdrop element (v5.48: Add Context; v5.51: Memory Summary'"),
])

patch('scripts/test_v5460_sidebar_dna.mjs', [
    ("ok((NB.match(/IconDotsHorizontal/g) || []).length === 0 && (CC.match(/IconDotsHorizontal/g) || []).length === 0, 'dots icon retired with the profile cards (v5.49)')",
     "ok((NB.match(/IconDotsHorizontal/g) || []).length === 0 && (CC.match(/<IconDotsHorizontal size={14} strokeWidth=\\{2\\.2\\} \\/>/g) || []).length === 1, 'dots retired from the profile cards (v5.49); the single use is the Memory Summary sheet trigger (v5.51)')"),
])

patch('scripts/test_v53060_artifacts_edit_menu.mjs', [
    ("cc.includes('IconEdit, IconShare, IconClock, IconTrash, IconPanelsTopLeft, IconBlocks }')",
     "cc.includes('IconEdit, IconShare, IconClock, IconTrash, IconPanelsTopLeft, IconBlocks, IconDotsHorizontal, IconRefreshCw, IconInfo }')"),
])
