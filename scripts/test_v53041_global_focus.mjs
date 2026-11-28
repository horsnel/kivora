#!/usr/bin/env node
// ════════════════════════════════════════════════════════════════════
// test_v53041_global_focus.mjs — v5.30.41: text inputs never repaint on
// focus, anywhere. User: "i don't want it to change shape and border
// colour at all, only the research page and chat page sidebar should
// retain its border colour, the other pages should lose theirs."
//
// Root cause found (not a framework default): globals.css painted every
// focused input with a purple→red gradient (background-clip trick,
// !important) — which ALSO clobbered inputs with their own focus styles
// (the chat sidebar hub showed purple over its red classes) — plus a
// second purple→red ring on .kivora-input-wrap (explore, BrowserApp).
//
// Fix:
//   1. Both purple systems deleted.
//   2. Global reset: input/textarea/select focus-visible → outline:none,
//      box-shadow:none (!important — beats the v5.22 red outline pass).
//   3. Opt-in .custom-focus-red = soft red border + ring (/50), the
//      v5.30.40 mockup look. Applied ONLY to: chat sidebar hub input,
//      research dialogue input.
//   4. Per-page focus:border-* stripped (build ×3, colab, pricing,
//      Select, ArtifactViewer, DevToolsDock, chat system-prompt +
//      rename inputs). Research keeps its designed conic composer sweep
//      and the subtle folder-input grey (page-level retention).
//   5. Buttons/links keep their keyboard focus rings (a11y untouched).
// ════════════════════════════════════════════════════════════════════
import { readFileSync } from 'fs'

let pass = 0, fail = 0
const ok = (label, cond) => {
  if (cond) { pass++; console.log(`  ✓ ${label}`) }
  else { fail++; console.log(`  ✗ ${label}`) }
}
const read = p => readFileSync(p, 'utf8')

const css = read('app/globals.css')
const hub = read('components/SidebarSearchHub.jsx')
const rc = read('app/research/ResearchClient.jsx')
const cc = read('app/chat/ChatClient.jsx')

// ── 1. purple systems deleted ───────────────────────────────────────
console.log('── purple focus systems deleted ──')
ok('global input gradient rule gone (no background-clip trick on inputs)', !css.includes('background-clip: padding-box, border-box'))
ok('kivora-wrap gradient ring gone', !css.includes('.kivora-input-wrap:focus-within::before'))
ok('wrapper border-hiding side rules gone', !css.includes('.kivora-input-wrap:focus-within input'))
ok('wrapper positioning class kept (explore/BrowserApp JSX stays valid)', css.includes('.kivora-input-wrap {\n  position: relative;\n  isolation: isolate;\n}'))

// ── 2. global never-repaint reset ───────────────────────────────────
console.log('── global focus reset ──')
ok('inputs/textarea/select: outline + box-shadow killed on focus-visible', /input:focus-visible,\ntextarea:focus-visible,\nselect:focus-visible \{\n  outline: none !important;\n  box-shadow: none !important;\n\}/.test(css))
ok('opt-in .custom-focus-red = soft red border + ring (/50)', css.includes('.custom-focus-red:focus') && css.includes('border-color: rgba(239, 68, 68, 0.5) !important') && css.includes('box-shadow: 0 0 0 1px rgba(239, 68, 68, 0.5) !important'))
ok('buttons/links keyboard ring untouched (a11y)', css.includes('button:focus-visible,\na:focus-visible') && css.includes('outline: 1.5px solid var(--red)'))

// ── 3. the two keepers opt in ───────────────────────────────────────
console.log('── keepers opt in ──')
ok('chat sidebar hub input has custom-focus-red', hub.includes('focus:ring-red-500/50 custom-focus-red'))
ok('research dialogue input: purple gone, custom-focus-red in', rc.includes('focus:outline-none transition-colors custom-focus-red') && !rc.includes('focus:border-purple-500/30'))
ok('research conic composer sweep retained (page-level retention)', rc.includes('.research-container-expanded::before') && rc.includes('conic-gradient(from var(--bar-angle), #ef4444, #a855f7, #4c1d95, #ef4444)'))

// ── 4. every other input lost its focus border change ───────────────
console.log('── focus changes stripped elsewhere ──')
for (const [file, label] of [
  ['app/build/BuildClient.jsx', 'build list page'],
  ['app/build/[projectId]/[partId]/BuildPartClient.jsx', 'build part page'],
  ['app/colab/ColabClient.jsx', 'colab page'],
  ['app/pricing/page.jsx', 'pricing page'],
  ['components/Select.jsx', 'shared Select'],
  ['components/ArtifactViewer.jsx', 'artifact viewer'],
  ['components/browser/DevToolsDock.jsx', 'devtools dock'],
]) {
  const src = read(file)
  ok(`${label}: zero focus:border/focus:shadow left`, !src.includes('focus:border') && !src.includes('focus:shadow') && !src.includes('focus:ring'))
}
ok('chat page: system-prompt + rename inputs stripped too', !cc.includes('focus:border') && !cc.includes('focus:ring'))

console.log(`\nRESULT: ${pass} passed, ${fail} failed`)
process.exit(fail > 0 ? 1 : 0)
