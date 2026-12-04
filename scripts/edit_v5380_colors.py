#!/usr/bin/env python3
# ════════════════════════════════════════════════════════════════════
# edit_v5380_colors.py — v5.38.0 two-level destructive colour system.
# References (source of truth):
#   • Ordinary Delete = Profile Danger Zone button:
#       bg-red-950/30 border-red-900/40 hover:bg-red-950/50 text-red-400
#   • High-impact confirmation = AI Settings "Clear all data" red
#       (text-red-500 = #ef4444): solid red-500 bg + white text,
#       hover red-600 (#dc2626).
# Ordinary deletes (buttons, icon buttons, text links, hovers) → Profile
# treatment. Destructive confirm dialogs → red-500. Urgent/overdue
# warning states, rename modal, NoticeCard CTA, Image-Gen card and all
# unrelated accents are NOT touched.
# ════════════════════════════════════════════════════════════════════
import re

def edit(path, *pairs):
    lines = open(path).read().split('\n')
    done = 0
    for n, old, new in pairs:
        i = n - 1
        if old not in lines[i]:
            assert new in lines[i], f'{path}:{n} missing: {old[:60]}'
            continue  # already applied (idempotent)
        lines[i] = lines[i].replace(old, new)
        done += 1
    open(path, 'w').write('\n'.join(lines))
    print(f'{path}: {done} edits')

# ── ConfirmDialog: high-impact confirmation (red-500 + white text) ──
edit('components/ConfirmDialog.jsx',
    (63, 'bg-[#FF3366]/12 border border-[#FF3366]/25', 'bg-red-500/10 border border-red-500/25'),
    (64, 'stroke="#FF3366"', 'stroke="#ef4444"'),
    (94, 'bg-[#FF3366] text-caption text-white font-semibold hover:bg-[#e62e5c]',
         'bg-red-500 text-caption text-white font-semibold hover:bg-red-600'),
)

# ── WorkspaceFiles: ordinary deletes → Profile treatment ──
edit('components/workspace/WorkspaceFiles.jsx',
    (359, "bg-[#FF3366]/15 border-[#FF3366]/40 text-[#FF3366]", 'bg-red-950/30 border-red-900/40 text-red-400'),
    (458, 'hover:text-[#FF3366]', 'hover:text-red-400'),
    (501, 'text-[#FF3366]', 'text-red-400'),
    (516, 'bg-[#FF3366] text-[11.5px] text-white font-semibold hover:bg-[#ff4d78]',
          'bg-red-950/30 border border-red-900/40 text-[11.5px] text-red-400 font-semibold hover:bg-red-950/50'),
    (524, 'hover:border-[#FF3366]/50 hover:text-[#FF3366]', 'hover:border-red-900/40 hover:text-red-400'),
)

# ── WorkspaceTasks / Documents / Projects: delete links + icon hovers ──
edit('components/workspace/WorkspaceTasks.jsx',
    (143, 'hover:text-[#FF3366]', 'hover:text-red-400'),
    (164, 'text-[#FF3366]', 'text-red-400'),
    (210, 'hover:text-[#FF3366]', 'hover:text-red-400'),
    (227, 'hover:text-[#FF3366]', 'hover:text-red-400'),
)
edit('components/workspace/WorkspaceDocuments.jsx',
    (164, 'hover:text-[#FF3366]', 'hover:text-red-400'),
)
edit('components/workspace/WorkspaceProjects.jsx',
    (216, 'hover:text-[#FF3366]', 'hover:text-red-400'),
    (256, 'hover:text-[#FF3366]', 'hover:text-red-400'),
    (264, 'hover:text-[#FF3366]', 'hover:text-red-400'),
)

# ── Chat: delete-conversation solid button → Profile treatment ──
edit('app/chat/ChatClient.jsx',
    (6720, 'bg-[#FF3366] text-caption text-white font-semibold hover:bg-[#e62e5c]',
           'bg-red-950/30 border border-red-900/40 text-caption text-red-400 font-semibold hover:bg-red-950/50'),
)

# ── Browser: clear-history + remove-bookmark hover accents ──
edit('components/BrowserApp.jsx',
    (1179, 'hover:text-[#FF3366]', 'hover:text-red-400'),
    (1262, 'hover:text-[#FF3366]', 'hover:text-red-400'),
)

print('OK — v5.38.0 destructive colours applied')
