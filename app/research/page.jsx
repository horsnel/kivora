'use client'
import { useState, useEffect, useRef, useMemo, Suspense, memo, Fragment, Children } from 'react'
import { createPortal } from 'react-dom'
import { useSearchParams, useRouter } from 'next/navigation'
import { useTranslation } from '@/components/LanguageProvider'
import DeleteConfirmCard from '@/components/DeleteConfirmCard'
import dynamic from 'next/dynamic'
import remarkGfm from 'remark-gfm'
const ReactMarkdown = dynamic(() => import('react-markdown'), { ssr: false })
import { supabasePublic } from '@/lib/supabase'
import { streamSSE, createDeltaFlusher } from '@/lib/sseClient'
import { IconSearch, IconWrite, IconCheck, IconChartBar, IconDna, IconTrending, IconRocket, IconHeart, IconMicroscope, IconWarning, IconLock, IconTrash, IconCopy } from '@/components/Icons'
import { usePlan } from '@/lib/usePlan'
import UpgradeCard from '@/components/UpgradeCard'
import OutputMenu from '@/components/OutputMenu'
import Lightbox from '@/components/Lightbox'
import { parseCitationMarker, faviconUrl, domainOf, buildReferences, computeVerificationGrid, verificationStatusFor, VERIFICATION_VERDICTS } from '@/lib/citations'
import { MarkdownCodeBlock } from '@/components/MarkdownRenderer'

// ── File Upload Constants ──
const MAX_FILE_SIZE = 10 * 1024 * 1024 // 10MB
const ACCEPTED_FILE_TYPES = '.png,.jpg,.jpeg,.gif,.webp,.txt,.md,.json,.csv,.js,.py,.ts,.jsx,.tsx,.css,.html,.sql,.xml,.yaml,.yml,.log,.pdf,.docx,.xlsx,.pptx,.odt,.rtf'
const IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'gif', 'webp']
const TEXT_EXTENSIONS = ['txt', 'md', 'json', 'csv', 'js', 'py', 'ts', 'jsx', 'tsx', 'css', 'html', 'sql', 'xml', 'yaml', 'yml', 'log']

function guessTypeFromName(name) {
  const ext = (name.split('.').pop() || '').toLowerCase()
  const typeMap = {
    png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp',
    txt: 'text/plain', md: 'text/markdown', json: 'application/json', csv: 'text/csv',
    pdf: 'application/pdf', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  }
  return typeMap[ext] || 'application/octet-stream'
}

// ── Strip inline markdown from follow-up questions ──
// The worker should already do this, but as a safety net we strip again here
// so `**bold**` / `__italic__` / `*italic*` / `code` markers never appear as
// literal characters in the UI follow-up buttons.
function stripInlineMarkdown(text) {
  if (!text || typeof text !== 'string') return text
  return text
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/__(.+?)__/g, '$1')
    .replace(/\*(.+?)\*/g, '$1')
    .replace(/_(.+?)_/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .trim()
}

// ── Citation rendering (v5.3): source-logo chips + traceable references ──
// [N] markers — and paren-drift (N), validated against the source count —
// render as the SOURCE'S OWN LOGO, linked to the source. Every claim becomes
// click-through-able (the "premium checklist" traceability fix). Markers that
// can't resolve (no sources yet, out of range like "(2024)") stay untouched
// as plain text or legacy quiet-red superscripts.

function CiteLogo({ source, n }) {
  const [stage, setStage] = useState(0) // 0 google s2 → 1 duckduckgo → 2 letter
  const domain = domainOf(source?.url)
  // v5.4: chip ring = tier identity (consistent with the sources list), corner
  // dot = binary verification verdict (✓ verified / ! review / ! unverified).
  const status = verificationStatusFor(source?.tier)
  const ring = source?.tier === 'P1' ? '#34d399' : source?.tier === 'P2' ? '#60a5fa' : source?.tier === 'P3' ? '#fbbf24' : '#3f3f46'
  const statusWord = status === 'verified' ? 'Verified' : status === 'review' ? 'Needs review' : 'Unverified'
  if (!domain || stage >= 2) return <span className="cite-fallback">{n}</span>
  const src = stage === 0
    ? faviconUrl(source.url, 64)
    : `https://icons.duckduckgo.com/ip3/${domain}.ico`
  return (
    <a
      className="cite-chip"
      style={{ borderColor: ring }}
      href={source.url}
      target="_blank"
      rel="noopener noreferrer"
      title={`[${n}] ${source.title || domain} · ${domain} · ${status === 'verified' ? '✓' : '⚠'} ${statusWord} (${source.tierLabel || source.tier || 'UNV'})`}
      onClick={(e) => e.stopPropagation()}
    >
      <img src={src} alt="" width="14" height="14" loading="lazy" onError={() => setStage(s => s + 1)} />
      <span className={`cite-dot cite-dot-${status}`} />
    </a>
  )
}

// One citation marker → sequence of logo chips. Returns null when the marker
// isn't a resolvable citation so the caller keeps the original text.
function renderCitationMarker(marker, sources, keyPrefix, i) {
  const parsed = parseCitationMarker(marker, sources?.length || 0)
  if (!parsed) return null
  const chips = parsed.nums.map((n, j) => {
    const source = sources[n - 1]
    if (!source?.url) return null
    return <CiteLogo key={j} source={source} n={n} />
  }).filter(Boolean)
  if (chips.length === 0) return null
  return (
    <sup key={`${keyPrefix}-cite-${i}`} className="citation-number citation-chips">
      {chips}
    </sup>
  )
}

function renderTextWithCitations(text, sources, keyPrefix = '') {
  if (typeof text !== 'string') return text
  const hasSources = Array.isArray(sources) && sources.length > 0
  const parts = text.split(/([\[(]\d+(?:\s*[-,]\s*\d+)*[\])])/g)
  return parts.map((part, i) => {
    if (!/^[\[(]\d+(?:\s*[-,]\s*\d+)*[\])]$/.test(part)) {
      return part ? <Fragment key={`${keyPrefix}-txt-${i}`}>{part}</Fragment> : null
    }
    // Resolvable marker → logo chips
    if (hasSources) {
      const chips = renderCitationMarker(part, sources, keyPrefix, i)
      if (chips) return chips
      return <Fragment key={`${keyPrefix}-txt-${i}`}>{part}</Fragment>
    }
    // No sources yet (mid-stream) — legacy look, bracket style only so a
    // paren year like "(2024)" never renders as a fake citation.
    if (/^\[\d+(?:\s*[-,]\s*\d+)*\]$/.test(part)) {
      return <sup key={`${keyPrefix}-cite-${i}`} className="citation-number">{part}</sup>
    }
    return <Fragment key={`${keyPrefix}-txt-${i}`}>{part}</Fragment>
  })
}

// Walk React children and apply citation rendering to any string child.
// Non-string children (e.g. <strong>, <a>) are preserved as-is. Their own
// string children will be processed when ReactMarkdown recurses into them
// via the corresponding component override (strong, a, etc.).
function processChildrenWithCitations(children, sources, keyPrefix = '') {
  return Children.map(children, (child) => {
    if (typeof child === 'string') {
      return renderTextWithCitations(child, sources, keyPrefix)
    }
    return child
  })
}

// ReactMarkdown component overrides, built against the CURRENT sources array
// (useMemo'd in the component) so citation chips always resolve live.
function buildMarkdownComponents(sources) {
  const wrap = (Tag, key) => ({ children }) => (
    <Tag>{processChildrenWithCitations(children, sources, key)}</Tag>
  )
  // v5.16 — real code blocks get the shared CodeBlock (Copy + Run button +
  // global terminal bridge), so a runnable snippet inside a research report
  // executes in the Live Terminal exactly like a chat code block. Inline
  // code keeps the citation-aware wrapper.
  const extractCodeText = (node) => {
    if (!node) return ''
    if (node.type === 'text') return node.value || ''
    if (node.children) return node.children.map(extractCodeText).join('')
    return ''
  }
  return {
    p: wrap('p', 'p'),
    li: wrap('li', 'li'),
    td: wrap('td', 'td'),
    th: wrap('th', 'th'),
    h1: wrap('h1', 'h1'),
    h2: wrap('h2', 'h2'),
    h3: wrap('h3', 'h3'),
    strong: wrap('strong', 'strong'),
    em: wrap('em', 'em'),
    code: ({ className: codeClassName, children, node }) => {
      const parentIsPre = node?.parent?.tagName === 'pre'
      if (parentIsPre) return <>{children}</>
      return <code className="font-mono text-[0.9em] bg-white/[0.08] px-1.5 py-0.5 rounded">{children}</code>
    },
    pre: ({ children, node }) => {
      const codeNode = node?.children?.[0]
      const codeClassName = codeNode?.properties?.className?.[0] || ''
      const match = codeClassName.match(/language-(\w+)/)
      const langLabel = match
        ? match[1].charAt(0).toUpperCase() + match[1].slice(1)
        : 'Code'
      return (
        <MarkdownCodeBlock
          langLabel={langLabel}
          codeText={extractCodeText(codeNode)}
          codeClassName={codeClassName}
        />
      )
    },
  }
}

// ── Source logo with tier ring (sources list rows + references) ──
// Replaces the old colored dot + optional favicon: the platform logo IS the
// identity, the ring color carries the P1/P2/P3/UNV tier.
function SourceLogo({ source, size = 20 }) {
  const [stage, setStage] = useState(0)
  const domain = domainOf(source?.url)
  const tierColor = source?.tier === 'P1' ? '#34d399' : source?.tier === 'P2' ? '#60a5fa' : source?.tier === 'P3' ? '#fbbf24' : '#3f3f46'
  if (!domain || stage >= 2 || !faviconUrl(source.url, 64)) {
    return (
      <div className="source-logo source-logo-fallback" style={{ width: size, height: size, borderColor: tierColor }}>
        {(domain || '?').charAt(0).toUpperCase()}
      </div>
    )
  }
  const src = stage === 0
    ? faviconUrl(source.url, 64)
    : `https://icons.duckduckgo.com/ip3/${domain}.ico`
  return (
    <div className="source-logo" style={{ width: size, height: size, borderColor: tierColor }}>
      <img
        src={src}
        alt=""
        width={Math.max(size - 8, 8)}
        height={Math.max(size - 8, 8)}
        loading="lazy"
        onError={() => setStage(s => s + 1)}
      />
    </div>
  )
}


// ── References block (v5.3) — deterministic, client-derived ──
// The "premium checklist" fix: numbered references with DOI / PMID / NCT / PMC
// links extracted from source URLs, a retrieval date stamp, and the databases
// that were searched. Built from the enriched sources array — works identically
// on fresh and cache-hit results.

