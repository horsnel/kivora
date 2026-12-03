#!/usr/bin/env python3
# ════════════════════════════════════════════════════════════════════
# edit_v5340_profile.py — v5.34.0: Profile adopts the AI Settings bento
# system: the hero gets the mockup's glow depth; Sessions/Sign-out/
# Your-data become the glass list containers with divided horizontal
# rows and gradient icon chips (the Personalization pattern). Every
# action and data path preserved; the danger card keeps its status
# border. Count-checked.
# ════════════════════════════════════════════════════════════════════
import sys

F = 'app/profile/page.jsx'
s = open(F).read()

def rep(old, new, want=1):
    global s
    n = s.count(old)
    if n != want:
        print(f'FAIL: {n} (want {want}) :: {old[:76]}')
        sys.exit(1)
    s = s.replace(old, new)

# ── 0. import the shared bento system ──
anchor = "import { useTranslation } from '@/components/LanguageProvider'"
assert s.count(anchor) == 1
s = s.replace(anchor, anchor + "\nimport { BentoHero, BentoList, BentoChip } from '@/components/bento'")

# ── 1. hero: the mockup's depth (glow) on the gradient card ──
rep("""            <div className="bg-gradient-to-br from-[#1a1a1a] to-[#0a0a0a] border border-white/10 rounded-3xl p-6 text-center shadow-2xl">
              {form.avatar_url ? (""",
    """            <div className="bg-gradient-to-br from-[#1a1a1a] to-[#0a0a0a] border border-white/10 rounded-3xl p-6 text-center shadow-2xl relative overflow-hidden">
              <div className="absolute -top-10 -right-10 w-32 h-32 bg-red-500/10 blur-3xl rounded-full" />
              {form.avatar_url ? (""")

# ── 2. sessions: inner box → glass rows with dividers + hero-grade chip ──
rep("""                <div className="w-7 h-7 bg-[#1a1a1a] rounded-lg flex items-center justify-center">
                  <IconMonitor size={14} className="text-muted" />
                </div>
                <h2 className="font-semibold text-sm tracking-tight text-muted">{t('profile.sessions')}</h2>
              </div>

              <div className="bg-[#0c0c0c] rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 bg-emerald-950/30 rounded-lg flex items-center justify-center">
                      <IconMonitor size={14} className="text-emerald-400" />
                    </div>
                    <div>
                      <div className="text-sm text-white font-medium">{t('profile.current_session')}</div>
                      <div className="text-xs text-muted">{browser} on {os}</div>
                    </div>
                  </div>
                  <span className="text-xs text-emerald-400 bg-emerald-950/30 border border-emerald-900/40 px-2 py-0.5 rounded-full">{t('profile.active')}</span>
                </div>
                <div className="flex items-center gap-4 text-xs text-[#525252]">
                  <span>{t('profile.last_active')} {lastSignIn}</span>
                </div>
              </div>""",
    """                <div className="w-10 h-10 rounded-2xl bg-gradient-to-b from-[#1a1a1a] to-[#0a0a0a] border border-white/10 flex items-center justify-center shadow-inner">
                  <IconMonitor size={18} className="text-gray-400" />
                </div>
                <h2 className="font-semibold text-sm tracking-tight text-muted">{t('profile.sessions')}</h2>
              </div>

              <BentoList>
                <div className="w-full flex items-center justify-between p-4">
                  <div className="flex items-center gap-4">
                    <div className="w-10 h-10 rounded-2xl bg-emerald-950/30 border border-emerald-900/40 flex items-center justify-center">
                      <IconMonitor size={18} className="text-emerald-400" />
                    </div>
                    <div>
                      <div className="text-[15px] font-medium text-white">{t('profile.current_session')}</div>
                      <div className="text-[13px] text-gray-500">{browser} on {os}</div>
                    </div>
                  </div>
                  <span className="text-xs text-emerald-400 bg-emerald-950/30 border border-emerald-900/40 px-2 py-0.5 rounded-full">{t('profile.active')}</span>
                </div>
                <div className="border-t border-white/5 px-4 py-3 text-[13px] text-gray-500">
                  {t('profile.last_active')} {lastSignIn}
                </div>
              </BentoList>""")

