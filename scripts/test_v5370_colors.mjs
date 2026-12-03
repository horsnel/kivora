#!/usr/bin/env node
// ════════════════════════════════════════════════════════════════════
// test_v5370_colors.mjs — v5.37.0 global colour standardisation.
// FF3366 (AI/Creator pink-red) survives ONLY inside the protected
// Image Generation surfaces. Workspace/Browser accents → Research Red
// #f87171 (verified canonical: Research's own red-400 language).
// System Red #dc2626 → brand/primary/focus rings. Danger #ef4444 →
// destructive/warning. Neutrals → decorative accents.
// ════════════════════════════════════════════════════════════════════
import { readFileSync } from 'fs'
let pass = 0, fail = 0
const failures = []
const ok = (c, name) => { if (c) pass++; else { fail++; failures.push(name); console.error('  ✗', name) } }
const read = (p) => readFileSync(`/home/z/my-project/kivora/${p}`, 'utf8')
const ff = (s) => (s.match(/#ff3366|255, ?51, ?102/gi) || []).length

const C = read('app/chat/ChatClient.jsx')
const G = read('app/globals.css')
const R = read('app/research/page.jsx')
const B = read('components/BrowserApp.jsx')
const SP = read('components/browser/StartPage.jsx')
const DT = read('components/browser/DevToolsDock.jsx')
const PX = read('app/api/browser/proxy/route.js')
const W = (f) => read(`components/workspace/${f}.jsx`)
const ws = ['WorkspaceShell', 'WorkspaceHome', 'WorkspaceFiles', 'WorkspaceTasks', 'WorkspaceDocuments', 'WorkspaceProjects', 'WorkspacePlanner'].map(W)
const FP = read('components/workspace/FilePreview.jsx')
const TW = read('components/chat/TerminalWorkspace.jsx')
const CO = read('app/community/page.jsx')
const FT = read('components/FeedbackToast.jsx')
const NC = read('components/NoticeCard.jsx')
const CD = read('components/ConfirmDialog.jsx')
const OM = read('components/OutputMenu.jsx')

console.log('── §1 FF3366 removed outside the protected Image Generation card ──')
ok(ff(C) >= 7 && C.includes('image-gen-frame w-full max-w-md rounded-2xl p-[1px] bg-gradient-to-br from-[#FF3366]/45'), 'Image Gen card keeps #FF3366 (frame/icon/progress/image-reveal)')
ok(ff(B) === 0 && ff(SP) === 0 && ff(DT) === 0 && ff(PX) === 0, 'Browser: zero FF3366 left (app, start page, devtools, error page)')
ok(ws.every(f => ff(f) === 0) && ff(FP) === 0 && ff(TW) === 0, 'Workspace + terminal workspace: zero FF3366 left')
ok(ff(CO) === 0 && ff(FT) === 0 && ff(NC) === 0 && ff(CD) === 0 && ff(OM) === 0, 'community/feedback/notice/confirm/output: zero FF3366 left')
ok(ff(G) === 7, 'globals.css: only protected image-gen lines + 1 historical doc comment keep it')

console.log('── §2 Research Red is the Workspace/Browser contextual accent ──')
ok(ws.reduce((a, f) => a + (f.match(/f87171/g) || []).length, 0) >= 25, 'workspace: research red accents applied broadly')
ok((B.match(/f87171/g) || []).length >= 15 && (DT.match(/f87171/g) || []).length >= 7, 'BrowserApp + DevToolsDock: research red accents')
ok(B.includes('fill="#dc2626"') && SP.includes('stroke="#dc2626"'), 'browser K-mark + start-page glyph: System Red (brand)')
ok(SP.includes('text-[#dc2626]'), 'start-page wordmark: System Red')
ok(R.includes('border-[#f87171]/50'), 'research thumb hover: research red (#f87171 = red-400 hex)')
ok(G.includes('--research-red: #f87171;'), 'token added: --research-red documented for future use')

console.log('── §3 System Red / Danger Red roles ──')
ok(CD.includes('#ef4444') && CD.includes('hover:bg-[#dc2626]'), 'ConfirmDialog: danger red + danger hover')
ok(C.includes("bg-[#ef4444] text-caption text-white font-semibold hover:bg-[#dc2626]"), 'delete-session button: danger red')
ok(C.includes("bg-[#dc2626] text-caption text-white font-semibold hover:bg-[#b91c1c]"), 'rename modal confirm: system red primary')
ok(G.includes('outline: 2px solid #dc2626;'), 'focus-visible rings: System Red')
ok(CO.includes('linear-gradient(135deg, #dc2626, #ef4444)') && FT.includes('from-[#dc2626] to-[#ef4444]'), 'community badge + feedback toast: system red gradients')
ok(read('app/page.jsx').includes('from-[#dc2626] to-[#ef4444]'), 'landing hero: system red gradient')
ok(W('WorkspaceTasks').includes("urgent: '#ef4444'"), 'task urgent priority: danger red')
ok(W('WorkspaceHome').includes("#ef4444") && W('WorkspaceHome').includes("'#f59e0b'"), 'overdue = danger red, upcoming amber kept')

console.log('── §4 Neutral discipline ──')
ok(G.includes('rgba(255, 255, 255, 0.18)') && G.includes('#404040'), 'scrollbar hover + blockquote: neutral')
ok(C.includes('group-hover/thumb:border-white/25'), 'attachment thumb hover: neutral')
ok(OM.includes('hover:bg-white/[0.06]') && OM.includes('hover:border-white/25'), 'output menu hovers: neutral')
ok(C.includes("bg-white/[0.30]") && !C.includes('bg-[#FF3366]" style={{ width'), 'usage meter: neutral fill')
ok(NC.includes('bg-white/[0.06] border border-white/[0.10]'), 'notice icon chip: neutral')

console.log('── §5 Workspace tabs + folder icons (§E pins) ──')
ok(W('WorkspaceShell').includes("bg-[#f87171]/12 text-[#f87171]"), 'active Overview/nav tab: research red')
ok(W('WorkspaceShell').includes('stroke="#f87171"'), 'folder icon: research red')
ok(ws.every(f => f.includes('bg-[#f87171]')), 'workspace primary buttons: research red')
ok(!/hover:bg-\[#ff4d78\]|hover:bg-\[#e62e5c\]/.test(ws.join('') + B + C + CD), 'no pink hover variants left anywhere')

console.log('── §6 Reds inventory (unchanged roles) ──')
ok(G.includes('--red: #dc2626;') && G.includes('--accent-red: #ef4444;'), 'tokens intact: --red + --accent-red')
ok(G.includes('::selection { background: var(--red);'), 'selection: System Red intact')
ok(!G.includes('--red: #f87171'), 'System Red not overwritten by Research Red')

console.log(`\n═══ RESULT: ${pass} passed, ${fail} failed ═══`)
if (fail) { console.log('FAILED:', failures.join(' | ')); process.exit(1) }
