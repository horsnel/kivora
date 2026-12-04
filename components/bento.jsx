// ════════════════════════════════════════════════════════════════════
// bento.jsx — v5.34.0: the shared Bento + glassmorphism card system.
// These are the EXACT classes of the AI Settings page (the design
// source of truth): the gradient hero with its red glow, the compact
// split-row tiles, the glass list containers with divided horizontal
// rows, the gradient icon chips, and the uppercase section labels.
// The AI Settings page itself does not import this file (it stays the
// untouched reference); Dashboard and Profile consume it so every page
// renders one system, not three dialects.
// ════════════════════════════════════════════════════════════════════

/** Uppercase section label — "Personalization" / "Danger Zone" pattern. */
export function BentoLabel({ children, className = '' }) {
  return (
    <p className={`text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-2 ml-2 ${className}`}>
      {children}
    </p>
  )
}

/**
 * Featured hero card — the mockup's Active Model card: gradient
 * surface, red corner glow, generous padding, shadow-2xl depth.
 */
export function BentoHero({ children, className = '' }) {
  return (
    <div className={`bg-gradient-to-br from-[#1a1a1a] to-[#0a0a0a] border border-white/10 rounded-3xl p-5 shadow-2xl relative overflow-hidden ${className}`}>
      <div className="absolute -top-10 -right-10 w-32 h-32 bg-red-500/10 blur-3xl rounded-full" />
      {children}
    </div>
  )
}

/** The hero's red icon chip (w-10 rounded-xl, red-500/10 surface). */
export function BentoHeroChip({ children }) {
  return (
    <div className="w-10 h-10 rounded-xl bg-red-500/10 border border-red-500/20 text-red-500 flex items-center justify-center">
      {children}
    </div>
  )
}

/** The hero's full-width quiet action button ("Switch Model" pattern). */
export function BentoHeroAction({ children, className = '', ...props }) {
  return (
    <button
      {...props}
      className={`w-full py-2.5 bg-white/5 hover:bg-white/10 border border-white/10 text-sm font-medium text-white rounded-xl transition-colors ${className}`}
    >
      {children}
    </button>
  )
}

/**
 * Compact tile — the mockup's Voice/Usage split-row tile: glass
 * surface, circular chip, centered label + quiet sub-line.
 */
export function BentoTile({ icon, label, sub, onClick, className = '', as = 'div', ghost = false }) {
  const inner = (
    <>
      <div className="w-8 h-8 rounded-full bg-[#161616] flex items-center justify-center text-gray-400">
        {icon}
      </div>
      <div className="text-center min-w-0">
        <div className="text-[13px] font-medium text-white truncate">{label}</div>
        {sub != null && <div className="text-[10px] text-gray-500 mt-0.5 truncate max-w-full px-1">{sub}</div>}
      </div>
    </>
  )
  // v5.39.0 — ghost tier: simple statistics sit directly on the page
  // (tap target + hover affordance kept, surface removed). Default = glass.
  const cls = ghost
    ? `p-4 flex flex-col items-center justify-center gap-2 rounded-3xl ${onClick ? 'hover:bg-white/[0.04] active:bg-white/[0.06] cursor-pointer' : ''} transition-colors ${className}`
    : `bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 rounded-3xl p-4 flex flex-col items-center justify-center gap-2 shadow-lg ${onClick ? 'hover:bg-[#111] active:bg-[#161616] cursor-pointer' : ''} transition-colors ${className}`
  if (as === 'button' || onClick) {
    return <button onClick={onClick} className={cls}>{inner}</button>
  }
  return <div className={cls}>{inner}</div>
}

/** Generic glass container — the p-5 card variant (streak/heatmap cards). */
export function BentoCard({ children, className = '', variant = 'glass' }) {
  // v5.39.0 — 'borderless': subtle surface, no visible boundary, no depth.
  const cls = variant === 'borderless'
    ? `bg-[#0a0a0a]/80 backdrop-blur-xl rounded-3xl p-5 ${className}`
    : `bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 rounded-3xl p-5 shadow-lg ${className}`
  return (
    <div className={cls}>
      {children}
    </div>
  )
}

/** Glass list container — the Personalization list wrapper (no padding). */
export function BentoList({ children, className = '', variant = 'glass' }) {
  // v5.39.0 — 'ghost': simple lists sit on the page; rows keep their own
  // hairline dividers and hover states. Default = glass container.
  if (variant === 'ghost') {
    return <div className={className}>{children}</div>
  }
  return (
    <div className={`bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 rounded-3xl overflow-hidden shadow-2xl ${className}`}>
      {children}
    </div>
  )
}

/** Gradient icon chip for list rows (w-10 rounded-2xl, shadow-inner). */
export function BentoChip({ children, className = '' }) {
  return (
    <div className={`w-10 h-10 rounded-2xl bg-gradient-to-b from-[#1a1a1a] to-[#0a0a0a] border border-white/10 flex items-center justify-center shadow-inner group-hover:border-gray-500/30 transition-colors ${className}`}>
      {children}
    </div>
  )
}

/**
 * Horizontal list row — the System Prompt / Chat History row pattern:
 * icon chip + title on the left, quiet value + chevron/slot on the
 * right, hairline divider via `divided`.
 */
export function BentoRow({ children, className = '', divided = false }) {
  return (
    <div className={`w-full flex items-center justify-between p-4 group transition-colors ${divided ? 'border-t border-white/5' : ''} ${className}`}>
      {children}
    </div>
  )
}