# ── 3. sign-out card → glass list row (Personalization pattern) ──
rep("""            {/* Sign Out */}
            <div className="bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 rounded-3xl p-6 mt-8 shadow-2xl">
              <div className="flex items-center gap-2 mb-4">
                <div className="w-7 h-7 bg-[#1a1a1a] rounded-lg flex items-center justify-center">
                  <IconLogout size={14} className="text-muted" />
                </div>
                <h2 className="font-semibold text-sm tracking-tight text-muted">{t('profile.sign_out')}</h2>
              </div>
              <p className="text-xs text-muted mb-4">
                Sign out of your account on this device. You can always sign back in later.
              </p>
              <button
                onClick={signOutAll}
                className="w-full bg-[#1a1a1a] border border-[#262626] hover:border-[#3a3a3a] text-[#a3a3a3] hover:text-white py-2.5 rounded-xl text-sm font-semibold transition-colors flex items-center justify-center gap-2"
              >
                <IconLogout size={14} /> Sign out
              </button>
            </div>""",
    """            {/* Sign Out — v5.34.0: the AI Settings horizontal row pattern */}
            <BentoList className="mt-8">
              <div className="w-full flex items-center justify-between p-4 group">
                <div className="flex items-center gap-4">
                  <BentoChip><IconLogout size={18} className="text-gray-400" /></BentoChip>
                  <div>
                    <div className="text-[15px] font-medium text-white">{t('profile.sign_out')}</div>
                    <div className="text-[13px] text-gray-500 mt-0.5">Sign out of your account on this device.</div>
                  </div>
                </div>
                <button
                  onClick={signOutAll}
                  className="bg-white/5 hover:bg-white/10 border border-white/10 text-sm font-medium text-white rounded-xl px-4 py-2 transition-colors shrink-0"
                >
                  Sign out
                </button>
              </div>
            </BentoList>""")

# ── 4. your-data card → glass list row ──
rep("""            {/* Your data (v5.22 export) */}
            <div className="bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 rounded-3xl p-6 mt-8 shadow-2xl">
              <div className="flex items-center gap-2 mb-4">
                <div className="w-7 h-7 bg-[#1a1a1a] rounded-lg flex items-center justify-center">
                  <IconDownload size={14} className="text-muted" />
                </div>
                <h2 className="font-semibold text-sm tracking-tight text-muted">{t('profile.your_data') || 'Your data'}</h2>
              </div>
              <p className="text-xs text-muted mb-4">
                {t('profile.export_desc') || 'Download every conversation as JSON and Markdown, yours to keep or take anywhere.'}
              </p>
              <button
                onClick={exportMyData}
                disabled={exportState === 'busy'}
                className="w-full bg-[#1a1a1a] border border-[#262626] hover:border-[#3a3a3a] text-[#a3a3a3] hover:text-white py-2.5 rounded-xl text-sm font-semibold transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {exportState === 'busy' ? <><IconSpinner size={14} /> {t('profile.exporting') || 'Preparing your export…'}</> : <><IconDownload size={14} /> {t('profile.export_data') || 'Export my data'}</>}
              </button>
            </div>""",
    """            {/* Your data (v5.22 export) — v5.34.0: the horizontal row pattern */}
            <BentoList className="mt-8">
              <div className="w-full flex items-center justify-between p-4 group">
                <div className="flex items-center gap-4">
                  <BentoChip><IconDownload size={18} className="text-gray-400" /></BentoChip>
                  <div>
                    <div className="text-[15px] font-medium text-white">{t('profile.your_data') || 'Your data'}</div>
                    <div className="text-[13px] text-gray-500 mt-0.5">{t('profile.export_desc') || 'Download every conversation as JSON and Markdown.'}</div>
                  </div>
                </div>
                <button
                  onClick={exportMyData}
                  disabled={exportState === 'busy'}
                  className="bg-white/5 hover:bg-white/10 border border-white/10 text-sm font-medium text-white rounded-xl px-4 py-2 transition-colors shrink-0 disabled:opacity-60"
                >
                  {exportState === 'busy' ? <><IconSpinner size={14} /> {t('profile.exporting') || 'Preparing…'}</> : (t('profile.export_data') || 'Export')}
                </button>
              </div>
            </BentoList>""")

open(F, 'w').write(s)
print('OK profile bento applied')
