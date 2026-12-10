'use client'
// ════════════════════════════════════════════════════════════════════
// WorkspaceShell (v5.31.0) — the expanded Kivora Workspace: one
// connected environment with navigation across Overview, Files and (as
// of v5.31.1) Projects, Tasks, Documents and Planner. Opens from the
// Chat message bar's folder button — the original entry point,
// preserved. Mobile = bottom sheet with a tab bar; desktop = a larger
// modal with a left rail. Uses the app's existing dark identity.
// ════════════════════════════════════════════════════════════════════
import { useEffect, useState, useCallback, useRef } from 'react'
import WorkspaceHome from '@/components/workspace/WorkspaceHome'
import WorkspaceFiles from '@/components/workspace/WorkspaceFiles'
import WorkspaceProjects from '@/components/workspace/WorkspaceProjects'
import WorkspaceTasks from '@/components/workspace/WorkspaceTasks'
import WorkspaceDocuments from '@/components/workspace/WorkspaceDocuments'
import WorkspacePlanner from '@/components/workspace/WorkspacePlanner'

const ICONS = {
  overview: (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /><path d="M9 22V12h6v10" /></svg>
  ),
  files: (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" /></svg>
  ),
  projects: (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></svg>
  ),
  tasks: (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round"><path d="M9 11l3 3L22 4" /><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" /></svg>
  ),
  documents: (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6" /><path d="M16 13H8" /><path d="M16 17H8" /></svg>
  ),
  planner: (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4" /><path d="M8 2v4" /><path d="M3 10h18" /></svg>
  ),
}

