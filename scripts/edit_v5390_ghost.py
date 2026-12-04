#!/usr/bin/env python3
# ════════════════════════════════════════════════════════════════════
# edit_v5390_ghost.py — v5.39.0 Dashboard 80/20 Ghost + Borderless.
# 80% GHOST: stat tiles, tab bar, simple stats (tools + activity),
#   subject chips, lists (saved/chats/messages), goals empty state,
#   skeletons — content directly on the page, hierarchy via
#   typography/spacing/hairlines.
# 20% BORDERLESS: study-streak hero (restrained), weekly heatmap,
#   goal cards, tool breakdown, category breakdown, recent sessions —
#   glass surface kept, visible border + heavy shadow dropped.
# bento.jsx gains controlled variants; DEFAULT strings stay
# byte-identical so Profile/AI-Settings vocabulary is untouched.
# ════════════════════════════════════════════════════════════════════

def edit(path, *pairs):
    lines = open(path).read().split('\n')
    done = 0
    for n, old, new in pairs:
        i = n - 1
        if old not in lines[i]:
            assert new in lines[i], f'{path}:{n} missing: {old[:70]}'
            continue  # idempotent
        assert lines[i].count(old) == 1, f'{path}:{n} ambiguous: {old[:60]}'
        lines[i] = lines[i].replace(old, new)
        done += 1
    open(path, 'w').write('\n'.join(lines))
    print(f'{path}: {done} edits')

# ── bento.jsx: controlled variants (defaults unchanged) ──────────────
bento = open('components/bento.jsx').read()
# BentoHero: variant='restrained' → borderless tier (glass gradient kept,
# visible boundary + heavy depth dropped). Default branch = byte-identical.
bento = bento.replace("""export function BentoHero({ children, className = '' }) {
  return (
    <div className={`bg-gradient-to-br from-[#1a1a1a] to-[#0a0a0a] border border-white/10 rounded-3xl p-5 shadow-2xl relative overflow-hidden ${className}`}>
      <div className="absolute -top-10 -right-10 w-32 h-32 bg-red-500/10 blur-3xl rounded-full" />
      {children}
    </div>
  )
}""", """export function BentoHero({ children, className = '', variant = 'glass' }) {
  // v5.39.0 — 'restrained': borderless tier. Default = the untouched glass hero.
  const surface = variant === 'restrained'
    ? `bg-gradient-to-br from-[#1a1a1a] to-[#0a0a0a] rounded-3xl p-5 shadow-lg relative overflow-hidden ${className}`
    : `bg-gradient-to-br from-[#1a1a1a] to-[#0a0a0a] border border-white/10 rounded-3xl p-5 shadow-2xl relative overflow-hidden ${className}`
  return (
    <div className={surface}>
      <div className="absolute -top-10 -right-10 w-32 h-32 bg-red-500/10 blur-3xl rounded-full" />
      {children}
    </div>
  )
}""")

# BentoTile ghost variant
bento = open('components/bento.jsx').read()
bento = bento.replace(
    "export function BentoTile({ icon, label, sub, onClick, className = '', as = 'div' }) {",
    "export function BentoTile({ icon, label, sub, onClick, className = '', as = 'div', ghost = false }) {")
bento = bento.replace(
    """  const cls = `bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 rounded-3xl p-4 flex flex-col items-center justify-center gap-2 shadow-lg ${onClick ? 'hover:bg-[#111] active:bg-[#161616] cursor-pointer' : ''} transition-colors ${className}`""",
    """  // v5.39.0 — ghost tier: simple statistics sit directly on the page
  // (tap target + hover affordance kept, surface removed). Default = glass.
  const cls = ghost
    ? `p-4 flex flex-col items-center justify-center gap-2 rounded-3xl ${onClick ? 'hover:bg-white/[0.04] active:bg-white/[0.06] cursor-pointer' : ''} transition-colors ${className}`
    : `bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 rounded-3xl p-4 flex flex-col items-center justify-center gap-2 shadow-lg ${onClick ? 'hover:bg-[#111] active:bg-[#161616] cursor-pointer' : ''} transition-colors ${className}`""")
