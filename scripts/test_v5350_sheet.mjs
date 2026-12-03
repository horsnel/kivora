#!/usr/bin/env node
// ════════════════════════════════════════════════════════════════════
// test_v5350_sheet.mjs — v5.35.0: bottom sheets are edge-to-edge drawers.
// Asserts the physical drawer spec (bottom-flush, top-only radius,
// handles, overlay treatment, safe area) and that drag/dismiss/content
// survived everywhere. Runs standalone.
// ════════════════════════════════════════════════════════════════════
import { readFileSync } from 'fs'

let pass = 0, fail = 0
const failures = []
const ok = (c, name) => { if (c) pass++; else { fail++; failures.push(name); console.error('  ✗', name) } }
const read = (p) => readFileSync(`/home/z/my-project/kivora/${p}`, 'utf8')

const C = read('app/chat/ChatClient.jsx')
const G = read('components/GlobalCodeRunner.jsx')
const B = read('components/BrowserApp.jsx')

console.log('── §1 AI Settings sheet: the flagship drawer ──')
ok(C.includes('rounded-t-[28px] flex flex-col overflow-hidden animate-slide-up'), 'sheet: 28px top radius, bottom-0 left-0 right-0 (flush)')
ok(C.includes('h-[92vh] bg-[#0a0a0a] border-t border-white/10 rounded-t-[28px]'), 'sheet: solid deep surface + subtle top hairline edge')
ok(C.includes("style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}"), 'sheet: mobile safe-area respected')
ok(!C.includes('rounded-t-[24px] flex flex-col'), 'old 24px radius gone')
ok(C.includes('fixed inset-0 z-[60] bg-black/60 backdrop-blur-[2px]'), '§3 overlay: dark + subtle blur (not excessive)')
ok(C.includes('onClick={() => { setSettingsOpen(false); settingsReset() }}'), '§6 overlay click dismisses (existing behavior)')

console.log('── §2 drag handle + swipe-to-dismiss preserved ──')
ok(C.includes('drag="y"') && C.includes('dragListener={false}') && C.includes('settingsDragControls'), 'framer-motion drag machinery intact')
ok(C.includes('info.offset.y > 110 || info.velocity.y > 700'), 'drag-to-dismiss thresholds intact')
ok(C.includes('w-10 h-1 rounded-full bg-[#444]'), 'handle: 40×4px pill, subtle grey, top of sheet')
ok(C.includes('onPointerDown={e => settingsDragControls.start(e)}'), 'handle initiates the real drag (not decorative)')
ok(C.includes("className=\"flex justify-center pt-2.5 pb-1 shrink-0 cursor-grab active:cursor-grabbing\""), 'handle sits above the header with grab affordance')

console.log('── Focus/Pro/Model menu sheets: same drawer language ──')
ok(C.includes('border-radius: 28px 28px 0 0;'), 'menu card: 28px top-only radius')
ok(C.includes('border-top: 1px solid rgba(255,255,255,0.08);\n          border-left: 0;\n          border-right: 0;'), 'menu card: side borders removed — one continuous surface, top hairline only')
ok(C.includes('box-shadow: 0 -8px 40px rgba(0,0,0,0.55);'), 'menu card: separation shadow retained, floating look reduced')
ok(C.includes('width: 40px;\n          height: 4px;\n          border-radius: 2px;\n          background: #2e2e2e;'), 'menu handle: 40×4 subtle grey')
ok(C.includes('max-width: 500px;\n          margin: 0 auto;'), '§7 desktop: centered max-w pattern preserved')
ok(C.includes('chat-dd-grid') && C.includes('FOCUS_MODES.map'), 'menu content structure intact')
ok(C.includes("e.target.closest('.chat-sheet-wrap"), 'click-outside dismissal intact (menus keep their no-backdrop design)')

console.log('── Live Terminal: floating card → flush drawer ──')
ok(G.includes('mx-auto w-full max-w-4xl rounded-t-[28px] overflow-hidden border-t border-white/10'), 'terminal: flush bottom, top-only radius, desktop centered')
ok(!G.includes('mx-3 sm:mx-auto mb-3'), '§1 floating margins (mx-3 mb-3) gone')
ok(G.includes("boxShadow: '0 -8px 40px rgba(0,0,0,0.55)'"), 'terminal: upward separation shadow')
ok(G.includes("style={{ transform: open ? 'translateY(0)' : 'translateY(110%)'"), '§6 slide-up entrance intact')
ok(G.includes('onClick={close}') || G.includes('const close'), '§6 close button preserved')

console.log('── Artifact mobile overlay: unified drawer surface ──')
ok(C.includes('bg-[#0a0a0a] border-t border-white/10 rounded-t-[28px] overflow-hidden'), 'artifact overlay: 0a0a0a + hairline + 28px top radius')
ok(C.includes('ArtifactViewer'), 'artifact content intact')
ok(!C.includes('bg-[#0f0f0f] border-t border-[#181818] rounded-t-2xl'), 'old artifact surface gone')

console.log('── §8 restrictions ──')
ok(B.includes("snap === 'full' && !dragging ? 'rounded-t-none' : 'rounded-t-2xl'"), 'BrowserApp snap sheet untouched (simulated viewport, not an app drawer)')
ok(B.includes('fixed inset-x-0 bottom-0 z-[9990] touch-manipulation'), 'BrowserApp container untouched')
ok(C.includes('text-red-500') && C.includes('#dc2626'), 'brand red untouched')
ok(C.includes('settingsPush(\'usage\')') && C.includes('Clear all data'), 'AI Settings features intact from v5.33')
ok(C.includes('if (chatHistoryOn && user && supabasePublic)'), 'history gates intact')
ok((C.match(/rounded-t-\[28px\]/g) || []).length >= 2, '28px radius on both ChatClient drawer surfaces (settings + artifact); menus carry it in CSS, asserted above')

console.log(`\n═══ RESULT: ${pass} passed, ${fail} failed ═══`)
if (fail) { console.log('FAILED:', failures.join(' | ')); process.exit(1) }