// Workspace-wide search overlay: one typed search across files, folders,
// projects, tasks and documents (GET /api/workspace/search).
function GlobalSearch({ getToken, t, goTo, onClose }) {
  const [q, setQ] = useState('')
  const [results, setResults] = useState(null)
  const timer = useRef(null)

  useEffect(() => {
    if (q.trim().length < 2) { setResults(null); return }
    timer.current = setTimeout(async () => {
      try {
        const token = (await getToken?.()) || ''
        const res = await fetch(`/api/workspace/search?q=${encodeURIComponent(q.trim())}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
        const d = await res.json()
        setResults(d?.ok ? d.results : 'error')
      } catch { setResults('error') }
    }, 300)
    return () => clearTimeout(timer.current)
  }, [q, getToken])

  const groups = results && results !== 'error' ? [
    ['files', 'ws.nav.files', (r) => ({ key: `${r.workspace}:${r.path}`, label: r.path.split('/').pop(), sub: r.path })],
    ['projects', 'ws.nav.projects', (r) => ({ key: r.id, label: r.name, sub: r.status.replace('_', ' ') })],
    ['tasks', 'ws.nav.tasks', (r) => ({ key: r.id, label: r.title, sub: r.due_date || r.priority })],
    ['documents', 'ws.nav.documents', (r) => ({ key: r.id, label: r.title, sub: r.folder || '' })],
  ] : []

  return (
    <div className="absolute inset-0 z-40 flex flex-col bg-[#0d0d0d]" role="dialog" aria-label={t('ws.search.placeholder')}>
      <div className="shrink-0 flex items-center gap-2 px-3 py-2.5 border-b border-[#262626] bg-[#111111]">
        <button type="button" onClick={onClose} className="w-8 h-8 rounded-full bg-[#1c1c1c] text-[#a3a3a3] hover:bg-[#262626] hover:text-white flex items-center justify-center transition-colors" aria-label={t('ws.back')}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6" /></svg>
        </button>
        <input
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t('ws.search.placeholder')}
          className="flex-1 min-w-0 h-9 px-3 rounded-xl bg-[#0d0d0d] border border-[#2a2a2a] text-[13px] text-white placeholder:text-[#525252] outline-none focus:border-red-400/60 transition-colors"
        />
      </div>
      <div className="flex-1 overflow-y-auto overscroll-contain px-3 py-3">
        {q.trim().length < 2 && <p className="text-[12px] text-[#525252] text-center py-8">{t('ws.search.hint')}</p>}
        {results === 'error' && <p className="text-[12.5px] text-[#737373] text-center py-8">{t('ws.error')}</p>}
        {results && results !== 'error' && groups.every(([k]) => !(results[k] || []).length) && (
          <p className="text-[12.5px] text-[#525252] text-center py-8">{t('ws.search.empty')}</p>
        )}
        {groups.map(([key, label, map]) => {
          const items = (results || {})[key] || []
          if (!items.length) return null
          return (
            <div key={key} className="mb-3">
              <p className="text-[10px] uppercase tracking-wider text-[#737373] font-semibold px-1 pb-1">{t(label)}</p>
              {items.map((r) => {
                const m = map(r)
                return (
                  <button key={m.key} type="button" onClick={() => { onClose(); goTo(key) }} className="w-full text-left rounded-lg px-2.5 py-2 hover:bg-white/[0.04] transition-colors">
                    <p className="text-[12.5px] text-[#e5e5e5] truncate font-medium leading-tight">{m.label}</p>
                    <p className="text-[10px] text-[#525252] truncate leading-tight">{m.sub}</p>
                  </button>
                )
              })}
            </div>
          )
        })}
      </div>
    </div>
  )
}

export default function WorkspaceShell({ open, onClose, getToken, t, workspace = 'default' }) {
  const [section, setSection] = useState('overview')
  const [scope, setScope] = useState('session') // this chat | all chats
  const [refreshKey, setRefreshKey] = useState(0)
  const [searching, setSearching] = useState(false)

  // reset to Overview on open, like the original panel reset its list
  useEffect(() => {
    if (open) setSection('overview')
  }, [open])

  const bumpRefresh = useCallback(() => setRefreshKey((k) => k + 1), [])

  // v5.31.1 — every nav entry is REAL and working; the array grows as
  // areas land, never showing dead buttons.
  const navItems = [
    { id: 'overview', label: t('ws.nav.overview'), icon: ICONS.overview },
    { id: 'files', label: t('ws.nav.files'), icon: ICONS.files },
    { id: 'projects', label: t('ws.nav.projects'), icon: ICONS.projects },
    { id: 'tasks', label: t('ws.nav.tasks'), icon: ICONS.tasks },
    { id: 'documents', label: t('ws.nav.documents'), icon: ICONS.documents },
    { id: 'planner', label: t('ws.nav.planner'), icon: ICONS.planner },
  ]

  if (!open) return null

  // v5.56 — render FUNCTION, not an inline component: `const Section = () =>
  // …` gave every parent render a new component TYPE, so React remounted the
  // whole section (and its data-fetching effects) on every re-render — the
  // Workspace's infinite refresh loop. Called as renderSection(), the element
  // type stays stable and React reconciles instead of remounting.
  const renderSection = () => {
    if (section === 'overview') {
      return <WorkspaceHome getToken={getToken} t={t} workspace={workspace} scope={scope} goTo={setSection} refreshKey={refreshKey} />
    }
    if (section === 'files') {
      return <WorkspaceFiles getToken={getToken} t={t} workspace={workspace} scope={scope} onChanged={bumpRefresh} />
    }
    if (section === 'projects') {
      return <WorkspaceProjects getToken={getToken} t={t} goTo={setSection} onChanged={bumpRefresh} />
    }
    if (section === 'tasks') {
      return <WorkspaceTasks getToken={getToken} t={t} onChanged={bumpRefresh} />
    }
    if (section === 'documents') {
      return <WorkspaceDocuments getToken={getToken} t={t} goTo={setSection} onChanged={bumpRefresh} />
    }
    if (section === 'planner') {
      return <WorkspacePlanner getToken={getToken} t={t} goTo={setSection} />
    }
    return null
  }

  return (
    <div className="fixed inset-0 z-[9996] flex items-end sm:items-center justify-center" role="dialog" aria-modal="true" aria-label={t('ws.title')}>
      <div className="absolute inset-0 bg-black/65 backdrop-blur-[2px]" onClick={onClose} />

      <div className="relative w-full sm:max-w-3xl mx-0 sm:mx-4 h-full sm:h-[96dvh] sm:mb-[2dvh] flex flex-col rounded-none sm:rounded-3xl bg-[#0c0c0c] border-0 sm:border sm:border-white/5 shadow-none sm:shadow-2xl overflow-hidden">
        {/* header — v5.48: back arrow returns to the chat (full-screen
            overlay); folder icon in the Platform Red chip */}
        <div className="shrink-0 flex items-center gap-2.5 px-4 py-3 border-b border-[#262626] bg-[#111111]">
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.back')}
            title={t('common.back')}
            className="w-8 h-8 rounded-full bg-[#1c1c1c] text-[#a3a3a3] hover:bg-[#262626] hover:text-white flex items-center justify-center transition-colors shrink-0"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M19 12H5" /><path d="m12 19-7-7 7-7" /></svg>
          </button>
          <span className="w-8 h-8 rounded-xl bg-red-600/10 border border-red-600/20 flex items-center justify-center shrink-0">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="text-red-600">
              <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
            </svg>
          </span>
          <div className="min-w-0">
            <h2 className="text-[14px] font-semibold text-white leading-tight">{t('ws.title')}</h2>
            <p className="text-[10px] text-[#525252] leading-tight">{t('ws.subtitle')}</p>
          </div>
          {/* workspace-wide search */}
          <button
            type="button"
            onClick={() => setSearching(true)}
            aria-label={t('ws.search.placeholder')}
            title={t('ws.search.placeholder')}
            className="w-8 h-8 rounded-full bg-[#1c1c1c] text-[#a3a3a3] hover:bg-[#262626] hover:text-white flex items-center justify-center transition-colors shrink-0"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="7" /><path d="M21 21l-4.3-4.3" /></svg>
          </button>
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
        </div>

        {/* v5.48 — Workspace navigation: one horizontal scrolling tab bar
            for all viewports (the desktop-style rail is gone) */}
        <div className="flex-1 min-h-0 flex flex-col">
          <div className="shrink-0 flex gap-1 px-2 py-2 overflow-x-auto" aria-label={t('ws.title')}>
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`flex items-center gap-1.5 px-3 h-8 rounded-lg text-[11.5px] font-medium transition-colors whitespace-nowrap ${section === item.id ? 'bg-red-400/10 text-red-400' : 'bg-[#141414] text-[#a3a3a3] hover:text-white'}`}
              >
                {item.icon}
                {item.label}
              </button>
            ))}
          </div>
          <div className="flex-1 min-h-0 relative">
            {renderSection()}
          </div>
        </div>

        {searching && (
          <GlobalSearch getToken={getToken} t={t} goTo={setSection} onClose={() => setSearching(false)} />
        )}
      </div>
    </div>
  )
}
