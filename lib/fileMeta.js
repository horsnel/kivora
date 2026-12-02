// ════════════════════════════════════════════════════════════════════
// lib/fileMeta.js — shared file presentation helpers (v5.31.0).
// The extension→colour map, size/date formatters and type grouping
// lived duplicated in WorkspacePanel.jsx and TerminalWorkspace.jsx;
// every new Workspace surface imports them from here instead.
// Pure functions only — safe on edge and client.
// ════════════════════════════════════════════════════════════════════

export const EXT_COLOR = {
  py: '#4ade80', js: '#facc15', ts: '#38bdf8', html: '#fb923c', css: '#38bdf8',
  json: '#a3e635', csv: '#4ade80', md: '#d4d4d4', txt: '#d4d4d4', pdf: '#f87171',
  png: '#c084fc', jpg: '#c084fc', jpeg: '#c084fc', svg: '#c084fc', sh: '#4ade80',
  zip: '#facc15', sql: '#38bdf8', ipynb: '#facc15',
}

const CODE_EXTS = new Set(['py', 'js', 'mjs', 'jsx', 'ts', 'tsx', 'html', 'htm', 'css', 'sh', 'bash', 'sql', 'c', 'h', 'cpp', 'hpp', 'cs', 'java', 'go', 'rs', 'rb', 'php', 'ipynb', 'xml', 'yaml', 'yml', 'ini', 'cfg', 'conf', 'env', 'log', 'r'])
const DOC_EXTS = new Set(['txt', 'md', 'csv', 'tsv', 'pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'json', 'rtf'])
const IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'ico', 'bmp'])
const ARCHIVE_EXTS = new Set(['zip', 'gz', 'tar', 'rar', '7z', 'wasm'])
const MEDIA_EXTS = new Set(['mp3', 'wav', 'ogg', 'm4a', 'mp4', 'webm', 'mov', 'avi', 'mkv'])

export function extOf(p) {
  return (p || '').split('.').pop()?.toLowerCase() || ''
}

export function kindOf(p) {
  const e = extOf(p)
  if (CODE_EXTS.has(e)) return 'code'
  if (IMAGE_EXTS.has(e)) return 'image'
  if (ARCHIVE_EXTS.has(e)) return 'archive'
  if (MEDIA_EXTS.has(e)) return 'media'
  if (DOC_EXTS.has(e)) return 'doc'
  return 'other'
}

// Which kinds the rich preview can render inline (everything else gets
// a clear download action in the preview card).
export function previewable(p) {
  const k = kindOf(p)
  return k === 'doc' || k === 'code' || k === 'image' || extOf(p) === 'pdf'
}

export function fmtSize(n) {
  const b = Number(n) || 0
  if (b < 1024) return `${b} B`
  if (b < 1048576) return `${(b / 1024).toFixed(1)} KB`
  return `${(b / 1048576).toFixed(1)} MB`
}

export function fmtDate(iso) {
  try {
    const d = new Date(iso)
    const diff = (Date.now() - d.getTime()) / 1000
    if (diff < 60) return 'just now'
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`
    if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`
    if (diff < 7 * 86400) return `${Math.floor(diff / 86400)}d ago`
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
  } catch {
    return ''
  }
}

export function fmtDay(iso) {
  try {
    return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
  } catch {
    return ''
  }
}

// Folder component of a path ('' for root) and its depth.
export function dirOf(p) {
  const s = String(p || '')
  return s.includes('/') ? s.slice(0, s.lastIndexOf('/')) : ''
}

export function baseOf(p) {
  const s = String(p || '')
  return s.includes('/') ? s.slice(s.lastIndexOf('/') + 1) : s
}

// Folders that exist one level under `folder`, derived from a flat
// path list (client-side tree walk — no extra API).
export function foldersUnder(paths, folder = '') {
  const out = new Map()
  const pre = folder ? `${folder}/` : ''
  for (const raw of paths || []) {
    const p = String(raw)
    if (!p.startsWith(pre)) continue
    const rest = p.slice(pre.length)
    if (!rest) continue
    const slash = rest.indexOf('/')
    if (slash > 0) {
      const name = rest.slice(0, slash)
      const existing = out.get(name)
      out.set(name, { name, count: (existing?.count || 0) + 1, bytes: (existing?.bytes || 0) })
    }
  }
  return [...out.values()].sort((a, b) => a.name.localeCompare(b.name))
}

// True when a path is a folder marker row (.keep) rather than content.
export function isKeepMarker(p) {
  return baseOf(p) === '.keep'
}
