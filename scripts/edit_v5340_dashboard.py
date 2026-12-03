#!/usr/bin/env python3
# ════════════════════════════════════════════════════════════════════
# edit_v5340_dashboard.py — v5.34.0: the Dashboard adopts the AI
# Settings bento + glassmorphism system (brief §2): featured hero,
# compact stat tiles, glass list containers with divided rows, glass
# tab bar. Every feature, action and data path is preserved verbatim;
# only containers, hierarchy and surfaces change. Count-checked.
# ════════════════════════════════════════════════════════════════════
import sys

F = 'app/dashboard/page.jsx'
s = open(F).read()

def rep(old, new, want=1):
    global s
    n = s.count(old)
    if n != want:
        print(f'FAIL: {n} (want {want}) :: {old[:76]}')
        sys.exit(1)
    s = s.replace(old, new)

# ── 1. import the shared bento system ──
rep("""import InstallPrompt from '@/components/InstallPrompt'""",
    """import InstallPrompt from '@/components/InstallPrompt'
import { BentoLabel, BentoHero, BentoHeroChip, BentoHeroAction, BentoTile, BentoCard, BentoList, BentoChip } from '@/components/bento'""")

# ── 2. header scale — the AI Settings header pattern ──
rep("""          <h1 className="font-semibold text-headline tracking-tight">{t('dashboard.title')}</h1>""",
    """          <h1 className="text-3xl font-semibold text-white tracking-tight">{t('dashboard.title')}</h1>""")

