'use client'
// ════════════════════════════════════════════════════════════════════
// FilePreview (v5.31.0) — inline preview for supported workspace files:
// text, code (mono viewer with line numbers), markdown (rendered with
// the same renderer the app already uses), images and PDF (blob URL in
// a frame). Unsupported types get a clear download action. The original
// file is never modified — preview is read-only.
// ════════════════════════════════════════════════════════════════════
import { useEffect, useMemo, useState } from 'react'
import { extOf, kindOf, fmtSize, baseOf } from '@/lib/fileMeta'

// Minimal, safe markdown subset renderer (same philosophy as the app's
// notice cards: escape everything, then format a known-safe subset).
function renderMarkdown(src) {
  const esc = String(src || '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  const lines = esc.split('\n')
  const out = []
  let inCode = false
  let inList = false
  for (const line of lines) {
    if (line.trim().startsWith('```')) { inCode = !inCode; out.push(inCode ? '<pre class="ws-md-code">' : '</pre>'); continue }
    if (inCode) { out.push(line); continue }
    const li = /^[-*]\s+(.*)$/.exec(line.trim())
    if (li) { if (!inList) { out.push('<ul>'); inList = true } out.push(`<li>${li[1]}</li>`); continue }
    if (inList) { out.push('</ul>'); inList = false }
    const h = /^(#{1,4})\s+(.*)$/.exec(line.trim())
    if (h) { out.push(`<h${h[1].length + 1}>${h[2]}</h${h[1].length + 1}>`); continue }
    if (!line.trim()) { out.push('<div class="ws-md-gap"></div>'); continue }
    let html = line
      .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
      .replace(/`([^`]+)`/g, '<code class="ws-md-inline">$1</code>')
    out.push(`<p>${html}</p>`)
  }
  if (inList) out.push('</ul>')
  if (inCode) out.push('</pre>')
  return out.join('\n')
}

export default function FilePreview({ file, workspace, getToken, t, onClose }) {
  // file: {path, mime, size} — content fetched on open
  const [state, setState] = useState('loading') // loading | text | image | pdf | binary
  const [text, setText] = useState('')
  const [url, setUrl] = useState('')
  const [error, setError] = useState(false)

  useEffect(() => {
    let dead = false
    let objectUrl = ''
    ;(async () => {
      setState('loading')
      setError(false)
      try {
        const token = (await getToken?.()) || ''
        const res = await fetch(`/api/vfs?path=${encodeURIComponent(file.path)}&workspace=${encodeURIComponent(workspace || 'default')}`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        })
        if (!res.ok) throw new Error('fetch failed')
        const kind = kindOf(file.path)
        const ct = res.headers.get('content-type') || ''
        if (kind === 'image' || ct.startsWith('image/')) {
          const blob = await res.blob()
          objectUrl = URL.createObjectURL(blob)
          if (!dead) { setUrl(objectUrl); setState('image') }
          return
        }
        if (extOf(file.path) === 'pdf' || ct === 'application/pdf') {
          const blob = await res.blob()
          objectUrl = URL.createObjectURL(blob)
          if (!dead) { setUrl(objectUrl); setState('pdf') }
          return
        }
        const d = await res.json().catch(() => null)
        if (d?.ok && typeof d.content === 'string' && !d.isBase64) {
          if (!dead) { setText(d.content); setState('text') }
          return
        }
        if (!dead) setState('binary')
      } catch {
        if (!dead) setError(true)
      }
    })()
    return () => { dead = true; if (objectUrl) setTimeout(() => URL.revokeObjectURL(objectUrl), 500) }
  }, [file?.path]) // eslint-disable-line react-hooks/exhaustive-deps

  const lines = useMemo(() => (state === 'text' ? text.split('\n') : []), [text, state])

  const download = async () => {
    try {
      const token = (await getToken?.()) || ''
      const res = await fetch(`/api/vfs?download=1&path=${encodeURIComponent(file.path)}&workspace=${encodeURIComponent(workspace || 'default')}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      })
      if (!res.ok) return
      const blob = await res.blob()
      const u = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = u
      a.download = baseOf(file.path)
      a.click()
      setTimeout(() => URL.revokeObjectURL(u), 4000)
    } catch { /* download best-effort */ }
  }

  if (!file) return null
  const kind = kindOf(file.path)
  const codeLike = kind === 'code' || ['json', 'csv', 'tsv', 'log'].includes(extOf(file.path))

  return (
    <div className="absolute inset-0 z-20 flex flex-col bg-[#0d0d0d]" role="dialog" aria-label={t('ws.preview.title')}>
      {/* header */}
      <div className="shrink-0 flex items-center gap-2.5 px-4 py-3 border-b border-[#262626] bg-[#111111]">
        <button type="button" onClick={onClose} className="w-8 h-8 rounded-full bg-[#1c1c1c] text-[#a3a3a3] hover:bg-[#262626] hover:text-white flex items-center justify-center transition-colors" aria-label={t('ws.back')}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6" /></svg>
        </button>
        <div className="flex-1 min-w-0">
          <p className="text-[13px] font-semibold text-white truncate leading-tight">{baseOf(file.path)}</p>
          <p className="text-[10px] text-[#525252] leading-tight">{file.path} · {fmtSize(file.size)}</p>
        </div>
        <button type="button" onClick={download} className="shrink-0 px-3 py-1.5 rounded-lg bg-[#1c1c1c] border border-[#2e2e2e] text-[#e5e5e5] text-[11.5px] font-medium hover:bg-[#262626] transition-colors">
          {t('vfs.download')}
        </button>
      </div>

      {/* body */}
      <div className="flex-1 overflow-auto overscroll-contain">
        {state === 'loading' && (
          <div className="flex items-center justify-center py-16">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" className="animate-spin text-[#f87171]"><circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2.4" opacity="0.2" /><path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /></svg>
          </div>
        )}

        {error && <p className="px-6 py-14 text-center text-[13px] text-[#737373]">{t('vfs.error')}</p>}

        {state === 'image' && (
          <div className="p-4 flex items-center justify-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={url} alt={baseOf(file.path)} className="max-w-full max-h-[56dvh] rounded-xl border border-[#262626]" />
          </div>
        )}

        {state === 'pdf' && (
          <div className="h-full min-h-[56dvh] p-3">
            <iframe src={url} title={baseOf(file.path)} className="w-full h-full min-h-[56dvh] rounded-xl border border-[#262626] bg-white" />
          </div>
        )}

        {state === 'text' && !codeLike && extOf(file.path) === 'md' && (
          <div className="px-5 py-4 ws-md-body" dangerouslySetInnerHTML={{ __html: renderMarkdown(text) }} />
        )}

        {state === 'text' && (codeLike || extOf(file.path) !== 'md') && (
          <div className="py-3 font-mono">
            {lines.slice(0, 4000).map((l, i) => (
              <div key={i} className="flex">
                <span className="w-12 shrink-0 text-right pr-3 text-[10px] text-[#404040] select-none leading-[1.7]">{i + 1}</span>
                <span className="flex-1 pr-4 text-[11.5px] leading-[1.7] text-[#d4d4d4] whitespace-pre-wrap break-all">{l || ' '}</span>
              </div>
            ))}
            {lines.length > 4000 && <p className="px-5 py-2 text-[11px] text-[#525252]">{t('ws.preview.truncated')}</p>}
          </div>
        )}

        {state === 'binary' && (
          <div className="px-6 py-14 text-center">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#3f3f3f" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="mx-auto mb-4"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><path d="M7 10l5 5 5-5" /><path d="M12 15V3" /></svg>
            <p className="text-[13px] text-[#a3a3a3] leading-relaxed mb-4">{t('ws.preview.binary')}</p>
            <button type="button" onClick={download} className="px-5 py-2.5 rounded-xl bg-[#f87171] text-white text-[13px] font-semibold hover:bg-[#ef4444] transition-colors">{t('vfs.download')}</button>
          </div>
        )}
      </div>
    </div>
  )
}
