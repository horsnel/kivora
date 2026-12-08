#!/usr/bin/env node
// ════════════════════════════════════════════════════════════════════
// test_v5350_sheet.mjs — sheet language suite. v5.35.0 made the sheets
// edge-to-edge drawers; v5.36.0 (Kivora Ghost Sheet) deliberately
// supersedes that visual language: handles gone, card surfaces gone,
// top borders/radius gone — content emerges over a dimmed, subtly
// blurred backdrop. Pins follow the release; functionality pins kept.
// ════════════════════════════════════════════════════════════════════
import { readFileSync } from 'fs'

let pass = 0, fail = 0
const failures = []
const ok = (c, name) => { if (c) pass++; else { fail++; failures.push(name); console.error('  ✗', name) } }
const read = (p) => readFileSync(`/home/z/my-project/kivora/${p}`, 'utf8')

const C = read('app/chat/ChatClient.jsx')
const G = read('components/GlobalCodeRunner.jsx')
const B = read('components/BrowserApp.jsx')
const W = read('components/workspace/WorkspaceShell.jsx')

console.log('── §1 Ghost: the drawer itself is invisible ──')
ok(C.includes('className="absolute bottom-0 left-0 right-0 h-[92vh] flex flex-col overflow-hidden"'), 'settings sheet: transparent container, flush bottom, no card surface')
ok(!C.includes('h-[92vh] bg-[#0a0a0a]'), 'settings sheet: no drawer background')
ok(!C.includes('rounded-t-[28px]') && !C.includes('rounded-t-[24px]'), 'no rounded sheet containers anywhere in ChatClient')
ok(!G.includes('rounded-t-[28px]') && !G.includes('rounded-t-2xl overflow-hidden border-t'), 'terminal: no card chrome')
ok(!B.includes('rounded-t-2xl bg-[#131313]'), 'browser drawers: no drawer card')
ok(W.includes('bg-[#0c0c0c]') && W.includes('rounded-none sm:rounded-3xl') && W.includes('sm:border sm:border-white/5'), 'workspace: full-screen overlay on mobile, rounded-3xl border-white/5 card on desktop (v5.48)')
ok(!C.includes('border-radius: 28px 28px 0 0') && !C.includes('border-radius: 24px 24px 0 0'), 'menu card CSS: no radius')
ok(C.includes('background: transparent;\n          border: 0;\n          box-shadow: none;'), 'menu card CSS: transparent, borderless, shadow-free')

console.log('── §2 No drag handles remain ──')
ok(!C.includes('w-10 h-1 rounded-full bg-[#444]'), 'settings handle element removed')
ok(!C.includes('chat-dd-handle'), 'menu handle element + CSS removed')
ok(C.includes('onPointerDown={e => settingsDragControls.start(e)}') && C.includes('cursor-grab'), 'drag survives: the settings header drives it (functional, not decorative)')

console.log('── §3 Backdrop: dark + subtle blur everywhere ──')
ok(C.includes('fixed inset-0 z-[60] bg-black/60 backdrop-blur-[2px]'), 'settings backdrop: dark + 2px blur')
ok((C.match(/className="chat-sheet-backdrop"/g) || []).length === 5, 'all five menus gained the Ghost backdrop element (v5.48: Add Context; v5.51: Memory Summary'ontext joined)')
ok(C.includes('backdrop-filter: blur(2px);') && C.includes('.chat-sheet-backdrop {'), 'menu backdrop CSS: fixed, dimmed, subtle blur, fade transition')
ok(C.includes("z-index: 9996;") && C.includes('z-index: 9997;'), 'stacking: backdrop below sheet wrapper (content above backdrop)')
ok(B.includes('bg-black/60 backdrop-blur-[2px]'), 'browser drawers: backdrop dimmed + subtle blur')
ok(W.includes('bg-black/65 backdrop-blur-[2px]'), 'workspace backdrop: dimmed + subtle blur')