// ── v5.11 — shared attachment chip row ──
// Real image thumbnails (the data URL is already in memory) instead of a
// generic placeholder icon; tapping a thumbnail opens the full-screen
// Lightbox preview. Used by all three text bars on this page.
function AttachmentChipRow({ files, onRemove, onPreview }) {
  return (
    <div className="flex flex-wrap gap-1.5 mb-2 max-w-full animate-fade-in">
      {files.map((f, idx) => (
        <div key={idx} className="flex items-center gap-2 bg-[#1a1a1a] border border-[#262626] rounded-lg px-2.5 py-1.5 max-w-full attachment-chip">
          {f.type?.startsWith('image/') && typeof f.content === 'string' && f.content.startsWith('data:image/') ? (
            <button
              onClick={() => onPreview(f.content)}
              className="relative shrink-0 group/th"
              title="Preview image"
              aria-label={`Preview ${f.name}`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={f.content}
                alt={f.name}
                className="w-8 h-8 rounded-md object-cover border border-white/[0.08] group-hover/th:border-[#FF3366]/50 transition-colors"
              />
              <span className="absolute inset-0 flex items-center justify-center rounded-md bg-black/0 group-hover/th:bg-black/30 transition-colors">
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" className="opacity-0 group-hover/th:opacity-100 transition-opacity"><circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" /></svg>
              </span>
            </button>
          ) : f.type?.startsWith('image/') ? (
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-red-400 shrink-0">
              <rect x="3" y="3" width="18" height="18" rx="2" ry="2" /><circle cx="9" cy="9" r="2" /><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" />
            </svg>
          ) : (
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-red-400 shrink-0">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" />
            </svg>
          )}
          <span className="text-xs text-[#a0a0a0] truncate flex-1 min-w-0 max-w-[180px]">{f.name}</span>
          <span className="text-[10px] text-[#525252] shrink-0">{(f.size / 1024).toFixed(1)}KB</span>
          <button
            onClick={() => onRemove(idx)}
            className="shrink-0 text-[#525252] hover:text-red-400 transition-colors p-0.5"
            aria-label="Remove attachment"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M18 6 6 18" /><path d="m6 6 12 12" />
            </svg>
          </button>
        </div>
      ))}
    </div>
  )
}

function ReferencesBlock({ sources }) {
  const refs = useMemo(() => buildReferences(sources), [sources])
  const [open, setOpen] = useState(false)
  const rootRef = useRef(null)
  // Click-outside + Escape close for the popup card
  useEffect(() => {
    if (!open) return
    const onDown = (e) => { if (rootRef.current && !rootRef.current.contains(e.target)) setOpen(false) }
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])
  if (!refs.refs.length) return null
  return (
    <div ref={rootRef} className="references-block animate-fade-in">
      {/* v5.11 — compact summary row; clicking pops the full card up from underneath */}
      <button onClick={() => setOpen(v => !v)} className="references-summary" aria-expanded={open}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-red-400/70 shrink-0">
          <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" /><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
        </svg>
        <span className="references-summary-title">References</span>
        <span className="references-summary-badge">{refs.refs.length} sources</span>
        {refs.databases.length > 0 && (
          <span className="references-summary-meta">via {refs.databases.slice(0, 2).join(', ')}{refs.databases.length > 2 ? '…' : ''}</span>
        )}
        <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" className={`references-summary-chevron ${open ? 'rotate-180' : ''}`}><path d="M3 5l3 3 3-3" /></svg>
      </button>

      {open && (
        <div className="hush-pop references-popup" role="dialog" aria-label="References detail">
          <div className="references-popup-header">
            <span className="references-popup-title">References</span>
            <span className="references-popup-meta">as of {refs.asOf} · {refs.refs.length} sources{refs.databases.length > 0 ? ` · via ${refs.databases.join(', ')}` : ''}</span>
          </div>
          <ol className="references-list references-list-popup">
            {refs.refs.map((r) => (
              <li key={r.n} className="reference-item">
                <span className="ref-n">[{r.n}]</span>
                <SourceLogo source={{ url: r.url, tier: r.tier }} size={16} />
                <a href={r.url} target="_blank" rel="noopener noreferrer" className="ref-title">{r.title}</a>
                <span className="ref-domain">{r.domain}</span>
                {r.year ? <span className="ref-year">{r.year}</span> : null}
                {r.doi ? <a className="ref-id" href={`https://doi.org/${r.doi}`} target="_blank" rel="noopener noreferrer">DOI</a> : null}
                {r.pmid ? <a className="ref-id" href={`https://pubmed.ncbi.nlm.nih.gov/${r.pmid}/`} target="_blank" rel="noopener noreferrer">PMID:{r.pmid}</a> : null}
                {r.nct ? <a className="ref-id" href={`https://clinicaltrials.gov/study/${r.nct}`} target="_blank" rel="noopener noreferrer">{r.nct}</a> : null}
                {r.pmc ? <a className="ref-id" href={`https://www.ncbi.nlm.nih.gov/pmc/articles/${r.pmc}/`} target="_blank" rel="noopener noreferrer">{r.pmc}</a> : null}
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  )
}

// ── Verification grid (v5.4) — per-claim trust, made visible ──
// ── v5.7 note: the tier grid proves a SOURCE is trustworthy; the supportCheck
// prop (worker entailment audit) proves the source actually backs the claim.
// Maps the report's citation markers onto the pipeline's source tiers and
// shows exactly how well-sourced the answer is: a verdict, a weighted score,
// a tier-segmented bar, and the flagged claims that need review. Pure client
// derivation from sources + report — identical on fresh, cache-hit, and
// history paths, and it retroactively upgrades older cached reports.
// v5.7: when the worker ran the deep-mode citation-support audit, the
// supportCheck prop renders its entailment findings — repaired citations
// (emerald) and claims whose cited source does not actually back them (red).
// v5.8: the statCheck prop renders the DETERMINISTIC fabrication gate —
// every figure in the report verified verbatim against its cited source,
// in both modes. Repairs (re-cited), hedges (rewritten), and removals are
// shown; a clean count proves the guarantee.
function VerificationGridBlock({ sources, report, supportCheck, statCheck }) {
  const grid = useMemo(() => computeVerificationGrid(sources, report), [sources, report])
  const [open, setOpen] = useState(false)
  const rootRef = useRef(null)
  // Click-outside + Escape close for the popup card
  useEffect(() => {
    if (!open) return
    const onDown = (e) => { if (rootRef.current && !rootRef.current.contains(e.target)) setOpen(false) }
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])
  if (!grid.citedCount) return null
  const verdict = VERIFICATION_VERDICTS[grid.verdict] || VERIFICATION_VERDICTS.none
  const segs = [
    { tier: 'P1', count: grid.counts.P1 || 0, color: '#34d399' },
    { tier: 'P2', count: grid.counts.P2 || 0, color: '#60a5fa' },
    { tier: 'P3', count: grid.counts.P3 || 0, color: '#fbbf24' },
    { tier: 'UNV', count: grid.counts.UNV || 0, color: '#525252' },
  ].filter(s => s.count > 0)
  const flaggedShown = grid.flagged.slice(0, 6)
  return (
    <div ref={rootRef} className="verification-block animate-fade-in">
      {/* v5.11 — compact summary row; clicking pops the full card up from underneath */}
      <button onClick={() => setOpen(v => !v)} className="verification-summary" aria-expanded={open}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={grid.verdict === 'verified' ? 'text-emerald-400/80' : 'text-amber-400/80'}>
          <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />
          {(grid.verdict === 'verified')
            ? <path d="m9 12 2 2 4-4" />
            : <><path d="M12 8v4" /><path d="M12 16h.01" /></>}
        </svg>
        <span className="verification-summary-title">Verification</span>
        <span className="verification-summary-badge">
          {grid.verdict === 'verified' ? '✓' : '⚠'} {verdict.label} · {grid.score}%
        </span>
        <span className="verification-summary-meta">{grid.verified} verified · {grid.counts.UNV || 0} unverified</span>
        <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" className={`references-summary-chevron ${open ? 'rotate-180' : ''}`}><path d="M3 5l3 3 3-3" /></svg>
      </button>

      {open && (
        <div className="hush-pop verification-popup" role="dialog" aria-label="Verification detail">
          <div className="verification-popup-header">
            <span className="verification-popup-title">Verification</span>
            <span className={`verification-badge verification-badge-${grid.verdict}`}>
              {grid.verdict === 'verified' ? '✓' : '⚠'} {verdict.label} · {grid.score}%
            </span>
          </div>
          <div className="verification-popup-body">
            <div className="verification-bar" role="img" aria-label={`Source tiers: ${segs.map(s => `${s.count} ${s.tier}`).join(', ')}`}>
              {segs.map(s => (
                <div key={s.tier} className="verification-seg" style={{ width: `${(s.count / grid.citedCount) * 100}%`, background: s.color }} title={`${s.count} × ${s.tier}`} />
              ))}
            </div>
            <div className="verification-counts">
              <span className="verification-count verification-count-ok">{grid.verified} verified</span>
              <span className="verification-sep">·</span>
              <span className="verification-count verification-count-warn">{grid.counts.P3 || 0} community</span>
              <span className="verification-sep">·</span>
              <span className="verification-count verification-count-bad">{grid.counts.UNV || 0} unverified</span>
              <span className="verification-sep">·</span>
              <span className="verification-count-quiet">{grid.citedCount} of {grid.totalSources} sources cited</span>
            </div>
            <p className="verification-desc">{verdict.desc}</p>
            {flaggedShown.length > 0 && (
              <div className="verification-flagged">
                <div className="verification-flagged-title">Needs review</div>
                {flaggedShown.map(c => (
                  <a key={c.n} className="verification-flag-row" href={c.url} target="_blank" rel="noopener noreferrer">
                    <span className="ref-n">[{c.n}]</span>
                    <SourceLogo source={{ url: c.url, tier: c.tier }} size={16} />
                    <span className="verification-flag-title">{c.title}</span>
                    <span className="verification-flag-domain">{c.domain}</span>
                    <span className={`verification-flag-chip verification-flag-chip-${c.status}`}>
                      {c.status === 'review' ? '⚠ community' : '⚠ unverified'}
                    </span>
                  </a>
                ))}
                {grid.flagged.length > flaggedShown.length && (
                  <div className="verification-flag-more">+{grid.flagged.length - flaggedShown.length} more flagged citations</div>
                )}
              </div>
            )}
            {/* v5.7 — citation-support audit (worker entailment pass, deep runs) */}
            {supportCheck && (supportCheck.unsupported > 0 || supportCheck.partial > 0 || supportCheck.repaired > 0) && (
              <div className="verification-flagged">
                <div className="verification-flagged-title">
                  Citation support · {supportCheck.supported}/{supportCheck.checked} claims substantiated
                  {supportCheck.repaired > 0 ? ` · ${supportCheck.repaired} auto-repaired` : ''}
                </div>
                {(supportCheck.items || []).slice(0, 5).map((it, i) => (
                  <div key={i} className="verification-flag-row" style={{ cursor: 'default' }}>
                    <span className={`verification-flag-chip ${
                      it.verdict === 'repaired' ? 'verification-flag-chip-verified' :
                      it.verdict === 'partial' ? 'verification-flag-chip-review' : 'verification-flag-chip-unverified'
                    }`}>
                      {it.verdict === 'repaired' ? `✓ repaired → [${it.source}]` : it.verdict === 'partial' ? '⚠ partial' : '✗ unsupported'}
                    </span>
                    <span className="verification-flag-title">{(it.claim || '').replace(/\s+/g, ' ').slice(0, 110)}</span>
                    {it.reason && <span className="verification-flag-domain">{it.reason}</span>}
                  </div>
                ))}
                {(supportCheck.items || []).length > 5 && (
                  <div className="verification-flag-more">+{supportCheck.items.length - 5} more audited citations</div>
                )}
              </div>
            )}
            {/* v5.8 — fabrication gate (deterministic, both modes) */}
            {statCheck && statCheck.checked > 0 && (
              <div className="verification-flagged">
                <div className="verification-flagged-title">
                  Fabrication gate · {statCheck.checked} figures checked · {Math.max(0, statCheck.checked - (statCheck.flagged || 0))} verified as-cited
                  {statCheck.repaired > 0 ? ` · ${statCheck.repaired} re-cited` : ''}
                  {statCheck.rewritten > 0 ? ` · ${statCheck.rewritten} hedged` : ''}
                  {statCheck.removed > 0 ? ` · ${statCheck.removed} removed` : ''}
                </div>
                {(statCheck.items || []).slice(0, 5).map((it, i) => (
                  <div key={i} className="verification-flag-row" style={{ cursor: 'default' }}>
                    <span className={`verification-flag-chip ${
                      it.action === 'repaired' ? 'verification-flag-chip-verified' :
                      it.action === 'rewritten' ? 'verification-flag-chip-review' : 'verification-flag-chip-unverified'
                    }`}>
                      {it.action === 'repaired' ? '✓ repaired' : it.action === 'rewritten' ? '⚠ hedged' : '✗ removed'}
                    </span>
                    <span className="verification-flag-title">{(it.sentence || '').replace(/\s+/g, ' ').slice(0, 110)}</span>
                    {it.value && <span className="verification-flag-domain">{it.kind === 'stat' ? `figure “${it.value}”` : `“${it.value}”`}</span>}
                  </div>
                ))}
                {(statCheck.items || []).length > 5 && (
                  <div className="verification-flag-more">+{statCheck.items.length - 5} more gate actions</div>
                )}
              </div>
            )}
            <div className="verification-footer">citation status derived from source tier at retrieval · as of {grid.asOf}</div>
          </div>
        </div>
      )}
    </div>
  )
}

// ── Constants ──
const STORAGE_KEY = 'kivora-research-history'
const MAX_HISTORY = 20 // Fix #9: reduced from 30

const SUGGESTED_TOPICS = [
  { Icon: IconDna, label: 'AI & Machine Learning Trends' },
  { Icon: IconTrending, label: 'Crypto & Market Analysis' },
  { Icon: IconRocket, label: 'Space Technology' },
  { Icon: IconHeart, label: 'Health & Biotech' },
]

const TYPEWRITER_PHRASES = SUGGESTED_TOPICS.map(t => t.label)

const QUICK_STAGES = [
  { id: 'search', label: 'Searching', Icon: IconSearch },
  { id: 'writing', label: 'Writing', Icon: IconWrite },
  { id: 'done', label: 'Done', Icon: IconCheck },
]

const DEEP_STAGES = [
  { id: 'search', label: 'Searching', Icon: IconSearch },
  { id: 'analyzing', label: 'Analyzing', Icon: IconChartBar },
  { id: 'writing', label: 'Writing', Icon: IconWrite },
  { id: 'done', label: 'Done', Icon: IconCheck },
]

const PIPELINE_STAGES_QUICK = [
  { id: 'search', name: 'Searching the web', detail: 'Finding relevant sources and information' },
  { id: 'writing', name: 'Generating report', detail: 'Composing comprehensive research report' },
]

const PIPELINE_STAGES_DEEP = [
  { id: 'search', name: 'Searching the web', detail: 'Finding relevant sources and information' },
  { id: 'analyzing', name: 'Analyzing & verifying', detail: 'Evaluating credibility, verifying claims, and extracting key insights' },
  { id: 'writing', name: 'Compiling wiki page', detail: 'Generating research report and compiling into persistent wiki' },
]

const APEX_MODELS = [
  { id: 'apex-free', name: 'Apex 1.7', tag: 'Free', color: 'gray' },
  { id: 'apex-premium', name: 'Apex 2.3', tag: 'Premium', color: 'red' },
]

// ── v5.13: History pill with tap-and-hold delete ────────────────────
// A quick tap loads the research. Pressing and holding (~450ms) pops out a
// small delete card anchored to the pill (hush-pop animation, rendered via
// portal so it escapes the horizontally scrollable pill row). Pointer events
// make it work identically for touch and mouse. Long-press context menus and
// text selection are suppressed on the pill.
const LONG_PRESS_MS = 450

function HistoryPill({ item, active, onLoad, onDelete, compact }) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [menuPos, setMenuPos] = useState({ top: 0, left: 0 })
  const pressTimer = useRef(null)
  const longPressed = useRef(false)
  const btnRef = useRef(null)

  // Outside pointerdown closes the popout
  useEffect(() => {
    if (!menuOpen) return
    const close = (e) => {
      const card = document.getElementById('history-pill-delete-card')
      if (card && card.contains(e.target)) return
      setMenuOpen(false)
    }
    document.addEventListener('pointerdown', close, true)
    return () => document.removeEventListener('pointerdown', close, true)
  }, [menuOpen])

  const clearPress = () => {
    if (pressTimer.current) { clearTimeout(pressTimer.current); pressTimer.current = null }
  }
  useEffect(() => clearPress, [])

  const handlePointerDown = () => {
    longPressed.current = false
    clearPress()
    pressTimer.current = setTimeout(() => {
      longPressed.current = true
      // v5.44 — never let a geometry hiccup swallow the menu
      try {
        const rect = btnRef.current?.getBoundingClientRect()
        if (rect) {
          const CARD_W = 148
          const left = Math.max(8, Math.min(rect.right - CARD_W, window.innerWidth - CARD_W - 8))
          // Prefer opening below the pill; flip above when clipped at the bottom
          const below = rect.bottom + 6
          const top = below + 96 > window.innerHeight ? Math.max(8, rect.top - 96) : below
          setMenuPos({ top, left })
        }
        setMenuOpen(true)
        try { navigator.vibrate?.(15) } catch {}
      } catch (err) {
        setMenuOpen(true)
        console.error('[research] hold menu failed to position:', err)
      }
    }, LONG_PRESS_MS)
  }

  const handleClick = () => {
    if (longPressed.current) { longPressed.current = false; return }
    if (menuOpen) { setMenuOpen(false); return }
    onLoad(item)
  }

  const handleDelete = () => {
    setMenuOpen(false)
    onDelete(item)
  }

  return (
    <>
      <button
        ref={btnRef}
        onClick={handleClick}
        onPointerDown={handlePointerDown}
        onPointerUp={clearPress}
        onPointerLeave={clearPress}
        onPointerCancel={clearPress}
        onContextMenu={(e) => e.preventDefault()}
        className={`flex items-center gap-1.5 bg-transparent border font-normal cursor-pointer transition-all duration-200 tracking-[-0.01em] whitespace-nowrap shrink-0 select-none rounded-full hover:bg-[#0f0f0f] hover:border-[#2a2a2a] hover:text-white hover:-translate-y-px ${compact ? 'text-[11px] max-w-[160px] px-3 py-1.5' : 'text-[12px] max-w-[180px] px-3.5 py-2'} ${
          active ? 'border-red-500/40 text-red-400' : 'border-[#1f1f1f] text-[#525252]'
        }`}
      >
        <IconMicroscope size={compact ? 10 : 12} className="shrink-0 text-red-400/60" />
        <span className="truncate">{item.query}</span>
      </button>
      {menuOpen && createPortal(
        <div
          id="history-pill-delete-card"
          className="hush-pop fixed z-[999] min-w-[148px] bg-[#141414] border border-[#262626] rounded-xl shadow-2xl overflow-hidden py-1"
          style={{ top: menuPos.top, left: menuPos.left }}
        >
          <button
            onClick={() => { try { navigator.clipboard?.writeText(item.query || '') } catch {} ; setMenuOpen(false) }}
            className="flex items-center justify-between w-full px-3 py-2.5 text-sm text-[#737373] hover:text-white hover:bg-[#1a1a1a] transition-colors text-left cursor-pointer"
          >
            <span className="w-6 flex justify-start shrink-0"><IconCopy size={14} className="text-[#737373]" /></span>
            <span className="flex-1">Copy query</span>
          </button>
          <button
            onClick={() => { setMenuOpen(false); onLoad(item) }}
            className="flex items-center justify-between w-full px-3 py-2.5 text-sm text-[#737373] hover:text-white hover:bg-[#1a1a1a] transition-colors text-left cursor-pointer"
          >
            <span className="w-6 flex justify-start shrink-0"><IconMicroscope size={14} className="text-[#737373]" /></span>
            <span className="flex-1">Open research</span>
          </button>
          <button
            onClick={handleDelete}
            className="flex items-center justify-between w-full px-3 py-2.5 text-sm text-red-500 hover:bg-red-500/10 transition-colors text-left cursor-pointer"
          >
            <span className="w-6 flex justify-start shrink-0"><IconTrash size={14} className="text-red-500" /></span>
            <span className="flex-1">Delete research</span>
          </button>
        </div>,
        document.body
      )}
    </>
  )
}

// ── Helpers ──
function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7)
}

function getDomain(url) {
  try { return new URL(url).hostname.replace('www.', '') } catch { return url }
}

function loadHistory() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? JSON.parse(raw) : []
  } catch { return [] }
}

function saveHistory(items) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items.slice(0, MAX_HISTORY)))
  } catch {}
}

