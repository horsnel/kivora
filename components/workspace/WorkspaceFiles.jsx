'use client'
// ════════════════════════════════════════════════════════════════════
// WorkspaceFiles (v5.31.0) — the expanded Files area: folders, search,
// type filters, sorting, star, rename, move, multi-select bulk
// download / delete, upload from device, inline previews and a trash
// recovery area. Every action hits the real /api/vfs endpoints.
// ════════════════════════════════════════════════════════════════════
import { useEffect, useState, useCallback, useRef } from 'react'
import ConfirmDialog from '@/components/ConfirmDialog'
import FilePreview from '@/components/workspace/FilePreview'
import { EXT_COLOR, extOf, kindOf, fmtSize, fmtDate, fmtDay, dirOf, baseOf, foldersUnder, isKeepMarker } from '@/lib/fileMeta'

const MAX_UPLOAD_BYTES = 4 * 1024 * 1024 // client-side upload cap (server caps at 5 MB)

function AuthHeaders(getToken) {
  return (async () => {
    const token = (await getToken?.()) || ''
    return token ? { Authorization: `Bearer ${token}` } : {}
  })()
}

async function fileToB64(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result).split(',')[1] || '')
    r.onerror = reject
    r.readAsDataURL(file)
  })
}

export default function WorkspaceFiles({ getToken, t, workspace, scope, onChanged }) {
  const [files, setFiles] = useState(null) // null = loading
  const [folder, setFolder] = useState('')
  const [search, setSearch] = useState('')
  const [searchLive, setSearchLive] = useState('')
  const [kind, setKind] = useState('all')
  const [sort, setSort] = useState('recent')
  const [starredOnly, setStarredOnly] = useState(false)
  const [trashMode, setTrashMode] = useState(false)
  const [selectMode, setSelectMode] = useState(false)
  const [selection, setSelection] = useState(() => new Set())
  const [preview, setPreview] = useState(null)
  const [dialog, setDialog] = useState(null) // {type:'newFolder'|'rename'|'move', path?, value?}
  const [confirmDelete, setConfirmDelete] = useState(null) // {paths:[], title}
  const [busy, setBusy] = useState('')
  const [toast, setToast] = useState('')
  const [failed, setFailed] = useState(false)
  const [signedOut, setSignedOut] = useState(false)
  const uploadRef = useRef(null)
  const toastTimer = useRef(null)

  const flash = useCallback((msg) => {
    setToast(msg)
    if (toastTimer.current) clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(''), 2000)
  }, [])

  const wsFor = (row) => (scope === 'all' && row?.workspace ? row.workspace : workspace || 'default')

  const load = useCallback(async () => {
    setFiles(null)
    setFailed(false)
    setSignedOut(false)
    try {
      const headers = await AuthHeaders(getToken)
      const q = new URLSearchParams()
      if (scope === 'all') q.set('all', '1')
      else q.set('workspace', workspace || 'default')
      if (searchLive.trim()) q.set('search', searchLive.trim())
      if (starredOnly) q.set('starred', '1')
      if (trashMode) q.set('trash', '1')
      const res = await fetch(`/api/vfs?${q.toString()}`, { headers })
      if (res.status === 401) { setSignedOut(true); setFiles([]); return }
      const d = await res.json()
      if (!d.ok) setFailed(true)
      else setFiles(d.files || [])
    } catch {
      setFailed(true)
    }
  }, [getToken, workspace, scope, searchLive, starredOnly, trashMode])

  useEffect(() => { if (!preview) load() }, [load, preview]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const id = setTimeout(() => setSearchLive(search), 350)
    return () => clearTimeout(id)
  }, [search])
  useEffect(() => { setFolder(''); setSelection(new Set()); setSelectMode(false) }, [trashMode, scope, searchLive, starredOnly])

  // ── derived views ──
  const visibleRows = trashMode ? [] : (() => {
    let rows = (files || []).filter((f) => !isKeepMarker(f.path))
    if (folder) rows = rows.filter((f) => f.path.startsWith(`${folder}/`))
    if (kind !== 'all') rows = rows.filter((f) => kindOf(f.path) === kind)
    rows.sort((a, b) => {
      if (sort === 'name') return baseOf(a.path).localeCompare(baseOf(b.path))
      if (sort === 'size') return (Number(b.size) || 0) - (Number(a.size) || 0)
      return 0 // server already ordered by updated_at desc
    })
    return rows
  })()

  const folderRows = trashMode || (searchLive.trim() || starredOnly) ? [] : foldersUnder((files || []).map((f) => f.path), folder)

  const crumb = folder ? folder.split('/') : []

  // ── actions (all real) ──
  const download = async (f) => {
    setBusy(f.path)
    try {
      const headers = await AuthHeaders(getToken)
      const q = new URLSearchParams({ download: '1', path: f.path })
      if (scope !== 'all') q.set('workspace', workspace || 'default')
      const res = await fetch(`/api/vfs?${q.toString()}`, { headers })
      if (!res.ok) throw new Error()
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = baseOf(f.path)
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 4000)
    } catch {
      flash(t('vfs.error'))
    }
    setBusy('')
  }

  const downloadSelected = async () => {
    for (const path of selection) {
      const f = (files || []).find((x) => x.path === path)
      if (f) await download(f)
    }
  }

  const trashDelete = async (paths) => {
    for (const p of paths) {
      const row = (files || []).find((x) => x.path === p)
      const headers = await AuthHeaders(getToken)
      const q = new URLSearchParams({ path: p, mode: 'trash' })
      if (scope !== 'all') q.set('workspace', wsFor(row))
      await fetch(`/api/vfs?${q.toString()}`, { method: 'DELETE', headers })
    }
    setSelection(new Set())
    setSelectMode(false)
    setConfirmDelete(null)
    flash(t('ws.files.deleted'))
    await load()
    onChanged?.()
  }

  const purge = async (paths) => {
    for (const p of paths) {
      const headers = await AuthHeaders(getToken)
      const q = new URLSearchParams({ path: p })
      if (scope !== 'all') q.set('workspace', workspace || 'default')
      await fetch(`/api/vfs?${q.toString()}`, { method: 'DELETE', headers })
    }
    setConfirmDelete(null)
    flash(t('ws.files.purged'))
    await load()
    onChanged?.()
  }

  const restore = async (path) => {
    setBusy(path)
    try {
      const headers = await AuthHeaders(getToken)
      const res = await fetch('/api/vfs', {
        method: 'PATCH',
        headers: { ...headers, 'content-type': 'application/json' },
        body: JSON.stringify({ path, restore: true, workspace: workspace || 'default' }),
      })
      if (!res.ok) throw new Error()
      flash(t('ws.files.restored'))
      await load()
      onChanged?.()
    } catch {
      flash(t('vfs.error'))
    }
    setBusy('')
  }

  const toggleStar = async (f) => {
    const headers = await AuthHeaders(getToken)
    const res = await fetch('/api/vfs', {
      method: 'PATCH',
      headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify({ path: f.path, starred: !f.starred, workspace: wsFor(f) }),
    })
    if (res.ok) {
      setFiles((prev) => (prev || []).map((x) => (x.path === f.path && wsFor(x) === wsFor(f) ? { ...x, starred: !x.starred } : x)))
      flash(f.starred ? t('ws.files.unstarred') : t('ws.files.starred'))
      onChanged?.()
    } else flash(t('vfs.error'))
  }

  const submitDialog = async (value) => {
    if (!value?.trim()) return
    setBusy('dialog')
    try {
      const headers = await AuthHeaders(getToken)
      let res
      if (dialog.type === 'newFolder') {
        const p = `${folder ? `${folder}/` : ''}${value.trim()}/.keep`
        res = await fetch('/api/vfs', {
          method: 'POST',
          headers: { ...headers, 'content-type': 'application/json' },
          body: JSON.stringify({ path: p, content: '', workspace: workspace || 'default' }),
        })
        if (res.ok) flash(t('ws.files.folderCreated'))
      } else if (dialog.type === 'rename') {
        const dir = dirOf(dialog.path)
        const newPath = dir ? `${dir}/${value.trim()}` : value.trim()
        res = await fetch('/api/vfs', {
          method: 'PATCH',
          headers: { ...headers, 'content-type': 'application/json' },
          body: JSON.stringify({ path: dialog.path, newPath, workspace: wsFor(dialog.row) }),
        })
        if (res.status === 409) flash(t('ws.files.nameTaken'))
        else if (res.ok) flash(t('ws.files.renamed'))
      } else if (dialog.type === 'move') {
        let target = value.trim().replace(/^\/+|\/+$/g, '')
        // validate the client against the same charset the server enforces
        const okTarget = target === '' || target.split('/').every((s) => /^[A-Za-z0-9._ -]{1,120}$/.test(s))
        if (!okTarget) { flash(t('ws.files.badFolder')); setBusy(''); return }
        const base = baseOf(dialog.path)
        const newPath = target ? `${target}/${base}` : base
        res = await fetch('/api/vfs', {
          method: 'PATCH',
          headers: { ...headers, 'content-type': 'application/json' },
          body: JSON.stringify({ path: dialog.path, newPath, workspace: wsFor(dialog.row) }),
        })
        if (res.ok) flash(t('ws.files.moved'))
      }
      if (!res.ok && res.status !== 409) flash(t('vfs.error'))
      setDialog(null)
      setSelection(new Set())
      await load()
      onChanged?.()
    } catch {
      flash(t('vfs.error'))
    }
    setBusy('')
  }

  const upload = async (list) => {
    const picked = Array.from(list || [])
    if (!picked.length) return
    setBusy('upload')
    let done = 0
    let skipped = 0
    for (const f of picked) {
      if (f.size > MAX_UPLOAD_BYTES) { skipped++; continue }
      try {
        const b64 = await fileToB64(f)
        const headers = await AuthHeaders(getToken)
        const p = `${folder ? `${folder}/` : ''}${f.name.replace(/[/\\]/g, '_')}`
        const res = await fetch('/api/vfs', {
          method: 'POST',
          headers: { ...headers, 'content-type': 'application/json' },
          body: JSON.stringify({ path: p, content: b64, isBase64: true, mime: f.type || undefined, workspace: workspace || 'default' }),
        })
        if (res.ok) done++
        else skipped++
      } catch { skipped++ }
    }
    setBusy('')
    if (done) flash(t('ws.files.uploaded', { n: done }))
    if (skipped) flash(t('ws.files.uploadSkipped', { n: skipped }))
    if (done) { await load(); onChanged?.() }
  }

  const emptyTrash = async () => {
    for (const f of files || []) {
      const headers = await AuthHeaders(getToken)
      await fetch(`/api/vfs?path=${encodeURIComponent(f.path)}&workspace=${encodeURIComponent(workspace || 'default')}`, { method: 'DELETE', headers })
    }
    setConfirmDelete(null)
    flash(t('ws.files.trashEmptied'))
    await load()
    onChanged?.()
  }

  const toggleSelect = (p) => {
    setSelection((prev) => {
      const nx = new Set(prev)
      if (nx.has(p)) nx.delete(p)
      else nx.add(p)
      return nx
    })
  }

  // ── small dialog component (rename / new folder / move) ──
  const PromptDialog = () => {
    const [val, setVal] = useState(dialog.value || '')
    const quickFolders = [...new Set((files || []).map((f) => dirOf(f.path)).filter(Boolean))].slice(0, 6)
    return (
      <div className="absolute inset-0 z-30 flex items-center justify-center p-4 bg-black/70" role="dialog" aria-modal="true">
        <div className="w-full max-w-[340px] bg-[#141414] border border-[#2a2a2a] rounded-2xl p-4 shadow-2xl shadow-black/60">
          <h3 className="text-[13.5px] font-semibold text-white mb-3">
            {dialog.type === 'newFolder' ? t('ws.files.newFolder') : dialog.type === 'rename' ? t('ws.files.rename') : t('ws.files.move')}
          </h3>
          <input
            autoFocus
            value={val}
            onChange={(e) => setVal(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') submitDialog(val); if (e.key === 'Escape') setDialog(null) }}
            placeholder={dialog.type === 'move' ? t('ws.files.movePlaceholder') : dialog.type === 'newFolder' ? t('ws.files.folderPlaceholder') : baseOf(dialog.path)}
            className="w-full h-10 px-3 rounded-xl bg-[#0d0d0d] border border-[#2a2a2a] text-[13px] text-white placeholder:text-[#525252] outline-none focus:border-[#FF3366]/60 transition-colors"
          />
          {dialog.type === 'move' && (
            <div className="flex flex-wrap gap-1.5 mt-2.5">
              {quickFolders.map((d) => (
                <button key={d} type="button" onClick={() => setVal(d)} className="px-2.5 py-1 rounded-lg bg-[#1c1c1c] border border-[#2a2a2a] text-[10.5px] text-[#a3a3a3] hover:text-white hover:border-[#404040] transition-colors truncate max-w-full">{d}</button>
              ))}
            </div>
          )}
          {dialog.type === 'rename' && <p className="text-[10px] text-[#525252] mt-2">{dirOf(dialog.path) || '/'}</p>}
          <div className="flex gap-2 mt-4">
            <button type="button" onClick={() => setDialog(null)} className="flex-1 h-9 rounded-xl border border-[#2a2a2a] bg-[#1a1a1a] text-[12.5px] text-white font-medium hover:border-[#404040] transition-colors">{t('common.cancel')}</button>
            <button type="button" disabled={busy === 'dialog' || !val.trim()} onClick={() => submitDialog(val)} className="flex-1 h-9 rounded-xl bg-[#FF3366] text-[12.5px] text-white font-semibold hover:bg-[#ff4d78] transition-colors disabled:opacity-50">{t('common.save')}</button>
          </div>
        </div>
      </div>
    )
  }

  const signedOutBlock = (
    <div className="px-6 py-12 text-center">
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#3f3f3f" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="mx-auto mb-4"><rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></svg>
      <p className="text-[13.5px] text-[#a3a3a3] leading-relaxed mb-4">{t('vfs.signin')}</p>
      <a href="/auth" className="inline-block px-5 py-2.5 rounded-xl bg-[#FF3366] text-white text-[13px] font-semibold hover:bg-[#ff4d78] transition-colors">{t('vfs.signin_cta')}</a>
    </div>
  )

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* toolbar */}
      <div className="shrink-0 px-3 pt-1 pb-2 space-y-2">
        <div className="flex items-center gap-1.5 flex-wrap">
          {!trashMode && (
            <>
              <button type="button" onClick={() => setDialog({ type: 'newFolder', value: '' })} className="px-2.5 h-8 rounded-lg bg-[#1c1c1c] border border-[#2a2a2a] text-[11.5px] text-[#e5e5e5] font-medium hover:border-[#404040] transition-colors flex items-center gap-1.5">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" /></svg>
                {t('ws.files.newFolder')}
              </button>
              <button type="button" onClick={() => uploadRef.current?.click()} disabled={busy === 'upload'} className="px-2.5 h-8 rounded-lg bg-[#1c1c1c] border border-[#2a2a2a] text-[11.5px] text-[#e5e5e5] font-medium hover:border-[#404040] transition-colors flex items-center gap-1.5 disabled:opacity-50">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className={busy === 'upload' ? 'animate-pulse' : ''}><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><path d="M17 8l-5-5-5 5" /><path d="M12 3v12" /></svg>
                {t('ws.files.upload')}
              </button>
            </>
          )}
          <button type="button" onClick={() => { setSelectMode((v) => !v); setSelection(new Set()) }} className="px-2.5 h-8 rounded-lg bg-[#1c1c1c] border border-[#2a2a2a] text-[11.5px] text-[#e5e5e5] font-medium hover:border-[#404040] transition-colors">
            {selectMode ? t('ws.files.selectOff') : t('ws.files.select')}
          </button>
          <button
            type="button"
            onClick={() => { setTrashMode((v) => !v); setSearch(''); setSearchLive(''); setStarredOnly(false) }}
            className={`ml-auto px-2.5 h-8 rounded-lg border text-[11.5px] font-medium transition-colors ${trashMode ? 'bg-red-950/30 border-red-900/40 text-red-400' : 'bg-[#1c1c1c] border-[#2a2a2a] text-[#e5e5e5] hover:border-[#404040]'}`}
          >
            {t('ws.files.trash')}
          </button>
        </div>

        {!trashMode && (
          <>
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('ws.files.search')}
              className="w-full h-9 px-3 rounded-xl bg-[#0d0d0d] border border-[#2a2a2a] text-[12.5px] text-white placeholder:text-[#525252] outline-none focus:border-[#FF3366]/60 transition-colors"
            />
            <div className="flex items-center gap-1.5 flex-wrap">
              {['all', 'doc', 'image', 'code', 'other'].map((k) => (
                <button key={k} type="button" onClick={() => setKind(k)} className={`px-2 h-7 rounded-lg text-[10.5px] font-medium transition-colors ${kind === k ? 'bg-[#FF3366]/15 text-[#FF3366] border border-[#FF3366]/40' : 'bg-[#1c1c1c] text-[#a3a3a3] border border-[#2a2a2a] hover:text-white'}`}>
                  {t(`ws.files.kind_${k}`)}
                </button>
              ))}
              <button type="button" onClick={() => setStarredOnly((v) => !v)} className={`px-2 h-7 rounded-lg text-[10.5px] font-medium transition-colors flex items-center gap-1 ${starredOnly ? 'bg-[#FF3366]/15 text-[#FF3366] border border-[#FF3366]/40' : 'bg-[#1c1c1c] text-[#a3a3a3] border border-[#2a2a2a] hover:text-white'}`}>
                <svg width="10" height="10" viewBox="0 0 24 24" fill={starredOnly ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01z" /></svg>
                {t('ws.files.starred')}
              </button>
              <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label={t('ws.files.sort')} className="ml-auto h-7 px-2 rounded-lg bg-[#1c1c1c] border border-[#2a2a2a] text-[10.5px] text-[#a3a3a3] outline-none cursor-pointer">
                <option value="recent">{t('ws.files.sortRecent')}</option>
                <option value="name">{t('ws.files.sortName')}</option>
                <option value="size">{t('ws.files.sortSize')}</option>
              </select>
            </div>
            {/* breadcrumb */}
            {(folder || true) && (
              <div className="flex items-center gap-1 text-[11px] text-[#737373] flex-wrap">
                <button type="button" onClick={() => setFolder('')} className={`hover:text-white transition-colors ${folder ? '' : 'text-white font-medium'}`}>{t('ws.files.root')}</button>
                {crumb.map((c, i) => (
                  <span key={i} className="flex items-center gap-1">
                    <span className="text-[#404040]">/</span>
                    <button type="button" onClick={() => setFolder(crumb.slice(0, i + 1).join('/'))} className={`hover:text-white transition-colors ${i === crumb.length - 1 ? 'text-white font-medium' : ''}`}>{c}</button>
                  </span>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      <input ref={uploadRef} type="file" multiple className="hidden" onChange={(e) => { upload(e.target.files); e.target.value = '' }} />

      {/* body */}
      <div className="flex-1 overflow-y-auto overscroll-contain px-2 pb-2">
        {signedOut && signedOutBlock}

        {!signedOut && files === null && (
          <div className="flex items-center justify-center py-14">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" className="animate-spin text-[#FF3366]"><circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2.4" opacity="0.2" /><path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /></svg>
          </div>
        )}

        {!signedOut && failed && <p className="px-6 py-12 text-center text-[13px] text-[#737373]">{t('vfs.error')}</p>}

        {!signedOut && trashMode && files !== null && files.length === 0 && !failed && (
          <div className="px-6 py-12 text-center">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#3f3f3f" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="mx-auto mb-4"><path d="M3 6h18" /><path d="M8 6V4h8v2" /><path d="M6 6l1 14h10l1-14" /></svg>
            <p className="text-[13px] text-[#a3a3a3] leading-relaxed">{t('ws.files.trashEmpty')}</p>
          </div>
        )}

        {!signedOut && !trashMode && files !== null && visibleRows.length === 0 && folderRows.length === 0 && !failed && (
          <div className="px-6 py-12 text-center">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#3f3f3f" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="mx-auto mb-4"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" /></svg>
            <p className="text-[13.5px] text-[#a3a3a3] leading-relaxed">{searchLive.trim() || starredOnly || kind !== 'all' ? t('ws.files.emptySearch') : t('ws.files.empty')}</p>
          </div>
        )}

        {/* folder rows */}
        {folderRows.map((fd) => (
          <button key={fd.name} type="button" onClick={() => setFolder(folder ? `${folder}/${fd.name}` : fd.name)} className="w-full group flex items-center gap-3 rounded-xl px-3 py-2.5 hover:bg-white/[0.04] transition-colors text-left">
            <div className="w-8 h-8 rounded-lg bg-[#161616] border border-[#262626] flex items-center justify-center shrink-0">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#FF3366" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" /></svg>
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-[13px] text-[#e5e5e5] truncate font-medium">{fd.name}</p>
              <p className="text-[10.5px] text-[#525252]">{t('ws.files.folderCount', { n: fd.count })}</p>
            </div>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#525252" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0"><path d="M9 18l6-6-6-6" /></svg>
          </button>
        ))}

        {/* trash rows */}
        {trashMode && (files || []).map((f) => (
          <div key={f.path} className="flex items-center gap-3 rounded-xl px-3 py-2.5 hover:bg-white/[0.04] transition-colors">
            <div className="w-8 h-8 rounded-lg bg-[#161616] border border-[#262626] flex items-center justify-center shrink-0">
              <span className="text-[9px] font-bold uppercase" style={{ color: EXT_COLOR[extOf(f.path)] || '#737373' }}>{extOf(f.path).slice(0, 4) || 'file'}</span>
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-[13px] text-[#e5e5e5] truncate font-medium">{baseOf(f.path)}</p>
              <p className="text-[10.5px] text-[#525252] truncate">{f.path} · {t('ws.files.deletedAt', { time: fmtDay(f.deleted_at) })}</p>
            </div>
            <button type="button" onClick={() => restore(f.path)} disabled={busy === f.path} className="shrink-0 px-2.5 h-8 rounded-lg bg-[#1c1c1c] border border-[#2a2a2a] text-[11px] text-[#e5e5e5] hover:border-[#404040] transition-colors disabled:opacity-40">{t('ws.files.restore')}</button>
            <button type="button" onClick={() => setConfirmDelete({ paths: [f.path], purge: true })} disabled={busy === f.path} className="shrink-0 w-8 h-8 rounded-lg flex items-center justify-center text-[#737373] hover:text-red-400 hover:bg-white/[0.07] transition-colors disabled:opacity-40" aria-label={t('ws.files.deleteForever')}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18" /><path d="M8 6V4h8v2" /><path d="M6 6l1 14h10l1-14" /></svg>
            </button>
          </div>
        ))}

        {/* file rows */}
        {visibleRows.map((f) => {
          const ext = extOf(f.path)
          const color = EXT_COLOR[ext] || '#737373'
          const isBusy = busy === f.path
          const selected = selection.has(f.path)
          return (
            <div key={`${wsFor(f)}:${f.path}`} className={`group flex items-center gap-2.5 rounded-xl px-3 py-2.5 transition-colors ${selected ? 'bg-[#FF3366]/[0.08]' : 'hover:bg-white/[0.04]'}`}>
              {selectMode && (
                <button type="button" onClick={() => toggleSelect(f.path)} aria-label={t('ws.files.select')} className={`shrink-0 w-5 h-5 rounded-md border flex items-center justify-center transition-colors ${selected ? 'bg-[#FF3366] border-[#FF3366] text-white' : 'border-[#404040] text-transparent hover:border-[#737373]'}`}>
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6L9 17l-5-5" /></svg>
                </button>
              )}
              <button type="button" onClick={() => (selectMode ? toggleSelect(f.path) : setPreview(f))} className="w-8 h-8 rounded-lg bg-[#161616] border border-[#262626] flex items-center justify-center shrink-0" aria-label={t('ws.preview.title')}>
                <span className="text-[9px] font-bold uppercase" style={{ color }}>{ext.slice(0, 4) || 'file'}</span>
              </button>
              <button type="button" onClick={() => (selectMode ? toggleSelect(f.path) : setPreview(f))} className="flex-1 min-w-0 text-left">
                <p className="text-[13px] text-[#e5e5e5] truncate font-medium leading-tight">{baseOf(f.path)}</p>
                <p className="text-[10.5px] text-[#525252] truncate leading-tight">
                  {dirOf(f.path) && scope === 'all' ? <span className="text-[#687078]">{f.workspace} · </span> : null}
                  {dirOf(f.path) ? `${dirOf(f.path)} · ` : ''}{fmtSize(f.size)} · {fmtDate(f.updated_at)}
                </p>
              </button>
              <button type="button" onClick={() => toggleStar(f)} aria-label={f.starred ? t('ws.files.unstarred') : t('ws.files.starred')} className={`shrink-0 w-7 h-7 rounded-lg flex items-center justify-center transition-colors ${f.starred ? 'text-[#facc15]' : 'text-[#3f3f3f] hover:text-[#facc15]'}`}>
                <svg width="13" height="13" viewBox="0 0 24 24" fill={f.starred ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01z" /></svg>
              </button>
              {!selectMode && (
                <>
                  <button type="button" onClick={() => setDialog({ type: 'rename', path: f.path, row: f, value: baseOf(f.path) })} aria-label={t('ws.files.rename')} className="shrink-0 w-7 h-7 rounded-lg items-center justify-center text-[#525252] hover:text-white hidden sm:flex hover:bg-white/[0.07] transition-colors">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z" /></svg>
                  </button>
                  <button type="button" onClick={() => setDialog({ type: 'move', path: f.path, row: f, value: dirOf(f.path) })} aria-label={t('ws.files.move')} className="shrink-0 w-7 h-7 rounded-lg items-center justify-center text-[#525252] hover:text-white hidden sm:flex hover:bg-white/[0.07] transition-colors">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" /><path d="M12 11v6" /><path d="M9 14l3 3 3-3" /></svg>
                  </button>
                  <button type="button" onClick={() => download(f)} disabled={isBusy} aria-label={t('vfs.download')} className="shrink-0 w-7 h-7 rounded-lg flex items-center justify-center text-[#737373] hover:text-white hover:bg-white/[0.07] transition-colors disabled:opacity-40">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v13" /><path d="M8 12l4 4 4-4" /><path d="M5 21h14" /></svg>
                  </button>
                  <button type="button" onClick={() => setConfirmDelete({ paths: [f.path], purge: false })} disabled={isBusy} aria-label={t('vfs.delete')} className="shrink-0 w-7 h-7 rounded-lg flex items-center justify-center text-[#737373] hover:text-red-400 hover:bg-white/[0.07] transition-colors disabled:opacity-40">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18" /><path d="M8 6V4h8v2" /><path d="M6 6l1 14h10l1-14" /></svg>
                  </button>
                </>
              )}
            </div>
          )
        })}
      </div>

      {/* selection bar */}
      {selectMode && selection.size > 0 && (
        <div className="shrink-0 flex items-center gap-2 px-3 py-2 border-t border-[#262626] bg-[#111111]">
          <span className="text-[11.5px] text-[#a3a3a3]">{t('ws.files.selected', { n: selection.size })}</span>
          <button type="button" onClick={downloadSelected} className="ml-auto px-3 h-8 rounded-lg bg-[#1c1c1c] border border-[#2a2a2a] text-[11.5px] text-[#e5e5e5] font-medium hover:border-[#404040] transition-colors">{t('vfs.download')}</button>
          <button type="button" onClick={() => setConfirmDelete({ paths: [...selection], purge: false })} className="px-3 h-8 rounded-lg bg-red-950/30 border border-red-900/40 text-[11.5px] text-red-400 font-semibold hover:bg-red-950/50 transition-colors">{t('vfs.delete')}</button>
        </div>
      )}

      {/* trash actions */}
      {trashMode && (files || []).length > 0 && (
        <div className="shrink-0 flex items-center px-3 py-2 border-t border-[#262626] bg-[#111111]">
          <p className="text-[10.5px] text-[#525252]">{t('ws.files.trashHint')}</p>
          <button type="button" onClick={() => setConfirmDelete({ paths: (files || []).map((f) => f.path), purge: true, allTrash: true })} className="ml-auto px-3 h-8 rounded-lg bg-[#1c1c1c] border border-[#2a2a2a] text-[11.5px] text-[#e5e5e5] font-medium hover:border-red-900/40 hover:text-red-400 transition-colors">{t('ws.files.emptyTrash')}</button>
        </div>
      )}

      {/* footer hint */}
      {!trashMode && !signedOut && files && visibleRows.length > 0 && (
        <div className="shrink-0 px-4 py-2 border-t border-[#262626] bg-[#111111]">
          <p className="text-[10.5px] text-[#525252]">{t('vfs.hint')}</p>
        </div>
      )}

      {dialog && <PromptDialog />}

      {preview && (
        <FilePreview file={preview} workspace={wsFor(preview)} getToken={getToken} t={t} onClose={() => setPreview(null)} />
      )}

      <ConfirmDialog
        open={!!confirmDelete}
        title={confirmDelete?.allTrash ? t('ws.files.emptyTrashConfirm') : confirmDelete?.purge ? t('ws.files.deleteForeverConfirm') : t('ws.files.deleteConfirm')}
        message={t('ws.files.deleteBody', { n: confirmDelete?.paths.length || 0 })}
        confirmLabel={t('vfs.delete')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => (confirmDelete?.purge ? purge(confirmDelete.paths) : trashDelete(confirmDelete.paths))}
        onCancel={() => setConfirmDelete(null)}
      />

      {toast && (
        <div className="absolute bottom-14 left-1/2 -translate-x-1/2 px-4 py-2 rounded-full bg-[#1f1f1f] border border-[#2e2e2e] text-[12px] text-white shadow-xl shadow-black/50 z-40">{toast}</div>
      )}
    </div>
  )
}