# ── 3. overview: uniform stat grid + separate streak/heatmap grid
#        → bento hero row + compact tile row ──
rep("""        {/* Stats — credits tile (CreditPill) sits alongside the counters.
            v5.33.0: the mockup's uppercase section label pattern. */}
        <p className="text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-2 ml-2">Overview</p>
        <div className="grid grid-cols-3 sm:grid-cols-3 lg:grid-cols-6 gap-2 sm:gap-3 mb-7">
          {[
            { label: t('dashboard.streak'), value: streakInfo.current > 0 ? `${streakInfo.current}d` : '0d', icon: streakInfo.current > 0 ? 'flame' : null },
            { label: 'Goals', value: goals.length },
            { label: t('dashboard.saved'), value: saves.length },
            { label: t('dashboard.chats'), value: chats.length },
            { label: t('dashboard.messages'), value: contactMsgs.length },
          ].map(s => (
            <div key={s.label} className="bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 rounded-3xl px-4 py-3 text-center shadow-lg">
              <div className="font-bold text-headline tracking-tight">{s.icon === 'flame' && <IconFlame size={14} className="inline text-orange-400" />}{s.icon === 'flame' ? ' ' : ''}{s.value}</div>
              <div className="text-caption text-muted mt-0.5">{s.label}</div>
            </div>
          ))}
          <CreditPill />
        </div>

        {/* Streak & Weekly Activity */}
        {allTimeSessions.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-7">
            {/* Streak card */}
            <div className="bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 rounded-3xl p-5 shadow-lg">
              <div className="flex items-center gap-2 mb-3">
                <div className="w-6 h-6 bg-red-600/10 rounded-lg flex items-center justify-center">
                  <IconFlame size={14} className="text-red-400" />
                </div>
                <span className="text-caption text-muted">{t('dashboard.study_streak')}</span>
              </div>
              <div className="flex items-end gap-4">
                <div>
                  <div className="font-bold text-2xl tracking-tight">
                    {streakInfo.current > 0 && <IconFlame size={14} className="inline text-orange-400 mr-1" />}
                    {streakInfo.current}
                  </div>
                  <div className="text-caption text-muted">{t('dashboard.current')}</div>
                </div>
                <div className="border-l border-[#262626] pl-4">
                  <div className="font-bold text-lg text-muted tracking-tight">{streakInfo.best}</div>
                  <div className="text-caption text-muted2">{t('dashboard.best')}</div>
                </div>
              </div>
            </div>

            {/* Weekly Activity Heatmap */}
            <div className="bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 rounded-3xl p-5 shadow-lg">
              <div className="flex items-center gap-2 mb-3">
                <div className="w-6 h-6 bg-red-600/10 rounded-lg flex items-center justify-center">
                  <IconActivity size={14} className="text-red-400" />
                </div>
                <span className="text-caption text-muted">{t('dashboard.weekly_activity')}</span>
              </div>
              <div className="space-y-1">
                {/* Day labels header */}
                <div className="grid grid-cols-7 gap-1 mb-1">
                  {['M','T','W','T','F','S','S'].map((d, i) => (
                    <div key={i} className="text-[9px] text-muted2 text-center font-medium">{d}</div>
                  ))}
                </div>
                {/* Heatmap rows (week 0 = oldest, week 3 = current) */}
                {heatmapData.map((week, wi) => (
                  <div key={wi} className="grid grid-cols-7 gap-1">
                    {week.map((count, di) => (
                      <div
                        key={di}
                        className={`aspect-square rounded-sm ${heatmapColor(count)} transition-colors`}
                        title={count > 0 ? `${count} session${count !== 1 ? 's' : ''}` : 'No activity'}
                      />
                    ))}
                  </div>
                ))}
              </div>
              <div className="flex items-center gap-2 mt-2">
                <span className="text-[9px] text-muted2">Less</span>
                <div className="flex gap-0.5">
                  <div className="w-2.5 h-2.5 rounded-sm bg-[#1a1a1a]" />
                  <div className="w-2.5 h-2.5 rounded-sm bg-red-900/40" />
                  <div className="w-2.5 h-2.5 rounded-sm bg-red-700/50" />
                  <div className="w-2.5 h-2.5 rounded-sm bg-red-600/60" />
                  <div className="w-2.5 h-2.5 rounded-sm bg-red-500/80" />
                </div>
                <span className="text-[9px] text-muted2">More</span>
              </div>
            </div>
          </div>
        )}""",
    """        {/* v5.34.0 — Bento overview (the AI Settings composition):
            a featured Study Streak hero (the Active Model pattern) beside
            the Weekly Activity glass card, then the compact stat tiles
            (the Voice/Usage split-row pattern). CreditPill keeps its own
            established look inside the tile row. */}
        <BentoLabel>Overview</BentoLabel>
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
          </BentoHero>

          {allTimeSessions.length > 0 && (
            <BentoCard>
              <div className="flex items-center gap-2 mb-3">
                <div className="w-6 h-6 bg-red-600/10 rounded-lg flex items-center justify-center">
                  <IconActivity size={14} className="text-red-400" />
                </div>
                <span className="text-caption text-muted">{t('dashboard.weekly_activity')}</span>
              </div>
              <div className="space-y-1">
                {/* Day labels header */}
                <div className="grid grid-cols-7 gap-1 mb-1">
                  {['M','T','W','T','F','S','S'].map((d, i) => (
                    <div key={i} className="text-[9px] text-muted2 text-center font-medium">{d}</div>
                  ))}
                </div>
                {/* Heatmap rows (week 0 = oldest, week 3 = current) */}
                {heatmapData.map((week, wi) => (
                  <div key={wi} className="grid grid-cols-7 gap-1">
                    {week.map((count, di) => (
                      <div
                        key={di}
                        className={`aspect-square rounded-sm ${heatmapColor(count)} transition-colors`}
                        title={count > 0 ? `${count} session${count !== 1 ? 's' : ''}` : 'No activity'}
                      />
                    ))}
                  </div>
                ))}
              </div>
              <div className="flex items-center gap-2 mt-2">
                <span className="text-[9px] text-muted2">Less</span>
                <div className="flex gap-0.5">
                  <div className="w-2.5 h-2.5 rounded-sm bg-[#1a1a1a]" />
                  <div className="w-2.5 h-2.5 rounded-sm bg-red-900/40" />
                  <div className="w-2.5 h-2.5 rounded-sm bg-red-700/50" />
                  <div className="w-2.5 h-2.5 rounded-sm bg-red-600/60" />
                  <div className="w-2.5 h-2.5 rounded-sm bg-red-500/80" />
                </div>
                <span className="text-[9px] text-muted2">More</span>
              </div>
            </BentoCard>
          )}
        </div>

        {/* Compact stat tiles — the mockup's Voice/Usage split-row pattern.
            Tiles deep-link into their tabs; messages only for admins. */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 mb-7">
          <BentoTile as="button" onClick={() => setTab('goals')} icon={<IconTarget size={16} />} label={goals.length} sub="Goals" />
          <BentoTile as="button" onClick={() => setTab('saved')} icon={<IconBookmark size={16} />} label={saves.length} sub={t('dashboard.saved')} />
          <BentoTile as="button" onClick={() => setTab('chats')} icon={<IconChat size={16} />} label={chats.length} sub={t('dashboard.chats')} />
          {isAdmin && (
            <BentoTile as="button" onClick={() => setTab('messages')} icon={<IconMail size={16} />} label={contactMsgs.length} sub={t('dashboard.messages')} />
          )}
          <div className="min-h-[92px] flex items-center justify-center"><CreditPill /></div>
        </div>""")

