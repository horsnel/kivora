#!/usr/bin/env python3
# ════════════════════════════════════════════════════════════════════
# edit_v5410_design_system_p2.py — phase 2: workspace hybrid sheets,
# chat pops, slide-in drawers, dialog shells, card geometry, config dedup.
# ════════════════════════════════════════════════════════════════════
def edit(path, pairs):
    s = open(path).read()
    for old, new, cnt in pairs:
        c = s.count(old)
        assert c == cnt, f'{path}: match {c} != {cnt} for {old[:70]!r}'
        s = s.replace(old, new)
    open(path, 'w').write(s)
    print(f'{path}: {len(pairs)} edits OK')

# ── D. Workspace hybrid sheet-modals: mobile = Ghost Sheet, desktop = dialog ──
HYBRID_WRAPPER = ('absolute inset-0 z-30 flex items-end sm:items-center justify-center bg-black/70 p-0 sm:p-4',
                  'absolute inset-0 z-30 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-[2px] p-0 sm:p-4', 1)
HYBRID_CARD = ('w-full sm:max-w-[400px] max-h-[88%] overflow-y-auto bg-[#141414] border border-[#2a2a2a] rounded-t-2xl sm:rounded-2xl p-4 shadow-2xl shadow-black/60',
               'w-full sm:max-w-[400px] max-h-[88%] overflow-y-auto p-4 sm:bg-[#141414] sm:border sm:border-[#2a2a2a] sm:rounded-2xl sm:shadow-2xl sm:shadow-black/60', 1)
edit('components/workspace/WorkspaceTasks.jsx', [HYBRID_WRAPPER, HYBRID_CARD])
edit('components/workspace/WorkspaceProjects.jsx', [HYBRID_WRAPPER, HYBRID_CARD])

# workspace confirm dialogs: standard padding tier (p-4 → p-5)
DIALOG_WS = ('w-full max-w-[340px] bg-[#141414] border border-[#2a2a2a] rounded-2xl p-4 shadow-2xl shadow-black/60',
             'w-full max-w-[340px] bg-[#141414] border border-[#2a2a2a] rounded-2xl p-5 shadow-2xl shadow-black/60', 1)
edit('components/workspace/WorkspaceFiles.jsx', [DIALOG_WS])
edit('components/workspace/WorkspaceDocuments.jsx', [DIALOG_WS])

# ── E. ChatClient: history drawer, pop cards, auth dialog surface ──
edit('app/chat/ChatClient.jsx', [
    # slide-in history drawer: border → entering-edge shadow
    ('h-full w-[88%] max-w-[400px] lg:w-72 lg:max-w-none bg-[#0f0f0f] border-r border-[#181818] flex flex-col',
     'h-full w-[88%] max-w-[400px] lg:w-72 lg:max-w-none bg-[#0f0f0f] ghost-enter-shadow-left flex flex-col', 1),
    # bubble action card → borderless pop
    ('hush-pop fixed z-[999] w-[224px] bg-[#161616] border border-white/10 rounded-2xl shadow-2xl overflow-hidden',
     'hush-pop fixed z-[999] w-[224px] bg-[#1a1a1a] rounded-2xl shadow-[0_16px_48px_rgba(0,0,0,0.6)] overflow-hidden', 1),
    # quota card → borderless pop
    ('fixed z-[999] w-80 bg-[#1e1e1e] border border-[#333333] rounded-xl p-4 shadow-xl text-sm text-[#d4d4d4]',
     'fixed z-[999] w-80 bg-[#1e1e1e] rounded-xl p-4 shadow-2xl text-sm text-[#d4d4d4]', 1),
    # auth/upgrade dialog → canonical dialog surface family
    ('w-full max-w-[380px] bg-[#111] border border-[#262626] rounded-2xl p-6 sm:p-8 shadow-2xl text-center',
     'w-full max-w-[380px] bg-[#141414] border border-[#2a2a2a] rounded-2xl p-6 sm:p-8 shadow-2xl text-center', 1),
])

