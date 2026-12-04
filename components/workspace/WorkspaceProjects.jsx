'use client'
// ════════════════════════════════════════════════════════════════════
// WorkspaceProjects (v5.31.1) — project management: create, edit,
// archive (nothing is lost) and safe delete (refuses while tasks or
// documents are linked; force detaches instead of destroying). Each
// project detail shows its milestones, tasks, documents and attached
// files, so a project is a connected workspace, not an island.
// ════════════════════════════════════════════════════════════════════
import { useEffect, useState, useCallback } from 'react'
import ConfirmDialog from '@/components/ConfirmDialog'

const STATUS_COLOR = {
  not_started: '#a3a3a3', in_progress: '#38bdf8', on_hold: '#f59e0b',
  completed: '#22c55e', archived: '#525252',
}

const uid = () => `ms_${Math.random().toString(36).slice(2, 9)}`

export default function WorkspaceProjects({ getToken, t, goTo, onChanged }) {
  const [projects, setProjects] = useState(null)
  const [detail, setDetail] = useState(null) // project + linked
  const [editing, setEditing] = useState(null)
  const [confirmDel, setConfirmDel] = useState(null)
  const [forceDelete, setForceDelete] = useState(false)
  const [toast, setToast] = useState('')
  const [failed, setFailed] = useState(false)
  const [signedOut, setSignedOut] = useState(false)

  const flash = (m) => { setToast(m); setTimeout(() => setToast(''), 1800) }
  const headers = async () => {
    const token = (await getToken?.()) || ''
    return { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'content-type': 'application/json' }
  }

  const load = useCallback(async () => {
    setProjects(null)
    setFailed(false)
    setSignedOut(false)
    try {
      const h = await headers()
      const res = await fetch('/api/workspace/projects', { headers: h })
      if (res.status === 401) { setSignedOut(true); setProjects([]); return }
      const d = await res.json()
      if (!d.ok) setFailed(true)
      else setProjects(d.projects || [])
    } catch { setFailed(true) }
  }, [getToken]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load() }, [load])

  const openDetail = async (id) => {
    const h = await headers()
    const res = await fetch(`/api/workspace/projects?id=${id}`, { headers: h })
    const d = await res.json().catch(() => null)
    if (d?.ok) {
      const [tr, dr] = await Promise.all([
        fetch(`/api/workspace/tasks?view=all&project_id=${id}`, { headers: h }),
        fetch(`/api/workspace/documents?project_id=${id}`, { headers: h }),
      ])
      const tj = await tr.json().catch(() => null)
      const dj = await dr.json().catch(() => null)
      setDetail({ ...d.project, tasks_total: d.linked?.tasks_total || 0, tasks_done: d.linked?.tasks_done || 0, taskRows: tj?.tasks || [], docRows: dj?.documents || [] })
    } else flash(t('ws.error'))
  }

  const saveProject = async (p) => {
    const h = await headers()
    const body = JSON.stringify({
      id: p.id,
      name: p.name,
      description: p.description || '',
      objective: p.objective || '',
      status: p.status || 'not_started',
      start_date: p.start_date || null,
      target_date: p.target_date || null,
      milestones: p.milestones || [],
      file_links: p.file_links || [],
    })
    const res = await fetch('/api/workspace/projects', { method: p.id ? 'PATCH' : 'POST', headers: h, body })
    const d = await res.json().catch(() => null)
    if (res.ok && d?.ok) {
      setEditing(null)
      flash(t(p.id ? 'ws.proj.updated' : 'ws.proj.created'))
      await load()
      onChanged?.()
      if (p.id) openDetail(p.id)
    } else flash(d?.detail || t('ws.error'))
  }

  const patchProject = async (id, patch) => {
    setProjects((prev) => (prev || []).map((p) => (p.id === id ? { ...p, ...patch } : p)))
    if (detail?.id === id) setDetail((prev) => ({ ...prev, ...patch }))
    const h = await headers()
    const res = await fetch('/api/workspace/projects', { method: 'PATCH', headers: h, body: JSON.stringify({ id, ...patch }) })
    if (!res.ok) { flash(t('ws.error')); load() } else onChanged?.()
  }

  const removeProject = async () => {
    const h = await headers()
    const res = await fetch(`/api/workspace/projects?id=${confirmDel.id}${forceDelete ? '&force=1' : ''}`, { method: 'DELETE', headers: h })
    const d = await res.json().catch(() => null)
    if (res.status === 409 && d?.error === 'linked_items') {
      setForceDelete(true)
      flash(t('ws.proj.linkedBlocked', { n: d.linked }))
      return
    }
    setConfirmDel(null)
    setForceDelete(false)
    setDetail(null)
    if (res.ok) { flash(t('ws.proj.deleted', { n: d?.detached || 0 })); load(); onChanged?.() }
    else flash(t('ws.error'))
  }

  const addTask = async (projectId, title) => {
    if (!title?.trim()) return
    const h = await headers()
    const res = await fetch('/api/workspace/tasks', { method: 'POST', headers: h, body: JSON.stringify({ title: title.trim(), project_id: projectId }) })
    if (res.ok) { openDetail(projectId); onChanged?.() } else flash(t('ws.error'))
  }

  const StatusChip = ({ s }) => (
    <span className="text-[9px] uppercase font-bold px-1.5 py-0.5 rounded-md shrink-0" style={{ color: STATUS_COLOR[s] || '#737373', background: `${STATUS_COLOR[s] || '#737373'}1f` }}>
      {t(`ws.proj.status_${s}`)}
    </span>
  )

  // ── create / edit dialog ──
  const Editor = () => {
    const [f, setF] = useState(editing)
    return (
      <div className="absolute inset-0 z-30 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-[2px] p-0 sm:p-4" role="dialog" aria-modal="true">
        <div className="w-full sm:max-w-[400px] max-h-[88%] overflow-y-auto p-4 sm:bg-[#141414] sm:border sm:border-[#2a2a2a] sm:rounded-2xl sm:shadow-2xl sm:shadow-black/60">
          <h3 className="text-[13.5px] font-semibold text-white mb-3">{f.id ? t('ws.proj.edit') : t('ws.proj.new')}</h3>
          <input value={f.name || ''} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder={t('ws.proj.namePlaceholder')} className="w-full h-10 px-3 rounded-xl bg-[#0d0d0d] border border-[#2a2a2a] text-[13px] text-white placeholder:text-[#525252] outline-none focus:border-[#FF3366]/60 transition-colors mb-2.5" />
          <textarea value={f.description || ''} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder={t('ws.proj.descPlaceholder')} rows={2} className="w-full px-3 py-2 rounded-xl bg-[#0d0d0d] border border-[#2a2a2a] text-[12.5px] text-white placeholder:text-[#525252] outline-none focus:border-[#FF3366]/60 transition-colors resize-none mb-2.5" />
          <textarea value={f.objective || ''} onChange={(e) => setF({ ...f, objective: e.target.value })} placeholder={t('ws.proj.objectivePlaceholder')} rows={2} className="w-full px-3 py-2 rounded-xl bg-[#0d0d0d] border border-[#2a2a2a] text-[12.5px] text-white placeholder:text-[#525252] outline-none focus:border-[#FF3366]/60 transition-colors resize-none mb-2.5" />
          <div className="grid grid-cols-3 gap-2 mb-3">
            <label className="block">
              <span className="text-[9.5px] uppercase text-[#737373] font-semibold">{t('ws.proj.status')}</span>
              <select value={f.status || 'not_started'} onChange={(e) => setF({ ...f, status: e.target.value })} className="mt-1 w-full h-9 px-2 rounded-lg bg-[#0d0d0d] border border-[#2a2a2a] text-[11px] text-white outline-none cursor-pointer">
                {['not_started', 'in_progress', 'on_hold', 'completed', 'archived'].map((s) => <option key={s} value={s}>{t(`ws.proj.status_${s}`)}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="text-[9.5px] uppercase text-[#737373] font-semibold">{t('ws.proj.start')}</span>
              <input type="date" value={f.start_date || ''} onChange={(e) => setF({ ...f, start_date: e.target.value || null })} className="mt-1 w-full h-9 px-2 rounded-lg bg-[#0d0d0d] border border-[#2a2a2a] text-[11px] text-white outline-none [color-scheme:dark]" />
            </label>
            <label className="block">
              <span className="text-[9.5px] uppercase text-[#737373] font-semibold">{t('ws.proj.target')}</span>
              <input type="date" value={f.target_date || ''} onChange={(e) => setF({ ...f, target_date: e.target.value || null })} className="mt-1 w-full h-9 px-2 rounded-lg bg-[#0d0d0d] border border-[#2a2a2a] text-[11px] text-white outline-none [color-scheme:dark]" />
            </label>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={() => setEditing(null)} className="flex-1 h-9 rounded-xl border border-[#2a2a2a] bg-[#1a1a1a] text-[12.5px] text-white font-medium hover:border-[#404040] transition-colors">{t('common.cancel')}</button>
            <button type="button" disabled={!f.name?.trim()} onClick={() => saveProject(f)} className="flex-1 h-9 rounded-xl bg-[#FF3366] text-[12.5px] text-white font-semibold hover:bg-[#ff4d78] transition-colors disabled:opacity-50">{t('ws.save')}</button>
          </div>
        </div>
      </div>
    )
  }

  if (signedOut) {
    return (
      <div className="px-6 py-12 text-center">
        <p className="text-[13.5px] text-[#a3a3a3] leading-relaxed mb-4">{t('vfs.signin')}</p>
        <a href="/auth" className="inline-block px-5 py-2.5 rounded-xl bg-[#FF3366] text-white text-[13px] font-semibold hover:bg-[#ff4d78] transition-colors">{t('vfs.signin_cta')}</a>
      </div>
    )
  }

  if (detail) {
    const pct = detail.tasks_total ? Math.round((detail.tasks_done / detail.tasks_total) * 100) : 0
    const msDone = (detail.milestones || []).filter((m) => m.done).length
    return (
      <div className="flex flex-col h-full min-h-0">
        <div className="shrink-0 flex items-center gap-2 px-3 py-2.5 border-b border-[#262626] bg-[#111111]">
          <button type="button" onClick={() => setDetail(null)} className="w-8 h-8 rounded-full bg-[#1c1c1c] text-[#a3a3a3] hover:bg-[#262626] hover:text-white flex items-center justify-center transition-colors" aria-label={t('ws.back')}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6" /></svg>
          </button>
          <div className="flex-1 min-w-0">
            <p className="text-[13.5px] font-semibold text-white truncate leading-tight">{detail.name}</p>
            <p className="text-[10px] text-[#525252] leading-tight">{detail.tasks_done}/{detail.tasks_total} {t('ws.nav.tasks').toLowerCase()}{detail.target_date ? ` · ${t('ws.proj.target')}: ${detail.target_date}` : ''}</p>
          </div>
          <button type="button" onClick={() => setEditing(detail)} className="px-2.5 h-8 rounded-lg bg-[#1c1c1c] border border-[#2a2a2a] text-[11px] text-[#e5e5e5] hover:border-[#404040] transition-colors">{t('ws.proj.edit')}</button>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain px-3 py-3 space-y-3">
          {/* progress */}
          <div className="rounded-2xl bg-[#141414] border border-[#262626] p-3.5">
            <div className="flex items-center gap-2 mb-2">
              <StatusChip s={detail.status} />
              <span className="flex-1" />
              <span className="text-[10px] text-[#737373]">{pct}%</span>
            </div>
            <div className="h-1.5 rounded-full bg-[#262626] overflow-hidden">
              <div className="h-full rounded-full bg-[#FF3366] transition-all" style={{ width: `${pct}%` }} />
            </div>
            {detail.description && <p className="text-[11.5px] text-[#a3a3a3] leading-relaxed mt-2.5">{detail.description}</p>}
            {detail.objective && <p className="text-[11px] text-[#737373] leading-relaxed mt-1.5"><b className="text-[#a3a3a3]">{t('ws.proj.objective')}:</b> {detail.objective}</p>}
          </div>

          {/* milestones */}
          <div className="rounded-2xl bg-[#141414] border border-[#262626] p-3">
            <div className="flex items-center mb-1.5">
              <p className="text-[10.5px] uppercase tracking-wider text-[#737373] font-semibold">{t('ws.proj.milestones')}{(detail.milestones || []).length ? ` · ${msDone}/${detail.milestones.length}` : ''}</p>
              <span className="flex-1" />
              <button type="button" onClick={() => patchProject(detail.id, { milestones: [...(detail.milestones || []), { id: uid(), title: t('ws.proj.milestoneNew'), done: false, date: null }] })} className="text-[10.5px] text-[#FF3366] hover:underline">+ {t('ws.task.add')}</button>
            </div>
            <div className="space-y-1">
              {(detail.milestones || []).map((m) => (
                <div key={m.id} className="flex items-center gap-2 group px-1 py-1 rounded-lg hover:bg-white/[0.03]">
                  <button type="button" onClick={() => patchProject(detail.id, { milestones: detail.milestones.map((x) => (x.id === m.id ? { ...x, done: !x.done } : x)) })} className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${m.done ? 'bg-[#22c55e] border-[#22c55e] text-white' : 'border-[#404040] text-transparent'}`}>
                    <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round"><path d="M20 6L9 17l-5-5" /></svg>
                  </button>
                  <MilestoneTitle m={m} onCommit={(title) => patchProject(detail.id, { milestones: detail.milestones.map((x) => (x.id === m.id ? { ...x, title } : x)) })} />
                  <button type="button" onClick={() => patchProject(detail.id, { milestones: detail.milestones.filter((x) => x.id !== m.id) })} className="text-[#525252] hover:text-red-400 text-[12px] px-1 opacity-0 group-hover:opacity-100">✕</button>
                </div>
              ))}
              {!(detail.milestones || []).length && <p className="text-[11px] text-[#525252] px-1 py-1">{t('ws.proj.noMilestones')}</p>}
            </div>
          </div>

          {/* tasks */}
          <div className="rounded-2xl bg-[#141414] border border-[#262626] p-3">
            <p className="text-[10.5px] uppercase tracking-wider text-[#737373] font-semibold mb-1.5">{t('ws.nav.tasks')}</p>
            <QuickAdd placeholder={t('ws.task.titlePlaceholder')} onAdd={(v) => addTask(detail.id, v)} />
            {(detail.taskRows || []).map((x) => (
              <button key={x.id} type="button" onClick={() => goTo('tasks')} className="w-full flex items-center gap-2 px-1 py-1.5 rounded-lg hover:bg-white/[0.03] text-left">
                <span className={`w-3.5 h-3.5 rounded-full border shrink-0 ${x.status === 'done' ? 'bg-[#22c55e] border-[#22c55e]' : x.status === 'in_progress' ? 'border-[#38bdf8]' : 'border-[#404040]'}`} />
                <span className={`flex-1 text-[12px] truncate ${x.status === 'done' ? 'text-[#525252] line-through' : 'text-[#d4d4d4]'}`}>{x.title}</span>
                {x.due_date && <span className="text-[9.5px] text-[#737373] shrink-0">{x.due_date.slice(5)}</span>}
              </button>
            ))}
            {!(detail.taskRows || []).length && <p className="text-[11px] text-[#525252] px-1 py-1">{t('ws.proj.noTasks')}</p>}
          </div>

          {/* documents */}
          <div className="rounded-2xl bg-[#141414] border border-[#262626] p-3">
            <p className="text-[10.5px] uppercase tracking-wider text-[#737373] font-semibold mb-1.5">{t('ws.nav.documents')}</p>
            {(detail.docRows || []).map((doc) => (
              <button key={doc.id} type="button" onClick={() => goTo('documents')} className="w-full flex items-center gap-2 px-1 py-1.5 rounded-lg hover:bg-white/[0.03] text-left">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#737373" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6" /></svg>
                <span className="flex-1 text-[12px] text-[#d4d4d4] truncate">{doc.title}</span>
                <span className="text-[9.5px] text-[#525252] shrink-0">{doc.folder || ''}</span>
              </button>
            ))}
            {!(detail.docRows || []).length && <p className="text-[11px] text-[#525252] px-1 py-1">{t('ws.proj.noDocs')}</p>}
          </div>

          {/* attached files */}
          <div className="rounded-2xl bg-[#141414] border border-[#262626] p-3">
            <p className="text-[10.5px] uppercase tracking-wider text-[#737373] font-semibold mb-1.5">{t('ws.proj.files')}</p>
            {(detail.file_links || []).map((l, i) => (
              <div key={i} className="flex items-center gap-2 px-1 py-1">
                <span className="flex-1 text-[11.5px] text-[#a3a3a3] truncate font-mono">{l.path}</span>
                <button type="button" onClick={() => patchProject(detail.id, { file_links: detail.file_links.filter((_, j) => j !== i) })} className="text-[#525252] hover:text-red-400 text-[12px] px-1">✕</button>
              </div>
            ))}
            {!(detail.file_links || []).length && <p className="text-[11px] text-[#525252] px-1 py-1">{t('ws.proj.noFiles')}</p>}
            <AttachFileButton onPick={(file) => patchProject(detail.id, { file_links: [...(detail.file_links || []), { workspace: file.workspace, path: file.path }] })} getToken={getToken} t={t} />
          </div>

          <div className="px-1 pb-2">
            <button type="button" onClick={() => { setForceDelete(false); setConfirmDel(detail) }} className="text-[11.5px] text-[#737373] hover:text-red-400 transition-colors">
              {detail.status === 'archived' ? t('ws.proj.delete') : t('ws.proj.archiveOrDelete')}
            </button>
          </div>
        </div>

        {editing && <Editor />}

        <ConfirmDialog
          open={!!confirmDel}
          title={forceDelete ? t('ws.proj.deleteForceConfirm') : t('ws.proj.deleteConfirm')}
          message={t('ws.proj.deleteBody', { name: confirmDel?.name || '' })}
          confirmLabel={forceDelete ? t('ws.proj.delete') : t('ws.proj.delete')}
          cancelLabel={t('common.cancel')}
          onConfirm={removeProject}
          onCancel={() => { setConfirmDel(null); setForceDelete(false) }}
        />
      </div>
    )
  }

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="shrink-0 px-3 pt-1 pb-2 flex items-center gap-1.5">
        <button type="button" onClick={() => setEditing({ name: '', status: 'not_started', milestones: [], file_links: [] })} className="px-2.5 h-8 rounded-lg bg-[#FF3366] text-[11.5px] text-white font-semibold hover:bg-[#ff4d78] transition-colors flex items-center gap-1.5">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M12 5v14" /><path d="M5 12h14" /></svg>
          {t('ws.proj.new')}
        </button>
        {projects && projects.length > 0 && (
          <button type="button" onClick={() => { const p = projects.find((x) => x.status === 'archived'); if (p) openDetail(p.id); else flash(t('ws.proj.noArchived')) }} className="ml-auto px-2.5 h-8 rounded-lg bg-[#1c1c1c] border border-[#2a2a2a] text-[11.5px] text-[#e5e5e5] font-medium hover:border-[#404040] transition-colors">
            {t('ws.proj.showArchived')}
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto overscroll-contain px-2 pb-2">
        {projects === null && (
          <div className="flex items-center justify-center py-14">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" className="animate-spin text-[#FF3366]"><circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2.4" opacity="0.2" /><path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /></svg>
          </div>
        )}
        {failed && <p className="px-6 py-12 text-center text-[13px] text-[#737373]">{t('ws.error')}</p>}
        {projects !== null && projects.length === 0 && !failed && (
          <div className="px-6 py-12 text-center">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#3f3f3f" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="mx-auto mb-4"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" /></svg>
            <p className="text-[13.5px] text-[#a3a3a3] leading-relaxed">{t('ws.proj.empty')}</p>
          </div>
        )}
        {(projects || []).filter((p) => p.status !== 'archived').map((p) => (
          <button key={p.id} type="button" onClick={() => openDetail(p.id)} className="w-full text-left rounded-2xl bg-[#141414] border border-[#262626] p-3.5 mb-2 hover:border-[#404040] transition-colors">
            <div className="flex items-center gap-2 mb-1.5">
              <p className="flex-1 min-w-0 text-[13.5px] font-semibold text-white truncate">{p.name}</p>
              <StatusChip s={p.status} />
            </div>
            {p.description && <p className="text-[11px] text-[#737373] truncate mb-2">{p.description}</p>}
            <div className="flex items-center gap-2">
              <div className="flex-1 h-1.5 rounded-full bg-[#262626] overflow-hidden">
                <div className="h-full rounded-full bg-[#FF3366]" style={{ width: `${p.tasks_total ? Math.round((p.tasks_done / p.tasks_total) * 100) : 0}%` }} />
              </div>
              <span className="text-[9.5px] text-[#525252] shrink-0">{p.tasks_done}/{p.tasks_total}</span>
              {p.target_date && <span className="text-[9.5px] text-[#737373] shrink-0">{p.target_date.slice(5)}</span>}
            </div>
          </button>
        ))}
      </div>

      {editing && <Editor />}

      {toast && (
        <div className="absolute bottom-14 left-1/2 -translate-x-1/2 px-4 py-2 rounded-full bg-[#1f1f1f] border border-[#2e2e2e] text-[12px] text-white shadow-xl shadow-black/50 z-40">{toast}</div>
      )}
    </div>
  )
}

function MilestoneTitle({ m, onCommit }) {
  const [val, setVal] = useState(m.title)
  return (
    <input
      value={val}
      onChange={(e) => setVal(e.target.value)}
      onBlur={() => { if (val.trim() && val !== m.title) onCommit(val.trim()) }}
      onKeyDown={(e) => { if (e.key === 'Enter') e.target.blur() }}
      className={`flex-1 min-w-0 bg-transparent text-[12px] outline-none border-b border-transparent focus:border-[#404040] transition-colors ${m.done ? 'text-[#525252] line-through' : 'text-[#d4d4d4]'}`}
    />
  )
}

function QuickAdd({ placeholder, onAdd }) {
  const [val, setVal] = useState('')
  return (
    <div className="flex gap-1.5 mb-1.5">
      <input
        value={val}
        onChange={(e) => setVal(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && val.trim()) { onAdd(val); setVal('') } }}
        placeholder={placeholder}
        className="flex-1 h-8 px-2.5 rounded-lg bg-[#0d0d0d] border border-[#2a2a2a] text-[12px] text-white placeholder:text-[#525252] outline-none focus:border-[#FF3366]/60 transition-colors"
      />
      <button type="button" onClick={() => { if (val.trim()) { onAdd(val); setVal('') } }} className="px-3 h-8 rounded-lg bg-[#1c1c1c] border border-[#2a2a2a] text-[11.5px] text-white hover:border-[#404040] transition-colors">+</button>
    </div>
  )
}

function AttachFileButton({ onPick, getToken, t }) {
  const [list, setList] = useState(null)
  const pick = async () => {
    const token = (await getToken?.()) || ''
    const res = await fetch('/api/vfs?all=1', { headers: token ? { Authorization: `Bearer ${token}` } : {} })
    const d = await res.json().catch(() => null)
    setList(d?.ok ? (d.files || []).slice(0, 30) : [])
  }
  return (
    <>
      <button type="button" onClick={pick} className="mt-1.5 px-2.5 h-7 rounded-lg bg-[#1c1c1c] border border-[#2a2a2a] text-[10.5px] text-[#a3a3a3] hover:text-white hover:border-[#404040] transition-colors">
        {t('ws.task.attachFile')}
      </button>
      {list && (
        <div className="mt-1.5 max-h-28 overflow-y-auto rounded-lg border border-[#2a2a2a] divide-y divide-[#1f1f1f]">
          {list.map((x) => (
            <button key={`${x.workspace}:${x.path}`} type="button" onClick={() => { onPick(x); setList(null) }} className="w-full text-left px-2.5 py-1.5 text-[11px] text-[#d4d4d4] hover:bg-white/[0.05] truncate font-mono">{x.path}</button>
          ))}
          {!list.length && <p className="px-2.5 py-1.5 text-[10.5px] text-[#525252]">{t('ws.files.empty')}</p>}
        </div>
      )}
    </>
  )
}