# ── 4. tab bar → the glass surface language ──
rep("""        <div className="flex gap-1 bg-[#0c0c0c] border border-white/5 p-1 rounded-2xl mb-6 overflow-x-auto scrollbar-hide">""",
    """        <div className="flex gap-1 bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 p-1 rounded-2xl mb-6 overflow-x-auto scrollbar-hide shadow-lg">""")
rep("""                tab === tabItem.id ? 'bg-[#262626] text-white' : 'text-muted hover:text-white'""",
    """                tab === tabItem.id ? 'bg-white/5 text-white' : 'text-muted hover:text-white'""")

# ── 5. goal cards → glass containers + AI Settings chips ──
rep("""                    <div key={goal.id} className="bg-[#0c0c0c] rounded-2xl overflow-hidden">""",
    """                    <div key={goal.id} className="bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 rounded-3xl overflow-hidden shadow-lg">""")
rep("""                            <div className="w-8 h-8 bg-[#1a1a1a] rounded-lg flex items-center justify-center shrink-0">
                              <IconTarget size={14} className="text-red-400" />
                            </div>""",
    """                            <div className="w-10 h-10 rounded-2xl bg-gradient-to-b from-[#1a1a1a] to-[#0a0a0a] border border-white/10 flex items-center justify-center shrink-0 shadow-inner">
                              <IconTarget size={16} className="text-gray-400" />
                            </div>""")
rep("""                                m.done
                                  ? 'bg-green-500/5'
                                  : 'bg-[#0a0a0a] hover:bg-[#1a1a1a]'""",
    """                                m.done
                                  ? 'bg-green-500/5'
                                  : 'hover:bg-[#161616]'""")
rep("""                        <div className="border-t border-[#1a1a1a] p-4 bg-[#0d0d0d] animate-fade-in">""",
    """                        <div className="border-t border-white/5 p-4 animate-fade-in">""")

# ── 6. tools category tiles → glass ──
rep("""                        <div key={cat} className="bg-[#0c0c0c] rounded-2xl p-4">""",
    """                        <div key={cat} className="bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 rounded-3xl p-4 shadow-lg">""")

# ── 7. Saved → glass list with divided rows (the Personalization pattern) ──
rep("""            <div className="space-y-2">
              {saves.map(save => (
                <div key={save.id} className="bg-[#0c0c0c] rounded-2xl px-5 py-4 flex items-center justify-between gap-4 hover:bg-[#111] transition-colors">
                  <button onClick={() => router.push(`/explore/${save.result_slug}`)} className="flex-1 text-left">
                    <div className="text-body text-white hover:text-red-400 transition-colors leading-snug">{save.query}</div>
                    <div className="text-caption text-muted2 mt-1">Saved {new Date(save.created_at).toLocaleDateString()}</div>
                  </button>
                  <div className="flex items-center gap-2 shrink-0">
                    <button onClick={() => router.push(`/explore/${save.result_slug}`)} className="text-muted2 hover:text-white transition-colors p-1">
                      <IconArrowRight size={14} />
                    </button>
                    <button onClick={() => requestDelete('save', save.id)} className="text-muted2 hover:text-red-500 transition-colors p-1">
                      <IconTrash size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>""",
    """            <BentoList>
              {saves.map((save, i) => (
                <div key={save.id} className={`w-full flex items-center justify-between gap-4 p-4 hover:bg-[#111] transition-colors group ${i > 0 ? 'border-t border-white/5' : ''}`}>
                  <div className="flex items-center gap-4 min-w-0">
                    <BentoChip><IconBookmark size={18} className="text-gray-400" /></BentoChip>
                    <button onClick={() => router.push(`/explore/${save.result_slug}`)} className="flex-1 text-left min-w-0">
                      <div className="text-[15px] font-medium text-white hover:text-red-400 transition-colors leading-snug truncate">{save.query}</div>
                      <div className="text-[13px] text-gray-500 mt-0.5">Saved {new Date(save.created_at).toLocaleDateString()}</div>
                    </button>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button onClick={() => router.push(`/explore/${save.result_slug}`)} className="text-gray-600 hover:text-white transition-colors p-1">
                      <IconArrowRight size={14} />
                    </button>
                    <button onClick={() => requestDelete('save', save.id)} className="text-gray-600 hover:text-red-500 transition-colors p-1">
                      <IconTrash size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </BentoList>""")

