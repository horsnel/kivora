#!/usr/bin/env node
// ════════════════════════════════════════════════════════════════════
// test_v5540_icon_sizing.mjs — v5.54.0 icon sizing audit. The
// conversation-history pin/star indicators were 10px inline SVGs in a
// text-[14px] row — undersized and baseline-nudged. Now 14px (the row's
// text scale) with align-middle. Pins the sizing language: 20px nav
// rows, 14px menu/row glyphs, proportional ≤12px chips stay untouched.
// ════════════════════════════════════════════════════════════════════
import { readFileSync } from 'fs'

let pass = 0, fail = 0
const failures = []
const ok = (c, name) => { if (c) pass++; else { fail++; failures.push(name); console.error('  ✗', name) } }
const read = (p) => readFileSync(`/home/z/my-project/kivora/${p}`, 'utf8')

const CC = read('app/chat/ChatClient.jsx')

// ── the fix: pin/star at 14px, aligned, spaced ──
ok(/width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2\.5"[^>]*align-middle/.test(CC), 'pin indicator: 14px, align-middle')
ok(/width="14" height="14" viewBox="0 0 24 24" fill="currentColor" className="inline-block mr-1 align-middle/.test(CC), 'star indicator: 14px, align-middle, mr-1 kept')
ok(!CC.includes('width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"'), 'old 10px pin gone')
ok(!CC.includes('width="10" height="10" viewBox="0 0 24 24" fill="currentColor" className="inline-block mr-1 -mt-0.5'), 'old 10px baseline-nudged star gone')
ok(!CC.includes('-mt-0.5 text-gray-500'), 'no baseline nudge left on the row glyphs')

// ── the sizing language (no regressions) ──
ok(CC.includes('<IconSettings size={20} className="shrink-0" />'), 'nav rows keep 20px glyphs')
ok(CC.includes('<IconDotsHorizontal size={14} strokeWidth={2.2} />'), 'menu rows keep 14px glyphs (w-6 grid)')
ok(CC.includes('<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#ef4444"'), 'deploy-failed chip dot stays proportional (10px in a chip)')

console.log(`\n═══ RESULT: ${pass} passed, ${fail} failed ═══`)
if (fail > 0) { failures.forEach(f => console.log('FAILED:', f)); process.exit(1) }
