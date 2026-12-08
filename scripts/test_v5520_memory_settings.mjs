#!/usr/bin/env node
// ════════════════════════════════════════════════════════════════════
// test_v5520_memory_settings.mjs — v5.52.0 re-architects the Memory
// Summary: it now lives INSIDE the Settings page (stack sub-page with
// back arrow + title bar). The 3-dot menu is a floating popover card
// (bg-[#141414] border-[#262626] rounded-xl shadow-2xl w-56, anchored
// top-right, NO blur); each row opens the existing Ghost Bottom Sheet
// with that action's content. The page is read-only: no input bar, no
// edit/add affordances (v5.51's bar and overlay are gone).
// ════════════════════════════════════════════════════════════════════
import { readFileSync } from 'fs'

let pass = 0, fail = 0
const failures = []
const ok = (c, name) => { if (c) pass++; else { fail++; failures.push(name); console.error('  ✗', name) } }
const read = (p) => readFileSync(`/home/z/my-project/kivora/${p}`, 'utf8')

const CC = read('app/chat/ChatClient.jsx')
const memBlock = CC.slice(CC.indexOf('v5.52.0: the memory page'), CC.indexOf('CHAT HISTORY — v5.33.0'))

// ── relocation: memory lives inside Settings ──
ok(CC.includes("settingsPush('memory')"), 'settings root pushes the memory sub-page')
ok(CC.includes("{settingsCurrentPage === 'memory' && 'Memory summary'}"), 'title bar shows Memory summary on the sub-page')
ok(!CC.includes('setMemOpen') && !CC.includes('aria-label="Memory summary"'), 'v5.51 overlay + sidebar trigger fully removed')
ok(CC.includes('{/* ══════ MEMORY SUMMARY — v5.52.0'), 'memory sub-page block present')

// ── page content (read-only) ──
ok(CC.includes('What Kivora remembers') && CC.includes('Updated just now'), 'large title + subtitle')
ok(CC.includes("{ id: 'about', label: 'About you' }") && CC.includes("{ id: 'project', label: 'Kivora Project' }") && CC.includes("{ id: 'workflow', label: 'Current Workflow' }"), 'three sections (About you / Kivora Project / Current Workflow)')
ok((CC.match(/text-\[14px\] text-gray-400 leading-relaxed/g) || []).length >= 1, 'section body text: text-[14px] text-gray-400')
// v5.53 — editing architecture restored; the bar stays conditional
ok(CC.includes("settingsCurrentPage === 'memory' && memMode"), 'v5.53: text bar gated to memory edit/add (hidden in view mode)')
ok(memBlock.includes('aria-label={`Edit ${sec.label}`}'), 'v5.53: per-section pencils restored (edit mode triggers — one template pencil per rendered section)')
ok(CC.includes('+ Add to memory'), "v5.53: '+ Add to memory' restored (add mode trigger)")

// ── popover card architecture (NOT a bottom sheet) ──
ok(CC.includes('w-56 bg-[#141414] border border-[#262626] rounded-xl shadow-2xl'), 'popover card: bg-[#141414] border-[#262626] rounded-xl shadow-2xl w-56')
ok(CC.includes('absolute right-0 top-9 z-20 w-56'), 'popover anchored top-right under the 3-dot trigger')
ok(CC.includes('{/* transparent click-catcher — no blur, no dim */}'), 'popover click-catcher has no blur/dim')

// ── menu rows: rigid w-6 icon grid + red disable row ──
ok((memBlock.match(/<span className="w-6 flex justify-start shrink-0">/g) || []).length === 3, 'three seamless rows on the w-6 icon grid (memory page block only)')
ok(CC.includes('>How memory works<') || CC.includes('How memory works</span>'), "row: How memory works (info)")
ok(CC.includes('Regenerate summary</span>') || CC.includes('>Regenerate summary<'), "row: Regenerate summary (refresh-cw)")
ok(/text-red-500 hover:bg-red-500\/10 transition-colors text-left/.test(CC) && CC.includes('Disable memory</span>'), 'Disable memory row: text-red-500 + hover:bg-red-500/10')

// ── per-action ghost bottom sheet ──
ok(CC.includes("openMemSheet('how')") && CC.includes("openMemSheet('regen')") && CC.includes("openMemSheet('disable')"), 'each row triggers its action sheet')
ok(CC.includes("memSheetAction === 'how'") && CC.includes("memSheetAction === 'regen'") && CC.includes("memSheetAction === 'disable'"), 'sheet content switches per action')
ok(CC.includes("useEffect(() => { if (memSheetOpen) setMemSheetMounted(true) }, [memSheetOpen]) // v5.51") || CC.includes('if (memSheetOpen) setMemSheetMounted(true)'), 'sheet latch retained')
const sheetIdx = CC.indexOf('v5.52.0 — Memory action Ghost Bottom Sheet')
const drawerIdx = CC.indexOf('settingsDragControls')
ok(sheetIdx > 0 && drawerIdx > 0 && sheetIdx > drawerIdx, 'action sheet mounted outside the settings drawer (fixed not trapped by drag transform)')
ok(CC.includes('<div className="chat-dd-title">How memory works</div>') && CC.includes('<div className="chat-dd-title">Regenerate summary</div>') && CC.includes('<div className="chat-dd-title">Disable memory</div>'), 'three action sheets titled via chat-dd-title')

console.log(`\n═══ RESULT: ${pass} passed, ${fail} failed ═══`)
if (fail > 0) { failures.forEach(f => console.log('FAILED:', f)); process.exit(1) }
