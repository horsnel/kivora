#!/usr/bin/env python3
# ════════════════════════════════════════════════════════════════════
# edit_v5350_sheet.py — v5.35.0: the bottom sheets become edge-to-edge
# drawers (the "cut from beneath the screen" requirement):
#   • AI Settings sheet: rounded-t 24→28, top hairline edge, subtle
#     overlay blur, safe-area padding; drag + handle untouched.
#   • Focus/Pro/Model menu cards: radius 28, side borders removed (one
#     continuous surface, top hairline only), softer shadow; handle kept.
#   • Live Terminal: floating mx-3 mb-3 card → flush bottom drawer
#     (mobile full-width, desktop centered max-w-4xl), top-only radius.
#   • Artifact mobile overlay: unified surface (0a0a0a, white/10 top
#     hairline, 28px top radius). No handle — no drag support (spec §2).
#   • BrowserApp's snap sheet is the simulated browser viewport, not an
#     app drawer — untouched (§8 unrelated).
# Count-checked.
# ════════════════════════════════════════════════════════════════════
import sys

def rep(path, old, new, want=1):
    s = open(path).read()
    n = s.count(old)
    if n != want:
        print(f'FAIL {path}: {n} (want {want}) :: {old[:70]}')
        sys.exit(1)
    open(path, 'w').write(s.replace(old, new))

C = 'app/chat/ChatClient.jsx'
G = 'components/GlobalCodeRunner.jsx'

# ── A. AI Settings sheet ──
rep(C, 'className="fixed inset-0 z-[60] bg-black/60"',
       'className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-[2px]"')
rep(C, 'className="absolute bottom-0 left-0 right-0 h-[92vh] bg-[#0a0a0a] rounded-t-[24px] flex flex-col overflow-hidden animate-slide-up"',
       'className="absolute bottom-0 left-0 right-0 h-[92vh] bg-[#0a0a0a] border-t border-white/10 rounded-t-[28px] flex flex-col overflow-hidden animate-slide-up"')
# safe-area: the drawer connects to the device bottom edge; keep content clear
# of the home indicator (style prop — the sheet has no bottom padding today)
rep(C, """            className="absolute bottom-0 left-0 right-0 h-[92vh] bg-[#0a0a0a] border-t border-white/10 rounded-t-[28px] flex flex-col overflow-hidden animate-slide-up"
            onClick={e => e.stopPropagation()}""",
       """            className="absolute bottom-0 left-0 right-0 h-[92vh] bg-[#0a0a0a] border-t border-white/10 rounded-t-[28px] flex flex-col overflow-hidden animate-slide-up"
            style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
            onClick={e => e.stopPropagation()}""")

# ── B. Focus/Pro/Model menu cards: one continuous surface ──
rep(C, """          background: #111111;
          border: 1px solid #262626;
          border-bottom: 0;
          border-radius: 24px 24px 0 0;
          box-shadow: 0 -12px 48px rgba(0,0,0,0.6);""",
       """          background: #111111;
          border-top: 1px solid rgba(255,255,255,0.08);
          border-left: 0;
          border-right: 0;
          border-bottom: 0;
          border-radius: 28px 28px 0 0;
          box-shadow: 0 -8px 40px rgba(0,0,0,0.55);""")

# ── C. Live Terminal: floating card → flush drawer ──
rep(G, 'className="mx-auto max-w-4xl mx-3 sm:mx-auto mb-3 rounded-2xl overflow-hidden border border-[#2a2a2a]"',
       'className="mx-auto w-full max-w-4xl rounded-t-[28px] overflow-hidden border-t border-white/10"')
rep(G, "style={{ background: '#0d0d0d', boxShadow: '0 -12px 48px rgba(0,0,0,0.6), 0 0 0 1px rgba(255,255,255,0.02)' }}",
       "style={{ background: '#0d0d0d', boxShadow: '0 -8px 40px rgba(0,0,0,0.55)' }}")

# ── D. Artifact mobile overlay ──
rep(C, '<div className="absolute inset-x-0 bottom-0 top-12 bg-[#0f0f0f] border-t border-[#181818] rounded-t-2xl overflow-hidden">',
       '<div className="absolute inset-x-0 bottom-0 top-12 bg-[#0a0a0a] border-t border-white/10 rounded-t-[28px] overflow-hidden">')

print('OK v5.35.0 drawer treatment applied')
