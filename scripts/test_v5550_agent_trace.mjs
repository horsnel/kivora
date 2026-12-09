#!/usr/bin/env node
// ════════════════════════════════════════════════════════════════════
// test_v5550_agent_trace.mjs — v5.55.0: the Kivora Agent Workflow
// standalone design extracted into <KivoraAgentTrace /> and integrated
// into the chat page, driven by REAL /api/chat stream events (no
// hardcoded durations/counts). State preview panel is dev-only.
// ════════════════════════════════════════════════════════════════════
import { readFileSync, existsSync } from 'fs'

let pass = 0, fail = 0
const failures = []
const ok = (c, name) => { if (c) pass++; else { fail++; failures.push(name); console.error('  ✗', name) } }
const read = (p) => readFileSync(`/home/z/my-project/kivora/${p}`, 'utf8')

const CCOMP = read('app/chat/components/KivoraAgentTrace.jsx')
const CC = read('app/chat/ChatClient.jsx')

// ── extraction fidelity ──
ok(existsSync('/home/z/my-project/kivora/app/chat/components/KivoraAgentTrace.jsx'), 'component file exists (app/chat/components/)')
ok(CCOMP.includes('--bg:#050505') && CCOMP.includes('--red:#f87171') && CCOMP.includes('--wash:rgba(248,113,113,.15)'), 'exact CSS variables from the standalone file')
ok(CCOMP.includes('M39 137 L90 19 L151 137'), 'Kivora Triangle disclosure path')
ok(CCOMP.includes('border-left:1px solid var(--line)') && CCOMP.includes('.kv-trace .section.open .body{display:block}'), 'border-left document outline + disclosure body')
ok(CCOMP.includes('typing-cursor') && CCOMP.includes('@keyframes kv-blink'), 'live typing cursor + blink animation')
ok(CCOMP.includes('AGENT ACTIVITY') && CCOMP.includes('Kivora AI'), 'eyebrow + brand footer carried over')

// ── dev-only state preview panel ──
ok(CCOMP.includes("process.env.NODE_ENV === 'development'"), 'state preview panel gated behind NODE_ENV === development')
ok(CCOMP.includes('Workflow state preview') && CCOMP.includes('data-state={k}'), 'state bar with the 4-state switch (dev only)')

// ── data contract: real data, nothing hardcoded ──
ok(CCOMP.includes('startTime') && CCOMP.includes('endTime') && CCOMP.includes('toolsUsed') && CCOMP.includes("sections.thoughts"), 'contract fields (status/startTime/endTime/toolsUsed/sections)')
ok(CCOMP.includes("((d.endTime || Date.now()) - d.startTime) / 1000"), 'duration computed from real timestamps')
ok(!CCOMP.includes('Ran for 42 seconds') && !CCOMP.includes('Used 4 tools'), 'no hardcoded run meta from the mockup')
ok(CCOMP.includes("['working', 'completed', 'approval', 'failed'].includes(d.status)"), 'status contract: working | completed | approval | failed')

// ── chat integration: real event stream → trace ──
ok(CC.includes("import KivoraAgentTrace from './components/KivoraAgentTrace'"), 'ChatClient imports the component')
ok(CC.includes('traceRef.current = { status: \'working\', startTime: Date.now()'), 'fresh collector per turn in send()')
ok(CC.includes('_thoughtsBuf'), 'reasoning events → Thoughts buffer')
ok(CC.includes('t.toolsUsed += 1') && CC.includes("status: 'active'"), 'status start → active action + toolsUsed++')
ok(CC.includes("evt.tool !== 'compose'"), 'compose (reply pipeline) never counts as an agent action')
ok(CC.includes('exec-${LANG_NAMES[evt.language_id]'), 'status exec → real code into Files changed (typing viewer)')
ok(CC.includes('act.status = okDone ? \'completed\' : \'failed\''), 'status done → action completes/fails with output')
ok(CC.includes('msg.trace = {'), 'applyChatMeta stamps the persisted msg.trace')
ok(CC.includes('<KivoraAgentTrace data={traceFor(msg, isStreamingRow)} onRetry={() => rerunFrom(i)} />'), 'trace mounted in the message render with real retry')
ok((CC.match(/!traceFor\(msg, isStreamingRow\)/g) || []).length === 2, 'trace supersedes Reasoning block + task board when present')

console.log(`\n═══ RESULT: ${pass} passed, ${fail} failed ═══`)
if (fail > 0) { failures.forEach(f => console.log('FAILED:', f)); process.exit(1) }
