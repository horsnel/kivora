'use client'
// ════════════════════════════════════════════════════════════════════
// WorkspaceHome (v5.31.0) — the Workspace overview: recently accessed
// files, storage summary and quick actions, focused on the user's work
// and resources. Deliberately shows none of the Dashboard's platform
// statistics (streaks, credits, goals, weekly activity) per the brief.
// v5.31.1 adds projects, attention tasks and upcoming deadlines here.
// ════════════════════════════════════════════════════════════════════
import { useEffect, useState, useCallback } from 'react'
import { EXT_COLOR, extOf, fmtSize, fmtDate, baseOf } from '@/lib/fileMeta'

export default function WorkspaceHome({ getToken, t, workspace, scope, goTo, refreshKey = 0 }) {
  const [files, setFiles] = useState(null)
  const [projects, setProjects] = useState([])
  const [tasks, setTasks] = useState([])
  const [failed, setFailed] = useState(false)
  const [signedOut, setSignedOut] = useState(false)

  const load = useCallback(async () => {
    setFiles(null)
    setFailed(false)
    setSignedOut(false)
    try {
      const token = (await getToken?.()) || ''
      const h = token ? { Authorization: `Bearer ${token}` } : {}
      const q = scope === 'all' ? 'all=1' : `workspace=${encodeURIComponent(workspace || 'default')}`
      const [fr, pr, tr] = await Promise.all([
        fetch(`/api/vfs?${q}`, { headers: h }),
        fetch('/api/workspace/projects', { headers: h }),
        fetch('/api/workspace/tasks?view=all', { headers: h }),
      ])
      if (fr.status === 401) { setSignedOut(true); setFiles([]); return }
      const fd = await fr.json()
      if (!fd.ok) setFailed(true)
      else setFiles(fd.files || [])
      const pj = await pr.json().catch(() => null)
      if (pj?.ok) setProjects(pj.projects || [])
      const tj = await tr.json().catch(() => null)
      if (tj?.ok) setTasks(tj.tasks || [])
    } catch {
      setFailed(true)
    }
  }, [getToken, workspace, scope])

  useEffect(() => { load() }, [load, refreshKey]) // eslint-disable-line react-hooks/exhaustive-deps

  const recent = (files || []).slice(0, 6)
  const totalBytes = (files || []).reduce((a, f) => a + (Number(f.size) || 0), 0)
  const totalFiles = (files || []).length
  const activeProjects = (projects || []).filter((p) => p.status !== 'archived' && p.status !== 'completed').slice(0, 3)
  const todayStr = new Date().toISOString().slice(0, 10)
  const attention = (tasks || [])
    .filter((x) => x.status !== 'done' && x.due_date && x.due_date <= todayStr)
    .sort((a, b) => a.due_date.localeCompare(b.due_date))
    .slice(0, 4)
  const upcoming = (tasks || [])
    .filter((x) => x.status !== 'done' && x.due_date && x.due_date > todayStr)
    .sort((a, b) => a.due_date.localeCompare(b.due_date))
    .slice(0, 5)

  if (signedOut) {
    return (
      <div className="px-6 py-12 text-center">
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#3f3f3f" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="mx-auto mb-4"><rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></svg>
        <p className="text-[13.5px] text-[#a3a3a3] leading-relaxed mb-4">{t('vfs.signin')}</p>
        <a href="/auth" className="inline-block px-5 py-2.5 rounded-xl bg-red-600 text-white text-[13px] font-semibold hover:bg-red-500 transition-colors">{t('vfs.signin_cta')}</a>
      </div>
    )
  }

  return (
    <div className="flex flex-col h-full min-h-0 overflow-y-auto overscroll-contain px-3 py-2 space-y-3">
      {failed && <p className="text-[12.5px] text-[#737373] text-center py-6">{t('vfs.error')}</p>}

      {/* storage summary + quick create */}
      {!failed && (
        <div className="rounded-2xl bg-[#141414] border border-[#262626] p-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-red-600/10 border border-red-600/20 text-red-600 flex items-center justify-center shrink-0">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" /></svg>
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-[14px] font-semibold text-white leading-tight">{t('ws.title')}</p>
              <p className="text-[10.5px] text-[#737373] leading-tight">{t('ws.home.storage', { n: totalFiles, size: fmtSize(totalBytes) })}</p>
            </div>
          </div>
          <div className="flex gap-2 mt-3.5">
            <button type="button" onClick={() => goTo('files')} className="flex-1 h-9 rounded-xl bg-red-600 text-[12px] text-white font-semibold hover:bg-red-500 transition-colors flex items-center justify-center gap-1.5">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M12 5v14" /><path d="M5 12h14" /></svg>
              {t('ws.home.create')}
            </button>
            <button type="button" onClick={() => goTo('files')} className="flex-1 h-9 rounded-xl bg-[#1c1c1c] border border-[#2a2a2a] text-[12px] text-[#e5e5e5] font-medium hover:border-[#404040] transition-colors">
              {t('ws.home.browse')}
            </button>
          </div>
        </div>
      )}

      {/* recently accessed files */}
      {!failed && files !== null && recent.length > 0 && (
        <div className="rounded-2xl bg-[#141414] border border-[#262626] p-3">
          <p className="text-[10.5px] uppercase tracking-wider text-[#737373] font-semibold px-1 pb-2">{t('ws.home.recent')}</p>
          {recent.map((f) => (
            <button key={f.path} type="button" onClick={() => goTo('files')} className="w-full flex items-center gap-2.5 rounded-lg px-2 py-2 hover:bg-white/[0.04] transition-colors text-left">
              <div className="w-7 h-7 rounded-md bg-[#161616] border border-[#262626] flex items-center justify-center shrink-0">
                <span className="text-[8px] font-bold uppercase" style={{ color: EXT_COLOR[extOf(f.path)] || '#737373' }}>{extOf(f.path).slice(0, 4) || 'file'}</span>
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-[12.5px] text-[#e5e5e5] truncate font-medium leading-tight">{baseOf(f.path)}</p>
                <p className="text-[10px] text-[#525252] truncate leading-tight">{f.path}{scope === 'all' ? ` · ${f.workspace}` : ''}</p>
              </div>
              <span className="text-[10px] text-[#525252] shrink-0">{fmtDate(f.updated_at)}</span>
            </button>
          ))}
        </div>
      )}

      {/* empty workspace */}
      {!failed && files !== null && totalFiles === 0 && (
        <div className="rounded-2xl bg-[#141414] border border-[#262626] px-6 py-10 text-center">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#3f3f3f" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="mx-auto mb-4"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" /></svg>
          <p className="text-[13.5px] text-[#a3a3a3] leading-relaxed">{t('ws.home.empty')}</p>
        </div>
      )}

      {/* active projects */}
      {!failed && activeProjects.length > 0 && (
        <div className="rounded-2xl bg-[#141414] border border-[#262626] p-3">
          <p className="text-[10.5px] uppercase tracking-wider text-[#737373] font-semibold px-1 pb-2">{t('ws.home.projects')}</p>
          {activeProjects.map((p) => (
            <button key={p.id} type="button" onClick={() => goTo('projects')} className="w-full flex items-center gap-2.5 px-2 py-2 rounded-lg hover:bg-white/[0.04] transition-colors text-left">
              <div className="flex-1 min-w-0">
                <p className="text-[12.5px] text-[#e5e5e5] truncate font-medium leading-tight">{p.name}</p>
                <div className="h-1 rounded-full bg-[#262626] mt-1 overflow-hidden">
                  <div className="h-full rounded-full bg-red-600" style={{ width: `${p.tasks_total ? Math.round((p.tasks_done / p.tasks_total) * 100) : 0}%` }} />
                </div>
              </div>
              <span className="text-[10px] text-[#525252] shrink-0">{p.tasks_done}/{p.tasks_total}</span>
            </button>
          ))}
        </div>
      )}

      {/* tasks requiring attention (overdue + due today) */}
      {!failed && attention.length > 0 && (
        <div className="rounded-2xl bg-[#141414] border border-[#262626] p-3">
          <p className="text-[10.5px] uppercase tracking-wider text-[#737373] font-semibold px-1 pb-2">{t('ws.home.attention')}</p>
          {attention.map((x) => (
            <button key={x.id} type="button" onClick={() => goTo('tasks')} className="w-full flex items-center gap-2.5 px-2 py-2 rounded-lg hover:bg-white/[0.04] transition-colors text-left">
              <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: x.due_date < todayStr ? '#ef4444' : '#f59e0b' }} />
              <p className="flex-1 min-w-0 text-[12.5px] text-[#e5e5e5] truncate">{x.title}</p>
              <span className={`text-[10px] shrink-0 ${x.due_date < todayStr ? 'text-red-400' : 'text-[#f59e0b]'}`}>{x.due_date.slice(5)}</span>
            </button>
          ))}
        </div>
      )}

      {/* upcoming deadlines */}
      {!failed && upcoming.length > 0 && (
        <div className="rounded-2xl bg-[#141414] border border-[#262626] p-3">
          <p className="text-[10.5px] uppercase tracking-wider text-[#737373] font-semibold px-1 pb-2">{t('ws.home.upcoming')}</p>
          {upcoming.map((x) => (
            <button key={x.id} type="button" onClick={() => goTo('planner')} className="w-full flex items-center gap-2.5 px-2 py-2 rounded-lg hover:bg-white/[0.04] transition-colors text-left">
              <p className="flex-1 min-w-0 text-[12.5px] text-[#d4d4d4] truncate">{x.title}</p>
              <span className="text-[10px] text-[#737373] shrink-0">{x.due_date.slice(5)}</span>
            </button>
          ))}
        </div>
      )}

      <p className="text-[10px] text-[#525252] px-1 pb-1">{t('ws.home.hint')}</p>
    </div>
  )
}
