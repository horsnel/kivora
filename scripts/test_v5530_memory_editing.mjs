#!/usr/bin/env node
// ════════════════════════════════════════════════════════════════════
// test_v5530_memory_editing.mjs — v5.53.0 restores the editing
// architecture on the memory settings sub-page: per-section pencils
// (edit mode), '+ Add to memory' (add mode), and the bottom text bar
// that renders ONLY while the memory page is in edit/add — hidden in
// view mode. White circular send; Enter commits, Escape cancels.
// ════════════════════════════════════════════════════════════════════
import { readFileSync } from 'fs'

let pass = 0, fail = 0
const failures = []
const ok = (c, name) => { if (c) pass++; else { fail++; failures.push(name); console.error('  ✗', name) } }
const read = (p) => readFileSync(`/home/z/my-project/kivora/${p}`, 'utf8')

const CC = read('app/chat/ChatClient.jsx')
const memBlock = CC.slice(CC.indexOf('v5.52.0: the memory page'), CC.indexOf('CHAT HISTORY — v5.33.0'))

// ── states + commit logic ──
ok(CC.includes("const [memMode, setMemMode] = useState(null)") && CC.includes("const [memTarget, setMemTarget] = useState('about')") && CC.includes("const [memDraft, setMemDraft] = useState('')"), 'editing states restored (mode/target/draft)')
ok(CC.includes("memMode === 'edit' ? v : `${s[memTarget]} ${v}`"), 'commitMemBar: edit replaces, add appends')
ok(CC.includes('function commitMemBar()') && CC.includes('setMemMode(null)'), 'commitMemBar closes the mode after send')

// ── per-section pencils ──
ok((memBlock.match(/aria-label=\{`Edit \$\{sec\.label\}`\}/g) || []).length === 1, 'pencil per section header (template aria-label)')
ok(memBlock.includes("setMemDraft(memSections[sec.id])") && memBlock.includes("setMemMode('edit')"), 'pencil prefills the draft and opens edit mode')
ok(memBlock.includes('<IconEdit size={12} />'), 'pencil uses IconEdit (12px)')

// ── '+ Add to memory' ──
ok(memBlock.includes('+ Add to memory') && memBlock.includes("setMemMode('add')"), "'+ Add to memory' opens add mode with an empty draft")

// ── the conditional text bar ──
ok(CC.includes("settingsCurrentPage === 'memory' && memMode && (") || CC.includes("{settingsCurrentPage === 'memory' && memMode &&"), 'bar gated: memory page AND edit/add mode only')
ok(CC.includes("{memMode === 'edit' ? 'Editing' : 'Adding to'}"), 'bar caption: Editing / Adding to <section>')
ok(CC.includes("placeholder={memMode === 'edit' ? 'Rewrite what Kivora remembers…' : 'Add something for Kivora to remember…'}"), 'bar placeholder switches per mode')
ok(CC.includes('bg-white text-black') && CC.includes('aria-label="Send"'), 'white circular send button')
ok(CC.includes("if (e.key === 'Escape') { e.stopPropagation(); setMemMode(null); setMemDraft('') }"), 'Escape cancels without popping the settings stack')
ok(CC.includes("setMemMode(null); settingsPush('memory')"), 'pushing the memory page always lands in view mode')

console.log(`\n═══ RESULT: ${pass} passed, ${fail} failed ═══`)
if (fail > 0) { failures.forEach(f => console.log('FAILED:', f)); process.exit(1) }
