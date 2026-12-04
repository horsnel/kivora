#!/usr/bin/env python3
# ════════════════════════════════════════════════════════════════════
# edit_v5410_design_system.py — v5.41.0 Global UI Design System.
# Philosophy: 80% borderless / 20% bordered; Ghost Sheet is the ONLY
# bottom-sheet foundation (main app + Browser); structured dialogs stay;
# pops and slide-ins go borderless; one geometry scale. COLOURS PRESERVED.
# ════════════════════════════════════════════════════════════════════
import os
def edit(path, pairs):
    s = open(path).read()
    for old, new, cnt in pairs:
        c = s.count(old)
        assert c == cnt, f'{path}: match {c} != {cnt} for {old[:70]!r}'
        s = s.replace(old, new)
    open(path, 'w').write(s)
    print(f'{path}: {len(pairs)} edits OK')

# ── A. globals.css: delete dead overlay/card code, add the system tokens ──
G = 'app/globals.css'
edit(G, [
    # dead: legacy settings-sheet keyframes (zero consumers; .animate-slide-up below stays)
    ("""/* ── Settings bottom sheet animation ── */
@keyframes slideUpSheet {
  from { transform: translateY(100%); }
  to { transform: translateY(0); }
}
.animate-slide-up-sheet { animation: slideUpSheet 0.35s cubic-bezier(0.32, 0.72, 0, 1) forwards; }

/* Settings bottom sheet slide up animation */""",
     "/* Settings bottom sheet slide up animation */", 1),
    # dead: orphaned scrollbar-hiding helper (zero consumers)
    ("""/* Settings sheet scrollable content - hide scrollbar */
.settings-sheet-content::-webkit-scrollbar { display: none; }
.settings-sheet-content { -ms-overflow-style: none; scrollbar-width: none; }

""", "", 1),
    # dead legacy .card layer (zero consumers) → becomes the v5.41 system block
    ("""/* ── Card system ── */
.card {
  background: var(--surface);
  border: 1px solid rgba(255,255,255,0.06);
  border-radius: 12px;
  padding: 20px;
  transition: transform 0.2s cubic-bezier(0.16,1,0.3,1), border-color 0.2s ease, background 0.15s ease;
}
.card:hover {
  transform: translateY(-2px);
  border-color: rgba(255,255,255,0.1);
  background: #161616;
}
.card-static {
  background: var(--surface);
  border: 1px solid rgba(255,255,255,0.06);
  border-radius: 12px;
  padding: 20px;
}
.card-compact {
  background: var(--surface);
  border: 1px solid rgba(255,255,255,0.06);
  border-radius: 12px;
  padding: 14px 18px;
}""",
     """/* ═══ v5.41.0 KIVORA DESIGN SYSTEM — canonical geometry + overlays ═══
   Radius scale: small 12px (rounded-xl) · standard 16px (rounded-2xl) ·
   large/major 20px (rounded-3xl). Padding: compact 12-16 · standard 16-20 ·
   large 20-24. Spacing: 8 / 12-16 / 24-32. Shadow: one elevated token
   (shadow-2xl) + restrained sheet lift; flat elsewhere.
   GHOST SHEET — the only bottom-sheet foundation: transparent container,
   dimmed + slightly blurred backdrop, no border / handle / rounded card.
   Content emerges from the bottom; interactive items keep subtle neutral
   surfaces. Structured dialogs stay bordered (ConfirmDialog is the
   reference shell). Pop cards + slide-ins: borderless, elevation-led. */
.ghost-sheet-backdrop {
  position: fixed; inset: 0; z-index: 9996;
  background: rgba(0, 0, 0, 0.6);
  backdrop-filter: blur(2px); -webkit-backdrop-filter: blur(2px);
}
.ghost-sheet {
  /* transparent sheet container — no background, border or radius */
  padding-left: 20px; padding-right: 20px;
  padding-bottom: calc(18px + env(safe-area-inset-bottom));
}
/* slide-in drawers: shadow on the entering edge only (desktop = flush rail) */
.ghost-enter-shadow-left  { box-shadow: 8px 0 32px rgba(0, 0, 0, 0.45); }
.ghost-enter-shadow-right { box-shadow: -8px 0 32px rgba(0, 0, 0, 0.45); }
@media (min-width: 1024px) {
  .ghost-enter-shadow-left, .ghost-enter-shadow-right { box-shadow: none; }
}""", 1),
])