// ── Heading patterns that indicate a duplicate Sources/References section ──
const DUPLICATE_SOURCE_HEADINGS = /^(#\s*)?(sources|references|bibliography|citations|works?\s+cited)\s*$/i

// ── Markdown-to-HTML Renderer (returns HTML string, not JSX) ──
function markdownToHtml(text, { skipDuplicateSources = false } = {}) {
  if (!text) return ''
  const lines = text.split('\n')
  const html = []
  let inList = false
  let listItems = []
  let inTable = false
  let tableRows = []
  let tableHeaders = []
  let skipMode = false

  function esc(str) {
    return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  }

  function flushList() {
    if (listItems.length > 0) {
      html.push(`<ul class="space-y-1 mb-3 ml-1">${listItems.join('')}</ul>`)
      listItems = []
    }
    inList = false
  }

  function flushTable() {
    if (tableHeaders.length > 0) {
      const thead = '<tr>' + tableHeaders.map(h => `<th>${renderInline(h)}</th>`).join('') + '</tr>'
      const tbody = tableRows.map(row => '<tr>' + row.map(cell => `<td>${renderInline(cell)}</td>`).join('') + '</tr>').join('')
      html.push(`<div class="-mx-1 px-1 mb-3"><table class="w-full border-collapse"><thead>${thead}</thead><tbody>${tbody}</tbody></table></div>`)
    }
    tableHeaders = []
    tableRows = []
    inTable = false
  }

  function renderInline(str) {
    let s = esc(str)
    s = s.replace(/(\*\*|__)(.*?)\1/g, '<strong class="text-white font-semibold">$2</strong>')
    s = s.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer" class="text-red-400 hover:text-red-300 underline underline-offset-2">$1</a>')
    s = s.replace(/\[(\d+)\]/g, '<span class="citation-number">[$1]</span>')
    return s
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]

    // Detect duplicate Sources/References heading — skip everything until the next heading of same or higher level
    if (skipDuplicateSources && DUPLICATE_SOURCE_HEADINGS.test(line.trim())) {
      flushList()
      flushTable()
      const headingLevel = line.match(/^(#{1,3})\s/)?.[1]?.length || 0
      skipMode = headingLevel
      continue
    }
    // Exit skip mode when we hit a new heading at same or higher level
    if (skipMode) {
      const newHeadingMatch = line.match(/^(#{1,3})\s/)
      if (newHeadingMatch) {
        const newLevel = newHeadingMatch[1].length
        if (newLevel <= skipMode) {
          skipMode = false
          // Don't continue — process this heading normally
        } else {
          continue // Still inside the duplicate section (sub-heading)
        }
      } else if (/^---+$/.test(line.trim())) {
        // Horizontal rule might end the section
        skipMode = false
        continue
      } else {
        continue // Skip content inside duplicate section
      }
    }

    // Table row detection: lines containing pipes
    if (line.includes('|') && line.trim().startsWith('|')) {
      flushList()
      const cells = line.split('|').filter(c => c.trim() !== '').map(c => c.trim())
      // Separator row (|---|---|)
      if (cells.every(c => /^[-:]+$/.test(c))) {
        inTable = true
        continue
      }
      if (!inTable && tableHeaders.length === 0) {
        // First row = header
        tableHeaders = cells
        inTable = true
        continue
      }
      if (inTable) {
        tableRows.push(cells)
        continue
      }
    } else if (inTable) {
      // End of table
      flushTable()
    }

    if (line.startsWith('### ')) { flushList(); html.push(`<h3 class="text-base font-semibold text-white mt-5 mb-2">${renderInline(line.slice(4))}</h3>`); continue }
    if (line.startsWith('## ')) { flushList(); html.push(`<h2 class="text-lg font-semibold text-white mt-6 mb-2.5">${renderInline(line.slice(3))}</h2>`); continue }
    if (line.startsWith('# ')) { flushList(); html.push(`<h1 class="text-xl font-bold text-white mt-4 mb-3">${renderInline(line.slice(2))}</h1>`); continue }
    if (/^---+$/.test(line.trim())) { flushList(); html.push(`<hr class="border-[#1a1a1a] my-4" />`); continue }
    if (/^[-*]\s/.test(line)) { inList = true; listItems.push(`<li class="text-sm text-[#a0a0a0] leading-relaxed pl-1">${renderInline(line.replace(/^[-*]\s/, ''))}</li>`); continue }
    if (/^\d+\.\s/.test(line)) { inList = true; listItems.push(`<li class="text-sm text-[#a0a0a0] leading-relaxed pl-1 list-decimal ml-4">${renderInline(line.replace(/^\d+\.\s/, ''))}</li>`); continue }
    if (!line.trim()) { flushList(); continue }
    flushList()
    html.push(`<p class="text-sm text-[#a0a0a0] leading-relaxed mb-3">${renderInline(line)}</p>`)
  }
  flushList()
  flushTable()
  return html.join('')
}

// ── Filter duplicate Sources/References from HTML content (dangerouslySetInnerHTML path) ──
function filterDuplicateSources(html) {
  if (!html) return html
  // Remove sections headed by Sources/References/Bibliography etc.
  return html.replace(/<h[1-3][^>]*>\s*(Sources|References|Bibliography|Citations|Works?\s+Cited)\s*<\/h[1-3]>[\s\S]*?(?=<h[1-3][^>]*>|$)/gi, '')
}

// ── Kivora Research Thinking State (CSS-only, no LLM credits) ──
const KivoraResearchThinking = memo(function KivoraResearchThinking({ stage, sourceCount, mode }) {
  const stageLabels = {
    search: 'Searching',
    analyzing: 'Analyzing',
    writing: 'Writing',
  }
  const label = stageLabels[stage] || 'Researching'
  const isWriting = stage === 'writing'

  return (
    <div className="kivora-thinking">
      {/* Waveform animation */}
      <div className="kivora-thinking-wave">
        <span className="kivora-thinking-bar" style={{ animationDelay: '0s' }} />
        <span className="kivora-thinking-bar" style={{ animationDelay: '0.15s' }} />
        <span className="kivora-thinking-bar" style={{ animationDelay: '0.3s' }} />
        <span className="kivora-thinking-bar" style={{ animationDelay: '0.45s' }} />
        <span className="kivora-thinking-bar" style={{ animationDelay: '0.6s' }} />
      </div>

      {/* Stage label */}
      <div className="kivora-thinking-label">
        {label}
        <span className="kivora-thinking-cursor" />
      </div>

      {/* Source count badge */}
      {sourceCount > 0 && (
        <div className="kivora-thinking-sources">
          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
            <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
          </svg>
          {sourceCount} {sourceCount === 1 ? 'source' : 'sources'}
        </div>
      )}

      {/* Progress line */}
      <div className="kivora-thinking-track">
        <div className={`kivora-thinking-fill ${isWriting ? 'kivora-thinking-fill-writing' : ''}`} />
      </div>
    </div>
  )
})

// ── Main Component (with Suspense wrapper for useSearchParams) ──
export default function ResearchPage() {
  return (
    <Suspense fallback={<main className="h-full flex items-center justify-center bg-[#0a0a0a] text-white"><div className="w-6 h-6 border-2 border-[#262626] border-t-red-500 rounded-full animate-spin" /></main>}>
      <ResearchPageContent />
    </Suspense>
  )
}

function ResearchPageContent() {
  const { t } = useTranslation()
  const searchParams = useSearchParams()
  const router = useRouter()
  const initialQuery = searchParams.get('q') || ''
  const [user, setUser] = useState(null)
  const [input, setInput] = useState('')
  const [focused, setFocused] = useState(false)
  const [placeholderText, setPlaceholderText] = useState('')
  const [collapsedPlaceholder, setCollapsedPlaceholder] = useState('')
  const [mode, setMode] = useState('quick')
  const [apexModel, setApexModel] = useState('apex-free')
  const [activeResearch, setActiveResearch] = useState(null)
  const [isResearching, setIsResearching] = useState(false)
  const [error, setError] = useState('')
  const [reportDisplay, setReportDisplay] = useState('')
  const [sourcesVisible, setSourcesVisible] = useState(0)
  // When research is active, the bottom bar starts collapsed (single-line).
  // barExpanded toggles it to a multi-line textarea — mirroring chat page UX.
  const [barExpanded, setBarExpanded] = useState(false)
  const [sourcesExpanded, setSourcesExpanded] = useState(false)
  const [history, setHistory] = useState([])
  const [pendingDelete, setPendingDelete] = useState(null) // v5.17 confirm gate
  const [progress, setProgress] = useState(0)
  const [researchStage, setResearchStage] = useState('search')

  const textareaRef = useRef(null)
  const collapsedInputRef = useRef(null)
  const reportRef = useRef(null)
  const progressRef = useRef(null)
  const stageTimersRef = useRef([])
  // User-stop support: the stop button aborts both raced requests and the
  // UI resets quietly (no error card). userStoppedRef distinguishes a
  // user-initiated abort from the built-in timeout aborts.
  const primaryAbortRef = useRef(null)
  const fallbackAbortRef = useRef(null)
  const userStoppedRef = useRef(false)
  // v5.2.0: set true the moment the primary /api/research stream produces its
  // first SSE event. While streaming, the fallback leg discards its result —
  // otherwise Promise.any would let the fallback's FULL (but different)
  // report replace the partially-streamed one mid-read.
  const streamActiveRef = useRef(false)

  const chatBarRef = useRef(null)
  const fileInputRef = useRef(null)
  const collapsedFileInputRef = useRef(null)
  const [attachedFiles, setAttachedFiles] = useState([]) // [{ name, type, size, content }]
  // v5.11 — full-screen preview of an attached image (Lightbox)
  const [previewImage, setPreviewImage] = useState(null)
  const [fileError, setFileError] = useState('')
  const typewriterRef = useRef({ phraseIdx: 0, charIdx: 0, deleting: false, timeout: null })
  const collapsedTypewriterRef = useRef({ phraseIdx: 0, charIdx: 0, deleting: false, timeout: null })

  // ── Plan awareness: pre-click gating for Deep mode (Pro) ──────────
  const { signedIn, allows } = usePlan()
  const deepLocked = !allows('pro')
  const [gate, setGate] = useState(null)

  // Shared by all three mode pill pairs (hero bar, chat bar, collapsed bar).
  // Quick is always available; switching TO deep is blocked pre-click for
  // non-Pro users — they see the upgrade card instead of a 403 after
  // waiting for the request to fail.
  function handleModeSelect(next) {
    if (next === mode) return
    if (next === 'deep') {
      if (deepLocked) {
        setGate({
          reason: signedIn ? 'upgrade_required' : 'sign_in_required',
          needed_plan: 'pro',
          error: 'Deep multi-phase research is part of the Pro plan.',
        })
        return
      }
      setMode('deep')
      return
    }
    setMode('quick')
  }

  const hasActiveResearch = activeResearch !== null
  const hasInput = input.trim().length > 0 || attachedFiles.length > 0

  // ── Typewriter animation for big text bar (Fix #10: fully canceled during research) ──
  useEffect(() => {
    const tw = typewriterRef.current
    // Fix #10: When researching, clear timers and placeholder — restart when done
    if (isResearching) {
      clearTimeout(tw.timeout)
      setPlaceholderText('')
      return
    }
    function tick() {
      const phrase = TYPEWRITER_PHRASES[tw.phraseIdx]
      if (!tw.deleting) {
        tw.charIdx++
        setPlaceholderText(phrase.slice(0, tw.charIdx))
        if (tw.charIdx >= phrase.length) {
          tw.timeout = setTimeout(() => { tw.deleting = true; tick() }, 2000)
          return
        }
        tw.timeout = setTimeout(tick, 50 + Math.random() * 40)
      } else {
        tw.charIdx--
        setPlaceholderText(phrase.slice(0, tw.charIdx))
        if (tw.charIdx <= 0) {
          tw.deleting = false
          tw.phraseIdx = (tw.phraseIdx + 1) % TYPEWRITER_PHRASES.length
          tw.timeout = setTimeout(tick, 400)
          return
        }
        tw.timeout = setTimeout(tick, 25)
      }
    }
    tick()
    return () => clearTimeout(tw.timeout)
  }, [isResearching])

  // ── Typewriter animation for collapsed input (Fix #10: fully canceled during research) ──
  useEffect(() => {
    const tw = collapsedTypewriterRef.current
    // Fix #10: When researching, clear timers and placeholder
    if (isResearching) {
      clearTimeout(tw.timeout)
      setCollapsedPlaceholder('')
      return
    }
    function tick() {
      const phrase = TYPEWRITER_PHRASES[tw.phraseIdx]
      if (!tw.deleting) {
        tw.charIdx++
        setCollapsedPlaceholder(phrase.slice(0, tw.charIdx))
        if (tw.charIdx >= phrase.length) {
          tw.timeout = setTimeout(() => { tw.deleting = true; tick() }, 2000)
          return
        }
        tw.timeout = setTimeout(tick, 50 + Math.random() * 40)
      } else {
        tw.charIdx--
        setCollapsedPlaceholder(phrase.slice(0, tw.charIdx))
        if (tw.charIdx <= 0) {
          tw.deleting = false
          tw.phraseIdx = (tw.phraseIdx + 1) % TYPEWRITER_PHRASES.length
          tw.timeout = setTimeout(tick, 400)
          return
        }
        tw.timeout = setTimeout(tick, 25)
      }
    }
    tick()
    return () => clearTimeout(tw.timeout)
  }, [isResearching])

  // ── Load history on mount ──
  useEffect(() => {
    setHistory(loadHistory())
  }, [])

  // ── Auto-start research if query in URL ──
  useEffect(() => {
    if (initialQuery && !isResearching && !activeResearch) {
      setInput(initialQuery)
      startResearch(initialQuery, mode)
    }
  }, [initialQuery]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Auth ──
  useEffect(() => {
    if (!supabasePublic) return
    supabasePublic.auth.getUser().then(({ data: { user } }) => setUser(user))
  }, [])

  // ── Cleanup progress interval and stage timers on unmount ──
  useEffect(() => {
    return () => {
      if (progressRef.current) clearInterval(progressRef.current)
      stageTimersRef.current.forEach(t => clearTimeout(t))
    }
  }, [])

  // ── Auto-collapse expanded bottom bar on click outside ──
  // Mirrors the chat page UX: when the user clicks anywhere outside the
  // expanded bar AND the input is empty AND no files are attached, collapse
  // back to the single-line state. If there's content, keep it expanded.
  useEffect(() => {
    if (!barExpanded) return
    function handleClick(e) {
      if (chatBarRef.current && !chatBarRef.current.contains(e.target)) {
        if (input.trim().length === 0 && attachedFiles.length === 0) {
          setBarExpanded(false)
        }
      }
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [barExpanded, input, attachedFiles])

  // ── Reset barExpanded when starting a new research session ──
  useEffect(() => {
    if (isResearching) setBarExpanded(false)
  }, [isResearching])

  const displayName = user?.user_metadata?.full_name || user?.user_metadata?.name || user?.email?.split('@')[0] || null

  function getGreeting() {
    const h = new Date().getHours()
    if (h < 12) return t('discover.greeting.morning')
    if (h < 18) return t('discover.greeting.afternoon')
    return t('discover.greeting.evening')
  }

  function autoResize(el) {
    el.style.height = 'auto'
    el.style.height = Math.min(el.scrollHeight, 180) + 'px'
  }

  // Generate fallback follow-up questions when the LLM doesn't provide them
  function generateFallbackFollowups(query) {
    const q = query.trim()
    if (!q) return []
    return [
      `What are the latest developments in ${q}?`,
      `What are the main criticisms or controversies around ${q}?`,
      `How does ${q} compare to alternative approaches?`,
    ]
  }

  // ── Start Research ──
  async function startResearch(query, researchMode) {
    if ((!query.trim() && attachedFiles.length === 0) || isResearching) return

    // Capture the attached files (if any) before clearing state
    const fileAttachments = attachedFiles

    const id = generateId()
    const research = {
      id,
      query: query.trim() || `(Analyze: ${fileAttachments.length > 0 ? fileAttachments.map(f => f.name).join(', ') : 'file'})`,
      mode: researchMode,
      apexModel,
      sources: [],
      report: '',
      data: null,
      timestamp: Date.now(),
    }

    setActiveResearch(research)
    setIsResearching(true)
    setError('')
    setGate(null)
    setReportDisplay('')
    setSourcesVisible(0)
    setProgress(0)
    setResearchStage('search')

    // Clean up any existing timers
    stageTimersRef.current.forEach(t => clearTimeout(t))
    stageTimersRef.current = []
    if (progressRef.current) clearInterval(progressRef.current)

    // Animate progress — Fix #6: creep to 95%, hit 100% only on completion
    let fakeProgress = 0
    progressRef.current = setInterval(() => {
      if (fakeProgress < 30) {
        fakeProgress += 2 + Math.random() * 3
      } else if (fakeProgress < 60) {
        fakeProgress += 1 + Math.random() * 2
      } else if (fakeProgress < 85) {
        fakeProgress += 0.5 + Math.random() * 1
      } else {
        // After 85%, very slow creep — cap at 95%
        fakeProgress = Math.min(fakeProgress + 0.5 * Math.random(), 95)
      }
      setProgress(Math.min(fakeProgress, 95))
    }, 800)

    try {
      const t1 = setTimeout(() => {
        setResearchStage(researchMode === 'deep' ? 'analyzing' : 'writing')
      }, 800)
      stageTimersRef.current.push(t1)

      if (researchMode === 'deep') {
        const t2 = setTimeout(() => { setResearchStage('writing') }, 2500)
        stageTimersRef.current.push(t2)
      }

      // Call our server-side proxy — it forwards to the Worker with the API key
      // This avoids CORS issues and keeps the API key secure (never exposed to browser)
      //
      // RACE STRATEGY (fixes slow quick-mode):
      // Previously: fetch /api/research → wait up to 30s → if it errors, fetch
      // /api/research-fallback → wait another ~11s. Total worst case ~41s.
      // Now: race BOTH endpoints in parallel via Promise.any. The first one to
      // return a non-error response wins. Worker wins when it's reachable
      // (~20-30s, with cache hits + wiki metadata); fallback wins when worker
      // is unreachable or slow (~11s). Either way, user sees results in ~11s.
      //
      // Each fetch is wrapped so it rejects on HTTP error / error field / abort,
      // so Promise.any only resolves with the first VALID result.

      const primaryController = new AbortController()
      const fallbackController = new AbortController()
      // Register for the stop button + reset the user-stop flag
      userStoppedRef.current = false
      primaryAbortRef.current = primaryController
      fallbackAbortRef.current = fallbackController
      const isImage = fileAttachments.length > 0 && fileAttachments.some(f =>
        f.type?.startsWith('image/') ||
        IMAGE_EXTENSIONS.includes((f.name.split('.').pop() || '').toLowerCase())
      )
      // Base timeouts — deep gets ~3.5 min, quick gets 85s.
      // Production timing: the worker needs ~48s for quick mode (search + LLM
      // race), so the old 30s cap aborted valid work. The fixed fallback
      // pipeline usually returns in 15-40s and wins the race when healthy.
      // v5.13 — image queries self-heal server-side (worker fail → internal
      // fallback pipeline), so the primary abort window must cover
      // worker(65s) + heal(70s) = 135s for quick / 130s + 160s for deep.
      const basePrimary = researchMode === 'deep' ? 205000 : 85000
      const baseFallback = researchMode === 'deep' ? 160000 : 65000
      const primaryTimeout = setTimeout(() => primaryController.abort(), isImage ? (researchMode === 'deep' ? 290000 : 150000) : basePrimary)
      const fallbackTimeout = setTimeout(() => fallbackController.abort(), isImage ? baseFallback + 30000 : baseFallback)

      // Build request body — include attachedFiles (array) if present.
      // v5.3 streaming policy: DEEP streams token-by-token (premium live feel);
      // QUICK stays plain JSON so it returns the moment generation finishes —
      // no transport overhead, fastest possible end-to-end path.
      // v5.11 — image queries stream too: the fallback endpoint is skipped for
      // attachments, so without SSE the user would stare at a static progress
      // bar for the full ~80s vision window. Live phases fix the perceived wait.
      const reqBody = { query: query.trim(), mode: researchMode, apex_model: apexModel, stream: researchMode === 'deep' || isImage }
      if (fileAttachments.length > 0) {
        reqBody.attachedFiles = fileAttachments
      }
      const body = JSON.stringify(reqBody)

      const parseResearchResponse = (r, label) => async (data) => {
        if (!r.ok || data.error) {
          if (r.status === 403 && data && (data.reason || data.needed_plan)) {
            // Plan gate — carry the structured payload so the UI can show
            // the upgrade card instead of a raw error string.
            const e = new Error(data.error || `${label}_gated`)
            e.isGate = true
            e.body = data
            throw e
          }
          throw new Error(data.error || `${label}_${r.status}`)
        }
        return data
      }

      const primaryPromise = fetch('/api/research', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        signal: primaryController.signal,
      }).then(async r => {
        const ct = r.headers?.get?.('content-type') || ''
        // v5.2.0: SSE primary — consume the stream (phases drive the progress
        // bar, sources render early, report arrives as live deltas) and
        // resolve with the terminal done payload so the shared completion
        // path below (history, Supabase save, wiki fields) runs unchanged.
        // Any stream failure REJECTS → Promise.any can still hand the race
        // to the JSON fallback → same resilience as before.
        if (ct.includes('text/event-stream') && r.body) {
          return await consumeResearchStream(r)
        }
        const data = await r.json().catch(() => ({}))
        return parseResearchResponse(r, 'worker')(data)
      }).then(
        data => ({ data, usedFallback: false })
      ).finally(() => clearTimeout(primaryTimeout))

      // Skip fallback when a file is attached — the fallback endpoint doesn't
      // support vision/file analysis. Use a never-resolving promise so
      // Promise.any only races the primary.
      const fallbackPromise = fileAttachments.length > 0
        ? new Promise(() => {}) // never resolves
        : fetch('/api/research-fallback', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body,
            signal: fallbackController.signal,
          }).then(async r => {
            const data = await r.json().catch(() => ({}))
            // Streaming already took over — discard the fallback's report so
            // the user isn't shown two different reports for one query.
            // (If the stream later dies, Promise.any surfaces the error and
            // the user retries — rarer and less jarring than a mid-read
            // report swap.)
            if (streamActiveRef.current && data && !data.error) {
              throw new Error('stream_active')
            }
            return parseResearchResponse(r, 'fallback')(data)
          }).then(
            data => ({ data, usedFallback: true })
          ).finally(() => clearTimeout(fallbackTimeout))

      let data
      let usedFallback = false

      try {
        const winner = await Promise.any([primaryPromise, fallbackPromise])
        data = winner.data
        usedFallback = winner.usedFallback
        // Cancel the loser
        if (usedFallback) primaryController.abort()
        else fallbackController.abort()
      } catch (aggregateErr) {
        // Both failed — make sure both timeouts are cleared
        clearTimeout(primaryTimeout)
        clearTimeout(fallbackTimeout)
        const errs = aggregateErr?.errors || []

        // If either leg hit the plan gate, show the upgrade card instead of
        // concatenating gate + provider errors (the old 'A | B' toast).
        const gateErr = errs.find(e => e && e.isGate)
        if (gateErr) {
          clearInterval(progressRef.current)
          progressRef.current = null
          stageTimersRef.current.forEach(t => clearTimeout(t))
          stageTimersRef.current = []
          setAttachedFiles([])
          setFileError('')
          setGate(gateErr.body || {
            reason: 'sign_in_required',
            needed_plan: 'pro',
            error: 'Deep multi-phase research is part of the Pro plan.',
          })
          setIsResearching(false)
          setResearchStage('done')
          setProgress(100)
          return
        }

        // Prefer a real provider explanation over a bare timeout label —
        // 'worker_504' alone tells the user nothing. 'stream_active' means
        // the fallback leg was discarded because streaming took over — it
        // isn't a real failure and must never surface as the error message.
        const msgs = errs.map(e => e?.message).filter(Boolean)
        const best = msgs.find(m => !/^worker_\d+$/.test(m) && !/^fallback_\d+$/.test(m) && m !== 'Failed to fetch' && m !== 'stream_active')
        const tried = best || msgs[0] || 'all providers failed'
        data = { error: tried }
      }

      // Clear the attachments after the request is sent
      setAttachedFiles([])
      setFileError('')

      clearInterval(progressRef.current)
      progressRef.current = null
      stageTimersRef.current.forEach(t => clearTimeout(t))
      stageTimersRef.current = []

      if (data.error) {
        if (userStoppedRef.current) {
          // User pressed stop — reset quietly, no scary error card
          userStoppedRef.current = false
          setError('')
          setIsResearching(false)
          setResearchStage('done')
          setProgress(100)
          return
        }
        setError(data.error)
        setIsResearching(false)
        setResearchStage('done')
        setProgress(100)
        return
      }

      const completed = {
        id,
        query: query.trim(),
        mode: researchMode,
        apexModel,
        sources: data.sources || [],
        report: data.report || '',
        content: data.content || '',
        title: data.title || query.trim(),
        followups: data.followups || [],
        data: data.data || null,
        timestamp: Date.now(),
        fallback: usedFallback || data.fallback || false,
        fallbackProvider: data.fallback_provider || null,
        fallbackModel: data.fallback_model || null,
        // APEX 2.0 Wiki fields
        wikiPageId: data.wiki_page_id || data.wikiPageId || null,
        wikiCacheId: data.wiki_cache_id || data.wikiCacheId || null,
        wikiLifecycle: data.wiki_lifecycle || data.wikiLifecycle || 'draft',
        wikiSlug: data.wiki_slug || data.wikiSlug || '',
        wikiVersion: data.wiki_version || data.wikiVersion || 0,
        fromCache: data.from_cache || data.fromCache || false,
        // v5.7: worker semantic-cache hit (paraphrased query reused a stored deep report)
        cacheType: data.cacheType || null,
        semanticScore: data.semanticScore || null,
        // v5.7: public permalink id + citation-support audit (deep runs)
        permalinkId: data.permalink_id || data.permalinkId || null,
        supportCheck: data.supportCheck || null,
        // v5.8: deterministic fabrication gate (both modes)
        statCheck: data.statCheck || null,
        // v5.2.0: freshness routing — explicit time axis detected in the query
        recency: data.recency || null,
      }

      setActiveResearch(completed)
      setIsResearching(false)
      setResearchStage('done')
      setProgress(100)
      setReportDisplay(completed.report)
      setSourcesVisible(completed.sources.length)

      // Save full research to localStorage (reports are typically 5-20KB,
      // well within the 5MB localStorage limit). Previously only minimal
      // fields were saved (Fix #9), but this broke loading history items
      // because loadResearch() couldn't find the report.
      const newHistory = [completed, ...loadHistory()].slice(0, MAX_HISTORY)
      saveHistory(newHistory)
      setHistory(newHistory)

      // ── Save full report to Supabase for logged-in users (in addition to localStorage) ──
      // This is non-blocking — if it fails, the user still has localStorage.
      if (user?.id && supabasePublic) {
        supabasePublic
          .from('research_reports')
          .insert({
            user_id: user.id,
            query: completed.query,
            mode: completed.mode,
            apex_model: completed.apexModel,
            title: completed.title,
            report: completed.report,
            sources: completed.sources,
            followups: completed.followups,
            wiki_page_id: completed.wikiPageId,
            wiki_lifecycle: completed.wikiLifecycle,
            wiki_slug: completed.wikiSlug,
            wiki_version: completed.wikiVersion,
          })
          .then(({ error }) => {
            if (error) console.warn('[research] Failed to save report to Supabase:', error.message)
          })
      }
    } catch (err) {
      clearInterval(progressRef.current)
      progressRef.current = null
      stageTimersRef.current.forEach(t => clearTimeout(t))
      stageTimersRef.current = []
      if (userStoppedRef.current) {
        // User pressed stop — reset quietly, no scary error card
        userStoppedRef.current = false
        setError('')
        setIsResearching(false)
        setResearchStage('done')
        setProgress(100)
        return
      }
      let msg = err.message || 'Research failed. Please try again.'
      if (err.name === 'AbortError') msg = 'Research timed out. Please try again or use Quick mode.'
      else if (msg === 'Failed to fetch') msg = 'Network error. Please check your connection and try again.'
      setError(msg)
      setIsResearching(false)
      setResearchStage('done')
      setProgress(100)
    }
  }

  function handleSubmit() {
    const q = input.trim()
    if ((!q && attachedFiles.length === 0) || isResearching) return
    startResearch(q, mode)
  }

  // ── Research SSE stream consumer (v5.2.0) ──
  // Consumes the primary /api/research event stream and resolves with the
  // terminal done payload so the shared completion path (history, Supabase
  // save, wiki fields) runs unchanged. Phases drive the REAL progress bar
  // (fake timers are cleared on open), sources render the moment they're
  // known, and report text arrives as live deltas. Deep mode buffers the two
  // streamed parts separately and renders them in reading order
  // (part1 → --- → part2) regardless of which finishes first.
  async function consumeResearchStream(res) {
    const parts = {} // part name → accumulated delta text
    const partsDone = new Set()

    // Real timeline takes over — stop the fake-progress seasoning
    if (progressRef.current) { clearInterval(progressRef.current); progressRef.current = null }
    stageTimersRef.current.forEach(t => clearTimeout(t))
    stageTimersRef.current = []

    const renderParts = () => {
      if (mode === 'deep') {
        const p1 = parts.part1 || ''
        const p2 = partsDone.has('part1') ? '\n\n---\n\n' + (parts.part2 || '') : ''
        setReportDisplay(p1 + p2)
      } else {
        setReportDisplay(parts.report || '')
      }
    }
    // v5.23 — coalesce delta renders at ~33Hz instead of per-token setState
    const flusher = createDeltaFlusher(renderParts)

    return new Promise((resolve, reject) => {
      streamSSE(res, (evt) => {
        streamActiveRef.current = true
        if (evt.type === 'phase') {
          if (evt.reset) {
            // A streamed provider attempt failed validation — discard the
            // partial buffer already rendered for that part
            if (evt.part) { flusher.flushNow(); parts[evt.part] = ''; renderParts() }
            return
          }
          if (evt.phase === 'classify') { setProgress(p => Math.max(p, 8)); setResearchStage('search') }
          else if (evt.phase === 'search') setProgress(p => Math.max(p, 20))
          else if (evt.phase === 'cache') { setProgress(p => Math.max(p, 60)); setResearchStage('writing') }
          else if (evt.phase === 'vision') { setProgress(p => Math.max(p, 30)); setResearchStage('analyzing') }
          else if (evt.phase === 'osint') { setProgress(p => Math.max(p, 45)); setResearchStage('analyzing') }
          else if (evt.phase === 'read') { setProgress(p => Math.max(p, 48)); setResearchStage('analyzing') }
          else if (evt.phase === 'write') {
            setProgress(p => Math.max(p, mode === 'deep' && evt.part === 'part2' ? 78 : 62))
            setResearchStage('writing')
          }
        } else if (evt.type === 'sources') {
          if (Array.isArray(evt.sources) && evt.sources.length > 0) {
            setActiveResearch(prev => prev ? { ...prev, sources: evt.sources } : prev)
            setSourcesVisible(evt.sources.length)
          }
        } else if (evt.type === 'delta') {
          parts[evt.part] = (parts[evt.part] || '') + (evt.v || '')
          flusher.push()
        } else if (evt.type === 'part_done') {
          partsDone.add(evt.part)
          setProgress(p => Math.max(p, evt.part === 'part2' ? 88 : 74))
          flusher.flushNow()
          renderParts()
        } else if (evt.type === 'done') {
          flusher.flushNow()
          resolve(evt.data || {})
        } else if (evt.type === 'error') {
          flusher.flushNow()
          reject(new Error(evt.error || 'research stream error'))
        }
      }).then(() => {
        // Stream ended — resolve() already fired if done arrived; otherwise
        // reject so Promise.any can hand the race to the JSON fallback
        flusher.flushNow()
        reject(new Error('research stream ended without result'))
      }).catch(err => reject(err))
    })
  }

  // ── Stop button — cancels both raced research requests ──
  // Resets the UI immediately: with attachments the fallback promise never
  // settles, so we can't rely on Promise.any rejecting to reset the UI.
  function stopResearch() {
    userStoppedRef.current = true
    try { primaryAbortRef.current?.abort() } catch {}
    try { fallbackAbortRef.current?.abort() } catch {}
    clearInterval(progressRef.current)
    progressRef.current = null
    stageTimersRef.current.forEach(t => clearTimeout(t))
    stageTimersRef.current = []
    setError('')
    setIsResearching(false)
    setResearchStage('done')
    setProgress(100)
  }

  // ── File Attachment Handlers ──
  // Supports multiple file selection. All files are read in parallel and
  // appended to the attachedFiles array. Each file gets its own chip with
  // an individual remove button.
  function handleFileSelect(e) {
    const fileList = Array.from(e.target.files || [])
    if (fileList.length === 0) return
    setFileError('')

    // Cap at 5 files total to keep requests reasonable
    const MAX_FILES = 5
    const remainingSlots = MAX_FILES - attachedFiles.length
    if (remainingSlots <= 0) {
      setFileError(`Maximum ${MAX_FILES} files reached`)
      e.target.value = ''
      return
    }
    const filesToAdd = fileList.slice(0, remainingSlots)
    if (fileList.length > remainingSlots) {
      setFileError(`Only ${remainingSlots} more file(s) can be added (max ${MAX_FILES})`)
    }

    const oversized = filesToAdd.find(f => f.size > MAX_FILE_SIZE)
    if (oversized) {
      setFileError(`File too large (max ${MAX_FILE_SIZE / 1024 / 1024}MB): ${oversized.name}`)
      e.target.value = ''
      return
    }

    // Read each file in parallel; only commit those that succeed
    Promise.all(filesToAdd.map(file => new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve({
        name: file.name,
        type: file.type || guessTypeFromName(file.name),
        size: file.size,
        content: reader.result, // data URL for images, raw text content for text files
      })
      reader.onerror = () => reject(new Error(`Failed to read ${file.name}`))
      const ext = (file.name.split('.').pop() || '').toLowerCase()
      if (IMAGE_EXTENSIONS.includes(ext) || file.type?.startsWith('image/')) {
        reader.readAsDataURL(file)
      } else {
        reader.readAsText(file)
      }
    }))).then(newFiles => {
      setAttachedFiles(prev => [...prev, ...newFiles])
    }).catch(err => {
      setFileError(err.message || 'Failed to read file(s)')
    })

    e.target.value = ''
  }

  function removeAttachment(idx) {
    setAttachedFiles(prev => prev.filter((_, i) => i !== idx))
    setFileError('')
  }

  function newResearch() {
    setActiveResearch(null)
    setReportDisplay('')
    setSourcesVisible(0)
    setError('')
    setInput('')
    setIsResearching(false)
    setProgress(0)
    setResearchStage('search')
  }

  // ── v5.13: delete a research history item ──
  // Removes the entry from localStorage + state. For signed-in users the
  // server-side copy in research_reports is deleted best-effort (matched on
  // user + query) — failures are silent, the local list is the source of
  // truth for this UI.
  function deleteResearchItem(item) {
    // v5.17 — confirm first; the real delete lives in performDeleteResearchItem
    setPendingDelete(item)
  }

  function performDeleteResearchItem(item) {
    const next = loadHistory().filter(h => h.id !== item.id)
    saveHistory(next)
    setHistory(next)
    // If the deleted research is currently open, close the reading view
    setActiveResearch(prev => (prev && prev.id === item.id ? null : prev))
    if (user?.id && supabasePublic && item.query) {
      supabasePublic
        .from('research_reports')
        .delete()
        .eq('user_id', user.id)
        .eq('query', item.query)
        .then(({ error }) => {
          if (error) console.warn('[research] Supabase history delete failed:', error.message)
        })
    }
  }

  async function loadResearch(item) {
    // Ensure item has all expected fields (guard against stale localStorage data)
    const safeItem = {
      ...item,
      apexModel: item.apexModel || 'apex-free',
      mode: item.mode || 'quick',
      sources: Array.isArray(item.sources) ? item.sources : [],
      followups: Array.isArray(item.followups) ? item.followups : [],
      report: item.report || '',
      content: item.content || '',
      title: item.title || item.query || '',
    }

    // If the item has no report (from old localStorage data before the fix),
    // try to fetch it from Supabase for logged-in users.
    if (!safeItem.report && user?.id && supabasePublic) {
      try {
        const { data } = await supabasePublic
          .from('research_reports')
          .select('report, sources, followups')
          .eq('user_id', user.id)
          .eq('query', safeItem.query)
          .order('created_at', { ascending: false })
          .limit(1)
          .single()
        if (data?.report) {
          safeItem.report = data.report
          safeItem.sources = data.sources || safeItem.sources
          safeItem.followups = data.followups || safeItem.followups
          // Update localStorage with the full report
          const currentHistory = loadHistory()
          const idx = currentHistory.findIndex(h => h.id === safeItem.id)
          if (idx !== -1) {
            currentHistory[idx] = { ...currentHistory[idx], report: safeItem.report, sources: safeItem.sources, followups: safeItem.followups }
            saveHistory(currentHistory)
            setHistory(currentHistory)
          }
        }
      } catch (e) {
        console.warn('[research] Failed to fetch report from Supabase:', e.message)
      }
    }

    setActiveResearch(safeItem)
    setReportDisplay(safeItem.report)
    setSourcesVisible(safeItem.sources.length)
    setError('')
    setIsResearching(false)
    setResearchStage('done')
    setProgress(100)
    try {
      router.push(`/research?q=${encodeURIComponent(safeItem.query)}`, { scroll: false })
    } catch (e) {
      // Fix #11: router.push instead of router.replace for back-button; router.replace may throw in certain Next.js contexts; safe to ignore
    }
  }

  function handleFollowup(question) {
    setInput(question)
    startResearch(question, mode)
  }

  // ── Computed ──
  const stages = mode === 'deep' ? DEEP_STAGES : QUICK_STAGES
  const currentStageIdx = stages.findIndex(s => s.id === researchStage)
  const pipelineStages = activeResearch?.mode === 'deep' ? PIPELINE_STAGES_DEEP : PIPELINE_STAGES_QUICK
  const currentPipelineIdx = pipelineStages.findIndex(s => s.id === researchStage)
  const progressPercent = progress
  const sources = activeResearch?.sources || []
  // Citation chips resolve against the CURRENT sources — rebuilt when sources
  // arrive (stream) or change (cache hit / history load).
  const markdownComponents = useMemo(() => buildMarkdownComponents(sources), [sources])
  const reportText = reportDisplay || activeResearch?.report || ''
  // Fix #12: No more client-side markdownToHtml — ReactMarkdown handles rendering

  // ── v5.6 report export (MD / PDF / DOCX / HTML) ──
  const exportReport = async (format) => {
    const r = activeResearch
    if (!r || !reportText) return
    const title = r.title || r.query || 'Research Report'
    const payload = {
      title,
      subtitle: r.query ? `Query: ${r.query}` : '',
      meta: `${r.mode === 'deep' ? 'Deep Research' : 'Quick Research'} · ${sources.length} source${sources.length === 1 ? '' : 's'}`,
      body: reportText,
      sources,
    }
    if (format === 'md') {
      const { exportReportAsMarkdown, buildReportFilename, downloadBlob } = await import('@/lib/fileExportClient')
      downloadBlob(exportReportAsMarkdown(payload), buildReportFilename(title, 'md'))
    } else if (format === 'pdf') {
      const [{ exportReportAsPDF }, { buildReportFilename, downloadBlob }] = await Promise.all([
        import('@/lib/fileExportHeavy'),
        import('@/lib/fileExportClient'),
      ])
      downloadBlob(await exportReportAsPDF(payload), buildReportFilename(title, 'pdf'))
    } else if (format === 'docx') {
      const [{ exportReportAsDOCX }, { buildReportFilename, downloadBlob }] = await Promise.all([
        import('@/lib/fileExportHeavy'),
        import('@/lib/fileExportClient'),
      ])
      downloadBlob(await exportReportAsDOCX(payload), buildReportFilename(title, 'docx'))
    } else if (format === 'html') {
      const { exportReportAsHTML, buildReportFilename, downloadBlob } = await import('@/lib/fileExportClient')
      downloadBlob(exportReportAsHTML(payload), buildReportFilename(title, 'html'))
    }
  }
  const reportExportFormats = useMemo(() => [
    { id: 'md', badge: 'MD', label: t('export.md'), run: () => exportReport('md') },
    { id: 'pdf', badge: 'PDF', label: t('export.pdf'), run: () => exportReport('pdf') },
    { id: 'docx', badge: 'DOCX', label: t('export.docx'), run: () => exportReport('docx') },
    { id: 'html', badge: 'HTML', label: t('export.html'), run: () => exportReport('html') },
    // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [activeResearch, reportText, sources, t])

  // ── Render ──
  return (
    <main className="h-full flex flex-col bg-[#0a0a0a] text-white overflow-hidden">

      {/* ═══════════════════════════════════════════
          STATE 1: No active research → centered greeting + big text bar
          ═══════════════════════════════════════════ */}
      {!hasActiveResearch && (
        <div className="flex-1 min-h-0 overflow-y-auto">
          <div className="flex flex-col items-center px-4 pt-[30vh] shrink-0">
          {/* Good Morning Builder */}
          <div className="flex flex-col items-center pb-4 animate-fade-up">
            <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight mb-1">
              {getGreeting()}, <span className="text-red-500">{displayName || t('discover.builder')}</span>
            </h1>
            <p className="text-[#737373] text-sm sm:text-base">
              {t('discover.greeting.subtitle')}
            </p>
          </div>

          <div className="w-full max-w-2xl animate-fade-up">
            {/* History pills — scrollable row above text bar */}
            {history.length > 0 && (
              <div className="flex gap-2 mb-3 overflow-x-auto scrollbar-none pb-0.5 px-1">
                {history.map((item) => (
                  <HistoryPill
                    key={item.id}
                    item={item}
                    active={activeResearch?.id === item.id}
                    onLoad={loadResearch}
                    onDelete={deleteResearchItem}
                  />
                ))}
              </div>
            )}

          {/* Big expanded text bar */}
            <div className={`chat-container-expanded${isResearching ? ' bar-busy' : ''}`}>
              {/* Attachment chips (one per file) */}
              {attachedFiles.length > 0 && (
                <AttachmentChipRow files={attachedFiles} onRemove={removeAttachment} onPreview={setPreviewImage} />
              )}
              {fileError && (
                <div className="text-xs text-red-400 mb-2 px-2">{fileError}</div>
              )}
              {/* Textarea — v5.30.36: Enter inserts a newline, never sends
                  (mobile fix); sending happens only via the send button */}
              <textarea
                ref={textareaRef}
                rows={1}
                className={`chat-textarea-expanded scrollbar-none${input.length === 0 && !focused && attachedFiles.length === 0 ? ' no-caret' : ''}`}
                value={input}
                onChange={e => { setInput(e.target.value); autoResize(e.target) }}
                onFocus={() => setFocused(true)}
                onBlur={() => setFocused(false)}
                autoFocus
              />
              {/* Placeholder hides immediately when any file is attached or input has content */}
              {input.length === 0 && !focused && attachedFiles.length === 0 && (
                <div className="chat-typewriter-placeholder" onClick={() => textareaRef.current?.focus()}>
                  {placeholderText}
                </div>
              )}
              <div className="chat-toolbar-expanded">
                <div className="chat-toolbar-left">
                  {/* File upload button — supports multiple files */}
                  <input
                    ref={fileInputRef}
                    type="file"
                    className="hidden"
                    accept={ACCEPTED_FILE_TYPES}
                    multiple
                    onChange={handleFileSelect}
                  />
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    className="chat-toolbar-btn"
                    title="Attach file (image, text, document)"
                    aria-label="Attach file"
                    disabled={isResearching}
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M21.44 11.05l-9.19 9.19a6 6 0 01-8.49-8.49l9.19-9.19a4 4 0 015.66 5.66l-9.2 9.19a2 2 0 01-2.83-2.83l8.49-8.48" />
                    </svg>
                  </button>
                  {/* Apex model selector dropdown */}
                  <div className="relative min-w-0" style={{position:'relative'}}>
                    <button
                      onClick={() => {
                        const next = apexModel === 'apex-free' ? 'apex-premium' : 'apex-free'
                        setApexModel(next)
                      }}
                      className={`text-xs px-2.5 py-1 rounded-full transition-all duration-200 border ml-0.5 flex items-center gap-1 min-w-0 shrink ${
                        apexModel === 'apex-premium'
                          ? 'bg-[rgba(220,38,38,0.12)] text-[#ef4444] border-[rgba(220,38,38,0.2)]'
                          : 'text-[#525252] border-[rgba(255,255,255,0.06)]'
                      }`}
                    >
                      <span className="apex-label-full">{apexModel === 'apex-premium' ? 'Apex 2.3' : 'Apex 1.7'}</span>
                      <span className="apex-label-short">{apexModel === 'apex-premium' ? '2.3' : '1.7'}</span>
                    </button>
                  </div>
                  <div className="flex items-center gap-1 ml-0.5 min-w-0 shrink">
                    {/* Quick pill — always available, no lock */}
                    <button
                      onClick={() => handleModeSelect('quick')}
                      className={`text-xs px-2.5 py-1 rounded-full transition-all duration-200 border min-w-0 ${
                        mode !== 'deep'
                          ? 'bg-[rgba(255,255,255,0.04)] text-white border-[rgba(255,255,255,0.14)]'
                          : 'text-[#525252] border-[rgba(255,255,255,0.06)]'
                      }`}
                    >
                      <span className="mode-label-full">Quick</span>
                      <span className="mode-label-short">Q</span>
                    </button>
                    {/* Deep pill — Pro tier; the lock lives HERE, on deep mode */}
                    <button
                      onClick={() => handleModeSelect('deep')}
                      className={`flex items-center justify-center gap-1 text-xs px-2.5 py-1 rounded-full transition-all duration-200 border min-w-0 ${
                        mode === 'deep'
                          ? 'bg-[rgba(168,85,247,0.12)] text-[#a855f7] border-[rgba(168,85,247,0.2)]'
                          : 'text-[#525252] border-[rgba(255,255,255,0.06)]'
                      }`}
                    >
                      <span className="mode-label-full">Deep</span>
                      <span className="mode-label-short">D</span>
                      {deepLocked && <IconLock size={9} className="opacity-80 shrink-0" />}
                    </button>
                  </div>
                </div>
                <div className="chat-toolbar-right">
                  {isResearching ? (
                    <button
                      onClick={stopResearch}
                      className="chat-submit-btn chat-submit-btn-active text-red-500 hover:text-red-400"
                      aria-label="Stop research"
                      title="Stop"
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24"><rect x="6" y="6" width="12" height="12" rx="2.5" fill="currentColor"/></svg>
                    </button>
                  ) : (
                    <button
                      onClick={handleSubmit}
                      disabled={!hasInput}
                      className={`chat-submit-btn ${hasInput ? 'chat-submit-btn-active' : ''}`}
                      aria-label="Start research"
                    >
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════
          STATE 2: Active research → output area + collapsed input bar at bottom
          ═══════════════════════════════════════════ */}
      {hasActiveResearch && (
        <>
          {/* Research output area — single scroll container */}
          <div className="flex-1 min-h-0 overflow-y-auto">

            {/* Progress pipeline */}
            {researchStage !== 'done' && (
              <div className="px-4 pt-5 pb-3 animate-fade-in">
                <div className="max-w-3xl mx-auto research-pipeline-card">
                  {/* Header */}
                  <div className="research-pipeline-header">
                    <div className="research-pipeline-pulse" />
                    <p className="research-pipeline-query">{activeResearch.query}</p>
                    <span className={`research-pipeline-mode ${
                      activeResearch.mode === 'deep' ? 'research-pipeline-mode-deep' : 'research-pipeline-mode-quick'
                    }`}>{activeResearch.mode === 'deep' ? 'Deep' : 'Quick'} · {activeResearch.apexModel === 'apex-premium' ? 'Apex 2.3' : 'Apex 1.7'}</span>
                  </div>

                  {/* Vertical stage pipeline */}
                  <div className="research-stages">
                    {pipelineStages.map((stage, idx) => {
                      const stageState = idx < currentPipelineIdx ? 'done' : idx === currentPipelineIdx ? 'active' : 'pending'
                      return (
                        <div key={stage.id} className={`research-stage research-stage-${stageState}`}>
                          <div className="research-stage-icon">
                            {stage.id === 'search' && (
                              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" /></svg>
                            )}
                            {stage.id === 'analyzing' && (
                              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M18 20V10" /><path d="M12 20V4" /><path d="M6 20v-6" /></svg>
                            )}
                            {stage.id === 'writing' && (
                              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /><line x1="16" y1="13" x2="8" y2="13" /><line x1="16" y1="17" x2="8" y2="17" /></svg>
                            )}
                          </div>
                          <div className="research-stage-body">
                            <div className="research-stage-name">{stage.name}</div>
                            <div className="research-stage-detail">{stage.detail}</div>
                          </div>
                        </div>
                      )
                    })}
                  </div>

                  {/* Progress bar */}
                  <div className="research-pipeline-progress">
                    <div className="research-pipeline-progress-bar" style={{ width: `${progressPercent}%` }} />
                  </div>
                </div>
              </div>
            )}

            {/* Results area — content flows naturally, parent scrolls */}
            <div ref={reportRef} className="px-4 pb-4">
              <div className="max-w-4xl mx-auto space-y-4">

                {/* Query header — relative z-20 keeps the ExportMenu dropdown
                    above the report body: animate-fade-in carries will-change +
                    forwards fill, so this row and the report body are BOTH
                    permanent stacking contexts, and the DOM-later report body
                    otherwise paints over the trapped z-50 dropdown card. */}
                {researchStage === 'done' && (
                  <div className="relative z-20 flex items-center gap-3 pt-3 animate-fade-in">
                    <IconMicroscope size={18} className="shrink-0 text-red-400" />
                    <h2 className="text-lg font-semibold text-white truncate flex-1">{activeResearch.query}</h2>
                    <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${
                      activeResearch.mode === 'deep' ? 'bg-red-500 text-white' : 'bg-[#1f1f1f] text-red-400 border border-red-500/30'
                    }`}>{activeResearch.mode === 'deep' ? 'Deep' : 'Quick'} · {activeResearch.apexModel === 'apex-premium' ? 'Apex 2.3' : 'Apex 1.7'}</span>
                    {/* v5.2.0 freshness routing — explicit time axis detected in the query */}
                    {activeResearch.recency?.label && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full font-medium bg-blue-500/10 text-blue-400 border border-blue-500/30 flex items-center gap-1 shrink-0">
                        <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                          <circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" />
                        </svg>
                        {activeResearch.recency.label}
                      </span>
                    )}
                    {/* v5.7 — semantic cache hit: this report was served from a
                        paraphrase-matched deep run (Workers AI embeddings) */}
                    {activeResearch.cacheType === 'semantic' && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full font-medium bg-purple-500/10 text-purple-400 border border-purple-500/30 shrink-0" title={activeResearch.originalQuery ? `Matches earlier research: "${activeResearch.originalQuery}"` : 'Semantically matched cached research'}>
                        Semantic hit{typeof activeResearch.semanticScore === 'number' ? ` · ${Math.round(activeResearch.semanticScore * 100)}%` : ''}
                      </span>
                    )}
                    {/* APEX 2.0 Wiki badge only — no "Cached" badge (cached reports look identical to fresh ones) */}
                    {activeResearch.wikiLifecycle && activeResearch.wikiLifecycle !== 'draft' && (
                      <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${
                        activeResearch.wikiLifecycle === 'active' ? 'bg-green-500/10 text-green-400 border border-green-500/30' :
                        activeResearch.wikiLifecycle === 'stale' ? 'bg-yellow-500/10 text-yellow-400 border border-yellow-500/30' :
                        activeResearch.wikiLifecycle === 'contradicted' ? 'bg-orange-500/10 text-orange-400 border border-orange-500/30' :
                        'bg-gray-500/10 text-gray-400 border border-gray-500/30'
                      }`}>
                        Wiki · {activeResearch.wikiLifecycle}{activeResearch.wikiVersion > 0 ? ` v${activeResearch.wikiVersion}` : ''}
                      </span>
                    )}
                    {/* v5.10 — single 3-dot menu: Share / Copy / Export.
                        Share uses the public permalink URL when one exists
                        (native share sheet, clipboard fallback), absorbing
                        the old standalone "Link" button. */}
                    {reportText && !isResearching && (
                      <OutputMenu
                        getText={() => activeResearch?.report || ''}
                        copyLabel={t('common.copy')}
                        copiedLabel={t('feedback.copied')}
                        shareData={() => ({
                          title: activeResearch?.query || 'Kivora Research',
                          text: activeResearch?.query || '',
                          url: activeResearch?.permalinkId
                            ? `${window.location.origin}/research/r/${activeResearch.permalinkId}`
                            : '',
                        })}
                        shareFallbackLabel={t('feedback.link_copied')}
                        shareLabel={t('menu.share')}
                        exportLabel={t('export.report')}
                        errorText={t('export.failed')}
                        successText={t('feedback.export_done')}
                        startedText={t('feedback.export_started')}
                        formats={reportExportFormats}
                        title={t('menu.actions')}
                      />
                    )}
                  </div>
                )}

                {/* Sources — collapsible card */}
                {sources.length > 0 && (
                  <div className="bg-[#111111] border border-[#1a1a1a] rounded-xl overflow-hidden animate-fade-in">
                    <button
                      onClick={() => setSourcesExpanded(!sourcesExpanded)}
                      className="w-full px-4 py-3 shrink-0 flex items-center justify-between cursor-pointer hover:bg-[#141414] transition-colors duration-200"
                    >
                      <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-green-500/70"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" /><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" /></svg>
                        Sources <span className="text-[#525252] font-normal">({sources.length})</span>
                      </h3>
                      <svg
                        width="16" height="16" viewBox="0 0 16 16"
                        className={`shrink-0 text-[#525252] transition-transform duration-300 ${sourcesExpanded ? 'rotate-180' : ''}`}
                      >
                        <path d="M4 6l4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
                      </svg>
                    </button>
                    <div
                      className={`transition-all duration-300 ease-in-out overflow-hidden ${sourcesExpanded ? 'max-h-[500px] opacity-100' : 'max-h-0 opacity-0'}`}
                    >
                      <div className="max-h-48 overflow-y-auto custom-scrollbar divide-y divide-[#1a1a1a]">
                        {sources.map((source, idx) => (
                          <a
                            key={source.id ?? idx}
                            href={source.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={`flex items-start gap-3 px-4 py-2.5 hover:bg-[#141414] transition-all duration-200 ${
                              idx < sourcesVisible ? 'source-visible' : 'source-hidden'
                            }`}
                          >
                            <div className="mt-0.5 shrink-0">
                              {/* v5.3: platform logo IS the identity — tier ring carries P1/P2/P3/UNV */}
                              <SourceLogo source={source} size={20} />
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 mb-0.5">
                                {/* Source number badge — matches the [N] citation markers in the report body */}
                                <span className="text-[9px] font-mono font-semibold text-red-400/80 bg-red-500/5 border border-red-500/10 rounded px-1 py-0 shrink-0">
                                  [{idx + 1}]
                                </span>
                                <span className="text-[10px] text-[#525252] truncate">{getDomain(source.url)}</span>
                                {source.tier && (
                                  <span className={`text-[8px] px-1 py-0 rounded font-medium ${
                                    source.tier === 'P1' ? 'bg-emerald-500/10 text-emerald-400' :
                                    source.tier === 'P2' ? 'bg-blue-500/10 text-blue-400' :
                                    source.tier === 'P3' ? 'bg-yellow-500/10 text-yellow-400' :
                                    'bg-gray-500/10 text-gray-500'
                                  }`}>{source.tier}</span>
                                )}
                              </div>
                              <p className="text-xs text-[#c0c0c0] font-medium leading-snug line-clamp-1">
                                {source.title}
                              </p>
                            </div>
                            <svg width="14" height="14" viewBox="0 0 14 14" className="shrink-0 text-[#333] mt-1">
                              <path d="M5 3l4 4-4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
                            </svg>
                          </a>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* Report — cardless, flows directly on background */}
                {!reportText && isResearching ? (
                  <KivoraResearchThinking
                    stage={researchStage}
                    sourceCount={sourcesVisible}
                    mode={activeResearch.mode}
                  />
                ) : reportText ? (
                  <div className="report-body animate-fade-in prose-invert max-w-none">
                    <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>{reportText}</ReactMarkdown>
                  </div>
                ) : (
                  <div className="flex flex-col items-center justify-center py-12 animate-fade-in">
                    <p className="text-xs text-[#525252]">No report generated yet</p>
                  </div>
                )}

                {/* Verification grid (v5.4) — per-claim trust from source tiers */}
                {researchStage === 'done' && sources.length > 0 && (
                  <VerificationGridBlock sources={sources} report={reportText} supportCheck={activeResearch?.supportCheck || null} statCheck={activeResearch?.statCheck || null} />
                )}

                {/* References (v5.3) — numbered, identifier-linked (DOI/PMID/NCT), dated */}
                {researchStage === 'done' && sources.length > 0 && (
                  <ReferencesBlock sources={sources} />
                )}

                {/* Follow-up Questions */}
                {researchStage === 'done' && (() => {
                  const followups = activeResearch.followups?.length > 0
                    ? activeResearch.followups
                    : generateFallbackFollowups(activeResearch.query)
                  return followups.length > 0 ? (
                    <div className="animate-fade-in">
                      <h3 className="text-sm font-semibold text-white mb-2">Follow-up Questions</h3>
                      <div className="flex flex-wrap gap-2">
                        {followups.map((q, i) => (
                          <button
                            key={i}
                            onClick={() => handleFollowup(q)}
                            className="text-xs px-3 py-2 rounded-full bg-transparent border border-[#1f1f1f] text-[#a0a0a0] hover:bg-[#0f0f0f] hover:border-[#2a2a2a] hover:text-white transition-all duration-200 cursor-pointer text-left"
                          >
                            {stripInlineMarkdown(q)}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null
                })()}

              </div>
            </div>
          </div>

          {/* Collapsed input bar at bottom */}
          <div className="shrink-0 border-t border-[#1a1a1a] bg-[#0a0a0a]">
            <div className="max-w-3xl mx-auto px-4 py-3.5">
              {/* History pills above collapsed bar — always visible except during active research */}
              {!isResearching && history.length > 0 && (
                <div className="flex gap-2 mb-3 overflow-x-auto scrollbar-none pb-1">
                  {history.map((item) => (
                    <HistoryPill
                      key={item.id}
                      item={item}
                      compact
                      active={activeResearch?.id === item.id}
                      onLoad={loadResearch}
                      onDelete={deleteResearchItem}
                    />
                  ))}
                </div>
              )}
              {(attachedFiles.length > 0 || fileError) && (
                <div className="max-w-full mb-2">
                  {attachedFiles.length > 0 && (
                    <AttachmentChipRow files={attachedFiles} onRemove={removeAttachment} onPreview={setPreviewImage} />
                  )}
                  {fileError && (
                    <div className="text-xs text-red-400 px-2">{fileError}</div>
                  )}
                </div>
              )}

              {/* ═══ COLLAPSED STATE (single-line) ═══ */}
              {/* When the bottom bar is not expanded, show a compact single-line
                  input. Focusing it (or attaching a file, or having text) expands
                  to the multi-line textarea below — mirroring the chat page UX. */}
              {!barExpanded && (
                <div className={`research-bar-collapsed${isResearching ? ' bar-busy' : ''}`}>
                  {/* File upload button */}
                  <button
                    onClick={() => collapsedFileInputRef.current?.click()}
                    className="research-collapsed-btn-circle"
                    aria-label="Attach file"
                    title="Attach file (image, text, document)"
                    disabled={isResearching}
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M21.44 11.05l-9.19 9.19a6 6 0 01-8.49-8.49l9.19-9.19a4 4 0 015.66 5.66l-9.2 9.19a2 2 0 01-2.83-2.83l8.49-8.48" />
                    </svg>
                  </button>
                  {/* Hidden file input for collapsed bar */}
                  <input
                    ref={collapsedFileInputRef}
                    type="file"
                    className="hidden"
                    accept={ACCEPTED_FILE_TYPES}
                    multiple
                    onChange={handleFileSelect}
                  />

                  {/* Input — v5.30.36: a real <textarea> (mobile Enter fix):
                      Enter inserts a newline, never sends. Focus still expands
                      the bar into the full editor; sending lives on the button. */}
                  <div className="research-collapsed-input-wrap">
                    <textarea
                      ref={collapsedInputRef}
                      rows={1}
                      placeholder={collapsedPlaceholder || 'Research anything...'}
                      value={input}
                      onChange={e => setInput(e.target.value)}
                      onFocus={() => setBarExpanded(true)}
                      className="research-collapsed-input resize-none overflow-hidden pt-[7px] leading-[22px]"
                      autoComplete="off"
                      spellCheck="false"
                      disabled={isResearching}
                    />
                  </div>

                  {/* Apex model chip */}
                  <button
                    onClick={() => {
                      const next = apexModel === 'apex-free' ? 'apex-premium' : 'apex-free'
                      setApexModel(next)
                    }}
                    className={`text-[10px] px-2 py-1 rounded-full transition-all duration-200 border min-w-0 shrink ${
                      apexModel === 'apex-premium'
                        ? 'bg-[rgba(220,38,38,0.12)] text-[#ef4444] border-[rgba(220,38,38,0.2)]'
                        : 'text-[#525252] border-[rgba(255,255,255,0.06)]'
                    }`}
                  >
                    <span className="apex-label-full">{apexModel === 'apex-premium' ? 'Apex 2.3' : 'Apex 1.7'}</span>
                    <span className="apex-label-short">{apexModel === 'apex-premium' ? '2.3' : '1.7'}</span>
                  </button>
                  {/* Mode pills — Quick (free) + Deep (Pro, lock on deep only) */}
                  <div className="flex items-center gap-1 min-w-0 shrink">
                    <button
                      onClick={() => handleModeSelect('quick')}
                      className={`text-[10px] px-2 py-1 rounded-full transition-all duration-200 border min-w-0 ${
                        mode !== 'deep'
                          ? 'bg-[rgba(255,255,255,0.04)] text-white border-[rgba(255,255,255,0.14)]'
                          : 'text-[#525252] border-[rgba(255,255,255,0.06)]'
                      }`}
                    >
                      <span className="mode-label-full">Quick</span>
                      <span className="mode-label-short">Q</span>
                    </button>
                    <button
                      onClick={() => handleModeSelect('deep')}
                      className={`flex items-center justify-center gap-1 text-[10px] px-2 py-1 rounded-full transition-all duration-200 border min-w-0 ${
                        mode === 'deep'
                          ? 'bg-[rgba(168,85,247,0.12)] text-[#a855f7] border-[rgba(168,85,247,0.2)]'
                          : 'text-[#525252] border-[rgba(255,255,255,0.06)]'
                      }`}
                    >
                      <span className="mode-label-full">Deep</span>
                      <span className="mode-label-short">D</span>
                      {deepLocked && <IconLock size={9} className="opacity-80 shrink-0" />}
                    </button>
                  </div>

                  {/* Send / Stop button */}
                  {isResearching ? (
                    <button
                      onClick={stopResearch}
                      className="research-collapsed-send research-collapsed-send-active text-red-500 hover:text-red-400"
                      aria-label="Stop research"
                      title="Stop"
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24"><rect x="6" y="6" width="12" height="12" rx="2.5" fill="currentColor"/></svg>
                    </button>
                  ) : (
                    <button
                      onClick={handleSubmit}
                      disabled={!hasInput}
                      className={`research-collapsed-send ${hasInput ? 'research-collapsed-send-active' : ''}`}
                      aria-label="Start research"
                    >
                      {/* v5.30.33 — grey plane when empty (was the ambiguous
                          4-bar equalizer icon) */}
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={hasInput ? '' : 'opacity-40'}><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>
                    </button>
                  )}
                </div>
              )}

              {/* ═══ EXPANDED STATE (multi-line textarea) ═══ */}
              {/* Mirrors the chat page: when focused or has content/attachment,
                  the bar grows into a full textarea with the toolbar below it. */}
              {barExpanded && (
                <div className={`chat-container-expanded${isResearching ? ' bar-busy' : ''}`} ref={chatBarRef}>
                  {/* Attachment chips (one per file) */}
                  {attachedFiles.length > 0 && (
                    <AttachmentChipRow files={attachedFiles} onRemove={removeAttachment} onPreview={setPreviewImage} />
                  )}
                  {fileError && (
                    <div className="text-xs text-red-400 mb-2 px-2">{fileError}</div>
                  )}
                  <textarea
                    ref={textareaRef}
                    rows={1}
                    className="chat-textarea-expanded scrollbar-none"
                    placeholder={collapsedPlaceholder || 'Research anything...'}
                    value={input}
                    onChange={e => { setInput(e.target.value); autoResize(e.target) }}
                    autoFocus
                  />
                  <div className="chat-toolbar-expanded">
                    <div className="chat-toolbar-left">
                      <input
                        ref={collapsedFileInputRef}
                        type="file"
                        className="hidden"
                        accept={ACCEPTED_FILE_TYPES}
                        multiple
                        onChange={handleFileSelect}
                      />
                      <button
                        onClick={() => collapsedFileInputRef.current?.click()}
                        className="chat-toolbar-btn"
                        title="Attach file (image, text, document)"
                        aria-label="Attach file"
                        disabled={isResearching}
                      >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M21.44 11.05l-9.19 9.19a6 6 0 01-8.49-8.49l9.19-9.19a4 4 0 015.66 5.66l-9.2 9.19a2 2 0 01-2.83-2.83l8.49-8.48" />
                        </svg>
                      </button>
                      <div className="relative min-w-0" style={{position:'relative'}}>
                        <button
                          onClick={() => {
                            const next = apexModel === 'apex-free' ? 'apex-premium' : 'apex-free'
                            setApexModel(next)
                          }}
                          className={`text-xs px-2.5 py-1 rounded-full transition-all duration-200 border ml-0.5 flex items-center gap-1 min-w-0 shrink ${
                            apexModel === 'apex-premium'
                              ? 'bg-[rgba(220,38,38,0.12)] text-[#ef4444] border-[rgba(220,38,38,0.2)]'
                              : 'text-[#525252] border-[rgba(255,255,255,0.06)]'
                          }`}
                        >
                          <span className="apex-label-full">{apexModel === 'apex-premium' ? 'Apex 2.3' : 'Apex 1.7'}</span>
                          <span className="apex-label-short">{apexModel === 'apex-premium' ? '2.3' : '1.7'}</span>
                        </button>
                      </div>
                      <div className="flex items-center gap-1 ml-0.5 min-w-0 shrink">
                        {/* Quick pill — always available, no lock */}
                        <button
                          onClick={() => handleModeSelect('quick')}
                          className={`text-xs px-2.5 py-1 rounded-full transition-all duration-200 border min-w-0 ${
                            mode !== 'deep'
                              ? 'bg-[rgba(255,255,255,0.04)] text-white border-[rgba(255,255,255,0.14)]'
                              : 'text-[#525252] border-[rgba(255,255,255,0.06)]'
                          }`}
                        >
                          <span className="mode-label-full">Quick</span>
                          <span className="mode-label-short">Q</span>
                        </button>
                        {/* Deep pill — Pro tier; the lock lives HERE, on deep mode */}
                        <button
                          onClick={() => handleModeSelect('deep')}
                          className={`flex items-center justify-center gap-1 text-xs px-2.5 py-1 rounded-full transition-all duration-200 border min-w-0 ${
                            mode === 'deep'
                              ? 'bg-[rgba(168,85,247,0.12)] text-[#a855f7] border-[rgba(168,85,247,0.2)]'
                              : 'text-[#525252] border-[rgba(255,255,255,0.06)]'
                          }`}
                        >
                          <span className="mode-label-full">Deep</span>
                          <span className="mode-label-short">D</span>
                          {deepLocked && <IconLock size={9} className="opacity-80 shrink-0" />}
                        </button>
                      </div>
                    </div>
                    <div className="chat-toolbar-right">
                      {isResearching ? (
                        <button
                          onClick={stopResearch}
                          className="chat-submit-btn chat-submit-btn-active text-red-500 hover:text-red-400"
                          aria-label="Stop research"
                          title="Stop"
                        >
                          <svg width="16" height="16" viewBox="0 0 24 24"><rect x="6" y="6" width="12" height="12" rx="2.5" fill="currentColor"/></svg>
                        </button>
                      ) : (
                        <button
                          onClick={handleSubmit}
                          disabled={!hasInput}
                          className={`chat-submit-btn ${hasInput ? 'chat-submit-btn-active' : ''}`}
                          aria-label="Start research"
                        >
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {/* Plan gate — upgrade card (Deep mode requires Pro) */}
      {gate && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4" onClick={() => setGate(null)}>
          <div className="w-full max-w-md" onClick={e => e.stopPropagation()}>
            <UpgradeCard gate={gate} onDismiss={() => setGate(null)} />
          </div>
        </div>
      )}

      {/* Error toast */}
      {error && (
        <div className="fixed top-4 right-4 z-[100] bg-red-950/90 border border-red-800/50 rounded-xl px-4 py-3 max-w-sm animate-slide-in-right backdrop-blur-sm">
          <div className="flex items-start gap-2.5">
            <IconWarning size={14} className="text-red-400 mt-0.5 shrink-0" />
            <div className="flex-1">
              <p className="text-xs text-red-300 font-medium mb-0.5">Research Error</p>
              <p className="text-[11px] text-red-400/80">{error}</p>
            </div>
            <button onClick={() => setError('')} className="text-red-500/50 hover:text-red-400 transition-colors">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6L6 18M6 6l12 12" /></svg>
            </button>
          </div>
        </div>
      )}

      {/* ── CSS ── */}
      <style jsx global>{`
        /* ─── Big expanded text bar (initial state) ─── */
        .chat-container-expanded {
          width: 100%;
          position: relative;
          isolation: isolate;
          background-color: transparent;
          border: 1px solid rgba(255,255,255,0.06);
          border-radius: 20px;
          padding: 16px 16px 10px 16px;
          display: flex;
          flex-direction: column;
          transition: border-color 0.3s ease;
          overflow: visible;
        }
        .chat-container-expanded:focus-within {
          border-color: transparent;
        }
        .chat-container-expanded::before {
          content: '';
          position: absolute;
          inset: 0;
          border-radius: 20px;
          padding: 3px;
          background: conic-gradient(from var(--bar-angle), #ef4444, #a855f7, #4c1d95, #ef4444);
          -webkit-mask:
            linear-gradient(#fff 0 0) content-box,
            linear-gradient(#fff 0 0);
          -webkit-mask-composite: xor;
          mask-composite: exclude;
          pointer-events: none;
        }

        .chat-textarea-expanded {
          width: 100%;
          background: transparent;
          border: none !important;
          outline: none !important;
          box-shadow: none !important;
          color: #e2e2e2;
          font-size: 16px;
          line-height: 1.6;
          resize: none;
          max-height: 240px;
          min-height: 56px;
          font-family: inherit;
          padding: 4px 2px;
          margin-bottom: 12px;
          caret-color: #e2e2e2;
        }
        .chat-textarea-expanded.no-caret { caret-color: transparent; }
        .chat-textarea-expanded:focus {
          border: none !important;
          outline: none !important;
          box-shadow: none !important;
          border-color: transparent !important;
        }

        .chat-toolbar-expanded {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 6px;
          min-height: 38px;
          min-width: 0;
          overflow: hidden;
        }
        .chat-toolbar-left, .chat-toolbar-right {
          display: flex;
          align-items: center;
          gap: 4px;
          flex-shrink: 1;
          min-width: 0;
        }
        .chat-toolbar-right { flex-shrink: 0; }
        @media (max-width: 480px) {
          .chat-toolbar-expanded { gap: 4px; }
          .chat-toolbar-left, .chat-toolbar-right { gap: 3px; }
        }
        .chat-toolbar-btn {
          background: transparent;
          border: none;
          outline: none;
          color: #525252;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 5px;
          padding: 6px;
          border-radius: 50%;
          cursor: pointer;
          font-size: 13px;
          font-weight: 500;
          transition: background 0.2s, color 0.2s;
          white-space: nowrap;
          flex-shrink: 0;
          width: 32px;
          height: 32px;
        }
        .chat-toolbar-btn:hover {
          background-color: rgba(255,255,255,0.06);
          color: #e2e2e2;
        }
        .chat-toolbar-btn-active {
          background-color: rgba(220, 38, 38, 0.12) !important;
          color: #ef4444 !important;
        }
        .chat-toolbar-btn-active:hover {
          background-color: rgba(220, 38, 38, 0.18) !important;
          color: #fb923c !important;
        }

        .chat-submit-btn {
          width: 38px;
          height: 38px;
          border-radius: 50%;
          border: none;
          background: rgba(255,255,255,0.06);
          color: #737373;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
          transition: background 0.15s, transform 0.1s ease, color 0.15s;
          padding: 0;
        }
        .chat-submit-btn:disabled { cursor: not-allowed; opacity: 0.5; }
        .chat-submit-btn-active { background: #e2e2e2; color: #0a0a0a; }
        .chat-submit-btn-active:hover { background: #ffffff; transform: scale(1.05); }

        .chat-typewriter-placeholder {
          position: absolute;
          top: 20px;
          left: 18px;
          right: 18px;
          color: #525252;
          font-size: 16px;
          line-height: 1.6;
          pointer-events: auto;
          cursor: text;
        }

        /* ─── Collapsed pill bar (research active state) ─── */
        .research-bar-collapsed {
          display: flex;
          align-items: center;
          background: rgba(255,255,255,0.04);
          border-radius: 28px;
          /* v5.30.33 — extra bottom padding so the toolbar icons don't sit
              against the spinning gradient ring (user report) */
          padding: 8px 12px 12px 12px;
          gap: 8px;
          border: 1px solid rgba(255,255,255,0.06);
          min-height: 56px;
          transition: border-color 0.3s ease;
          position: relative;
          overflow: hidden;
        }
        @media (max-width: 480px) {
          .research-bar-collapsed { padding: 6px 8px 9px 8px; gap: 4px; min-height: 50px; }
        }
        .research-bar-collapsed:focus-within { border-color: transparent; }
        /* v5.30.36 — the gradient ring spins ONLY while a task runs
            (.bar-busy is applied while isResearching); idle, the ring sits
            still as a static border */
        .research-bar-collapsed.bar-busy::before,
        .chat-container-expanded.bar-busy::before {
          animation: bar-angle-spin 1.5s linear infinite;
        }
        .research-bar-collapsed::before {
          content: '';
          position: absolute;
          inset: 0;
          border-radius: 28px;
          padding: 3px;
          background: conic-gradient(from var(--bar-angle), #ef4444, #a855f7, #4c1d95, #ef4444);
          -webkit-mask:
            linear-gradient(#fff 0 0) content-box,
            linear-gradient(#fff 0 0);
          -webkit-mask-composite: xor;
          mask-composite: exclude;
          pointer-events: none;
        }
        .research-collapsed-btn-circle {
          width: 36px;
          height: 36px;
          border-radius: 50%;
          border: none;
          background: rgba(255,255,255,0.04);
          color: #525252;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
          transition: background 0.15s ease, color 0.15s ease;
          padding: 0;
        }
        .research-collapsed-btn-circle:hover {
          background: rgba(255,255,255,0.08);
          color: #e2e2e2;
        }
        .research-collapsed-input-wrap {
          flex: 1;
          min-width: 0;
          display: flex;
          align-items: center;
        }
        .research-collapsed-input {
          width: 100%;
          height: 36px;
          border: none !important;
          outline: none !important;
          box-shadow: none !important;
          background: transparent;
          font-size: 16px;
          color: #e2e2e2;
          padding: 0 4px;
          font-family: inherit;
        }
        .research-collapsed-input::placeholder { color: #525252; opacity: 1; }
        .research-collapsed-input:disabled { opacity: 0.6; }
        .research-collapsed-send {
          width: 40px;
          height: 40px;
          border-radius: 50%;
          border: none;
          background: rgba(255,255,255,0.06);
          color: #737373;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
          transition: background 0.15s ease, transform 0.1s ease, opacity 0.15s ease, color 0.15s ease;
          padding: 0;
        }
        .research-collapsed-send:disabled { cursor: not-allowed; opacity: 0.5; }
        .research-collapsed-send-active { background: #e2e2e2; color: #0a0a0a; }
        .research-collapsed-send-active:hover { background: #ffffff; transform: scale(1.05); }

        /* ─── Chip labels ─── */
        /* Always show full "Deep" / "Quick" / "Apex 2.3" labels on all screen
           sizes. The short "D"/"Q" labels are hidden — kept in DOM for future
           use but never displayed. */
        .apex-label-short, .mode-label-short { display: none !important; }
        .apex-label-full, .mode-label-full { display: inline !important; }
        @media (max-width: 480px) {
          .attachment-chip {
            padding: 6px 8px !important;
            gap: 6px !important;
          }
          .attachment-chip svg { width: 12px !important; height: 12px !important; }
        }

        /* ─── Shared ─── */
        .scrollbar-none::-webkit-scrollbar { display: none; }
        .scrollbar-none { -ms-overflow-style: none; scrollbar-width: none; }

        .custom-scrollbar::-webkit-scrollbar { width: 4px; }
        .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: #262626; border-radius: 4px; }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover { background: #333; }

        /* Citation markers — [N] rendered as small superscript references
           that point to source N in the Sources panel above. The <sup> wrapper
           handles vertical alignment; this style just sets the color/size so
           the citations read as quiet red references instead of loud inline
           brackets. Hover brightens them so users know they're interactive. */
        .citation-number,
        .report-body sup.citation-number {
          color: #fb923c;
          font-size: 0.72em;
          font-weight: 600;
          cursor: pointer;
          padding: 0 1px;
          margin-left: 1px;
          transition: color 0.15s;
          white-space: nowrap;
        }
        .citation-number:hover,
        .report-body sup.citation-number:hover { color: #fca5a5; }

        /* ─── v5.3 citation chips — source logo IS the citation marker ─── */
        .citation-chips {
          display: inline-flex;
          align-items: center;
          gap: 2px;
          margin-left: 3px;
          vertical-align: baseline;
        }
        .cite-chip {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          width: 15px;
          height: 15px;
          border-radius: 4px;
          background: #181818;
          border: 1px solid #2a2a2a;
          overflow: hidden;
          position: relative;
          transition: border-color 0.15s, transform 0.15s, background 0.15s;
        }
        .cite-chip:hover {
          border-color: #fb923c;
          background: #1f1414;
          transform: translateY(-1px);
        }
        .cite-chip img {
          width: 11px;
          height: 11px;
          border-radius: 2px;
          object-fit: contain;
        }
        /* v5.4 verification status dot — corner badge on each citation chip */
        .cite-dot {
          position: absolute;
          top: 0;
          right: 0;
          width: 6px;
          height: 6px;
          border-radius: 50%;
          border: 1px solid #0d0d0d;
          pointer-events: none;
        }
        .cite-dot-verified { background: #34d399; }
        .cite-dot-review { background: #fbbf24; }
        .cite-dot-unverified { background: #fb923c; }
        .cite-fallback {
          color: #fb923c;
          font-size: 0.72em;
          font-weight: 600;
          padding: 0 1px;
        }

        /* ─── v5.3 source logos (list rows + references) ─── */
        .source-logo {
          display: flex;
          align-items: center;
          justify-content: center;
          border-radius: 6px;
          background: #181818;
          border: 1.5px solid #2a2a2a;
          overflow: hidden;
          flex-shrink: 0;
        }
        .source-logo img { object-fit: contain; border-radius: 3px; }
        .source-logo-fallback {
          color: #737373;
          font-size: 10px;
          font-weight: 700;
          line-height: 1;
        }

        /* ─── v5.3 references block ─── */
        /* v5.11 — the block is now the anchor for the summary row + popup card.
           The summary button IS the card; the popup slides up from underneath. */
        .references-block {
          position: relative;
          border: none;
          background: transparent;
          border-radius: 12px;
          padding: 0;
        }
        .references-summary {
          width: 100%;
          display: flex;
          align-items: center;
          gap: 8px;
          padding: 10px 14px;
          border: 1px solid #1a1a1a;
          background: #0d0d0d;
          border-radius: 12px;
          cursor: pointer;
          text-align: left;
          transition: background 0.2s, border-color 0.2s, transform 0.15s;
        }
        .references-summary:hover {
          background: #141414;
          border-color: #262626;
        }
        .references-summary:active { transform: scale(0.995); }
        .references-summary-title {
          font-size: 13px;
          font-weight: 600;
          color: #fff;
        }
        .references-summary-badge {
          font-size: 10px;
          font-weight: 500;
          color: #a3a3a3;
          padding: 2px 8px;
          border-radius: 999px;
          background: rgba(255,255,255,0.05);
          border: 1px solid rgba(255,255,255,0.08);
          white-space: nowrap;
        }
        .references-summary-meta {
          font-size: 10px;
          color: #525252;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .references-summary-chevron {
          margin-left: auto;
          color: #525252;
          transition: transform 0.3s cubic-bezier(0.16,1,0.3,1);
          flex-shrink: 0;
        }
        .references-popup {
          position: absolute;
          bottom: calc(100% + 8px);
          left: 0;
          right: 0;
          z-index: 40;
          background: #141414;
          border: 1px solid #2a2a2a;
          border-radius: 16px;
          box-shadow: 0 24px 64px rgba(0,0,0,0.6);
          overflow: hidden;
        }
        .references-popup-header {
          display: flex;
          align-items: baseline;
          justify-content: space-between;
          gap: 8px;
          flex-wrap: wrap;
          padding: 12px 16px;
          border-bottom: 1px solid rgba(255,255,255,0.06);
          background: #161616;
          position: sticky;
          top: 0;
          z-index: 1;
        }
        .references-popup-title {
          font-size: 13px;
          font-weight: 600;
          color: #fff;
        }
        .references-popup-meta {
          font-size: 10px;
          color: #525252;
        }
        .references-list-popup {
          max-height: min(52vh, 420px);
          overflow-y: auto;
          padding: 12px 16px;
        }
        .references-header {
          display: flex;
          align-items: baseline;
          justify-content: space-between;
          gap: 8px;
          flex-wrap: wrap;
          margin-bottom: 10px;
        }
        .references-meta {
          font-size: 10px;
          color: #525252;
          font-weight: 400;
        }
        .references-list {
          list-style: none;
          margin: 0;
          padding: 0;
          display: flex;
          flex-direction: column;
          gap: 7px;
          max-height: 260px;
          overflow-y: auto;
        }
        .reference-item {
          display: flex;
          align-items: center;
          gap: 8px;
          font-size: 11px;
          line-height: 1.5;
          min-width: 0;
        }
        .ref-n {
          font-family: var(--font-mono); /* v5.30.20 — global mono stack */
          font-size: 9px;
          font-weight: 600;
          color: #fb923c;
          flex-shrink: 0;
          min-width: 22px;
        }
        .ref-title {
          color: #c0c0c0;
          font-weight: 500;
          text-decoration: none;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
          min-width: 0;
        }
        .ref-title:hover { color: #fff; text-decoration: underline; text-underline-offset: 2px; }
        .ref-domain { color: #525252; font-size: 10px; flex-shrink: 0; }
        .ref-year { color: #525252; font-size: 10px; flex-shrink: 0; }
        .ref-id {
          flex-shrink: 0;
          font-size: 9px;
          font-weight: 600;
          font-family: var(--font-mono); /* v5.30.20 — global mono stack */
          color: #60a5fa;
          background: rgba(96, 165, 250, 0.08);
          border: 1px solid rgba(96, 165, 250, 0.2);
          border-radius: 4px;
          padding: 0 4px;
          text-decoration: none;
          transition: background 0.15s;
        }
        .ref-id:hover { background: rgba(96, 165, 250, 0.16); text-decoration: none; }

        /* ─── v5.4 verification grid ─── */
        /* v5.11 — verification block anchors the summary row + popup card */
        .verification-block {
          position: relative;
          border: none;
          background: transparent;
          border-radius: 12px;
          padding: 0;
        }
        .verification-summary {
          width: 100%;
          display: flex;
          align-items: center;
          gap: 8px;
          padding: 10px 14px;
          border: 1px solid #1a1a1a;
          background: #0d0d0d;
          border-radius: 12px;
          cursor: pointer;
          text-align: left;
          transition: background 0.2s, border-color 0.2s, transform 0.15s;
        }
        .verification-summary:hover {
          background: #141414;
          border-color: #262626;
        }
        .verification-summary:active { transform: scale(0.995); }
        .verification-summary-title {
          font-size: 13px;
          font-weight: 600;
          color: #fff;
          white-space: nowrap;
        }
        .verification-summary-meta {
          font-size: 10px;
          color: #525252;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        /* v5.30.8 — collapsed-row verdict pill mirrors the references sources pill */
        .verification-summary-badge {
          font-size: 10px;
          font-weight: 500;
          color: #a3a3a3;
          padding: 2px 8px;
          border-radius: 999px;
          background: rgba(255,255,255,0.05);
          border: 1px solid rgba(255,255,255,0.08);
          white-space: nowrap;
          flex-shrink: 0;
        }
        .verification-popup {
          position: absolute;
          bottom: calc(100% + 8px);
          left: 0;
          right: 0;
          z-index: 40;
          background: #141414;
          border: 1px solid #2a2a2a;
          border-radius: 16px;
          box-shadow: 0 24px 64px rgba(0,0,0,0.6);
          overflow: hidden;
        }
        .verification-popup-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          flex-wrap: wrap;
          padding: 12px 16px;
          border-bottom: 1px solid rgba(255,255,255,0.06);
          background: #161616;
          position: sticky;
          top: 0;
          z-index: 1;
        }
        .verification-popup-title {
          font-size: 13px;
          font-weight: 600;
          color: #fff;
        }
        .verification-popup-body {
          padding: 12px 16px;
          max-height: min(60vh, 520px);
          overflow-y: auto;
        }
        /* v5.11 fix — chip style used by supportCheck/statCheck rows was missing */
        .verification-flag-chip-verified {
          background: rgba(52, 211, 153, 0.1);
          color: #34d399;
          border: 1px solid rgba(52, 211, 153, 0.25);
        }
        .verification-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          flex-wrap: wrap;
          margin-bottom: 10px;
        }
        .verification-badge {
          font-size: 10px;
          font-weight: 600;
          font-family: var(--font-mono); /* v5.30.20 — global mono stack */
          border-radius: 5px;
          padding: 2px 7px;
          letter-spacing: 0.02em;
        }
        .verification-badge-verified {
          color: #34d399;
          background: rgba(52, 211, 153, 0.08);
          border: 1px solid rgba(52, 211, 153, 0.25);
        }
        .verification-badge-mixed {
          color: #fbbf24;
          background: rgba(251, 191, 36, 0.08);
          border: 1px solid rgba(251, 191, 36, 0.25);
        }
        .verification-badge-weak,
        .verification-badge-none {
          color: #fb923c;
          background: rgba(251, 146, 60, 0.08);
          border: 1px solid rgba(251, 146, 60, 0.25);
        }
        .verification-bar {
          display: flex;
          height: 4px;
          border-radius: 2px;
          overflow: hidden;
          background: #1a1a1a;
          margin-bottom: 8px;
          gap: 1px;
        }
        .verification-seg { min-width: 2px; transition: width 0.3s ease; }
        .verification-counts {
          display: flex;
          align-items: baseline;
          gap: 6px;
          flex-wrap: wrap;
          font-size: 11px;
          margin-bottom: 4px;
        }
        .verification-count { font-weight: 600; }
        .verification-count-ok { color: #34d399; }
        .verification-count-warn { color: #fbbf24; }
        .verification-count-bad { color: #fb923c; }
        .verification-count-quiet { color: #525252; font-size: 10px; }
        .verification-sep { color: #2a2a2a; }
        .verification-desc {
          font-size: 10.5px;
          color: #737373;
          margin: 0 0 10px 0;
          line-height: 1.5;
        }
        .verification-flagged {
          border-top: 1px solid #1a1a1a;
          padding-top: 9px;
          display: flex;
          flex-direction: column;
          gap: 6px;
        }
        .verification-flagged-title {
          font-size: 9px;
          font-weight: 700;
          letter-spacing: 0.08em;
          text-transform: uppercase;
          color: #525252;
        }
        .verification-flag-row {
          display: flex;
          align-items: center;
          gap: 8px;
          font-size: 11px;
          line-height: 1.5;
          min-width: 0;
          text-decoration: none;
          border-radius: 6px;
          padding: 2px 4px;
          margin: -2px -4px;
          transition: background 0.15s;
        }
        .verification-flag-row:hover { background: #141414; }
        .verification-flag-title {
          color: #c0c0c0;
          font-weight: 500;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
          min-width: 0;
        }
        .verification-flag-row:hover .verification-flag-title { color: #fff; }
        .verification-flag-domain { color: #525252; font-size: 10px; flex-shrink: 0; }
        .verification-flag-chip {
          flex-shrink: 0;
          font-size: 9px;
          font-weight: 600;
          font-family: var(--font-mono); /* v5.30.20 — global mono stack */
          border-radius: 4px;
          padding: 0 4px;
        }
        .verification-flag-chip-review {
          color: #fbbf24;
          background: rgba(251, 191, 36, 0.08);
          border: 1px solid rgba(251, 191, 36, 0.2);
        }
        .verification-flag-chip-unverified {
          color: #fb923c;
          background: rgba(251, 146, 60, 0.08);
          border: 1px solid rgba(251, 146, 60, 0.2);
        }
        .verification-flag-more { font-size: 10px; color: #525252; }
        .verification-footer {
          margin-top: 10px;
          border-top: 1px solid #1a1a1a;
          padding-top: 8px;
          font-size: 9.5px;
          color: #3f3f3f;
        }

        .report-content h1 { font-size: 1.25rem; font-weight: 700; color: #fff; margin-top: 1rem; margin-bottom: 0.75rem; }
        .report-content h2 { font-size: 1.1rem; font-weight: 600; color: #fff; margin-top: 1.25rem; margin-bottom: 0.5rem; }
        .report-content h3 { font-size: 1rem; font-weight: 600; color: #fff; margin-top: 1rem; margin-bottom: 0.5rem; }
        .report-content p { font-size: 0.875rem; color: #a0a0a0; line-height: 1.7; margin-bottom: 0.75rem; }
        .report-content ul { margin-bottom: 0.75rem; padding-left: 0.25rem; }
        .report-content li { font-size: 0.875rem; color: #a0a0a0; line-height: 1.7; padding-left: 0.25rem; }
        .report-content strong { color: #fff; font-weight: 600; }
        .report-content a { color: #fb923c; text-decoration: underline; text-underline-offset: 2px; }
        .report-content hr { border-color: #1a1a1a; margin: 1rem 0; }

        /* ─── Report body (cardless, Claude-style) ─── */
        .report-body {
          padding: 0;
          line-height: 1.7;
        }
        /* Headings — plain bold text, no borders, no accent color.
           Generous top margin gives the section break; the dashed hr
           above provides a subtle dash separator. */
        .report-body h1 {
          font-size: 1.4rem;
          font-weight: 700;
          color: #ffffff;
          margin-top: 2.75rem;
          margin-bottom: 1.1rem;
          padding-bottom: 0;
          border-bottom: none;
          letter-spacing: -0.02em;
          line-height: 1.25;
        }
        .report-body h2 {
          font-size: 1.15rem;
          font-weight: 700;
          color: #ffffff;
          margin-top: 2.5rem;
          margin-bottom: 1rem;
          padding-left: 0;
          border-left: none;
          line-height: 1.3;
          letter-spacing: -0.015em;
        }
        .report-body h3 {
          font-size: 1.05rem;
          font-weight: 600;
          color: #e5e5e5;
          margin-top: 1.75rem;
          margin-bottom: 0.75rem;
          letter-spacing: -0.01em;
        }
        .report-body h1:first-child,
        .report-body h2:first-child,
        .report-body h3:first-child {
          margin-top: 0;
        }
        .report-body p { font-size: 0.95rem; color: #c8c8c8; line-height: 1.75; margin-bottom: 1rem; }
        .report-body ul { margin-bottom: 1rem; padding-left: 0.5rem; }
        .report-body ol { margin-bottom: 1rem; padding-left: 1.25rem; }
        .report-body li { font-size: 0.95rem; color: #c8c8c8; line-height: 1.7; padding-left: 0.25rem; margin-bottom: 0.4rem; }
        .report-body strong { color: #e8e8e8; font-weight: 600; }
        .report-body a { color: #fb923c; text-decoration: underline; text-underline-offset: 2px; }
        .report-body a:hover { color: #fca5a5; }
        /* Dashed separator — subtle dash line between sections. */
        .report-body hr {
          border: none;
          border-top: 1px dashed #3a3a3a;
          margin: 1.25rem 0;
          height: 0;
        }

        /* Clean unified table styling for both Streaming and Completed states */
        .report-body table,
        .prose-kivora table {
          width: 100%;
          table-layout: fixed;
          border-collapse: separate;
          border-spacing: 0;
          border-radius: 8px;
          overflow: hidden;
          border: 1px solid #1a1a1a;
          margin-bottom: 0.75rem;
        }
        .report-body thead th,
        .prose-kivora table th {
          background: #111;
          font-size: 11px;
          font-weight: 600;
          color: #d0d0d0;
          text-transform: uppercase;
          letter-spacing: 0.05em;
          padding: 0.625rem 0.875rem;
          text-align: left;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .report-body tbody td,
        .prose-kivora table td {
          font-size: 13px;
          color: #c0c0c0;
          padding: 0.625rem 0.875rem;
          line-height: 1.5;
          border-top: 1px solid #1a1a1a;
          word-break: break-word;
          overflow-wrap: break-word;
        }
        /* Zebra striping for readability */
        .report-body tbody tr:nth-child(even),
        .prose-kivora table tbody tr:nth-child(even) {
          background-color: rgba(255, 255, 255, 0.02);
        }

        /* ─── Kivora Research Thinking State ─── */
        .kivora-thinking {
          position: relative;
          display: flex;
          align-items: center;
          gap: 14px;
          padding: 16px 20px;
          border-radius: 16px;
          background: rgba(255,255,255,0.02);
          overflow: hidden;
        }
        .kivora-thinking::before {
          content: '';
          position: absolute;
          inset: 0;
          border-radius: 16px;
          padding: 1px;
          background: linear-gradient(135deg, rgba(168,85,247,0.25), rgba(239,68,68,0.25));
          -webkit-mask:
            linear-gradient(#fff 0 0) content-box,
            linear-gradient(#fff 0 0);
          -webkit-mask-composite: xor;
          mask-composite: exclude;
          pointer-events: none;
        }
        .kivora-thinking::after {
          content: '';
          position: absolute;
          bottom: 0;
          left: 0;
          right: 0;
          height: 2px;
          background: #1a1a1a;
        }

        .kivora-thinking-wave {
          display: flex;
          align-items: center;
          gap: 3px;
          height: 20px;
        }
        .kivora-thinking-bar {
          display: block;
          width: 3px;
          border-radius: 2px;
          background: linear-gradient(180deg, #a855f7, #ef4444);
          animation: kivora-wave 1.2s ease-in-out infinite;
        }
        .kivora-thinking-bar:nth-child(1) { height: 8px; animation-delay: 0s; }
        .kivora-thinking-bar:nth-child(2) { height: 14px; animation-delay: 0.15s; }
        .kivora-thinking-bar:nth-child(3) { height: 20px; animation-delay: 0.3s; }
        .kivora-thinking-bar:nth-child(4) { height: 14px; animation-delay: 0.45s; }
        .kivora-thinking-bar:nth-child(5) { height: 8px; animation-delay: 0.6s; }

        @keyframes kivora-wave {
          0%, 100% { transform: scaleY(0.4); opacity: 0.5; }
          50% { transform: scaleY(1); opacity: 1; }
        }

        .kivora-thinking-label {
          font-size: 14px;
          font-weight: 600;
          background: linear-gradient(90deg, #a855f7, #ef4444);
          -webkit-background-clip: text;
          -webkit-text-fill-color: transparent;
          background-clip: text;
          display: flex;
          align-items: center;
          gap: 4px;
        }
        .kivora-thinking-cursor {
          display: inline-block;
          width: 2px;
          height: 16px;
          background: linear-gradient(180deg, #a855f7, #ef4444);
          border-radius: 1px;
          animation: kivora-cursor-blink 1s steps(1) infinite;
        }
        @keyframes kivora-cursor-blink {
          0%, 100% { opacity: 1; }
          50% { opacity: 0; }
        }

        .kivora-thinking-sources {
          display: flex;
          align-items: center;
          gap: 5px;
          font-size: 11px;
          color: #737373;
          background: rgba(255,255,255,0.04);
          border: 1px solid rgba(255,255,255,0.06);
          padding: 3px 10px;
          border-radius: 100px;
          font-weight: 500;
          margin-left: auto;
        }

        .kivora-thinking-track {
          position: absolute;
          bottom: 0;
          left: 0;
          right: 0;
          height: 2px;
          background: #1a1a1a;
          overflow: hidden;
        }
        .kivora-thinking-fill {
          position: absolute;
          inset: 0;
          background: linear-gradient(90deg, #a855f7, #ef4444);
          animation: kivora-shimmer 2s ease-in-out infinite;
          transform-origin: left;
        }
        .kivora-thinking-fill-writing {
          animation: kivora-shimmer-writing 1.5s ease-in-out infinite;
        }
        @keyframes kivora-shimmer {
          0% { transform: scaleX(0); transform-origin: left; }
          50% { transform: scaleX(0.6); transform-origin: left; }
          100% { transform: scaleX(0); transform-origin: right; }
        }
        @keyframes kivora-shimmer-writing {
          0% { transform: scaleX(0.3); transform-origin: left; }
          50% { transform: scaleX(0.9); transform-origin: left; }
          100% { transform: scaleX(0.3); transform-origin: left; }
        }

        .source-visible { animation: source-slide-up 0.3s ease-out forwards; }
        .source-hidden { opacity: 0; }

        @keyframes fade-up {
          from { opacity: 0; transform: translateY(10px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .animate-fade-up { animation: fade-up 0.5s ease-out forwards; }

        @keyframes fade-in {
          from { opacity: 0; transform: translateY(8px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .animate-fade-in { animation: fade-in 0.4s ease-out forwards; }

        @keyframes slide-in-right {
          from { opacity: 0; transform: translateX(20px); }
          to { opacity: 1; transform: translateX(0); }
        }
        .animate-slide-in-right { animation: slide-in-right 0.3s ease-out forwards; }

        @keyframes source-slide-up {
          from { opacity: 0; transform: translateY(6px); }
          to { opacity: 1; transform: translateY(0); }
        }

        /* ─── Vertical Stage Pipeline ─── */
        .research-pipeline-card {
          background: #111111;
          border: 1px solid #1f1f1f;
          border-radius: 12px;
          padding: 20px;
          position: relative;
          overflow: hidden;
        }

        .research-pipeline-header {
          display: flex;
          align-items: center;
          gap: 10px;
          margin-bottom: 20px;
        }

        .research-pipeline-pulse {
          width: 10px;
          height: 10px;
          background: #ececec;
          border-radius: 50%;
          position: relative;
          flex-shrink: 0;
        }
        .research-pipeline-pulse::after {
          content: '';
          position: absolute;
          top: -4px;
          left: -4px;
          width: 18px;
          height: 18px;
          border: 1.5px solid #ececec;
          border-radius: 50%;
          animation: pipeline-ripple 1.8s ease-out infinite;
          opacity: 0;
        }
        @keyframes pipeline-ripple {
          0% { transform: scale(0.5); opacity: 0.6; }
          100% { transform: scale(2.5); opacity: 0; }
        }

        .research-pipeline-query {
          font-size: 13px;
          font-weight: 500;
          color: #a3a3a3;
          letter-spacing: 0.02em;
          flex: 1;
          min-width: 0;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        .research-pipeline-mode {
          font-size: 10px;
          padding: 2px 8px;
          border-radius: 100px;
          font-weight: 500;
          flex-shrink: 0;
        }
        .research-pipeline-mode-deep {
          background: #ef4444;
          color: #fff;
        }
        .research-pipeline-mode-quick {
          background: #1f1f1f;
          color: #a3a3a3;
          border: 1px solid rgba(239, 68, 68, 0.3);
        }

        .research-stages {
          display: flex;
          flex-direction: column;
          gap: 0;
        }

        .research-stage {
          display: flex;
          align-items: flex-start;
          gap: 14px;
          padding: 10px 0;
          position: relative;
          opacity: 0.35;
          transition: all 0.5s cubic-bezier(0.4, 0, 0.2, 1);
        }
        .research-stage-active {
          opacity: 1;
        }
        .research-stage-done {
          opacity: 0.6;
        }

        /* Vertical connector line */
        .research-stage:not(:last-child)::before {
          content: '';
          position: absolute;
          left: 11px;
          top: 34px;
          width: 1.5px;
          height: calc(100% - 14px);
          background: #333333;
          transition: background 0.4s;
        }
        .research-stage-done:not(:last-child)::before {
          background: #22c55e;
        }

        .research-stage-icon {
          width: 24px;
          height: 24px;
          border-radius: 50%;
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
          position: relative;
          z-index: 2;
          transition: all 0.4s;
        }
        .research-stage-pending .research-stage-icon {
          background: #333333;
          border: 1.5px solid #2a2a2a;
        }
        .research-stage-active .research-stage-icon {
          background: #161616;
          border: 1.5px solid #ececec;
          box-shadow: 0 0 12px rgba(236, 236, 236, 0.08);
        }
        .research-stage-done .research-stage-icon {
          background: rgba(34, 197, 94, 0.1);
          border: 1.5px solid #22c55e;
        }

        .research-stage-icon svg {
          width: 12px;
          height: 12px;
          transition: all 0.3s;
        }
        .research-stage-pending .research-stage-icon svg {
          color: #525252;
        }
        .research-stage-active .research-stage-icon svg {
          color: #ececec;
        }
        .research-stage-done .research-stage-icon svg {
          color: #22c55e;
        }

        /* Spinner for active stage */
        .research-stage-active .research-stage-icon::after {
          content: '';
          position: absolute;
          inset: -3px;
          border-radius: 50%;
          border: 1.5px solid transparent;
          border-top-color: #ececec;
          animation: pipeline-spin 1s linear infinite;
        }
        @keyframes pipeline-spin {
          to { transform: rotate(360deg); }
        }

        .research-stage-body {
          display: flex;
          flex-direction: column;
          gap: 4px;
          padding-top: 2px;
        }
        .research-stage-name {
          font-size: 13px;
          font-weight: 500;
          color: #a3a3a3;
          transition: color 0.3s;
        }
        .research-stage-active .research-stage-name {
          color: #ececec;
        }
        .research-stage-done .research-stage-name {
          color: #a3a3a3;
        }

        .research-stage-detail {
          font-size: 12px;
          color: #525252;
          line-height: 1.5;
          max-height: 0;
          overflow: hidden;
          opacity: 0;
          transition: all 0.4s ease;
        }
        .research-stage-active .research-stage-detail,
        .research-stage-done .research-stage-detail {
          max-height: 60px;
          opacity: 1;
        }

        .research-pipeline-progress {
          margin-top: 16px;
          height: 2px;
          background: #1f1f1f;
          border-radius: 1px;
          overflow: hidden;
        }
        .research-pipeline-progress-bar {
          height: 100%;
          background: linear-gradient(90deg, #ececec, #22c55e);
          border-radius: 1px;
          transition: width 0.6s cubic-bezier(0.4, 0, 0.2, 1);
        }
      `}</style>

      {/* ── v5.11 attachment preview lightbox ── */}
      {previewImage && (
        <Lightbox src={previewImage} alt="Attachment preview" onClose={() => setPreviewImage(null)} />
      )}

      {/* v5.17 — delete confirmation card (v5.44: compact DNA card) */}
      <DeleteConfirmCard
        open={!!pendingDelete}
        onConfirm={() => { const it = pendingDelete; setPendingDelete(null); if (it) performDeleteResearchItem(it) }}
        onCancel={() => setPendingDelete(null)}
        cancelLabel={t('common.cancel')}
        confirmLabel={t('common.delete_confirm_action')}
      />
    </main>
  )
}
