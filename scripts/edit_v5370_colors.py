#!/usr/bin/env python3
# ════════════════════════════════════════════════════════════════════
# edit_v5370_colors.py — v5.37.0 global colour standardisation.
# FF3366 (AI/Creator pink-red) is removed from general use:
#   • Research Red #f87171 → contextual accent in Research, Workspace,
#     Browser (incl. DevToolsDock, StartPage accents, reader links,
#     error-page UI) and the terminal's workspace surfaces.
#   • System Red #dc2626 → brand identity (logo/wordmark marks), primary
#     actions (notice CTA, feedback toast, rename modal, community brand),
#     keyboard focus rings.
#   • Danger Red #ef4444 → destructive/warning (delete/purge/trash/
#     urgent/overdue, confirm dialog).
#   • Neutral greys → decorative accents (scrollbar hover, streaming
#     caret glow, markdown blockquote bar, menu hovers, tool badge chips,
#     usage meter, attachment thumb hover, suggestion icon).
#   • PROTECTED: the Image Generation card + its frame/aurora/sweep
#     animations keep #FF3366 untouched (approved exception).
# Per-line semantic classification, full change log, count-checked.
# ════════════════════════════════════════════════════════════════════
import re, sys

LOG = []
def sub_line(line, pairs):
    out = line
    for old, new in pairs:
        out = out.replace(old, new)
    return out

def process(path, classify):
    lines = open(path).read().split('\n')
    changed = 0
    for i, line in enumerate(lines):
        if not re.search(r'#ff3366|255, ?51, ?102|255 51 102|#ff4d78|#e62e5c|#ff7a45|#FF6B6B', line, re.I):
            continue
        role = classify(i + 1, line, '\n'.join(lines[max(0, i-3):i]))
        if role == 'skip':
            continue
        new = role[1](line) if callable(role[1]) else role[1]
        if new != line:
            lines[i] = new
            changed += 1
            LOG.append(f'{path}:{i+1} [{role[0]}]')
    open(path, 'w').write('\n'.join(lines))
    return changed

R_RES = ('research', lambda l: sub_line(l, [
    ('#FF3366', '#f87171'), ('#ff3366', '#f87171'), ('#ff4d78', '#ef4444'),
    ('rgba(255, 51, 102', 'rgba(248, 113, 113'), ('rgba(255,51,102', 'rgba(248,113,113')]))
R_SYS = ('system', lambda l: sub_line(l, [
    ('#FF3366', '#dc2626'), ('#ff3366', '#dc2626'), ('#ff7a45', '#ef4444'),
    ('#FF6B6B', '#ef4444'), ('hover:bg-[#e62e5c]', 'hover:bg-[#b91c1c]'), ('hover:bg-[#ff4d78]', 'hover:bg-[#ef4444]'),
    ('rgba(255, 51, 102', 'rgba(220, 38, 38'), ('rgba(255,51,102', 'rgba(220,38,38')]))
R_DANGER = ('danger', lambda l: sub_line(l, [
    ('#FF3366', '#ef4444'), ('#ff3366', '#ef4444'), ('hover:bg-[#e62e5c]', 'hover:bg-[#dc2626]'), ('hover:bg-[#ff4d78]', 'hover:bg-[#dc2626]')]))
R_NEUTRAL = ('neutral', lambda l: sub_line(l, [
    ('hover:bg-[#FF3366]/15 hover:text-[#FF3366] hover:border-[#FF3366]/30', 'hover:bg-white/[0.08] hover:text-white hover:border-white/[0.15]'),
    ('hover:bg-[#FF3366]/[0.07]', 'hover:bg-white/[0.06]'),
    ('group-hover/thumb:border-[#FF3366]/50', 'group-hover/thumb:border-white/25'),
    ('bg-[#FF3366]/10 border border-[#FF3366]/25', 'bg-white/[0.06] border border-white/[0.10]'),
    ('bg-[#FF3366]/12 border border-[#FF3366]/25 flex items-center justify-center shrink-0 text-[#FF3366]', 'bg-white/[0.06] border border-white/[0.10] flex items-center justify-center shrink-0 text-[#a3a3a3]'),
    ('text-[#FF3366]', 'text-[#a3a3a3]'),
    ('rgba(255, 51, 102, 0.45)', 'rgba(255, 255, 255, 0.18)'),
    ('rgba(255, 51, 102, 0.16)', 'rgba(255, 255, 255, 0.16)'),
    ('rgba(255, 51, 102, 0.7)', 'rgba(255, 255, 255, 0.5)'),
    ('rgba(255, 51, 102, 0.28)', 'rgba(255, 255, 255, 0.14)'),
    ('rgba(255, 51, 102, 0.22)', 'rgba(255, 255, 255, 0.12)'),
    ('rgba(255, 51, 102, 0)', 'rgba(255, 255, 255, 0)')]))

DANGER_RE = re.compile(r'delete|Delete|purge|trash|urgent|overdue|due_date\s*<|\.filter\(', re.I)

