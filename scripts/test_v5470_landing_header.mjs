#!/usr/bin/env node
// ════════════════════════════════════════════════════════════════════
// test_v5470_landing_header.mjs — landing header overlap fix:
// sticky in-flow header, always-legible blurred bg, pt-8 hero, 40px hero.
// ════════════════════════════════════════════════════════════════════
import { readFileSync } from 'fs'
const P = readFileSync('/home/z/my-project/kivora/app/page.jsx', 'utf8')
let pass = 0, fail = 0
const failures = []
const ok = (c, name) => { if (c) pass++; else { fail++; failures.push(name); console.error('  ✗', name) } }

console.log('── v5.47 landing header ──')
ok(P.includes('sticky top-0 left-0 right-0 z-30 px-4 py-4 transition-all duration-300 bg-[#050505]/90 backdrop-blur-md'), 'header: sticky top-0, px-4 py-4, bg-[#050505]/90 backdrop-blur-md')
ok(P.includes("${scrolled ? 'border-b border-[#1a1a1a]/60' : 'border-b border-transparent'}"), 'border only differentiates scrolled state')
ok(!P.includes('fixed top-0 left-0 right-0 z-30'), 'old fixed header gone')
ok(!P.includes('bg-transparent border-b border-transparent'), 'transparent-at-rest header gone (overlap cause)')
ok(!P.includes('px-4 sm:px-6 h-12 sm:h-14'), 'inner fixed-height + double padding gone')
ok(P.includes('<section className="relative pt-8 min-h-[85vh]'), 'hero section: pt-8 pushes content below header')
ok(P.includes('text-[40px] sm:text-[56px] md:text-[72px] font-extrabold'), 'hero text: 40px mobile, stepped ladder up')
ok(!P.includes('clamp(2.5rem,8vw,5rem)'), 'old hero clamp gone')
ok(P.includes('Sticky top bar with logo (v5.47'), 'comment updated to sticky reality')

console.log(`\n═══ RESULT: ${pass} passed, ${fail} failed ═══`)
if (fail) { console.log('FAILED:', failures.join(' | ')); process.exit(1) }
