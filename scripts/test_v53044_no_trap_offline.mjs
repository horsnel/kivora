#!/usr/bin/env node
// ════════════════════════════════════════════════════════════════════
// test_v53044_no_trap_offline.mjs — v5.30.44: user request —
//   1. Remove the close X from the Settings root header.
//   2. Remove the X from the Coming Soon card's top-right corner
//      ("Got it" becomes the only dismissal).
//   3. Do NOT trap the user: swipe-down on the drag handle now closes
//      (new, real gesture via framer-motion dragControls); tap on the
//      dimmed backdrop and Escape already closed and are kept.
//   4. Offline page redesigned to mockup deepseek_html_20261129_4c5783
//      (minimal wifi-off screen) with the auto-recover logic preserved
//      and zero CDN dependencies (offline page must be self-contained).
//
// Collateral fix this required: .animate-slide-up dropped its `forwards`
// fill (keyframes end at the base state — visually identical) because a
// forwards animation would have permanently overridden the motion drag
// transform, dead-locking the swipe.
// ════════════════════════════════════════════════════════════════════
import { readFileSync } from 'fs'

let pass = 0, fail = 0
const ok = (label, cond) => {
  if (cond) { pass++; console.log(`  ✓ ${label}`) }
  else { fail++; console.log(`  ✗ ${label}`) }
}
const read = p => readFileSync(p, 'utf8')

const cc = read('app/chat/ChatClient.jsx')
const csp = read('components/ComingSoonPopup.jsx')
const css = read('app/globals.css')
const off = read('public/offline.html')
const sw = read('public/sw.js')
const retry = read('public/offline-retry.js')

// ── 1. settings root header: no close X ─────────────────────────────
console.log('── settings: no close X on root ──')
ok('circle Close BackButton removed (no variant="circle" close in settings header)', !/variant="circle"/.test(cc))
ok('sub-page back button kept (settingsPop navigation intact)', /settingsCurrentPage !== 'root' && \(\n                <BackButton\n                  onClick=\{settingsPop\}/.test(cc))
ok('Escape still fully closes at root (settingsOpen false + reset)', /if \(e.key === 'Escape'\) \{\n        if \(settingsStack.length > 1\) settingsPop\(\)\n        else \{ setSettingsOpen\(false\); settingsReset\(\) \}/.test(cc))
ok('dimmed backdrop tap still closes', cc.includes('className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-[2px]"') && cc.includes('onClick={() => { setSettingsOpen(false); settingsReset() }}'))

// ── 2. swipe-down-to-close (no trap) ────────────────────────────────
console.log('── swipe-down-to-close ──')
ok('sheet is motion.div with drag="y"', /<motion.div\n            drag="y"\n            dragListener=\{false\}\n            dragControls=\{settingsDragControls\}/.test(cc))
ok('drag starts ONLY from the handle (dragListener false + onPointerDown start + touchAction none)', /onPointerDown=\{e => settingsDragControls.start\(e\)\}/.test(cc) && /style=\{\{ touchAction: 'none' \}\}/.test(cc))
ok('fling/offset threshold dismisses (offset > 110 or velocity > 700)', /info.offset.y > 110 \|\| info.velocity.y > 700/.test(cc))
ok('v5.36 Ghost: the drag handle element is gone (header drives the drag)', !cc.includes('w-10 h-1 rounded-full bg-[#444]'))
ok('sheet closing tag balanced — conditional memory text bar sits above the panel close (v5.53)', /<\/AnimatePresence>\n            <\/div>\n\n            \{\/\* v5\.53\.0 — memory editing text bar[\s\S]*?\n          <\/motion\.div>\n        <\/motion\.div>\n      \)}\n      <\/AnimatePresence>/.test(cc))
ok('animate-slide-up: forwards fill removed (drag transform no longer dead-locked)', (() => { const line = (css.match(/\.animate-slide-up \{[^\n]*\}/) || [''])[0]; return line.includes('animation: slideUp 0.35s cubic-bezier(0.32, 0.72, 0, 1); }') && !line.includes('forwards') })())
ok('useDragControls imported', cc.includes("import { AnimatePresence, motion, useDragControls } from 'framer-motion'"))

// ── 3. Coming Soon card: no corner X ────────────────────────────────
console.log('── coming soon card ──')
ok('corner X removed (no aria-label="Close" / top-3 right-3 button)', !csp.includes('aria-label="Close"') && !csp.includes('top-3 right-3'))
ok('"Got it" button still dismisses (onClose)', /onClick=\{onClose\}[\s\S]{0,200}>\s*\n\s*Got it/.test(csp))
ok('popup overlay tap still closes', csp.includes("bg-black/60 backdrop-blur-sm\" onClick={onClose}"))
ok('card content intact (Coming Soon heading, red icon, feature line)', csp.includes('Coming Soon') && csp.includes('stroke="#ef4444"') && csp.includes('{feature || \'This feature\'} is currently in development'))

// ── 4. offline page per mockup ──────────────────────────────────────
console.log('── offline page ──')
ok('radial center glow on #050505 (mockup bg-texture)', off.includes('background-color: #050505') && off.includes('radial-gradient(circle at 50% 50%, #111 0%, #050505 60%)'))
ok('wifi-off glyph (exact mockup path), 40px, gray-600', off.includes('M18.364 5.636a9 9 0 010 12.728') && off.includes('.icon { width: 40px; height: 40px; color: #4b5563'))
ok('mockup copy: "No internet connection" + "Check your network and try again."', off.includes('<h1>No internet connection</h1>') && off.includes('<p>Check your network and try again.</p>'))
ok('Retry white pill (bg #fff, black text, rounded-full, active scale) — v5.30.55: id-based, wiring external', off.includes('<button id="retry" type="button">Retry</button>') && off.includes('background: #fff') && off.includes('border-radius: 9999px') && off.includes('transform: scale(0.95)') && off.includes('<script src="/offline-retry.js">'))
ok('auto-recover on `online` event preserved (moved to /offline-retry.js by v5.30.55 — CSP blocks inline scripts)', /addEventListener\('online', function \(\) \{ location\.reload\(\) \}\)/.test(retry))
ok('self-contained: no external requests (no CDN/script src/http links)', !/src="https?:/.test(off) && !/href="https?:/.test(off) && !/url\(https?:/.test(off))
ok('service worker still serves offline.html (wiring untouched)', sw.includes('offline.html'))

// ── 5. v5.30.43 redesign untouched ──────────────────────────────────
console.log('── regression guards ──')
ok('bento root page intact (hero + tiles + personalization)', cc.includes('bg-gradient-to-br from-[#1a1a1a] to-[#0a0a0a] border border-white/10 rounded-3xl p-5 shadow-2xl relative overflow-hidden mb-3') && cc.includes('Switch Model') && cc.includes('Personalization'))
ok('prompt sub-page editor intact (focus-within red)', cc.includes('focus-within:border-red-500/50'))

console.log(`\nRESULT: ${pass} passed, ${fail} failed`)
process.exit(fail > 0 ? 1 : 0)
