#!/usr/bin/env node
// ════════════════════════════════════════════════════════════════════
// test_v5560_fixes.mjs — v5.56.0: Explore icon color, sidebar header
// geometry (h-14 / w-6 / Kivora wordmark), Workspace refresh-loop fix.
// ════════════════════════════════════════════════════════════════════
import { readFileSync } from 'fs'

let pass = 0, fail = 0
const failures = []
const ok = (c, name) => { if (c) pass++; else { fail++; failures.push(name); console.error('  ✗', name) } }
const read = (p) => readFileSync(`/home/z/my-project/kivora/${p}`, 'utf8')

const CC = read('app/chat/ChatClient.jsx')
const NB = read('components/Navbar.jsx')
const WF = read('components/workspace/WorkspaceFiles.jsx')

// ── Bug 1: Explore icon color ──
ok(!CC.includes('<IconCompass size={20} className="shrink-0 text-red-400" />'), 'compass icon no longer hardcoded red')
ok((CC.match(/pathname === '\/explore'/g) || []).length >= 2, 'active state wired via pathname (link + icon)')
ok(CC.includes("pathname === '/explore' ? 'text-red-400' : 'text-gray-400 group-hover:text-white'"), 'icon gray-400 + hover:white; red only when active')
ok(CC.includes('`group flex items-center gap-2.5 px-4 py-2 rounded-none text-sm font-medium transition-colors'), 'Explore Link carries the group class')

// ── Bug 2: sidebar icon size & alignment ──
ok(CC.includes('h-14 px-4 shrink-0 flex items-center justify-between'), 'chat sidebar header: h-14 items-center justify-between px-4')
ok(CC.includes('w-6 h-6 bg-[#dc2626]') && !CC.includes('w-8 h-8 mb-3'), 'brand mark locked to w-6 h-6 (old 32px square gone)')
ok(CC.includes('Ki<span className="text-red-500">vora</span>'), 'Kivora wordmark beside the mark in the sidebar header')
ok(CC.includes('h-14 shrink-0 flex items-center justify-between px-[min(5vw,48px)]'), 'chat main top bar: h-14 (hexagon-plus shares the centerline)')
ok(NB.includes('h-14 px-3 shrink-0 flex items-center justify-between'), 'nav drawer logo header: same h-14 geometry')
ok(!NB.includes('px-3 pt-3 pb-2'), 'old pt/pb 64px header geometry gone')
ok(NB.includes('w-6 h-6 bg-[#dc2626]'), 'nav drawer mark locked to w-6 h-6')
ok((NB.match(/w-full h-14 flex items-center px-4/g) || []).length === 2 && !NB.includes('w-full h-12 flex items-center'), 'both mobile hamburger bars h-14')

// ── Bug 3: Workspace refresh loop ──
ok(CC.includes('const getAuthToken = useCallback'), 'stable getAuthToken callback')
ok(CC.includes("data?.session?.access_token || '' : ''), [user])"), 'getAuthToken deps: [user] only')
ok((CC.match(/getToken={getAuthToken}/g) || []).length === 2, 'both getToken props use the stable callback')
ok(!CC.includes('getToken={async'), 'no inline getToken arrows remain (loop source)')
ok(WF.includes('}, [getToken, workspace, scope, searchLive, starredOnly, trashMode])'), 'WorkspaceFiles load keeps its intentional deps')
ok(!WF.includes('setInterval'), 'WorkspaceFiles: no intervals')
ok(read('components/workspace/WorkspaceHome.jsx').includes('useEffect(() => { load() }, [load, refreshKey])'), 'WorkspaceHome fetch effect intentional')

// ── interval hygiene (user ask: check uncleared setInterval) ──
const wsDir = ['WorkspaceShell', 'WorkspaceTasks', 'WorkspaceDocuments', 'WorkspacePlanner', 'WorkspaceProjects', 'FilePreview']
ok(wsDir.every(f => !read(`components/workspace/${f}.jsx`).includes('setInterval')), 'no setInterval anywhere in workspace components')
ok(CC.includes('return () => clearInterval(t)'), 'ChatClient interval properly cleared')

console.log(`\n═══ RESULT: ${pass} passed, ${fail} failed ═══`)
if (fail > 0) { failures.forEach(f => console.log('FAILED:', f)); process.exit(1) }