# ── ChatClient ──
def chat(n, line, prev):
    if 420 <= n <= 462 or 4510 <= n <= 4532 or 4723 <= n <= 4780:
        return ('skip', line)  # protected Image Generation surfaces
    if n == 3670:
        return ('neutral', sub_line(line, [('text-[#FF3366]', 'text-[#737373]')]))
    if n == 5110:
        return ('neutral', sub_line(line, [('group-hover/thumb:border-[#FF3366]/50', 'group-hover/thumb:border-white/25')]))
    if n == 6508:
        return ('neutral', sub_line(line, [('hover:bg-[#FF3366]/15 hover:text-[#FF3366] hover:border-[#FF3366]/30', 'hover:bg-white/[0.08] hover:text-white hover:border-white/[0.15]')]))
    if n == 6604:
        return ('neutral', sub_line(line, [('bg-[#FF3366]', 'bg-white/[0.30]')]))
    if n == 6629 or n == 6668:
        return ('system', sub_line(line, [('#FF3366', '#dc2626'), ('hover:bg-[#e62e5c]', 'hover:bg-[#b91c1c]')]))  # rename modal = primary action
    if n == 6720:
        return ('danger', sub_line(line, [('#FF3366', '#ef4444'), ('hover:bg-[#e62e5c]', 'hover:bg-[#dc2626]')]))  # delete session
    if n == 4288:
        return R_RES
    return ('skip', line)  # tint data line 123 stays (unused data field)

total = process('app/chat/ChatClient.jsx', chat)

# ── globals.css ──
def gcss(n, line, prev):
    if n == 255 or n in (1836, 1837) or n in (1859, 1860):
        return ('neutral', sub_line(line, [
            ('rgba(255, 51, 102, 0.45)', 'rgba(255, 255, 255, 0.18)'),
            ('rgba(255, 51, 102, 0.16)', 'rgba(255, 255, 255, 0.16)'),
            ('rgba(255, 51, 102, 0.7)', 'rgba(255, 255, 255, 0.5)'),
            ('rgba(255, 51, 102, 0.28)', 'rgba(255, 255, 255, 0.14)'),
            ('rgba(255, 51, 102, 0.22)', 'rgba(255, 255, 255, 0.12)'),
            ('rgba(255, 51, 102, 0)', 'rgba(255, 255, 255, 0)')]))
    if n in (1896, 1897):
        return ('skip', line)  # image-gen pulse (verified imageGen* keyframes)
    if 1900 <= n <= 1915:
        return ('skip', line)  # image-gen aurora + sweep (protected)
    if n == 1968:
        return ('neutral', sub_line(line, [('#FF3366', '#404040')]))
    if n == 1995:
        return ('system', sub_line(line, [('#FF3366', '#dc2626')]))  # :focus-visible brand ring
    return ('skip', line)

total += process('app/globals.css', gcss)

# ── Research ──
total += process('app/research/page.jsx', lambda n, l, p: R_RES if n == 249 else ('skip', l))

# ── Browser ──
def browser(n, line, prev):
    if 'M16 4L6 24L16 18Z' in line or 'M16 4L26 24L16 18Z' in line:
        return ('system', sub_line(line, [('#FF3366', '#dc2626')]))  # Kivora K-mark
    return R_RES
total += process('components/BrowserApp.jsx', browser)

def startpage(n, line, prev):
    if n in (45, 46, 52):
        return ('system', sub_line(line, [('#FF3366', '#dc2626'), ('rgba(255, 51, 102', 'rgba(220, 38, 38')]))  # hero logo + wordmark
    return R_RES
total += process('components/browser/StartPage.jsx', startpage)
total += process('components/browser/DevToolsDock.jsx', lambda n, l, p: R_RES)
total += process('app/api/browser/proxy/route.js', lambda n, l, p: R_RES)

# ── Brand surfaces ──
total += process('app/community/page.jsx', lambda n, l, p: R_SYS)
total += process('components/FeedbackToast.jsx', lambda n, l, p: R_SYS)

# ── Shared chat components ──
def notice(n, line, prev):
    if n == 68:
        return ('neutral', sub_line(line, [('bg-[#FF3366]/12 border border-[#FF3366]/25 flex items-center justify-center shrink-0 text-[#FF3366]', 'bg-white/[0.06] border border-white/[0.10] flex items-center justify-center shrink-0 text-[#a3a3a3]')]))
    return ('system', sub_line(line, [('#FF3366', '#dc2626'), ('hover:bg-[#e62e5c]', 'hover:bg-[#b91c1c]')]))  # CTA
total += process('components/NoticeCard.jsx', notice)
total += process('components/chat/AIActionCard.jsx', lambda n, l, p: ('neutral', sub_line(l, [
    ('bg-[#FF3366]/10 border border-[#FF3366]/25', 'bg-white/[0.06] border border-white/[0.10]'), ('text-[#FF3366]', 'text-[#a3a3a3]')])))
total += process('components/OutputMenu.jsx', lambda n, l, p: ('neutral', sub_line(l, [
    ('hover:bg-[#FF3366]/[0.07]', 'hover:bg-white/[0.06]'), ('hover:border-[#FF3366]/60', 'hover:border-white/25'), ('text-[#FF3366]', 'text-white')])))
total += process('components/ConfirmDialog.jsx', lambda n, l, p: R_DANGER)  # destructive confirmations

# ── Terminal workspace surfaces (workspace context) ──
total += process('components/chat/TerminalWorkspace.jsx', lambda n, l, p: R_RES)

# ── Workspace ──
def workspace(n, line, prev):
    if DANGER_RE.search(line):
        return R_DANGER
    return R_RES
for f in ['WorkspaceShell', 'WorkspaceHome', 'WorkspaceFiles', 'WorkspaceTasks', 'WorkspaceDocuments', 'WorkspaceProjects', 'WorkspacePlanner']:
    total += process(f'components/workspace/{f}.jsx', workspace)
total += process('components/workspace/FilePreview.jsx', lambda n, l, p: R_DANGER if DANGER_RE.search(l) else R_RES)

print(f'OK — {total} lines changed')
for x in LOG:
    print(' ', x)
