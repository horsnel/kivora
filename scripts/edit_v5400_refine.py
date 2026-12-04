#!/usr/bin/env python3
# ════════════════════════════════════════════════════════════════════
# edit_v5400_refine.py — v5.40.0 Dashboard visual refinement.
# Composition-first on the v5.38.0 bento baseline:
#   1. Study Streak → compact single-row band (icon | label+value+best | action).
#      Gradient identity kept; ~1/3 the height; best-streak becomes secondary.
#   2. Weekly heatmap → borderless glass, given the wide side of the row;
#      labels / intensity / legend untouched.
#   3. Statistics → ONE coherent borderless surface: Goals/Saved/Chats/(Messages)
#      as aligned cells (consistent icon chip, number, secondary label) with
#      CreditPill inside the same surface (same hierarchy).
#   4. Vertical rhythm: header mb-8→mb-7, stats mb-7→mb-6, tabs mb-6→mb-5.
#   5. Skeleton mirrors the new stats band.
# Dashboard-local only; bento.jsx untouched (no shared-component risk).
# ════════════════════════════════════════════════════════════════════
D = 'app/dashboard/page.jsx'
s = open(D).read()
edits = [
    # ── 0. Imports: overview now uses only BentoLabel/BentoHeroChip (+ lists) ──
    ("import { BentoLabel, BentoHero, BentoHeroChip, BentoHeroAction, BentoTile, BentoCard, BentoList, BentoChip } from '@/components/bento'",
     "import { BentoLabel, BentoHeroChip, BentoList, BentoChip } from '@/components/bento'", 1),

    # ── 1. Header rhythm ──
    ('flex items-center justify-between gap-3 mb-8 animate-fade-up',
     'flex items-center justify-between gap-3 mb-7 animate-fade-up', 1),

    # ── 2. Overview: compact streak (replaces BentoHero) ──
    ("""        <BentoLabel>Overview</BentoLabel>
        <div className={`grid grid-cols-1 ${allTimeSessions.length > 0 ? 'lg:grid-cols-3' : ''} gap-3 mb-3`}>
          <BentoHero className={allTimeSessions.length > 0 ? 'lg:col-span-2' : ''}>
            <div className="flex justify-between items-start mb-4">
              <BentoHeroChip><IconFlame size={20} /></BentoHeroChip>
              <span className="text-[10px] font-bold text-green-400 bg-green-500/10 px-2 py-1 rounded-full border border-green-500/20 uppercase tracking-wide">
                Best {streakInfo.best}d
              </span>
            </div>
            <div className="text-[12px] text-gray-500 font-medium mb-1 uppercase tracking-wide">{t('dashboard.study_streak')}</div>
            <div className="text-xl font-bold text-white mb-4">
              {streakInfo.current > 0 && <IconFlame size={16} className="inline text-orange-400 mr-1" />}
              {streakInfo.current}d
            </div>
            <BentoHeroAction onClick={() => setTab('activity')}>{t('dashboard.tab_activity')}</BentoHeroAction>
          </BentoHero>""",
     """        <BentoLabel>Overview</BentoLabel>
        {/* v5.40.0 — compact featured band: one row = icon | label + value + best | action.
            Weekly Activity takes the wide side; best-streak is secondary inline info. */}
        <div className={`grid grid-cols-1 ${allTimeSessions.length > 0 ? 'lg:grid-cols-3' : ''} gap-3 mb-3`}>
          <div className={`bg-gradient-to-br from-[#1a1a1a] to-[#0a0a0a] rounded-2xl p-4 relative overflow-hidden flex items-center gap-3.5 ${allTimeSessions.length > 0 ? '' : 'lg:col-span-3'}`}>
            <div className="absolute -top-10 -right-10 w-32 h-32 bg-red-500/10 blur-3xl rounded-full" />
            <BentoHeroChip><IconFlame size={18} /></BentoHeroChip>
            <div className="relative flex-1 min-w-0">
              <div className="text-[10px] text-gray-500 font-medium uppercase tracking-wide">{t('dashboard.study_streak')}</div>
              <div className="flex items-baseline gap-2 mt-0.5">
                <span className="text-2xl font-bold text-white tracking-tight leading-none">
                  {streakInfo.current > 0 && <IconFlame size={14} className="inline text-orange-400 mr-0.5 -mt-1" />}
                  {streakInfo.current}d
                </span>
                <span className="text-[11px] text-gray-500">Best {streakInfo.best}d</span>
              </div>
            </div>
            <button onClick={() => setTab('activity')} className="relative shrink-0 px-3.5 py-2 bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-medium text-white rounded-lg transition-colors">
              {t('dashboard.tab_activity')}
            </button>
          </div>""", 1),

    # ── 3. Weekly heatmap → borderless, wide side of the row ──
    ('            <BentoCard>\n              <div className="flex items-center gap-2 mb-3">\n                <div className="w-6 h-6 bg-red-600/10 rounded-lg flex items-center justify-center">\n                  <IconActivity size={14} className="text-red-400" />',
     '            <div className="bg-[#0a0a0a]/80 backdrop-blur-xl rounded-2xl p-4 lg:col-span-2">\n              <div className="flex items-center gap-2 mb-2.5">\n                <div className="w-6 h-6 bg-red-600/10 rounded-lg flex items-center justify-center">\n                  <IconActivity size={14} className="text-red-400" />', 1),
    ("""                <span className="text-[9px] text-muted2">More</span>
              </div>
            </BentoCard>""",
     """                <span className="text-[9px] text-muted2">More</span>
              </div>
            </div>""", 1),

    # ── 4. Statistics: one coherent borderless surface (cells + CreditPill) ──
    ("""        {/* Compact stat tiles — the mockup's Voice/Usage split-row pattern.
            Tiles deep-link into their tabs; messages only for admins. */}
        <div className={`grid grid-cols-2 sm:grid-cols-3 ${isAdmin ? 'lg:grid-cols-5' : 'lg:grid-cols-4'} gap-3 mb-7`}>
          <BentoTile as="button" onClick={() => setTab('goals')} icon={<IconTarget size={16} />} label={goals.length} sub="Goals" />
          <BentoTile as="button" onClick={() => setTab('saved')} icon={<IconBookmark size={16} />} label={saves.length} sub={t('dashboard.saved')} />
          <BentoTile as="button" onClick={() => setTab('chats')} icon={<IconChat size={16} />} label={chats.length} sub={t('dashboard.chats')} />
          {isAdmin && (
            <BentoTile as="button" onClick={() => setTab('messages')} icon={<IconMail size={16} />} label={contactMsgs.length} sub={t('dashboard.messages')} />
          )}
          <div className="min-h-[92px] flex items-center justify-center"><CreditPill /></div>
        </div>""",
     """        {/* v5.40.0 — one coherent statistics surface: consistent icon chip,
            number typography and secondary labels; CreditPill shares the
            hierarchy instead of dangling beside it. Cells deep-link into tabs. */}
        <div className={`bg-[#0a0a0a]/80 backdrop-blur-xl rounded-2xl grid grid-cols-2 sm:grid-cols-4 ${isAdmin ? 'lg:grid-cols-5' : ''} mb-6 overflow-hidden`}>
          {[
            { key: 'goals', label: 'Goals', value: goals.length, Icon: IconTarget, tab: 'goals' },
            { key: 'saved', label: t('dashboard.saved'), value: saves.length, Icon: IconBookmark, tab: 'saved' },
            { key: 'chats', label: t('dashboard.chats'), value: chats.length, Icon: IconChat, tab: 'chats' },
            ...(isAdmin ? [{ key: 'messages', label: t('dashboard.messages'), value: contactMsgs.length, Icon: IconMail, tab: 'messages' }] : []),
          ].map(stat => (
            <button key={stat.key} onClick={() => setTab(stat.tab)}
              className="flex flex-col items-center justify-center gap-1.5 py-4 px-3 min-h-[86px] hover:bg-white/[0.04] active:bg-white/[0.06] transition-colors cursor-pointer">
              <div className="w-8 h-8 rounded-full bg-[#161616] flex items-center justify-center text-gray-400">
                <stat.Icon size={14} />
              </div>
              <div className="text-xl font-semibold text-white tracking-tight leading-none">{stat.value}</div>
              <div className="text-[11px] text-gray-500">{stat.label}</div>
            </button>
          ))}
          <div className="min-h-[86px] flex items-center justify-center"><CreditPill /></div>
        </div>""", 1),

    # ── 5. Tabs: same glass control, tighter link to content ──
    ('bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 p-1 rounded-2xl mb-6 overflow-x-auto scrollbar-hide shadow-lg',
     'bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 p-1 rounded-2xl mb-5 overflow-x-auto scrollbar-hide shadow-lg', 1),

    # ── 6. Skeleton mirrors the new composition ──
    ("""        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-7">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="skeleton border border-white/5 rounded-3xl px-4 py-3 text-center">
              <div className="skeleton w-8 h-5 rounded mx-auto mb-1.5" />
              <div className="skeleton w-12 h-3 rounded mx-auto" />
            </div>
          ))}
        </div>""",
     """        <div className="skeleton rounded-2xl h-[86px] mb-6" />""", 1),
]
applied = 0
for old, new, cnt in edits:
    assert s.count(old) == cnt, f'match {s.count(old)} != {cnt}: {old[:80]!r}'
    s = s.replace(old, new)
    applied += 1
open(D, 'w').write(s)
print(f'{D}: {applied} block edits applied')

# bento.jsx must be untouched this time
import subprocess
diff = subprocess.run(['git', 'diff', '--stat', 'components/bento.jsx'], capture_output=True, text=True).stdout
assert diff.strip() == '', f'bento.jsx changed?! {diff}'
print('components/bento.jsx: untouched ✓')
print('OK — v5.40.0 refinement applied')
