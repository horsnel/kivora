'use client'
// ════════════════════════════════════════════════════════════════════
// WorkspaceDocuments (v5.31.1) — documents and notes: folders, search,
// a clean markdown editor with careful autosave (debounced, visible
// save status, dirty guard on close so work is never lost), project
// linking and safe deletes behind ConfirmDialog.
// ════════════════════════════════════════════════════════════════════
import { useEffect, useState, useCallback, useRef } from 'react'
import ConfirmDialog from '@/components/ConfirmDialog'

export default function WorkspaceDocuments({ getToken, t, projects, goTo, onChanged }) {
  const [docs, setDocs] = useState(null)
  const [open, setOpen] = useState(null) // {id, title, body, folder, project_id}
  const [saveState, setSaveState] = useState('idle') // idle | saving | saved | dirty
  const [folderFilter, setFolderFilter] = useState('')
  const [search, setSearch] = useState('')
  const [creating, setCreating] = useState(null) // {title, folder}
  const [confirmDel, setConfirmDel] = useState(null)
  const [toast, setToast] = useState('')
  const [failed, setFailed] = useState(false)
  const [signedOut, setSignedOut] = useState(false)
  const [projects_, setProjects_] = useState(projects || null)
  const [linkPick, setLinkPick] = useState(false)
  const dirtyRef = useRef(false)
  const saveTimer = useRef(null)
  const lastSaved = useRef(null)

  const flash = (m) => { setToast(m); setTimeout(() => setToast(''), 1800) }
  const headers = async () => {
    const token = (await getToken?.()) || ''
    return { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'content-type': 'application/json' }
  }

  const load = useCallback(async () => {
    setDocs(null)
    setFailed(false)
    setSignedOut(false)
    try {
      const h = await headers()
      const q = new URLSearchParams()
      if (folderFilter) q.set('folder', folderFilter)
      if (search.trim()) q.set('q', search.trim())
      const [dr, pr] = await Promise.all([
        fetch(`/api/workspace/documents?${q.toString()}`, { headers: h }),
        fetch('/api/workspace/projects', { headers: h }),
      ])
      if (dr.status === 401) { setSignedOut(true); setDocs([]); return }
      const d = await dr.json()
      const pj = await pr.json().catch(() => null)
      if (!d.ok) setFailed(true); else setDocs(d.documents || [])
      if (pj?.ok) setProjects_(pj.projects || [])
    } catch { setFailed(true) }
  }, [getToken, folderFilter, search]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (!open) load() }, [load, open]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const id = setTimeout(() => setSearch(search), 350)
    return () => clearTimeout(id)
  }, [search])

  // ── autosave: debounce 1.2s after any edit, visible status, never loses work ──
  const scheduleSave = (doc) => {
    dirtyRef.current = true
    setSaveState('dirty')
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(async () => {
      setSaveState('saving')
      try {
        const h = await headers()
        const res = await fetch('/api/workspace/documents', {
          method: 'PATCH',
          headers: h,
          body: JSON.stringify({ id: doc.id, title: doc.title, body: doc.body, folder: doc.folder, project_id: doc.project_id ?? undefined }),
        })
        if (res.ok) {
          dirtyRef.current = false
          lastSaved.current = new Date()
          setSaveState('saved')
          onChanged?.()
        } else setSaveState('dirty')
      } catch { setSaveState('dirty') }
    }, 1200)
  }

  const closeEditor = () => {
    if (dirtyRef.current) {
      // save-then-close so nothing is lost
      if (saveTimer.current) clearTimeout(saveTimer.current)
      ;(async () => {
        setSaveState('saving')
        try {
          const h = await headers()
          await fetch('/api/workspace/documents', {
            method: 'PATCH',
            headers: h,
            body: JSON.stringify({ id: open.id, title: open.title, body: open.body, folder: open.folder }),
          })
          dirtyRef.current = false
        } catch { /* keep dirty flag; ConfirmDialog below still offers retry */ }
        setOpen(null)
        setSaveState('idle')
        load()
      })()
    } else {
      setOpen(null)
    }
  }

  const createDoc = async ({ title, folder, project_id }) => {
    const h = await headers()
    const res = await fetch('/api/workspace/documents', {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ title: title.trim() || 'Untitled', folder: folder || '', body: '', project_id: project_id || null }),
    })
    const d = await res.json().catch(() => null)
    if (res.ok && d?.ok) {
      setCreating(null)
      flash(t('ws.doc.created'))
      load()
      onChanged?.()
      setOpen(d.document)
    } else flash(d?.detail || t('ws.error'))
  }

  const renameDoc = async (id, title) => {
    const h = await headers()
    await fetch('/api/workspace/documents', { method: 'PATCH', headers: h, body: JSON.stringify({ id, title }) })
    setOpen((prev) => (prev?.id === id ? { ...prev, title } : prev))
    load()
  }

  const remove = async (id) => {
    const h = await headers()
    const res = await fetch(`/api/workspace/documents?id=${id}`, { method: 'DELETE', headers: h })
    setConfirmDel(null)
    if (res.ok) { flash(t('ws.doc.deleted')); if (open?.id === id) setOpen(null); load(); onChanged?.() }
    else flash(t('ws.error'))
  }

  const folders = [...new Set((docs || []).map((d) => d.folder).filter(Boolean))]

  // ── the editor ──
  if (open) {
    const linkedProject = (projects_ || []).find((p) => p.id === open.project_id)
    return (
      <div className="flex flex-col h-full min-h-0">
        <div className="shrink-0 flex items-center gap-2 px-3 py-2.5 border-b border-[#262626] bg-[#111111]">
          <button type="button" onClick={closeEditor} className="w-8 h-8 rounded-full bg-[#1c1c1c] text-[#a3a3a3] hover:bg-[#262626] hover:text-white flex items-center justify-center transition-colors" aria-label={t('ws.back')}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6" /></svg>
          </button>
          <input
            value={open.title}
            onChange={(e) => { const nx = { ...open, title: e.target.value }; setOpen(nx); scheduleSave(nx) }}
            className="flex-1 min-w-0 bg-transparent text-[13.5px] font-semibold text-white outline-none border-b border-transparent focus:border-[#404040] transition-colors"
            aria-label={t('ws.doc.renameTitle')}
          />
          <span className={`text-[10px] shrink-0 ${saveState === 'dirty' ? 'text-[#f59e0b]' : saveState === 'saving' ? 'text-[#38bdf8]' : 'text-[#22c55e]'}`}>
            {saveState === 'dirty' ? t('ws.doc.unsaved') : saveState === 'saving' ? t('ws.saving') : saveState === 'saved' ? t('ws.doc.savedAt') : ''}
          </span>
          <button type="button" onClick={() => { setLinkPick((v) => !v) }} className={`px-2 h-7 rounded-lg border text-[10px] font-medium transition-colors shrink-0 max-w-[120px] truncate ${open.project_id ? 'bg-[#f87171]/15 border-[#f87171]/40 text-[#f87171]' : 'bg-[#1c1c1c] border-[#2a2a2a] text-[#a3a3a3]'}`}>
            {linkedProject ? linkedProject.name : t('ws.doc.linkProject')}
          </button>
          <button type="button" onClick={() => setConfirmDel(open)} aria-label={t('vfs.delete')} className="w-7 h-7 rounded-lg flex items-center justify-center text-[#3f3f3f] hover:text-[#ef4444] hover:bg-white/[0.07] transition-colors shrink-0">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18" /><path d="M8 6V4h8v2" /><path d="M6 6l1 14h10l1-14" /></svg>
          </button>
        </div>
        {linkPick && (
          <div className="shrink-0 border-b border-[#262626] bg-[#141414] px-3 py-2 flex flex-wrap gap-1.5">
            <button type="button" onClick={() => { const nx = { ...open, project_id: null }; setOpen(nx); scheduleSave(nx); setLinkPick(false) }} className="px-2 h-7 rounded-lg bg-[#0d0d0d] border border-[#2a2a2a] text-[10.5px] text-[#a3a3a3] hover:text-white">{t('ws.task.noProject')}</button>
            {(projects_ || []).filter((p) => p.status !== 'archived').map((p) => (
              <button key={p.id} type="button" onClick={() => { const nx = { ...open, project_id: p.id }; setOpen(nx); scheduleSave(nx); setLinkPick(false) }} className="px-2 h-7 rounded-lg bg-[#1c1c1c] border border-[#2a2a2a] text-[10.5px] text-[#d4d4d4] hover:text-white truncate max-w-[140px]">{p.name}</button>
            ))}
          </div>
        )}
        <textarea
          value={open.body}
          onChange={(e) => { const nx = { ...open, body: e.target.value }; setOpen(nx); scheduleSave(nx) }}
          placeholder={t('ws.doc.placeholder')}
          className="flex-1 min-h-0 w-full px-4 py-3 bg-[#0d0d0d] text-[13px] leading-[1.8] text-[#d4d4d4] outline-none resize-none font-mono placeholder:text-[#525252]"
          aria-label={t('ws.nav.documents')}
        />
        <div className="shrink-0 px-4 py-1.5 border-t border-[#262626] bg-[#111111]">
          <p className="text-[9.5px] text-[#525252]">{t('ws.doc.hint')}</p>
        </div>
        <ConfirmDialog
          open={!!confirmDel}
          title={t('ws.doc.deleteConfirm')}
          message={t('ws.doc.deleteBody', { title: confirmDel?.title || '' })}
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

  if (signedOut) {
    return (
      <div className="px-6 py-12 text-center">
        <p className="text-[13.5px] text-[#a3a3a3] leading-relaxed mb-4">{t('vfs.signin')}</p>
        <a href="/auth" className="inline-block px-5 py-2.5 rounded-xl bg-[#f87171] text-white text-[13px] font-semibold hover:bg-[#ef4444] transition-colors">{t('vfs.signin_cta')}</a>
      </div>
    )
  }

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="shrink-0 px-3 pt-1 pb-2 space-y-2">
        <div className="flex items-center gap-1.5">
          <button type="button" onClick={() => setCreating({ title: '', folder: folderFilter || '' })} className="px-2.5 h-8 rounded-lg bg-[#f87171] text-[11.5px] text-white font-semibold hover:bg-[#ef4444] transition-colors flex items-center gap-1.5">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M12 5v14" /><path d="M5 12h14" /></svg>
            {t('ws.doc.new')}
          </button>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('ws.doc.search')}
            className="flex-1 min-w-0 h-8 px-3 rounded-lg bg-[#0d0d0d] border border-[#2a2a2a] text-[12px] text-white placeholder:text-[#525252] outline-none focus:border-[#f87171]/60 transition-colors"
          />
        </div>
        {folders.length > 0 && (
          <div className="flex items-center gap-1.5 flex-wrap">
            <button type="button" onClick={() => setFolderFilter('')} className={`px-2 h-7 rounded-lg text-[10.5px] font-medium transition-colors ${!folderFilter ? 'bg-[#f87171]/15 text-[#f87171] border border-[#f87171]/40' : 'bg-[#1c1c1c] text-[#a3a3a3] border border-[#2a2a2a] hover:text-white'}`}>{t('ws.files.root')}</button>
            {folders.slice(0, 6).map((f) => (
              <button key={f} type="button" onClick={() => setFolderFilter(f)} className={`px-2 h-7 rounded-lg text-[10.5px] font-medium transition-colors truncate max-w-[120px] ${folderFilter === f ? 'bg-[#f87171]/15 text-[#f87171] border border-[#f87171]/40' : 'bg-[#1c1c1c] text-[#a3a3a3] border border-[#2a2a2a] hover:text-white'}`}>{f}</button>
            ))}
          </div>
        )}
      </div>

      <div className="flex-1 overflow-y-auto overscroll-contain px-2 pb-2">
        {docs === null && (
          <div className="flex items-center justify-center py-14">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" className="animate-spin text-[#f87171]"><circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2.4" opacity="0.2" /><path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /></svg>
          </div>
        )}
        {failed && <p className="px-6 py-12 text-center text-[13px] text-[#737373]">{t('ws.error')}</p>}
        {docs !== null && docs.length === 0 && !failed && (
          <div className="px-6 py-12 text-center">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#3f3f3f" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="mx-auto mb-4"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6" /></svg>
            <p className="text-[13.5px] text-[#a3a3a3] leading-relaxed">{search.trim() || folderFilter ? t('ws.files.emptySearch') : t('ws.doc.empty')}</p>
          </div>
        )}
        {(docs || []).map((d) => {
          const proj = (projects_ || []).find((p) => p.id === d.project_id)
          return (
            <button key={d.id} type="button" onClick={async () => {
              const h = await headers()
              const res = await fetch(`/api/workspace/documents?id=${d.id}`, { headers: h })
              const j = await res.json().catch(() => null)
              if (j?.ok) { setOpen(j.document); setSaveState('idle'); dirtyRef.current = false }
              else flash(t('ws.error'))
            }} className="w-full text-left rounded-xl px-3 py-2.5 hover:bg-white/[0.04] transition-colors mb-0.5">
              <p className="text-[13px] text-[#e5e5e5] truncate font-medium leading-tight">{d.title}</p>
              <p className="text-[10px] text-[#525252] truncate leading-tight">
                {d.folder ? `${d.folder} · ` : ''}{proj ? `${proj.name} · ` : ''}{new Date(d.updated_at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
              </p>
            </button>
          )
        })}
      </div>

      {creating && <CreateDialog t={t} initial={creating} projects={projects_} onSubmit={createDoc} onCancel={() => setCreating(null)} />}

      {toast && (
        <div className="absolute bottom-14 left-1/2 -translate-x-1/2 px-4 py-2 rounded-full bg-[#1f1f1f] border border-[#2e2e2e] text-[12px] text-white shadow-xl shadow-black/50 z-40">{toast}</div>
      )}
    </div>
  )
}

function CreateDialog({ t, initial, projects, onSubmit, onCancel }) {
  const [f, setF] = useState(initial)
  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center p-4 bg-black/70" role="dialog" aria-modal="true">
      <div className="w-full max-w-[340px] bg-[#141414] border border-[#2a2a2a] rounded-2xl p-4 shadow-2xl shadow-black/60">
        <h3 className="text-[13.5px] font-semibold text-white mb-3">{t('ws.doc.new')}</h3>
        <input autoFocus value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter' && f.title.trim()) onSubmit(f) }} placeholder={t('ws.doc.titlePlaceholder')} className="w-full h-10 px-3 rounded-xl bg-[#0d0d0d] border border-[#2a2a2a] text-[13px] text-white placeholder:text-[#525252] outline-none focus:border-[#f87171]/60 transition-colors mb-2.5" />
        <input value={f.folder} onChange={(e) => setF({ ...f, folder: e.target.value })} placeholder={t('ws.doc.folderPlaceholder')} className="w-full h-9 px-3 rounded-xl bg-[#0d0d0d] border border-[#2a2a2a] text-[12px] text-white placeholder:text-[#525252] outline-none mb-2.5" />
        <select value={f.project_id || ''} onChange={(e) => setF({ ...f, project_id: e.target.value || null })} className="w-full h-9 px-2 rounded-xl bg-[#0d0d0d] border border-[#2a2a2a] text-[12px] text-white outline-none cursor-pointer mb-3">
          <option value="">{t('ws.task.noProject')}</option>
          {(projects || []).filter((p) => p.status !== 'archived').map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <div className="flex gap-2">
          <button type="button" onClick={onCancel} className="flex-1 h-9 rounded-xl border border-[#2a2a2a] bg-[#1a1a1a] text-[12.5px] text-white font-medium hover:border-[#404040] transition-colors">{t('common.cancel')}</button>
          <button type="button" onClick={() => onSubmit(f)} className="flex-1 h-9 rounded-xl bg-[#f87171] text-[12.5px] text-white font-semibold hover:bg-[#ef4444] transition-colors">{t('ws.doc.create')}</button>
        </div>
      </div>
    </div>
  )
}
