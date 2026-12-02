'use client'
// ════════════════════════════════════════════════════════════════════
// WorkspaceShell (v5.31.0) — the expanded Kivora Workspace: one
// connected environment with navigation across Overview, Files and (as
// of v5.31.1) Projects, Tasks, Documents and Planner. Opens from the
// Chat message bar's folder button — the original entry point,
// preserved. Mobile = bottom sheet with a tab bar; desktop = a larger
// modal with a left rail. Uses the app's existing dark identity.
// ════════════════════════════════════════════════════════════════════
import { useEffect, useState, useCallback } from 'react'
import WorkspaceHome from '@/components/workspace/WorkspaceHome'
import WorkspaceFiles from '@/components/workspace/WorkspaceFiles'

export default function WorkspaceShell({ open, onClose, getToken, t, workspace = 'default' }) {
  const [section, setSection] = useState('overview')
  const [scope, setScope] = useState('session') // this chat | all chats
  const [refreshKey, setRefreshKey] = useState(0)

  // reset to Overview on open, like the original panel reset its list
  useEffect(() => {
    if (open) setSection('overview')
  }, [open])

  const bumpRefresh = useCallback(() => setRefreshKey((k) => k + 1), [])

  // v5.31.1 — the nav is data driven: each release adds REAL sections
  // (never dead buttons), so the array grows as the areas land.
  const navItems = [
    { id: 'overview', label: t('ws.nav.overview'), icon: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /><path d="M9 22V12h6v10" /></svg>
    ) },
    { id: 'files', label: t('ws.nav.files'), icon: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" /></svg>
    ) },
  ]

  if (!open) return null

  const Section = () => {
    if (section === 'overview') {
      return <WorkspaceHome getToken={getToken} t={t} workspace={workspace} scope={scope} goTo={setSection} refreshKey={refreshKey} />
    }
    if (section === 'files') {
      return <WorkspaceFiles getToken={getToken} t={t} workspace={workspace} scope={scope} onChanged={bumpRefresh} />
    }
    return null
  }

  return (
    <div className="fixed inset-0 z-[9996] flex items-end sm:items-center justify-center" role="dialog" aria-modal="true" aria-label={t('ws.title')}>
      <div className="absolute inset-0 bg-black/65 backdrop-blur-[2px]" onClick={onClose} />

      <div className="relative w-full sm:max-w-3xl mx-0 sm:mx-4 mb-0 sm:mb-8 h-[92dvh] sm:h-[80dvh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-[#0d0d0d] border border-[#262626] shadow-2xl shadow-black/70 overflow-hidden">
        {/* header */}
        <div className="shrink-0 flex items-center gap-2.5 px-4 py-3 border-b border-[#262626] bg-[#111111]">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#FF3366" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
            <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
          </svg>
          <div className="min-w-0">
            <h2 className="text-[14px] font-semibold text-white leading-tight">{t('ws.title')}</h2>
            <p className="text-[10px] text-[#525252] leading-tight">{t('ws.subtitle')}</p>
          </div>
          {/* scope switch: this chat vs all chats */}
          <div className="ml-auto flex items-center rounded-lg bg-[#0d0d0d] border border-[#262626] p-0.5 shrink-0">
            {[['session', 'ws.scope.chat'], ['all', 'ws.scope.all']].map(([id, key]) => (
              <button
                key={id}
                type="button"
                onClick={() => setScope(id)}
                className={`px-2.5 h-7 rounded-md text-[10.5px] font-medium transition-colors ${scope === id ? 'bg-[#262626] text-white' : 'text-[#737373] hover:text-[#a3a3a3]'}`}
              >
                {t(key)}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.close')}
            className="w-8 h-8 rounded-full bg-[#1c1c1c] text-[#a3a3a3] hover:bg-[#262626] hover:text-white flex items-center justify-center transition-colors shrink-0"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M6 18L18 6M6 6l12 12" /></svg>
          </button>
        </div>

        <div className="flex-1 min-h-0 flex">
          {/* desktop rail */}
          <nav className="hidden sm:flex sm:flex-col w-[148px] shrink-0 border-r border-[#262626] bg-[#111111] px-2 py-3 gap-1" aria-label={t('ws.title')}>
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`flex items-center gap-2.5 px-3 h-9 rounded-xl text-[12.5px] font-medium transition-colors ${section === item.id ? 'bg-[#FF3366]/12 text-[#FF3366]' : 'text-[#a3a3a3] hover:text-white hover:bg-white/[0.04]'}`}
              >
                {item.icon}
                {item.label}
              </button>
            ))}
          </nav>

          {/* body */}
          <div className="flex-1 min-w-0 flex flex-col">
            {/* mobile tab bar */}
            <div className="sm:hidden shrink-0 flex gap-1 px-2 pt-2 overflow-x-auto">
              {navItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSection(item.id)}
                  className={`flex items-center gap-1.5 px-3 h-8 rounded-lg text-[11.5px] font-medium transition-colors whitespace-nowrap ${section === item.id ? 'bg-[#FF3366]/12 text-[#FF3366]' : 'bg-[#141414] text-[#a3a3a3]'}`}
                >
                  {item.icon}
                  {item.label}
                </button>
              ))}
            </div>
            <div className="flex-1 min-h-0 relative">
              <Section />
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
