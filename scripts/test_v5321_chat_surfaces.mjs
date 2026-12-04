#!/usr/bin/env node
// ════════════════════════════════════════════════════════════════════
// test_v5321_chat_surfaces.mjs — v5.32.1: chat content blocks borderless,
// preservation rules (accent frames, composer, modals, nested headers).
// ════════════════════════════════════════════════════════════════════
import { readFileSync } from 'fs'

let pass = 0, fail = 0
const failures = []
const ok = (c, name) => { if (c) pass++; else { fail++; failures.push(name); console.error('  ✗', name) } }
const read = (p) => readFileSync(`/home/z/my-project/kivora/${p}`, 'utf8')

console.log('── chat content blocks ──')
const S = read('app/chat/ChatClient.jsx')
ok(!S.includes('bg-[#141414] border border-white/10 rounded-2xl'), 'old chat block dialect removed')
ok((S.match(/bg-\[#0c0c0c\] rounded-2xl/g) || []).length >= 3, 'reasoning, task board and artifact preview are borderless cards')
ok((S.match(/shadow-lg shadow-black\/40/g) || []).length >= 3, 'content shadow applied selectively')
ok(S.includes('px-4 py-2.5 bg-[#1a1a1a] flex items-center justify-between border-b border-white/5'), 'artifact preview keeps its nested header surface')
ok(!S.includes('bg-white/[0.04] text-[#e2e2e2] text-[14px] border'), 'user bubble borderless')
ok(S.includes('rounded-tr-sm'), 'user bubble tail radius kept')
ok(S.includes('image-gen-frame w-full max-w-md rounded-2xl p-[1px] bg-gradient-to-br'), 'image-gen accent frame untouched (brand)')
ok(S.includes('focus-within:border-red-500/50'), 'composer focus ring untouched (brand)')
ok(S.includes('bg-[#0a0a0a] border border-white/10 rounded-3xl p-1'), 'composer keeps its distinct action-surface shape')
ok(S.includes('border border-[#262626] rounded-2xl shadow-2xl max-w-md w-full p-6'), 'modals keep structural borders')
ok(S.includes('w-[224px] bg-[#1a1a1a] rounded-2xl shadow-[0_16px_48px_rgba(0,0,0,0.6)]'), 'popovers = borderless elevation-led pops (v5.41)')

console.log('── notice card ──')
const N = read('components/ChatNoticeCard.jsx')
ok(N.includes('bg-[#0c0c0c] rounded-2xl p-4 mt-1 max-w-full shadow-lg shadow-black/40'), 'notice card borderless + content shadow')
ok(!N.includes('border border-white/10'), 'no leftover outline')

console.log('── workspace shell consistency (v5.31 panels stay aligned) ──')
const W = read('components/workspace/WorkspaceShell.jsx')
ok(W.includes('border border-[#262626]') && W.includes('bg-[#0d0d0d]'), 'workspace shell keeps its established surface identity')

console.log(`\n═══ RESULT: ${pass} passed, ${fail} failed ═══`)
if (fail) { console.log('FAILED:', failures.join(' | ')); process.exit(1) }