console.log('── §4 Monochrome tiles, restrained selection ──')
ok((C.match(/style={{ background: '#1a1a1a' }}/g) || []).length === 3, 'model/focus/pro tiles: neutral dark surface ×3')
ok(!C.includes('style={{ background: m.tint }}'), 'no per-item tint backgrounds in the sheets')
ok(C.includes('.chat-dd-tile-active') && C.includes('chat-dd-badge'), 'selection: white ring + small check badge preserved (restrained)')
ok(C.includes("color: #ffffff;\n          position: relative;"), 'tile icons monochrome white (existing treatment)')

console.log('── §5 Animation: one system for the settings sheet ──')
ok(C.includes("exit={{ y: '110%' }}") && C.includes("initial={{ y: '100%' }}") && C.includes("animate={{ y: 0 }}"), 'settings: slide up in, slide down out (no bounce)')
ok(C.includes('exit={{ opacity: 0 }}') && C.includes('initial={{ opacity: 0 }}'), 'backdrop fades in/out with the sheet')
ok(C.includes('duration: 0.3, ease: [0, 0, 0.2, 1]'), 'restrained easing (material decelerate, no bounce)')
ok(G.includes("style={{ transform: open ? 'translateY(0)' : 'translateY(110%)'"), 'terminal: slide-up transform intact')

console.log('── §6 Dismissal + interaction preserved ──')
ok(C.includes('onClick={() => { setSettingsOpen(false); settingsReset() }}'), 'settings: backdrop tap dismisses')
ok(C.includes('info.offset.y > 110 || info.velocity.y > 700'), 'settings: swipe-to-dismiss thresholds intact')
ok((C.match(/if \(e\.key === 'Escape'\) setFocusDropdownOpen\(false\)/g) || []).length === 1 && (C.match(/if \(e\.key === 'Escape'\) setProTypeDropdownOpen\(false\)/g) || []).length === 1 && (C.match(/if \(e\.key === 'Escape'\) setModelChipDropdownOpen\(false\)/g) || []).length === 1, '§6 Escape dismissal added to all three menus')
ok(C.includes("onClick={() => setFocusDropdownOpen(false)}") && C.includes("onClick={() => setModelChipDropdownOpen(false)}") && C.includes("onClick={() => setProTypeDropdownOpen(false)}"), 'menu backdrops tap-dismiss')
ok(C.includes("e.target.closest('.chat-sheet-wrap"), 'menus: outside-click dismissal intact')
ok(B.includes('onClick={() => setDrawer(null)}'), 'browser drawers dismiss')

console.log('── §7 Content + functionality preserved ──')
ok(C.includes('chat-dd-grid') && C.includes('FOCUS_MODES.map') && C.includes('ALL_MODELS.map') && C.includes('PRO_MODES.map'), 'menu content structure intact (focus/model/pro)')
ok(C.includes("t('chat.dd.reset')") || C.includes('chat.dd.reset'), 'focus Reset action present')
ok(C.includes('chat-dd-actions') && C.includes('chat-dd-action-circle'), 'menu action bars (reset/done circles) intact')
ok(C.includes("style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}"), 'settings: mobile safe-area respected')
ok(C.includes("padding: 18px 20px calc(22px + env(safe-area-inset-bottom));"), 'menus: safe-area padding baked into the card')
ok(G.includes('rounded-2xl overflow-hidden bg-[#0d0d0d]') && G.includes('ghost-sheet') && G.includes('XTerminal'), 'terminal: Ghost Sheet + neutral xterm surface (v5.41)')
ok(G.includes('onClick={close}') || G.includes('const close'), 'terminal close preserved')
ok(W.includes('WorkspaceShell') || W.includes('ws.'), 'workspace shell intact')
ok(C.includes('ArtifactViewer'), 'artifact viewer intact')
ok(C.includes('text-red-500') && C.includes('#dc2626'), 'brand red untouched')
ok(C.includes("settingsPush('usage')") || C.includes('settingsPush'), 'settings navigation intact')
ok(C.includes('if (chatHistoryOn && user && supabasePublic) {'), 'history gates intact')
ok(B.includes("snap === 'full' && !dragging") && B.includes('onHandlePointerDown') && !B.includes('border-t-2'), 'BrowserApp: snap physics + drag intact, ghost chrome (v5.41)')

console.log(`\n═══ RESULT: ${pass} passed, ${fail} failed ═══`)
if (fail) { console.log('FAILED:', failures.join(' | ')); process.exit(1) }
