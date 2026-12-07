#!/usr/bin/env node
// ════════════════════════════════════════════════════════════════════
// test_v5410_design_system.mjs — Global UI Design System: 80/20
// borderless philosophy, Ghost Sheet foundation, borderless pops/slide-ins,
// canonical dialog shells, geometry scale, COLOUR PRESERVATION.
// ════════════════════════════════════════════════════════════════════
import { readFileSync, existsSync } from 'fs'
const R = '/home/z/my-project/kivora/'
let pass = 0, fail = 0
const failures = []
const ok = (c, name) => { if (c) pass++; else { fail++; failures.push(name); console.error('  ✗', name) } }
const read = p => readFileSync(R + p, 'utf8')
const G = read('app/globals.css'), CR = read('components/GlobalCodeRunner.jsx'),
  B = read('components/BrowserApp.jsx'), CC = read('app/chat/ChatClient.jsx'),
  CD = read('components/ConfirmDialog.jsx'), WT = read('components/workspace/WorkspaceTasks.jsx'),
  WP = read('components/workspace/WorkspaceProjects.jsx'), D = read('app/dashboard/page.jsx')

console.log('── §1 System tokens in globals.css ──')
ok(G.includes('.ghost-sheet-backdrop') && G.includes('.ghost-sheet') && G.includes('.ghost-enter-shadow-left') && G.includes('.ghost-enter-shadow-right'), 'Ghost Sheet + drawer shadow tokens defined')
ok(G.includes('env(safe-area-inset-bottom)') && G.includes('blur(2px)'), 'safe-area padding + dimmed/blurred backdrop in tokens')
ok(!G.includes('.animate-slide-up-sheet') && !G.includes('.settings-sheet-content') && !G.includes('.card-compact') && !G.includes('.card-static'), 'dead overlay/card CSS removed')
ok(G.includes('.animate-slide-up { animation: slideUp'), 'live .animate-slide-up (InstallPrompt) preserved')

console.log('── §2 Ghost Sheet: Live Terminal drawer ──')
ok(CR.includes('bg-black/60 backdrop-blur-[2px]') && CR.includes('ghost-sheet'), 'CodeRunner = ghost backdrop + transparent container')
ok(CR.includes('rounded-2xl overflow-hidden bg-[#0d0d0d]'), 'terminal body = the one neutral item surface')
ok(!CR.includes("style={{ background: '#0d0d0d' }}") && !CR.includes('border-b border-[#222] bg-[#111]'), 'solid card chrome gone')
ok(CR.includes("kivora:code-exec-start', onStart") && CR.includes('onClick={close}'), 'exec events + close preserved')
ok(CR.includes('<>') && CR.includes('</>'), 'fragment wrapper (backdrop sibling) valid')

