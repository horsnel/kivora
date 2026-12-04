'use client'
// ════════════════════════════════════════════════════════════════════
// WorkspaceTasks (v5.31.1) — task management: views (all, today,
// upcoming, overdue, completed, by project), a Kanban-style board,
// priorities, deadlines, subtasks, notes and file links. Every action
// hits /api/workspace/tasks; destructive deletes confirm first.
// ════════════════════════════════════════════════════════════════════
import { useEffect, useState, useCallback } from 'react'
import ConfirmDialog from '@/components/ConfirmDialog'

const PRIO_COLOR = { urgent: '#FF3366', high: '#f59e0b', medium: '#38bdf8', low: '#22c55e' }
const STATUS_LABEL = { todo: 'ws.task.col_todo', in_progress: 'ws.task.col_doing', done: 'ws.task.col_done' }
const today = () => new Date().toISOString().slice(0, 10)

const uid = () => `st_${Math.random().toString(36).slice(2, 9)}`

export default function WorkspaceTasks({ getToken, t, onChanged }) {
  const [tasks, setTasks] = useState(null)
  const [projects, setProjects] = useState([])
  const [view, setView] = useState('all')
  const [projectFilter, setProjectFilter] = useState('')
  const [board, setBoard] = useState(false)
  const [editing, setEditing] = useState(null) // task object being created/edited
  const [confirmDel, setConfirmDel] = useState(null)
  const [toast, setToast] = useState('')
  const [failed, setFailed] = useState(false)
  const [signedOut, setSignedOut] = useState(false)

  const flash = (m) => { setToast(m); setTimeout(() => setToast(''), 1800) }

  const headers = async () => {
    const token = (await getToken?.()) || ''
    return { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'content-type': 'application/json' }
  }

  const load = useCallback(async () => {
    setTasks(null)
    setFailed(false)
    setSignedOut(false)
    try {
      const h = await headers()
      const q = new URLSearchParams({ view })
      if (projectFilter) q.set('project_id', projectFilter)
      const [tr, pr] = await Promise.all([
        fetch(`/api/workspace/tasks?${q.toString()}`, { headers: h }),
        fetch('/api/workspace/projects', { headers: h }),
      ])
      if (tr.status === 401 || pr.status === 401) { setSignedOut(true); setTasks([]); return }
      const td = await tr.json()
      const pd = await pr.json()
      if (!td.ok) setFailed(true); else setTasks(td.tasks || [])
      if (pd.ok) setProjects((pd.projects || []).filter((p) => p.status !== 'archived'))
    } catch { setFailed(true) }
  }, [getToken, view, projectFilter]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load() }, [load])

  const patchTask = async (id, patch) => {
    setTasks((prev) => (prev || []).map((x) => (x.id === id ? { ...x, ...patch } : x)))
    const h = await headers()
    const res = await fetch('/api/workspace/tasks', { method: 'PATCH', headers: h, body: JSON.stringify({ id, ...patch }) })
    if (!res.ok) { flash(t('ws.error')); load() } else onChanged?.()
    if (patch.status) {
      const nt = (await res.json().catch(() => null))?.task
      if (nt) setTasks((prev) => (prev || []).map((x) => (x.id === id ? nt : x)))
    }
  }

  const remove = async (id) => {
    const h = await headers()
    const res = await fetch(`/api/workspace/tasks?id=${id}`, { method: 'DELETE', headers: h })
    setConfirmDel(null)
    if (res.ok) { flash(t('ws.task.deleted')); setEditing(null); load(); onChanged?.() }
    else flash(t('ws.error'))
  }

  const saveTask = async (task) => {
    const h = await headers()
    const body = JSON.stringify({
      id: task.id,
      title: task.title,
      notes: task.notes || '',
      priority: task.priority || 'medium',
      status: task.status || 'todo',
      due_date: task.due_date || null,
      project_id: task.project_id || null,
      subtasks: task.subtasks || [],
      file_links: task.file_links || [],
    })
    const res = await fetch('/api/workspace/tasks', { method: task.id ? 'PATCH' : 'POST', headers: h, body })
    const d = await res.json().catch(() => null)
    if (res.ok && d?.ok) {
      setEditing(null)
      flash(t(task.id ? 'ws.task.updated' : 'ws.task.created'))
      load()
      onChanged?.()
    } else {
      flash(d?.detail || t('ws.error'))
    }
  }

  const visible = (tasks || []).filter((x) => {
    if (view === 'all' || view === 'completed') return true
    const td = today()
    if (view === 'today') return x.due_date === td
    if (view === 'overdue') return x.due_date && x.due_date < td
    if (view === 'upcoming') return x.due_date && x.due_date > td
    return true
  })

  const projectName = (id) => projects.find((p) => p.id === id)?.name
  const DueChip = ({ task }) => task.due_date ? (
    <span className={`text-[9.5px] px-1.5 py-0.5 rounded-md shrink-0 ${task.due_date < today() && task.status !== 'done' ? 'bg-[#FF3366]/15 text-[#FF3366]' : 'bg-[#1c1c1c] text-[#737373]'}`}>
      {task.due_date.slice(5)}
    </span>
  ) : null
  const PrioChip = ({ p }) => (
    <span className="text-[9px] uppercase font-bold px-1.5 py-0.5 rounded-md shrink-0" style={{ color: PRIO_COLOR[p] || '#737373', background: `${PRIO_COLOR[p] || '#737373'}1f` }}>{p}</span>
  )

  const TaskRow = ({ x, compact }) => (
    <div className="group flex items-center gap-2.5 rounded-xl px-3 py-2.5 hover:bg-white/[0.04] transition-colors">
      <button
        type="button"
        aria-label={t('ws.task.complete')}
        onClick={() => patchTask(x.id, { status: x.status === 'done' ? 'todo' : 'done' })}
        className={`shrink-0 w-5 h-5 rounded-md border flex items-center justify-center transition-colors ${x.status === 'done' ? 'bg-[#22c55e] border-[#22c55e] text-white' : 'border-[#404040] text-transparent hover:border-[#737373]'}`}
      >
        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6L9 17l-5-5" /></svg>
      </button>
      <button type="button" onClick={() => setEditing(x)} className="flex-1 min-w-0 text-left">
        <p className={`text-[13px] truncate font-medium leading-tight ${x.status === 'done' ? 'text-[#525252] line-through' : 'text-[#e5e5e5]'}`}>{x.title}</p>
        {!compact && (
          <p className="text-[10px] text-[#525252] truncate leading-tight">
            {projectName(x.project_id) ? `${projectName(x.project_id)} · ` : ''}
            {(x.subtasks || []).length ? `${(x.subtasks || []).filter((s) => s.done).length}/${x.subtasks.length} ${t('ws.task.subtasks')} · ` : ''}
            {(x.file_links || []).length ? `${x.file_links.length} ${t('ws.task.files')} · ` : ''}
          </p>
        )}
      </button>
      {!compact && <PrioChip p={x.priority} />}
      <DueChip task={x} />
      <button type="button" onClick={() => setConfirmDel(x)} aria-label={t('vfs.delete')} className="shrink-0 w-7 h-7 rounded-lg flex items-center justify-center text-[#3f3f3f] hover:text-red-400 hover:bg-white/[0.07] transition-colors">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18" /><path d="M8 6V4h8v2" /><path d="M6 6l1 14h10l1-14" /></svg>
      </button>
    </div>
  )

  // ── editor dialog ──
  const Editor = () => {
    const [f, setF] = useState(editing)
    const [st, setSt] = useState('')
    const addSub = () => {
      if (!st.trim()) return
      setF({ ...f, subtasks: [...(f.subtasks || []), { id: uid(), title: st.trim(), done: false }] })
      setSt('')
    }
    return (
      <div className="absolute inset-0 z-30 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-[2px] p-0 sm:p-4" role="dialog" aria-modal="true">
        <div className="w-full sm:max-w-[400px] max-h-[88%] overflow-y-auto p-4 sm:bg-[#141414] sm:border sm:border-[#2a2a2a] sm:rounded-2xl sm:shadow-2xl sm:shadow-black/60">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-[13.5px] font-semibold text-white">{f.id ? t('ws.task.edit') : t('ws.task.new')}</h3>
            {f.id && (
              <button type="button" onClick={() => setConfirmDel(f)} className="text-[11px] text-red-400 hover:underline">{t('vfs.delete')}</button>
            )}
          </div>
          <input
            value={f.title}
            onChange={(e) => setF({ ...f, title: e.target.value })}
            placeholder={t('ws.task.titlePlaceholder')}
            className="w-full h-10 px-3 rounded-xl bg-[#0d0d0d] border border-[#2a2a2a] text-[13px] text-white placeholder:text-[#525252] outline-none focus:border-[#FF3366]/60 transition-colors mb-2.5"
          />
          <textarea
            value={f.notes || ''}
            onChange={(e) => setF({ ...f, notes: e.target.value })}
            placeholder={t('ws.task.notesPlaceholder')}
            rows={2}
            className="w-full px-3 py-2 rounded-xl bg-[#0d0d0d] border border-[#2a2a2a] text-[12.5px] text-white placeholder:text-[#525252] outline-none focus:border-[#FF3366]/60 transition-colors resize-none mb-2.5"
          />
          <div className="grid grid-cols-3 gap-2 mb-2.5">
            <label className="block">
              <span className="text-[9.5px] uppercase text-[#737373] font-semibold">{t('ws.files.sort')}</span>
              <select value={f.priority || 'medium'} onChange={(e) => setF({ ...f, priority: e.target.value })} className="mt-1 w-full h-9 px-2 rounded-lg bg-[#0d0d0d] border border-[#2a2a2a] text-[11.5px] text-white outline-none cursor-pointer">
                {['low', 'medium', 'high', 'urgent'].map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="text-[9.5px] uppercase text-[#737373] font-semibold">{t('ws.task.due')}</span>
              <input type="date" value={f.due_date || ''} onChange={(e) => setF({ ...f, due_date: e.target.value || null })} className="mt-1 w-full h-9 px-2 rounded-lg bg-[#0d0d0d] border border-[#2a2a2a] text-[11px] text-white outline-none [color-scheme:dark]" />
            </label>
            <label className="block">
              <span className="text-[9.5px] uppercase text-[#737373] font-semibold">{t('ws.nav.projects')}</span>
              <select value={f.project_id || ''} onChange={(e) => setF({ ...f, project_id: e.target.value || null })} className="mt-1 w-full h-9 px-2 rounded-lg bg-[#0d0d0d] border border-[#2a2a2a] text-[11.5px] text-white outline-none cursor-pointer">
                <option value="">{t('ws.task.noProject')}</option>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
          </div>

          {/* subtasks */}
          <div className="mb-2.5">
            <span className="text-[9.5px] uppercase text-[#737373] font-semibold">{t('ws.task.subtasks')}</span>
            <div className="mt-1 space-y-1">
              {(f.subtasks || []).map((s) => (
                <div key={s.id} className="flex items-center gap-2 group">
                  <button type="button" onClick={() => setF({ ...f, subtasks: f.subtasks.map((x2) => (x2.id === s.id ? { ...x2, done: !x2.done } : x2)) })} className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${s.done ? 'bg-[#22c55e] border-[#22c55e] text-white' : 'border-[#404040] text-transparent'}`}>
                    <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round"><path d="M20 6L9 17l-5-5" /></svg>
                  </button>
                  <span className={`flex-1 text-[12px] truncate ${s.done ? 'text-[#525252] line-through' : 'text-[#d4d4d4]'}`}>{s.title}</span>
                  <button type="button" onClick={() => setF({ ...f, subtasks: f.subtasks.filter((x2) => x2.id !== s.id) })} className="text-[#525252] hover:text-red-400 text-[12px] px-1">✕</button>
                </div>
              ))}
            </div>
            <div className="flex gap-1.5 mt-1.5">
              <input value={st} onChange={(e) => setSt(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addSub() } }} placeholder={t('ws.task.subtaskPlaceholder')} className="flex-1 h-8 px-2.5 rounded-lg bg-[#0d0d0d] border border-[#2a2a2a] text-[12px] text-white placeholder:text-[#525252] outline-none" />
              <button type="button" onClick={addSub} className="px-3 h-8 rounded-lg bg-[#1c1c1c] border border-[#2a2a2a] text-[11.5px] text-white hover:border-[#404040] transition-colors">+</button>
            </div>
          </div>

          {/* file links */}
          <div className="mb-3">
            <span className="text-[9.5px] uppercase text-[#737373] font-semibold">{t('ws.task.files')}</span>
            <div className="mt-1 space-y-1">
              {(f.file_links || []).map((l, i) => (
                <div key={i} className="flex items-center gap-2">
                  <span className="flex-1 text-[11.5px] text-[#a3a3a3] truncate font-mono">{l.path}</span>
                  <button type="button" onClick={() => setF({ ...f, file_links: f.file_links.filter((_, j) => j !== i) })} className="text-[#525252] hover:text-red-400 text-[12px] px-1">✕</button>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={async () => {
                const h = await headers()
                const res = await fetch('/api/vfs?all=1', { headers: h })
                const d = await res.json().catch(() => null)
                if (d?.ok && (d.files || []).length) setF({ ...f, __pick: d.files.slice(0, 30) })
              }}
              className="mt-1.5 px-2.5 h-7 rounded-lg bg-[#1c1c1c] border border-[#2a2a2a] text-[10.5px] text-[#a3a3a3] hover:text-white hover:border-[#404040] transition-colors"
            >
              {t('ws.task.attachFile')}
            </button>
            {f.__pick && (
              <div className="mt-1.5 max-h-28 overflow-y-auto rounded-lg border border-[#2a2a2a] divide-y divide-[#1f1f1f]">
                {f.__pick.map((x) => (
                  <button key={`${x.workspace}:${x.path}`} type="button" onClick={() => { setF({ ...f, file_links: [...(f.file_links || []), { workspace: x.workspace, path: x.path, name: x.path.split('/').pop() }], __pick: null }) }} className="w-full text-left px-2.5 py-1.5 text-[11px] text-[#d4d4d4] hover:bg-white/[0.05] truncate font-mono">{x.path}</button>
                ))}
              </div>
            )}
          </div>

          <div className="flex gap-2">
            <button type="button" onClick={() => setEditing(null)} className="flex-1 h-9 rounded-xl border border-[#2a2a2a] bg-[#1a1a1a] text-[12.5px] text-white font-medium hover:border-[#404040] transition-colors">{t('common.cancel')}</button>
            <button type="button" disabled={!f.title?.trim()} onClick={() => { const { __pick, ...rest } = f; saveTask(rest) }} className="flex-1 h-9 rounded-xl bg-[#FF3366] text-[12.5px] text-white font-semibold hover:bg-[#ff4d78] transition-colors disabled:opacity-50">{t('ws.save')}</button>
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

  const doneCount = (visible || []).filter((x) => x.status === 'done').length

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="shrink-0 px-3 pt-1 pb-2 space-y-2">
        <div className="flex items-center gap-1.5 flex-wrap">
          <button type="button" onClick={() => setEditing({ title: '', priority: 'medium', status: 'todo', subtasks: [], file_links: [] })} className="px-2.5 h-8 rounded-lg bg-[#FF3366] text-[11.5px] text-white font-semibold hover:bg-[#ff4d78] transition-colors flex items-center gap-1.5">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M12 5v14" /><path d="M5 12h14" /></svg>
            {t('ws.task.new')}
          </button>
          <button type="button" onClick={() => setBoard((v) => !v)} className={`px-2.5 h-8 rounded-lg border text-[11.5px] font-medium transition-colors ${board ? 'bg-[#FF3366]/15 border-[#FF3366]/40 text-[#FF3366]' : 'bg-[#1c1c1c] border-[#2a2a2a] text-[#e5e5e5] hover:border-[#404040]'}`}>
            {t('ws.task.board')}
          </button>
          <select value={projectFilter} onChange={(e) => setProjectFilter(e.target.value)} className="ml-auto h-8 px-2 rounded-lg bg-[#1c1c1c] border border-[#2a2a2a] text-[10.5px] text-[#a3a3a3] outline-none cursor-pointer max-w-[130px]">
            <option value="">{t('ws.task.allProjects')}</option>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
        {!board && (
          <div className="flex items-center gap-1.5 flex-wrap">
            {['all', 'today', 'upcoming', 'overdue', 'completed'].map((v) => (
              <button key={v} type="button" onClick={() => setView(v)} className={`px-2 h-7 rounded-lg text-[10.5px] font-medium transition-colors ${view === v ? 'bg-[#FF3366]/15 text-[#FF3366] border border-[#FF3366]/40' : 'bg-[#1c1c1c] text-[#a3a3a3] border border-[#2a2a2a] hover:text-white'}`}>
                {t(`ws.task.view_${v}`)}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="flex-1 overflow-y-auto overscroll-contain px-2 pb-2">
        {tasks === null && (
          <div className="flex items-center justify-center py-14">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" className="animate-spin text-[#FF3366]"><circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2.4" opacity="0.2" /><path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /></svg>
          </div>
        )}
        {failed && <p className="px-6 py-12 text-center text-[13px] text-[#737373]">{t('ws.error')}</p>}

        {!board && tasks !== null && visible.length === 0 && !failed && (
          <div className="px-6 py-12 text-center">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#3f3f3f" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="mx-auto mb-4"><path d="M9 11l3 3L22 4" /><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" /></svg>
            <p className="text-[13.5px] text-[#a3a3a3] leading-relaxed">{t('ws.task.empty')}</p>
          </div>
        )}
        {!board && visible.map((x) => <TaskRow key={x.id} x={x} />)}

        {board && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 px-1">
            {['todo', 'in_progress', 'done'].map((col) => {
              const items = visible.filter((x) => x.status === col)
              return (
                <div key={col} className="rounded-2xl bg-[#141414] border border-[#262626] p-2 min-h-[120px]">
                  <p className="text-[10px] uppercase tracking-wider text-[#737373] font-semibold px-1 pb-1.5 flex items-center gap-1.5">
                    {t(STATUS_LABEL[col])}
                    <span className="text-[#525252]">{items.length}</span>
                  </p>
                  {items.map((x) => (
                    <div key={x.id} className="rounded-xl bg-[#0d0d0d] border border-[#262626] px-2.5 py-2 mb-1.5">
                      <button type="button" onClick={() => setEditing(x)} className="w-full text-left">
                        <p className={`text-[12px] font-medium truncate leading-tight ${x.status === 'done' ? 'text-[#525252] line-through' : 'text-[#e5e5e5]'}`}>{x.title}</p>
                      </button>
                      <div className="flex items-center gap-1.5 mt-1.5">
                        <PrioChip p={x.priority} />
                        <DueChip task={x} />
                        <span className="flex-1" />
                        {col !== 'todo' && (
                          <button type="button" aria-label={t('ws.back')} onClick={() => patchTask(x.id, { status: col === 'done' ? 'in_progress' : 'todo' })} className="w-6 h-6 rounded-md bg-[#1c1c1c] border border-[#2a2a2a] text-[#a3a3a3] hover:text-white flex items-center justify-center">
                            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6" /></svg>
                          </button>
                        )}
                        {col !== 'done' && (
                          <button type="button" aria-label={t('ws.task.col_done')} onClick={() => patchTask(x.id, { status: col === 'todo' ? 'in_progress' : 'done' })} className="w-6 h-6 rounded-md bg-[#1c1c1c] border border-[#2a2a2a] text-[#a3a3a3] hover:text-white flex items-center justify-center">
                            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M9 18l6-6-6-6" /></svg>
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                  {items.length === 0 && <p className="text-[10.5px] text-[#525252] px-1.5 py-2">{t('ws.task.colEmpty')}</p>}
                </div>
              )
            })}
          </div>
        )}
      </div>

      {!board && tasks !== null && visible.length > 0 && (
        <div className="shrink-0 px-4 py-2 border-t border-[#262626] bg-[#111111]">
          <p className="text-[10.5px] text-[#525252]">{t('ws.task.footer', { n: visible.length, done: doneCount })}</p>
        </div>
      )}

      {editing && <Editor />}

      <ConfirmDialog
        open={!!confirmDel}
        title={t('ws.task.deleteConfirm')}
        message={confirmDel ? t('ws.task.deleteBody', { title: confirmDel.title }) : ''}
        confirmLabel={t('vfs.delete')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => remove(confirmDel.id)}
        onCancel={() => setConfirmDel(null)}
      />

      {toast && (
        <div className="absolute bottom-14 left-1/2 -translate-x-1/2 px-4 py-2 rounded-full bg-[#1f1f1f] border border-[#2e2e2e] text-[12px] text-white shadow-xl shadow-black/50 z-40">{toast}</div>
      )}
    </div>
  )
}