# ── F. Slide-ins + pops across shared components ──
edit('components/VoiceSettings.jsx', [
    # right drawer: border → entering-edge shadow
    ('bg-[var(--bg)] border-l border-[var(--border)]', 'bg-[var(--bg)] ghost-enter-shadow-right', 1),
    # selects → borderless pops (3 copies)
    ('rounded-lg bg-[var(--surface)] border border-[var(--border)] shadow-xl z-10 max-h-48',
     'rounded-lg bg-[var(--surface)] shadow-xl z-10 max-h-48', 3),
])
edit('components/InstallPrompt.jsx', [
    ('bg-[#141414] border border-white/[0.1] rounded-2xl shadow-2xl p-4',
     'bg-[#141414] rounded-2xl shadow-2xl p-4', 1),
])
edit('components/OutputMenu.jsx', [
    ('w-52 bg-[#1a1a1a] border border-[#2a2a2a] rounded-2xl shadow-2xl py-1.5 z-50 animate-scale-in overflow-hidden',
     'w-52 bg-[#1a1a1a] rounded-2xl shadow-2xl py-1.5 z-50 animate-scale-in overflow-hidden', 1),
])
edit('components/Select.jsx', [
    ('bg-[#141414] border border-[#262626] rounded-xl overflow-hidden shadow-2xl animate-scale-in z-50',
     'bg-[#1a1a1a] rounded-xl overflow-hidden shadow-2xl animate-scale-in z-50', 1),
])
edit('app/research/page.jsx', [
    ('hush-pop fixed z-[999] min-w-[148px] bg-[#141414] border border-[#2a2a2a] rounded-xl shadow-2xl overflow-hidden',
     'hush-pop fixed z-[999] min-w-[148px] bg-[#1a1a1a] rounded-xl shadow-2xl overflow-hidden', 1),
])

# ── G. Dialog shells → canonical family (#141414 / #2a2a2a / rounded-2xl) ──
edit('app/dashboard/page.jsx', [
    ('bg-[#0c0c0c] border border-white/10 rounded-3xl w-full max-w-lg max-h-[85vh] overflow-y-auto animate-scale-in shadow-2xl',
     'bg-[#141414] border border-[#2a2a2a] rounded-2xl w-full max-w-lg max-h-[85vh] overflow-y-auto animate-scale-in shadow-2xl', 1),
    # activity range selector → small-tier radius (12px)
    ('flex gap-1 bg-[#141414] border border-[#262626] p-1 rounded-lg',
     'flex gap-1 bg-[#141414] border border-[#262626] p-1 rounded-xl', 1),
])
edit('app/colab/ColabClient.jsx', [
    ('w-full max-w-md bg-[#141414] border border-[#262626] rounded-2xl p-6 shadow-2xl',
     'w-full max-w-md bg-[#141414] border border-[#2a2a2a] rounded-2xl p-6 shadow-2xl', 1),
])

# ── H. Card geometry: one content-card archetype per tier ──
edit('app/community/page.jsx', [
    # feed post card: rounded-xl → rounded-2xl (matches SinglePostView article)
    ('bg-[#141414] border border-white/[0.06] rounded-xl p-6 mb-4',
     'bg-[#141414] border border-white/[0.06] rounded-2xl p-6 mb-4', 1),
])
edit('app/study/StudyClient.jsx', [
    # large content card: p-7 out of scale → standard large tier (16px/24px)
    ('bg-[#141414] rounded-xl p-7', 'bg-[#141414] rounded-2xl p-6', 1),
])

# ── I. Config dedup: stale tailwind .ts + conflicting postcss .mjs ──
for f in ['tailwind.config.ts', 'postcss.config.mjs']:
    if os.path.exists(f):
        os.remove(f)
        print(f'deleted {f}')
print('phase 2 complete')