console.log('── §3 Ghost Sheet: Browser (behaviour invariants intact) ──')
ok(!B.includes('border-t-2') && !B.includes('rounded-t-2xl') && !B.includes('rounded-t-none'), 'browser sheet: no card border/radius')
ok(!B.includes('w-12 h-1.5'), 'visible drag-handle pill removed')
ok(B.includes('role="separator"') && B.includes('onPointerDown={onHandlePointerDown}') && B.includes('onKeyDown={onHandleKeyDown}') && B.includes('onDoubleClick={onHandleDoubleClick}'), 'drag pipeline + keyboard + double-tap intact')
ok(B.includes('inert={open ? undefined : true}') && B.includes('env(safe-area-inset-top)') && B.includes('pb-[env(safe-area-inset-bottom)]'), 'keep-alive gating + safe areas intact')
ok(B.includes('shadow-[0_-8px_32px_rgba(0,0,0,0.45)]'), 'restrained sheet lift replaces heavy shadow')
ok((B.match(/#FF3366/g) || []).length >= 10, `HUSH pink-red identity preserved (${(B.match(/#FF3366/g) || []).length} uses)`)
ok(B.includes('bg-black/60 backdrop-blur-[2px]') && !B.includes('justify-between px-5 pt-4 pb-3 border-b'), 'inner drawers: dimmed backdrop kept, ghost header')
ok(B.includes('bg-[#FF3366]/15 border-[#FF3366]/40'), 'AI action selected state (bordered, load-bearing) intact')

console.log('── §4 Workspace: ghost mobile / dialog desktop ──')
ok(WT.includes('sm:bg-[#141414] sm:border sm:border-[#2a2a2a] sm:rounded-2xl') && WP.includes('sm:bg-[#141414] sm:border sm:border-[#2a2a2a] sm:rounded-2xl'), 'editors: mobile ghost, desktop structured dialog')
ok(WT.includes('bg-black/70 backdrop-blur-[2px]') && WP.includes('bg-black/70 backdrop-blur-[2px]'), 'dimmed + blurred backdrop')
ok(read('components/workspace/WorkspaceFiles.jsx').includes('rounded-2xl p-5 shadow-2xl shadow-black/60') && read('components/workspace/WorkspaceDocuments.jsx').includes('rounded-2xl p-5 shadow-2xl shadow-black/60'), 'confirm dialogs: standard padding tier')

console.log('── §5 Pop cards: borderless, elevation-led ──')
ok(CC.includes('hush-pop fixed z-[999] w-[224px] bg-[#141414] border border-[#262626] rounded-xl shadow-2xl overflow-hidden'), 'bubble action card = Currency DNA surface (v5.42)')
ok(CC.includes('fixed z-[999] w-80 bg-[#1e1e1e] rounded-xl p-4 shadow-2xl'), 'quota card borderless')
ok(read('components/OutputMenu.jsx').includes('w-48 bg-[#141414] border border-[#262626] rounded-xl shadow-2xl py-1'), 'OutputMenu = Currency DNA surface (v5.43 w-48, headerless)')
ok(read('components/Select.jsx').includes('bg-[#1a1a1a] rounded-xl overflow-hidden shadow-2xl'), 'Select borderless')
ok(read('app/research/page.jsx').includes('hush-pop fixed z-[999] min-w-[148px] bg-[#141414] border border-[#262626] rounded-xl shadow-2xl'), 'research action card = Currency DNA surface (v5.42)')
ok(read('components/VoiceSettings.jsx').includes('ghost-enter-shadow-right') && !read('components/VoiceSettings.jsx').includes('border border-[var(--border)] shadow-xl z-10'), 'voice drawer shadow-edge + selects borderless')
ok(read('components/InstallPrompt.jsx').includes('bg-[#141414] rounded-2xl shadow-2xl p-4'), 'install prompt borderless')

console.log('── §6 Slide-in menus: borderless, edge shadow, spec widths ──')
ok(!CC.includes('border-r border-[#181818]') && CC.includes('ghost-enter-shadow-left'), 'chat history drawer borderless + edge shadow')
ok(!read('components/Navbar.jsx').includes('border-r border-[#181818]') && read('components/Navbar.jsx').includes('w-[84%] max-w-[400px] lg:w-60'), 'navbar drawer borderless, mobile 80-88% spec width')
ok(read('components/Navbar.jsx').includes('bg-black/50 backdrop-blur-sm'), 'drawer backdrop dimmed+blurred')

console.log('── §7 Dialogs: canonical shell (ConfirmDialog = reference) ──')
ok(CD.includes('w-full max-w-[320px] bg-[#141414] rounded-2xl p-4 shadow-[0_24px_64px_rgba(0,0,0,0.6)]'), 'ConfirmDialog reference shell — v5.50 compact seamless (untouched')
ok(D.includes('bg-[#141414] border border-[#2a2a2a] rounded-2xl w-full max-w-lg'), 'goal modal → canonical shell')
ok(CC.includes('bg-[#141414] border border-[#2a2a2a] rounded-2xl p-6 sm:p-8'), 'auth/upgrade dialog → canonical surface')
ok(read('app/colab/ColabClient.jsx').includes('border border-[#2a2a2a] rounded-2xl p-6'), 'colab dialog border token aligned')

console.log('── §8 Card geometry scale ──')
ok(read('app/community/page.jsx').includes('border border-white/[0.06] rounded-2xl p-6 mb-4'), 'community post card: standard radius (matches article view)')
ok(read('app/study/StudyClient.jsx').includes('bg-[#141414] rounded-2xl p-6'), 'study large card: 16px/24px tier')
ok(D.includes('flex gap-1 bg-[#141414] border border-[#262626] p-1 rounded-xl'), 'dashboard range selector: small tier 12px')

console.log('── §9 Colour preservation (no global recolour) ──')
ok(CD.includes('bg-red-500'), 'destructive confirm red-500 (v5.38 reference) intact')
ok(read('components/browser/BrowserProvider.jsx') !== '' && (CC.match(/#FF3366/g) || []).length >= 4, 'image-gen HUSH identity in chat intact')
ok(D.includes("dot: 'bg-pink-400'") && D.includes("text: 'text-pink-400'"), 'ReelPen pink identity untouched')
ok(read('app/profile/page.jsx').includes('border border-red-900/30 rounded-3xl p-6'), 'profile danger zone treatment untouched')
ok(read('app/profile/page.jsx').includes('bg-red-950/30 border border-red-900/40 hover:bg-red-950/50 text-red-400'), 'profile delete-account dark burgundy/coral treatment intact')
ok(read('app/globals.css').includes('--red: #dc2626') && read('app/globals.css').includes('--purple: #a855f7'), 'root palette variables untouched')

console.log('── §10 Config dedup ──')
ok(!existsSync(R + 'tailwind.config.ts') && existsSync(R + 'tailwind.config.js'), 'stale tailwind .ts removed, active .js kept')
ok(!existsSync(R + 'postcss.config.mjs') && existsSync(R + 'postcss.config.js'), 'conflicting postcss .mjs removed, active .js kept')

console.log(`\n═══ RESULT: ${pass} passed, ${fail} failed ═══`)
if (fail) { console.log('FAILED:', failures.join(' | ')); process.exit(1) }