# ── 8. Chats → glass list with divided rows ──
rep("""            <div className="space-y-2">
              {chats.map(chat => {
                const msgs = chat.messages || []
                const first = msgs.find(m => m.role === 'user')
                return (
                  <div key={chat.id} className="bg-[#0c0c0c] rounded-2xl px-5 py-4">
                    <div className="text-body text-white mb-1 line-clamp-1 leading-snug">{first?.content || 'Chat session'}</div>
                    <div className="flex items-center gap-3 text-caption text-muted2 font-mono">
                      <span>{msgs.length} msg{msgs.length !== 1 ? 's' : ''}</span>
                      <span>·</span>
                      <span>{new Date(chat.updated_at).toLocaleDateString()}</span>
                    </div>
                  </div>
                )
              })}
            </div>""",
    """            <BentoList>
              {chats.map((chat, i) => {
                const msgs = chat.messages || []
                const first = msgs.find(m => m.role === 'user')
                return (
                  <div key={chat.id} className={`w-full flex items-center justify-between gap-4 p-4 group ${i > 0 ? 'border-t border-white/5' : ''}`}>
                    <div className="flex items-center gap-4 min-w-0">
                      <BentoChip><IconChat size={18} className="text-gray-400" /></BentoChip>
                      <div className="min-w-0">
                        <div className="text-[15px] font-medium text-white mb-0.5 line-clamp-1 leading-snug">{first?.content || 'Chat session'}</div>
                        <div className="flex items-center gap-3 text-[13px] text-gray-500">
                          <span>{msgs.length} msg{msgs.length !== 1 ? 's' : ''}</span>
                          <span>·</span>
                          <span>{new Date(chat.updated_at).toLocaleDateString()}</span>
                        </div>
                      </div>
                    </div>
                    <button onClick={() => router.push('/chat')} className="text-gray-600 hover:text-white transition-colors p-1 shrink-0" aria-label="Open chat">
                      <IconArrowRight size={14} />
                    </button>
                  </div>
                )
              })}
            </BentoList>""")

# ── 9. Messages → glass list; unread keeps its red status tint ──
rep("""            <div className="space-y-2">
              {contactMsgs.map(msg => (
                <div key={msg.id} className={`bg-[#0c0c0c] rounded-2xl px-5 py-4 transition-colors ${msg.read ? '' : 'border border-red-900/30 bg-red-950/10'}`}>""",
    """            <BentoList>
              {contactMsgs.map((msg, i) => (
                <div key={msg.id} className={`w-full px-4 py-4 transition-colors ${msg.read ? '' : 'bg-red-950/10'} ${i > 0 ? 'border-t border-white/5' : ''}`}>""")
rep("""                  {expandedMsg === msg.id && (
                    <div className="mt-3 pt-3 border-t border-[#262626]">
                      <p className="text-body text-[#d4d4d4] leading-relaxed whitespace-pre-wrap">{msg.message}</p>
                    </div>
                  )}
                </div>
              ))}
            </div>""",
    """                  {expandedMsg === msg.id && (
                    <div className="mt-3 pt-3 border-t border-white/5">
                      <p className="text-body text-[#d4d4d4] leading-relaxed whitespace-pre-wrap">{msg.message}</p>
                    </div>
                  )}
                </div>
              ))}
            </BentoList>""")

open(F, 'w').write(s)
print('OK dashboard bento applied')
