#!/usr/bin/env node
// ════════════════════════════════════════════════════════════════════
// test_v53042_zero_focus_state.mjs — v5.30.42: inputs must not change
// state AT ALL on focus. User: "They are still changing shape from
// rounded corners to sharp edges when they are been used, they shouldn't
// change state at all, even the chat page sidebar search bar is changing
// shape and still have a red border colour."
//
// Root cause found (not a mobile-browser quirk): the v5.22 a11y rule
// `:focus-visible { outline: 2px solid #FF3366; outline-offset: 2px;
// border-radius: 4px; }` stamped a 4px radius onto every focused
// element — a rounded-full pill visibly flattened to a sharp box the
// moment it was tapped. The v5.30.41 reset killed the outline for
// inputs but NOT this radius line.
//
// Fix:
//   1. border-radius: 4px removed from the global :focus-visible rule
//      (outlines follow each element's own resting radius; the
//      button/a rule keeps its own 4px, a11y ring intact).
//   2. .custom-focus-red retired everywhere (class + both opt-ins):
//      chat sidebar hub drops its red focus classes entirely — zero
//      state change; research dialogue drops it too.
//   3. Chat + research composer text bars keep their designed focus
//      behavior (styled-jsx) — untouched, per the user's instruction.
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

// ── 1. the shape morph is dead ──────────────────────────────────────
console.log('── shape morph dead ──')
ok('global :focus-visible rule no longer sets border-radius', /:focus-visible \{\n  outline: 2px solid #FF3366;\n  outline-offset: 2px;\n\}/.test(css))
ok('buttons/links keep their own 4px radius on the a11y ring', /button:focus-visible,\na:focus-visible \{[\s\S]*?border-radius: 4px;/.test(css))
ok('input reset rule still in place (outline + box-shadow none)', /input:focus-visible,\ntextarea:focus-visible,\nselect:focus-visible \{\n  outline: none !important;\n  box-shadow: none !important;\n\}/.test(css))

// ── 2. no red opt-ins anywhere ──────────────────────────────────────
console.log('── zero-state everywhere ──')
ok('.custom-focus-red class deleted from globals.css', !css.includes('custom-focus-red'))
// v5.46: pill bg moved to #1a1a1a — the ZERO focus-token rule itself is unchanged
ok('hub input: pill at rest, ZERO focus tokens (no shape/border/glow change)', hub.includes('rounded-full bg-[#1a1a1a] border border-transparent') && !hub.includes('focus:border') && !hub.includes('focus:ring') && !hub.includes('custom-focus-red'))
ok('research dialogue input: no custom-focus-red, no purple', !rc.includes('custom-focus-red') && !rc.includes('focus:border-purple-500/30'))
ok('v5.30.41 stripped pages still clean (build/colab/pricing/Select/artifact/dock)', ['app/build/BuildClient.jsx', 'app/build/[projectId]/[partId]/BuildPartClient.jsx', 'app/colab/ColabClient.jsx', 'app/pricing/page.jsx', 'components/Select.jsx', 'components/ArtifactViewer.jsx', 'components/browser/DevToolsDock.jsx'].every(f => { const s = read(f); return !s.includes('focus:border') && !s.includes('focus:ring') && !s.includes('focus:shadow') }))
ok('chat page non-composer inputs still stripped', !cc.includes('focus:border') && !cc.includes('focus:ring'))

// ── 3. the composer text bars stay untouched ────────────────────────
console.log('── composer text bars untouched ──')
ok('chat composer focus system intact (styled-jsx)', cc.includes('.chat-textarea-expanded:focus') && cc.includes('.chat-container-expanded:focus-within'))
ok('research composer conic sweep intact (styled-jsx)', rc.includes('.research-container-expanded::before') && rc.includes('conic-gradient(from var(--bar-angle), #ef4444, #a855f7, #4c1d95, #ef4444)'))

console.log(`\nRESULT: ${pass} passed, ${fail} failed`)
process.exit(fail > 0 ? 1 : 0)