# BentoCard variants
bento = bento.replace(
    """export function BentoCard({ children, className = '' }) {
  return (
    <div className={`bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 rounded-3xl p-5 shadow-lg ${className}`}>
      {children}
    </div>
  )
}""",
    """export function BentoCard({ children, className = '', variant = 'glass' }) {
  // v5.39.0 — 'borderless': subtle surface, no visible boundary, no depth.
  const cls = variant === 'borderless'
    ? `bg-[#0a0a0a]/80 backdrop-blur-xl rounded-3xl p-5 ${className}`
    : `bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 rounded-3xl p-5 shadow-lg ${className}`
  return (
    <div className={cls}>
      {children}
    </div>
  )
}""")
# BentoList variants
bento = bento.replace(
    """export function BentoList({ children, className = '' }) {
  return (
    <div className={`bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 rounded-3xl overflow-hidden shadow-2xl ${className}`}>
      {children}
    </div>
  )
}""",
    """export function BentoList({ children, className = '', variant = 'glass' }) {
  // v5.39.0 — 'ghost': simple lists sit on the page; rows keep their own
  // hairline dividers and hover states. Default = glass container.
  if (variant === 'ghost') {
    return <div className={className}>{children}</div>
  }
  return (
    <div className={`bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 rounded-3xl overflow-hidden shadow-2xl ${className}`}>
      {children}
    </div>
  )
}""")
assert "if (variant === 'ghost')" in bento, 'BentoList ghost branch missing'
assert "hover:bg-white/[0.04]" in bento, 'BentoTile ghost hover missing'
assert bento.count('bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 rounded-3xl overflow-hidden shadow-2xl') == 1, 'BentoList default changed'
assert bento.count('bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 rounded-3xl p-4 flex flex-col') == 1, 'BentoTile default changed'
assert bento.count('bg-gradient-to-br from-[#1a1a1a] to-[#0a0a0a] border border-white/10 rounded-3xl p-5 shadow-2xl relative overflow-hidden') == 1, 'BentoHero default changed'
open('components/bento.jsx', 'w').write(bento)
print('components/bento.jsx: variants added (defaults unchanged)')

# ── dashboard/page.jsx: inline 80/20 treatment ───────────────────────
edit('app/dashboard/page.jsx',
    (511, '<BentoHero className={', '<BentoHero variant="restrained" className={'),
    (527, '<BentoCard>', '<BentoCard variant="borderless">'),
    (572, 'sub="Goals" />', 'sub="Goals" ghost />'),
    (573, "sub={t('dashboard.saved')} />", "sub={t('dashboard.saved')} ghost />"),
    (574, "sub={t('dashboard.chats')} />", "sub={t('dashboard.chats')} ghost />"),
    (576, "sub={t('dashboard.messages')} />", "sub={t('dashboard.messages')} ghost />"),
    (582, 'flex gap-1 bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 p-1 rounded-2xl mb-6 overflow-x-auto scrollbar-hide shadow-lg',
          'flex gap-1 p-1 rounded-2xl mb-6 overflow-x-auto scrollbar-hide'),
    (621, 'bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 rounded-3xl p-8 text-center shadow-lg',
          'p-8 text-center'),
    (642, 'bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 rounded-3xl overflow-hidden shadow-lg',
          'bg-[#0a0a0a]/80 backdrop-blur-xl rounded-3xl overflow-hidden'),
    (876, 'bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 rounded-3xl p-4 shadow-lg',
          'p-4'),
    (891, 'bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 rounded-3xl p-5 shadow-lg',
          'bg-[#0a0a0a]/80 backdrop-blur-xl rounded-3xl p-5'),
    (931, '<BentoList>', '<BentoList variant="ghost">'),
    (960, '<BentoList>', '<BentoList variant="ghost">'),
    (992, '<BentoList>', '<BentoList variant="ghost">'),
    # activity stats ×3 → ghost; categories + recent sessions → borderless; subjects → ghost
    (1066, 'bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 rounded-3xl p-5 shadow-lg', 'p-5'),
    (1075, 'bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 rounded-3xl p-5 shadow-lg', 'p-5'),
    (1084, 'bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 rounded-3xl p-5 shadow-lg', 'p-5'),
    (1099, 'bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 rounded-3xl p-5 shadow-lg',
           'bg-[#0a0a0a]/80 backdrop-blur-xl rounded-3xl p-5'),
    (1125, 'bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 rounded-3xl p-5 shadow-lg', 'p-5'),
    (1140, 'bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 rounded-3xl p-5 shadow-lg',
           'bg-[#0a0a0a]/80 backdrop-blur-xl rounded-3xl p-5'),
)
# Skeletons: strip borders (global, unique pattern)
s = open('app/dashboard/page.jsx').read()
n_skel = s.count('skeleton border border-white/5 rounded-3xl')
s = s.replace('skeleton border border-white/5 rounded-3xl', 'skeleton rounded-3xl')
s = s.replace('skeleton border border-white/5 p-1 rounded-2xl', 'skeleton p-1 rounded-2xl')
# v5.39 render header comment
s = s.replace(
    "        {/* v5.34.0 — Bento overview (the AI Settings composition):",
    "        {/* v5.39.0 — 80/20 Ghost + Borderless: most content sits directly on the page (ghost);\n            only genuinely complex/featured modules keep a subtle glass surface (borderless). */}\n        {/* v5.34.0 — Bento overview (the AI Settings composition):")
open('app/dashboard/page.jsx', 'w').write(s)
print(f'app/dashboard/page.jsx: skeletons + header ({n_skel} skeleton borders stripped)')
print('OK — v5.39.0 ghost/borderless applied')