# ── B. GlobalCodeRunner (Live Terminal drawer) → Ghost Sheet ──
edit('components/GlobalCodeRunner.jsx', [
    ("""  return (
    <div
      className="fixed inset-x-0 bottom-0 z-[9997] transition-transform duration-300 ease-out"
      style={{ transform: open ? 'translateY(0)' : 'translateY(110%)', pointerEvents: open ? 'auto' : 'none' }}
      aria-hidden={!open}
    >
      <div
        className="mx-auto w-full max-w-4xl overflow-hidden"
        style={{ background: '#0d0d0d' }}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 h-11 border-b border-[#222] bg-[#111]">""",
     """  return (
    <>
      {/* v5.41.0 Ghost Sheet — dimmed + slightly blurred backdrop. No
          tap-dismiss: the terminal closes via its own controls so long
          running jobs are never lost. */}
      <div
        className="fixed inset-0 z-[9996] bg-black/60 backdrop-blur-[2px] transition-opacity duration-300"
        style={{ opacity: open ? 1 : 0, pointerEvents: open ? 'auto' : 'none' }}
        aria-hidden={!open}
      />
      <div
        className="fixed inset-x-0 bottom-0 z-[9997] transition-transform duration-300 ease-out"
        style={{ transform: open ? 'translateY(0)' : 'translateY(110%)', pointerEvents: open ? 'auto' : 'none' }}
        aria-hidden={!open}
      >
      <div className="mx-auto w-full max-w-4xl ghost-sheet">
        {/* Header — ghost row: typography + status separate, no chrome */}
        <div className="flex items-center justify-between px-1 h-11">""", 1),
    ("""className="w-7 h-7 rounded-lg flex items-center justify-center text-[#737373] hover:text-white hover:bg-[#222] transition-colors shrink-0\"""",
     """className="w-7 h-7 rounded-lg bg-white/5 hover:bg-white/10 flex items-center justify-center text-[#737373] hover:text-white transition-colors shrink-0\"""", 1),
    ("""        {/* Terminal body */}
        <div style={{ height: '300px' }}>""",
     """        {/* Terminal body — the one neutral surface (interactive item) */}
        <div className="rounded-2xl overflow-hidden bg-[#0d0d0d]" style={{ height: '300px' }}>""", 1),
    ("""          />
        </div>
      </div>
    </div>
  )
}""",
     """          />
        </div>
      </div>
    </div>
    </>
  )
}""", 1),
])

# ── C. BrowserApp: main sheet loses the card look (drag/keys/snaps intact) ──
edit('components/BrowserApp.jsx', [
    ("""        className={`relative flex flex-col overflow-hidden bg-[#0d0d0d] border-t-2 border-[#FF3366] shadow-[0_-12px_48px_rgba(0,0,0,0.65)] select-none ${
          snap === 'full' && !dragging ? 'rounded-t-none' : 'rounded-t-2xl'
        }`}""",
     """        className="relative flex flex-col overflow-hidden bg-[#0d0d0d] shadow-[0_-8px_32px_rgba(0,0,0,0.45)] select-none\"""", 1),
    # drag handle: functional strip stays (role/keyboard/pointer), pill visual goes
    ("""          <div className={`w-12 h-1.5 rounded-full transition-colors ${dragging ? 'bg-[#FF3366]' : 'bg-white/25 group-hover:bg-white/45'}`} />
          <span className="absolute left-4 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#525252] hidden sm:block">""",
     """          <span className="absolute left-4 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#525252] hidden sm:block">""", 1),
    # kebab menu → borderless pop
    ("""absolute right-0 top-11 z-40 w-60 rounded-2xl bg-[#161616] border border-[#2e2e2e] shadow-2xl shadow-black/70 py-1.5 overflow-hidden""",
     """absolute right-0 top-11 z-40 w-60 rounded-2xl bg-[#1a1a1a] shadow-2xl shadow-black/70 py-1.5 overflow-hidden""", 1),
    # inner drawers (bookmarks/history/AI): ghost header, no chrome rule
    ("""<div className="flex items-center justify-between px-5 pt-4 pb-3 border-b border-[#262626]">""",
     """<div className="flex items-center justify-between px-5 pt-4 pb-3">""", 1),
])
print('phase 1 complete')
