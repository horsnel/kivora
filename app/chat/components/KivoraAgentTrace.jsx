'use client'
// ════════════════════════════════════════════════════════════════════
// KivoraAgentTrace — v5.55.0
// Extracted from upload/kivora_agent_complete_minimal_workflow_v5.html
// into a reusable, prop-driven React component. The stylesheet is
// ported 1:1 and every selector is scoped under .kv-trace; the design
// tokens are the standalone file's exact ones:
//   --bg:#050505 · --red:#f87171 · --wash:rgba(248,113,113,.15)
//   --line:rgba(255,255,255,.1) · --fg:#ededed · --body:#a1a1aa
// Sections keep the Kivora Triangle disclosure + border-left outline.
//
// Data contract (AgentTraceData) — driven by REAL agent events, never
// hardcoded durations or counts. The chat page feeds it from /api/chat's
// SSE stream (documented schema, consumed by the send() collector):
//   { type:'reasoning', v }                  → sections.thoughts
//   { type:'status', tool, phase:'start' }   → actionsTaken (active) + toolsUsed++
//   { type:'status', tool, phase:'exec',
//     code, language_id }                    → sections.filesChanged (real executed code)
//   { type:'status', tool, phase:'done',
//     output, exit_code, success }           → action completes/fails + output
//   { type:'done', reply }                   → endTime → duration + finalResponse
//   { type:'error', ... }                    → status 'failed' + retry affordance
// 'approval' is part of the contract and component, but the platform
// has no approval gate yet — no backend emitter today (documented gap).
//
// The "Workflow state preview" panel at the bottom is a DEVELOPER tool
// for inspecting the four UI states. It renders ONLY when
// NODE_ENV === 'development' — production users never see it.
// ════════════════════════════════════════════════════════════════════
import { useEffect, useMemo, useRef, useState } from 'react'

const TRACE_CSS = `
.kv-trace{color-scheme:dark;--bg:#050505;--fg:#ededed;--body:#a1a1aa;--muted:#737373;--line:rgba(255,255,255,.1);--red:#f87171;--wash:rgba(248,113,113,.15);color:var(--fg);font:14px/1.55 Inter,system-ui,sans-serif;max-width:100%}
.kv-trace *{box-sizing:border-box}.kv-trace button{font:inherit;color:inherit}
.kv-trace .top{display:flex;align-items:center;gap:13px;padding:3px 0 22px;border-bottom:1px solid var(--line)}
.kv-trace .avatar{width:44px;height:44px;border-radius:12px;background:#141414;display:grid;place-items:center;color:#ccc}
.kv-trace .identity{flex:1}.kv-trace .runmeta{font-size:11px;color:#777;margin-top:3px}
.kv-trace .sectionicon{width:16px;height:16px;overflow:visible;flex:none;fill:none;stroke:#929292;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
.kv-trace .name{font-size:17px;font-weight:650}
.kv-trace .context{font-size:13px;color:var(--muted)}
.kv-trace .status{font-size:12px;color:#aaa;border:1px solid #333;border-radius:99px;padding:3px 9px}
.kv-trace .status.running{color:var(--red);border-color:#713c3c;background:var(--wash)}
.kv-trace .status.waiting{color:#c9b58e;border-color:#66563c}
.kv-trace .status.failed{color:#e7a0a0;border-color:#713c3c}
.kv-trace .eyebrow{font-size:12px;font-weight:650;letter-spacing:.05em;color:#858585;margin:27px 0 5px}
.kv-trace .section{border-bottom:1px solid rgba(255,255,255,.075)}
.kv-trace .head{width:100%;min-height:58px;padding:14px 0;display:flex;align-items:center;gap:10px;border:0;background:none;text-align:left;cursor:pointer}
.kv-trace .tri{width:15px;height:15px;overflow:visible;flex:none;color:#929292;transform:rotate(180deg);transition:transform .18s}
.kv-trace .section:not(.open) .tri{transform:rotate(90deg)}
.kv-trace .tri path,.kv-trace .mini path{fill:none;stroke:currentColor;stroke-width:5;stroke-linecap:round;stroke-linejoin:round}
.kv-trace .label{font-size:14px;font-weight:600;color:#d4d4d8}
.kv-trace .count{margin-left:auto;font-size:12px;color:#858585;white-space:nowrap}
.kv-trace .body{display:none;margin:0 0 18px 7px;padding:1px 0 1px 21px;border-left:1px solid var(--line)}
.kv-trace .section.open .body{display:block}
.kv-trace .thought{font-size:14px;color:var(--body);line-height:1.62;margin:0 0 10px}
.kv-trace .file{display:flex;align-items:center;gap:9px;padding:5px 0}
.kv-trace .fileglyph{width:15px;height:15px;flex:none;color:#858585;display:grid;place-items:center}
.kv-trace .fileglyph svg,.kv-trace .rowglyph svg{width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
.kv-trace .rowglyph{width:15px;height:15px;flex:none;color:#777;display:grid;place-items:center}
.kv-trace .ext{width:23px;height:22px;border:1px solid #333;border-radius:5px;display:grid;place-items:center;color:#858585;font:9px ui-monospace,monospace}
.kv-trace .filename{font-size:13px;color:#bdbdc2;overflow-wrap:anywhere}
.kv-trace .filemeta{margin-left:auto;font-size:11px;color:#707070}
.kv-trace .skills{display:flex;gap:7px;flex-wrap:wrap}
.kv-trace .skill{display:inline-flex;align-items:center;gap:6px;font-size:12px;color:#aaa;border:1px solid #303030;border-radius:6px;padding:3px 8px}
.kv-trace .skill svg{width:12px;height:12px;stroke:currentColor;fill:none;stroke-width:1.6}
.kv-trace .command{padding:7px 0}
.kv-trace .cmdhead{display:flex;align-items:center;gap:9px;width:100%;padding:0;border:0;background:none;text-align:left;cursor:pointer}
.kv-trace .mini{width:11px;height:11px;flex:none;color:#777;transform:rotate(90deg)}
.kv-trace .command:not(.open) .mini{transform:rotate(0)}
.kv-trace .dot{width:8px;height:8px;border:1px solid #666;border-radius:50%;flex:none}
.kv-trace .dot.active{border:0;background:var(--red);box-shadow:0 0 0 3px var(--wash)}
.kv-trace .cmd{font:12px ui-monospace,monospace;color:#bdbdc2;overflow-wrap:anywhere}
.kv-trace .command.active .cmd,.kv-trace .command.active .cmdstate{color:var(--red)}
.kv-trace .cmdstate{margin-left:auto;font-size:11px;color:#777}
.kv-trace .cmdout{display:none;margin:8px 0 2px 28px;padding-left:13px;border-left:1px solid var(--line);font-size:12px;color:#858585}
.kv-trace .command.open .cmdout{display:block}
.kv-trace .plan,.kv-trace .event{display:flex;align-items:center;gap:9px;padding:5px 0;color:var(--body);font-size:13px}
.kv-trace .plan svg,.kv-trace .event svg{width:14px;height:14px;flex:none;fill:none;stroke:#777;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
.kv-trace .planmark{color:#777}
.kv-trace .event .dot{margin-top:6px}
.kv-trace .eventtime{margin-left:auto;color:#666;font-size:10px;white-space:nowrap}
.kv-trace .notice{margin:9px 0 17px 7px;padding:2px 0 2px 21px;border-left:1px solid var(--line)}
.kv-trace .noticetitle{font-size:13px;font-weight:600;color:#c9b58e}
.kv-trace .notice.failed .noticetitle{color:#e7a0a0}
.kv-trace .noticecopy{font-size:13px;color:var(--body);margin:5px 0 10px}
.kv-trace .action{border:1px solid #333;background:none;border-radius:7px;padding:6px 10px;font-size:12px;color:#c7c7c7;cursor:pointer}
.kv-trace .primary{background:#e5e5e5;color:#111}
.kv-trace .completion{margin-top:7px;padding-top:19px;border-top:1px solid var(--line)}
.kv-trace .completionhead{display:flex;align-items:center;gap:9px;margin-bottom:11px}
.kv-trace .completionlabel{font-size:14px;font-weight:600;color:#d4d4d8}
.kv-trace .time{margin-left:auto;color:#737373;font-size:12px}
.kv-trace .resulttitle{font-size:17px;font-weight:620;margin:0 0 8px}
.kv-trace .resultcopy{font-size:14px;line-height:1.65;color:var(--body);margin:0 0 15px}
.kv-trace .subhead{font-size:12px;font-weight:650;color:#bdbdc2;margin:18px 0 5px}
.kv-trace .metric{display:flex;justify-content:space-between;padding:7px 0;color:#858585;font-size:13px}
.kv-trace .metric strong{font-size:14px;color:#d4d4d8}
.kv-trace .output{display:flex;align-items:center;gap:10px;padding:9px 0;border-bottom:1px solid rgba(255,255,255,.07)}
.kv-trace .outputicon{width:24px;height:25px;border:1px solid #333;border-radius:4px;display:grid;place-items:center;color:#888;font:9px ui-monospace,monospace}
.kv-trace .outputinfo{flex:1}
.kv-trace .outputname{font-size:13px;color:#bdbdc2}
.kv-trace .outputmeta{font-size:11px;color:#707070}
.kv-trace .openlink{font-size:11px;color:#aaa;text-decoration:none}
.kv-trace .footer{display:flex;gap:13px;padding-top:19px;color:#777;font-size:12px}
.kv-trace .brand{margin-left:auto}
.kv-trace .statebar{margin-top:12px;padding:13px 12px;border:1px solid rgba(255,255,255,.09);border-radius:12px}
.kv-trace .statebarhead{display:flex;justify-content:space-between;gap:10px;font-size:11px;color:#aaa}
.kv-trace .statebarhead span{color:#666}
.kv-trace .statebuttons{display:flex;gap:6px;flex-wrap:wrap;margin-top:10px}
.kv-trace .statebtn{border:1px solid #303030;background:#0b0b0b;border-radius:6px;padding:5px 8px;font-size:11px;color:#aaa;cursor:pointer}
.kv-trace .statebtn.selected{border-color:#713c3c;color:var(--red);background:var(--wash)}
.kv-trace .statehint{font-size:10px;color:#666;margin:9px 0 0}
.kv-trace .approvalbox,.kv-trace .failurebox{margin:14px 0;padding:12px 0 12px 16px;border-left:1px solid var(--line)}
.kv-trace .approvalbox strong{color:#c9b58e}
.kv-trace .failurebox strong{color:#e7a0a0}
.kv-trace .approvalbox p,.kv-trace .failurebox p{color:#999;font-size:12px;margin:5px 0 9px}
.kv-trace .status.completed{color:#aaa;border-color:#333;background:transparent}
.kv-trace .status.waiting{color:#c9b58e;border-color:#66563c;background:rgba(201,181,142,.08)}
.kv-trace .status.failed{color:#e7a0a0;border-color:#713c3c;background:rgba(248,113,113,.08)}
.kv-trace .command.active .dot{border:0;background:var(--red);box-shadow:0 0 0 3px var(--wash)}
.kv-trace .changed-file{width:100%;border:0;background:none;text-align:left;cursor:pointer;color:inherit}
.kv-trace .changed-file:hover .filename{color:#ededed}.kv-trace .changed-file.selected .filename{color:#f0f0f0}
.kv-trace .filechevron{color:#777;font-size:18px;margin-left:3px;transition:transform .18s}
.kv-trace .changed-file.selected .filechevron{transform:rotate(90deg);color:var(--red)}
.kv-trace .codeviewer{margin:10px 0 8px 0;border:1px solid rgba(255,255,255,.09);border-radius:9px;overflow:hidden;background:#080808}
.kv-trace .codehead,.kv-trace .codefoot{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:9px 11px;background:#101010}
.kv-trace .codehead strong{font:11px ui-monospace,monospace;color:#c9c9c9}
.kv-trace .codehint{font-size:10px;color:#666;margin-left:8px}
.kv-trace .live-indicator{display:inline-block;width:6px;height:6px;border-radius:50%;background:var(--red);margin:0 7px 1px 0;box-shadow:0 0 0 3px var(--wash)}
.kv-trace .replay{border:1px solid #333;background:transparent;color:#aaa;border-radius:5px;padding:3px 7px;font-size:10px;cursor:pointer}
.kv-trace .codebody{padding:10px 0;max-height:260px;overflow:auto;font:11px/1.8 ui-monospace,SFMono-Regular,monospace;color:#b8b8b8}
.kv-trace .codeline{display:flex;min-height:20px;white-space:pre;padding:0 10px}
.kv-trace .codeline .ln{width:25px;flex:none;color:#555;user-select:none}
.kv-trace .codeline.add{background:rgba(248,113,113,.07);color:#e5b4b4}
.kv-trace .codeline.remove{background:rgba(255,255,255,.035);color:#858585}
.kv-trace .codeline.ctx{color:#b8b8b8}
.kv-trace .codeline .sign{width:13px;flex:none;color:#777}
.kv-trace .codeline.add .sign{color:var(--red)}
.kv-trace .codefoot{font-size:10px;color:#666;background:#0b0b0b}
.kv-trace .typing-cursor:after{content:"";display:inline-block;width:6px;height:12px;background:var(--red);margin-left:2px;vertical-align:-2px;animation:kv-blink .8s steps(2,start) infinite}
@keyframes kv-blink{to{visibility:hidden}}
.kv-trace .todoitem{display:flex;align-items:center;gap:9px;padding:6px 0;color:#777;font-size:13px}
.kv-trace .todoitem svg{width:14px;height:14px;flex:none;fill:none;stroke:#666;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
.kv-trace .todoitem.done{color:#777}.kv-trace .todoitem.done svg{stroke:#858585}
.kv-trace .todoitem.active{color:var(--red)}.kv-trace .todoitem.active svg{stroke:var(--red);filter:drop-shadow(0 0 3px rgba(248,113,113,.2))}
.kv-trace .todo-progress{height:3px;background:#242424;border-radius:9px;margin:12px 0 7px;overflow:hidden}
.kv-trace .todo-progress span{display:block;height:100%;background:var(--red);border-radius:9px;transition:width .25s ease}
.kv-trace .todo-note{margin:0;font-size:10px;color:#606060}
.kv-trace .milestone{padding:11px 0 12px;border-bottom:1px solid rgba(255,255,255,.07)}
.kv-trace .milestone:last-child{border-bottom:0;padding-bottom:2px}
.kv-trace .milestone-head{width:100%;display:flex;align-items:center;gap:9px;padding:2px 0;border:0;background:none;text-align:left;cursor:pointer}
.kv-trace .milestone-icon{width:16px;height:16px;flex:none;fill:none;stroke:#929292;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
.kv-trace .milestone-title{font-size:13px;font-weight:600;color:#d5d5d5}
.kv-trace .milestone-status{margin-left:auto;font-size:11px;color:#858585;white-space:nowrap}
.kv-trace .milestone.active .milestone-icon,.kv-trace .milestone.active .milestone-status{color:var(--red);stroke:var(--red)}
.kv-trace .milestone.failed .milestone-icon,.kv-trace .milestone.failed .milestone-status{color:#e7a0a0;stroke:#e7a0a0}
.kv-trace .milestone-tri{width:14px;height:14px;flex:none;transition:transform .18s ease}
.kv-trace .milestone-tri path{fill:none;stroke:#858585;stroke-width:10;stroke-linecap:round;stroke-linejoin:round}
.kv-trace .milestone-head[aria-expanded="true"] .milestone-tri{transform:rotate(90deg)}
.kv-trace .milestone-tags{display:flex;gap:6px;margin:7px 0 0 25px}
.kv-trace .milestone-tag{font-size:9px;line-height:1.5;letter-spacing:.08em;font-weight:700;color:#999;border:1px solid rgba(255,255,255,.13);border-radius:4px;padding:2px 6px}
.kv-trace .milestone-tag.active{color:var(--red);border-color:rgba(248,113,113,.38);background:rgba(248,113,113,.08)}
.kv-trace .milestone-detail{margin:10px 0 1px 25px;padding:10px 12px;background:#0c0c0c;border:1px solid rgba(255,255,255,.07);border-radius:9px}
.kv-trace .milestone-detail-label{font-size:9px;letter-spacing:.1em;font-weight:700;color:#777;margin-bottom:6px}
.kv-trace .milestone-detail p{font-size:11px;line-height:1.55;color:#aaa;margin:0 0 8px}
.kv-trace .milestone-outcome{font-size:11px;color:#c5c5c5;padding-left:10px;border-left:2px solid #555}
.kv-trace .milestone.active .milestone-outcome{border-color:var(--red)}
.kv-trace .plan-note{font-size:10px;color:#666;margin:10px 0 0 25px}
.kv-trace .todo-action-icon{width:14px;height:14px;flex:none;stroke:#777;fill:none;stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round;margin-left:0}
.kv-trace .todoitem.active .todo-action-icon{stroke:var(--red);filter:none}
.kv-trace .todoitem.done .todo-action-icon{stroke:#777}
@media(max-width:520px){.kv-trace .head{min-height:55px}.kv-trace .body{padding-left:18px}}
@media(prefers-reduced-motion:reduce){.kv-trace .typing-cursor:after{animation:none}}
`

// The Kivora Triangle — the branding disclosure used on every section,
// command and milestone header (path from the standalone file).
function Tri({ className }) {
  return (
    <svg className={className} viewBox="0 0 180 160" aria-hidden="true">
      <path d="M39 137 L90 19 L151 137 M54 137 L151 137" />
    </svg>
  )
}

const S_ICONS = {
  thoughts: (<><path d="M9 3.8a3.2 3.2 0 0 0-3.1 4.1A3.4 3.4 0 0 0 5.5 14a3.1 3.1 0 0 0 3.2 5.2c.8 1.2 2.1 1.8 3.3 1.8V3.5A3.1 3.1 0 0 0 9 3.8Z" /><path d="M15 3.8a3.2 3.2 0 0 1 3.1 4.1 3.4 3.4 0 0 1 .4 6.1 3.1 3.1 0 0 1-3.2 5.2c-.8 1.2-2.1 1.8-3.3 1.8V3.5A3.1 3.1 0 0 1 15 3.8Z" /><path d="M8 9h2m4 0h2M8 14h2m4 0h2" /></>),
  filesRead: (<><rect x="8" y="7" width="12" height="14" rx="2" /><path d="M16 7V5a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h2" /></>),
  filesChanged: (<path d="m14.5 5.5 4 4M4 20l4.2-.9L19 8.3a2.1 2.1 0 0 0-3-3L5.2 16.1 4 20Z" />),
  skills: (<><path d="m12 2 2.2 6.1L20 10l-5.8 2.1L12 18l-2.2-5.9L4 10l5.8-1.9L12 2Z" /><path d="m19 15 .9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15Z" /></>),
  actions: (<><rect x="3" y="4" width="18" height="16" rx="3" /><path d="m7 9 3 3-3 3m6 0h4" /></>),
  plan: (<><path d="M4 5h16M4 12h11M4 19h7" /><path d="m17 10 3 2-3 2" /></>),
  todo: (<><path d="M8 6h12M8 12h12M8 18h12" /><path d="m3 6 1 1 2-2m-3 7 1 1 2-2" /></>),
  activity: (<path d="M3 12h4l3-7 4 14 3-7h4" />),
}

function SectionIcon({ id }) {
  return (
    <svg className="sectionicon" viewBox="0 0 24 24" aria-hidden="true">{S_ICONS[id]}</svg>
  )
}

// ── DEVELOPMENT-ONLY sample dataset ─────────────────────────────────
// Ported from the standalone file's illustrative preview. Serves the
// state bar (NODE_ENV === 'development' only); the real chat path never
// references it. Timestamps are relative to mount so even the demo
// computes its duration through the same code path as real data.
function buildSample(state) {
  const now = Date.now()
  const base = {
    status: state,
    context: 'Workspace · Project analysis',
    startTime: now - (state === 'working' ? 18000 : state === 'approval' ? 26000 : state === 'failed' ? 31000 : 42000),
    endTime: state === 'working' || state === 'approval' ? null : now,
    toolsUsed: state === 'completed' ? 4 : 3,
    sections: {
      thoughts: [
        'I should first understand the project structure and identify its main dependencies.',
        'The shared components and existing design system need to be inspected before making recommendations.',
        'I’ll consolidate the findings into a structured report.',
      ],
      filesRead: [
        { name: 'src/App.tsx', ext: 'TS', meta: 'Read' },
        { name: 'src/components/AgentPanel.tsx', ext: 'TS', meta: 'Read' },
        { name: 'src/styles/globals.css', ext: 'CSS', meta: 'Read' },
        { name: 'package.json', ext: 'JSON', meta: 'Read' },
      ],
      filesChanged: [
        { name: 'src/components/AgentPanel.tsx', meta: 'Edited · +18 −6', lines: [
          ['remove', 'const [expanded, setExpanded] = useState(false);'],
          ['add', 'const [expanded, setExpanded] = useState(true);'],
          ['add', 'const [activeFile, setActiveFile] = useState<string | null>(null);'],
          ['add', ''],
          ['add', 'function handleFileChange(path: string) {'],
          ['add', '  setActiveFile(path);'],
          ['add', '  onInspectFile?.(path);'],
          ['add', '}'],
        ] },
        { name: 'src/styles/globals.css', meta: 'Edited · +9 −2', lines: [
          ['remove', '.agent-file { color: #888; }'],
          ['add', '.agent-file {'],
          ['add', '  display: flex;'],
          ['add', '  align-items: center;'],
          ['add', '  gap: 0.625rem;'],
          ['add', '  color: var(--text-secondary);'],
          ['add', '  transition: color 160ms ease;'],
          ['add', '}'],
          ['add', '.agent-file:hover { color: var(--text-primary); }'],
        ] },
      ],
      skills: ['Codebase navigation', 'UI analysis'],
      actionsTaken: [
        { command: 'ls -la', output: 'Listed root folders and configuration files.' },
        { command: 'find src -maxdepth 2 -type f', output: 'Located application, component and style files.' },
        { command: 'cat package.json', output: 'Reviewed scripts and installed dependencies.' },
        { command: 'grep -R "Agent" src', output: 'Found agent-related implementation references.' },
      ],
      executionPlan: [
        { title: 'Project discovery', outcome: 'Project structure and relevant dependencies mapped', detail: 'Establish a reliable understanding of the existing project before evaluating individual design and implementation details.', tags: ['DISCOVER'] },
        { title: 'Design assessment', outcome: 'Consolidated design findings and prioritized improvement areas', detail: 'Evaluate the experience as a whole and determine which issues matter most to consistency, usability and visual quality.', tags: ['ANALYZE'] },
        { title: 'Recommendations and handoff', outcome: 'Prioritized recommendations prepared for review', detail: 'Turn the assessment into a clear, actionable result that can guide the next project decisions.', tags: ['DELIVER'] },
      ],
      todo: [
        { title: 'Inspect project structure' },
        { title: 'Review shared components' },
        { title: 'Identify design inconsistencies' },
        { title: 'Prepare final recommendations' },
      ],
      liveActivity: [
        'Project structure inspected', 'Dependencies reviewed', 'Agent components located',
        'Design tokens checked', 'Findings consolidated', 'Final response prepared',
      ].map((label, i) => ({ label, time: new Date(now - (6 - i) * 6300).toTimeString().slice(0, 8) })),
    },
    finalResponse: {
      title: state === 'working' ? 'Review is in progress.'
        : state === 'approval' ? 'The agent needs your approval.'
          : state === 'failed' ? 'The last action could not be completed.'
            : 'Project analysis is complete.',
      copy: state === 'working' ? 'The agent is inspecting the project and running its next action. The active command is highlighted in Research Red.'
        : state === 'approval' ? 'The next action will modify project files. Review the proposed change before allowing the agent to continue.'
          : state === 'failed' ? 'The command returned an error. Review the output and retry the action when you are ready.'
            : 'I reviewed the project structure, dependencies and shared components. Here are the main findings and suggested improvements.',
      outputs: state === 'completed' ? [
        { name: 'Project-analysis-report.pdf', ext: 'PDF', meta: 'Report · 8 pages' },
        { name: 'Implementation-notes.md', ext: 'MD', meta: 'Markdown · 2.4 KB' },
      ] : [],
    },
    failure: state === 'failed' ? { copy: 'The build command returned an error. Inspect the output and retry when ready.' } : null,
    approval: state === 'approval' ? { copy: 'The agent is ready to apply changes to two project files. Review the action before continuing.' } : null,
  }
  // per-state action/todo/milestone overrides (ported from the HTML)
  const actionStates = {
    completed: ['completed', 'completed', 'completed', 'completed'],
    working: ['completed', 'completed', 'completed', 'active'],
    approval: ['completed', 'completed', 'awaiting', 'pending'],
    failed: ['completed', 'completed', 'completed', 'failed'],
  }[state]
  base.sections.actionsTaken = base.sections.actionsTaken.map((a, i) => ({ ...a, status: actionStates[i] }))
  const todoDone = { completed: 4, working: 2, approval: 2, failed: 3 }[state]
  base.sections.todo = base.sections.todo.map((t, i) => ({ ...t, done: i < todoDone, active: i === Math.min(todoDone, 3) && state !== 'completed' }))
  const msStates = {
    completed: ['complete', 'complete', 'complete'],
    working: ['complete', 'active', 'pending'],
    approval: ['complete', 'active', 'pending'],
    failed: ['complete', 'complete', 'failed'],
  }[state]
  const msTags = {
    completed: [['COMPLETE'], ['COMPLETE'], ['COMPLETE']],
    working: [['COMPLETE'], ['ANALYZE', 'ACTIVE'], ['PENDING']],
    approval: [['COMPLETE'], ['ANALYZE', 'WAITING'], ['PENDING']],
    failed: [['COMPLETE'], ['COMPLETE'], ['FAILED', 'NEEDS RETRY']],
  }[state]
  base.sections.executionPlan = base.sections.executionPlan.map((m, i) => ({
    ...m, status: msStates[i], tags: msTags[i],
  }))
  return base
}

function normalize(data) {
  const d = data && typeof data === 'object' ? data : null
  if (!d) return null
  const s = d.sections && typeof d.sections === 'object' ? d.sections : {}
  return {
    context: d.context || null,
    status: ['working', 'completed', 'approval', 'failed'].includes(d.status) ? d.status : 'completed',
    startTime: Number(d.startTime) || Date.now(),
    endTime: d.endTime != null ? Number(d.endTime) : null,
    toolsUsed: Number(d.toolsUsed) || 0,
    sections: {
      thoughts: Array.isArray(s.thoughts) ? s.thoughts : [],
      filesRead: Array.isArray(s.filesRead) ? s.filesRead : [],
      filesChanged: Array.isArray(s.filesChanged) ? s.filesChanged : [],
      skills: Array.isArray(s.skills) ? s.skills : [],
      actionsTaken: Array.isArray(s.actionsTaken) ? s.actionsTaken : [],
      executionPlan: Array.isArray(s.executionPlan) ? s.executionPlan : [],
      todo: Array.isArray(s.todo) ? s.todo : [],
      liveActivity: Array.isArray(s.liveActivity) ? s.liveActivity : [],
    },
    finalResponse: d.finalResponse && typeof d.finalResponse === 'object' ? d.finalResponse : null,
    failure: d.failure || null,
    approval: d.approval || null,
  }
}

const STATUS_LABEL = { completed: 'Completed', working: 'Working', approval: 'Needs approval', failed: 'Failed / retry' }
const STATUS_CLASS = { completed: 'completed', working: 'running', approval: 'waiting', failed: 'failed' }
const COMPLETION_LABEL = { completed: 'Agent completed', working: 'Agent is working', approval: 'Waiting for approval', failed: 'Agent paused' }
const TIME_LABEL = { completed: 'Just now', working: 'In progress', approval: 'Paused', failed: 'Stopped' }
const CMD_STATE = { completed: 'Completed', active: 'Running', awaiting: 'Awaiting approval', pending: 'Not started', failed: 'Failed' }
const MS_STATUS = { complete: 'Completed', active: 'In progress', pending: 'Pending', failed: 'Needs retry' }

function Section({ open, onToggle, icon, label, count, children }) {
  return (
    <section className={`section${open ? ' open' : ''}`}>
      <button className="head" onClick={onToggle} aria-expanded={open}>
        <Tri className="tri" />
        <SectionIcon id={icon} />
        <span className="label">{label}</span>
        {count != null && count !== '' && <span className="count">{count}</span>}
      </button>
      <div className="body">{children}</div>
    </section>
  )
}

const flip = (set, id) => { const n = new Set(set); if (n.has(id)) n.delete(id); else n.add(id); return n }

export default function KivoraAgentTrace({ data, onApprove, onReject, onRetry }) {
  const isDev = process.env.NODE_ENV === 'development'
  const [preview, setPreview] = useState(null) // dev state-bar override
  const d = useMemo(() => (preview ? buildSample(preview) : normalize(data)), [preview, data])
  const [open, setOpen] = useState(() => new Set(['thoughts', 'actions', 'todo']))
  const [openCmds, setOpenCmds] = useState(() => new Set())
  const [msOpen, setMsOpen] = useState(() => new Set())
  const [selFile, setSelFile] = useState(null)
  const [prog, setProg] = useState(null) // typing pointer {li, ci}; null = idle
  const [, force] = useState(0)
  const typeTimer = useRef(null)
  const reduced = useRef(false)
  useEffect(() => {
    reduced.current = typeof window !== 'undefined' && !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
    return () => clearInterval(typeTimer.current)
  }, [])
  // live "Running for X seconds" ticker while the trace is working
  useEffect(() => {
    if (!d || d.status !== 'working') return
    const t = setInterval(() => force(x => x + 1), 1000)
    return () => clearInterval(t)
  }, [d])
  if (!d) return null
  const sec = d.sections
  const real = preview === null
  if (real && d.toolsUsed === 0 && !sec.actionsTaken.length && !sec.thoughts.length && !sec.liveActivity.length && !sec.filesChanged.length && !sec.todo.length) return null

  const dur = Math.max(0, Math.round(((d.endTime || Date.now()) - d.startTime) / 1000))
  const runmeta = d.status === 'working' ? `Running for ${dur}s · Used ${d.toolsUsed} tools`
    : d.status === 'approval' ? `Paused · Ran for ${dur}s · Used ${d.toolsUsed} tools`
      : d.status === 'failed' ? `Stopped after ${dur}s · Used ${d.toolsUsed} tools`
        : `Ran for ${dur}s · Used ${d.toolsUsed} tools`

  const fileLines = selFile != null ? (sec.filesChanged[selFile]?.lines || []) : []
  const typing = selFile != null && prog && prog.li < fileLines.length
  const shownLines = []
  if (selFile != null && prog) {
    for (let k = 0; k < fileLines.length; k++) {
      if (k < prog.li) shownLines.push({ kind: fileLines[k][0], text: fileLines[k][1], n: k + 1 })
      else if (k === prog.li && prog.ci > 0) shownLines.push({ kind: fileLines[k][0], text: String(fileLines[k][1]).slice(0, prog.ci), n: k + 1, cursor: true })
    }
  }

  const msDone = sec.executionPlan.filter(m => m.status === 'complete').length
  const todoDone = sec.todo.filter(t => t.done).length
  const hasOutputs = !!(d.finalResponse && d.finalResponse.outputs && d.finalResponse.outputs.length)

  return (
    <div className="kv-trace">
      <style dangerouslySetInnerHTML={{ __html: TRACE_CSS }} />
      <header className="top">
        <div className="avatar">⌘</div>
        <div className="identity">
          <div className="name">Kivora Agent</div>
          {d.context && <div className="context">{d.context}</div>}
          <div className="runmeta">{runmeta}</div>
        </div>
        <span className={`status ${STATUS_CLASS[d.status]}`}>{STATUS_LABEL[d.status]}</span>
      </header>
      <div className="eyebrow">AGENT ACTIVITY</div>

      {sec.thoughts.length > 0 && (
        <Section open={open.has('thoughts')} onToggle={() => setOpen(s => flip(s, 'thoughts'))} icon="thoughts" label="Thoughts" count={`${sec.thoughts.length} update${sec.thoughts.length === 1 ? '' : 's'}`}>
          {sec.thoughts.map((t, i) => <p key={i} className="thought">{t}</p>)}
        </Section>
      )}

      {sec.filesRead.length > 0 && (
        <Section open={open.has('filesRead')} onToggle={() => setOpen(s => flip(s, 'filesRead'))} icon="filesRead" label="Files read" count={`${sec.filesRead.length} file${sec.filesRead.length === 1 ? '' : 's'}`}>
          {sec.filesRead.map((f, i) => (
            <div key={i} className="file">
              <span className="fileglyph"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h8l4 4v14H6z" /><path d="M14 3v5h5" /></svg></span>
              {f.ext && <span className="ext">{f.ext}</span>}
              <span className="filename">{f.name}</span>
              <span className="filemeta">{f.meta || 'Read'}</span>
            </div>
          ))}
        </Section>
      )}

      {sec.filesChanged.length > 0 && (
        <Section open={open.has('filesChanged')} onToggle={() => setOpen(s => flip(s, 'filesChanged'))} icon="filesChanged" label="Files changed" count={`${sec.filesChanged.length} file${sec.filesChanged.length === 1 ? '' : 's'}`}>
          {sec.filesChanged.map((f, i) => (
            <button key={i} className={`file changed-file${selFile === i ? ' selected' : ''}`} onClick={() => playFile(i)}>
              <span className="fileglyph"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h8l4 4v14H6z" /><path d="M14 3v5h5" /></svg></span>
              <span className="filename">{f.name}</span>
              <span className="filemeta">{f.meta || 'Edited'}</span>
              <span className="filechevron">›</span>
            </button>
          ))}
          {selFile != null && (
            <div className="codeviewer">
              <div className="codehead">
                <div><span className="live-indicator" /><strong>{sec.filesChanged[selFile]?.name}</strong><span className="codehint">live typing</span></div>
                <button className="replay" onClick={() => playFile(selFile)}>Replay</button>
              </div>
              <div className="codebody">
                {shownLines.map((l, i) => (
                  <div key={i} className={`codeline ${l.kind}`}>
                    <span className="ln">{String(l.n).padStart(2, '0')}</span>
                    <span className="sign">{l.kind === 'add' ? '+' : l.kind === 'remove' ? '−' : ' '}</span>
                    <span className={l.cursor ? 'typing-cursor' : undefined}>{l.text}</span>
                  </div>
                ))}
              </div>
              <div className="codefoot"><span>{typing ? 'Writing changes…' : 'Changes displayed'}</span>{fileLines.length} lines</div>
            </div>
          )}
        </Section>
      )}

      {sec.skills.length > 0 && (
        <Section open={open.has('skills')} onToggle={() => setOpen(s => flip(s, 'skills'))} icon="skills" label="Skills" count={`${sec.skills.length} activated`}>
          <div className="skills">{sec.skills.map((sk, i) => <span key={i} className="skill">{sk}</span>)}</div>
        </Section>
      )}

      {sec.actionsTaken.length > 0 && (
        <Section open={open.has('actions')} onToggle={() => setOpen(s => flip(s, 'actions'))} icon="actions" label="Actions taken" count={`${sec.actionsTaken.length} command${sec.actionsTaken.length === 1 ? '' : 's'}`}>
          {sec.actionsTaken.map((a, i) => {
            const active = a.status === 'active'
            const failed = a.status === 'failed'
            return (
              <div key={i} className={`command${openCmds.has(i) ? ' open' : ''}${active ? ' active' : ''}`}>
                <button className="cmdhead" onClick={() => setOpenCmds(s => flip(s, i))}>
                  <Tri className="mini" />
                  <i className={`dot${active ? ' active' : ''}`} />
                  <code className="cmd">{a.command}</code>
                  <span className="cmdstate">{CMD_STATE[a.status] || 'Completed'}</span>
                </button>
                {a.output && <div className="cmdout">{a.output}</div>}
                {failed && onRetry && <div className="cmdout"><button className="action" onClick={onRetry}>Retry command</button></div>}
              </div>
            )
          })}
        </Section>
      )}

      {sec.executionPlan.length > 0 && (
        <Section open={open.has('plan')} onToggle={() => setOpen(s => flip(s, 'plan'))} icon="plan" label="Execution plan" count={`${msDone} of ${sec.executionPlan.length} milestones complete`}>
          {sec.executionPlan.map((m, i) => (
            <div key={i} className={`milestone ${m.status}`}>
              <button className="milestone-head" aria-expanded={msOpen.has(i)} onClick={() => setMsOpen(s => flip(s, i))}>
                {m.status === 'complete' ? (
                  <svg className="milestone-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 4.5 4.5M8 10.8h5.5M10.8 8v5.5" /></svg>
                ) : m.status === 'failed' ? (
                  <svg className="milestone-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v6m0 3.5v.5" /></svg>
                ) : (
                  <svg className="milestone-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v14H4zM8 9h8M8 13h5M8 16h3" /></svg>
                )}
                <span className="milestone-title">{m.title}</span>
                <span className="milestone-status">{MS_STATUS[m.status] || m.status}</span>
                <Tri className="milestone-tri" />
              </button>
              {m.tags && m.tags.length > 0 && (
                <div className="milestone-tags">
                  {m.tags.map((t, k) => <span key={k} className={`milestone-tag${m.status === 'active' ? ' active' : ''}`}>{t}</span>)}
                </div>
              )}
              {msOpen.has(i) && (
                <div className="milestone-detail">
                  <div className="milestone-detail-label">MILESTONE OUTCOME</div>
                  {m.detail && <p>{m.detail}</p>}
                  {m.outcome && <div className="milestone-outcome">{m.outcome}</div>}
                </div>
              )}
            </div>
          ))}
          <p className="plan-note">Milestones describe the agent's larger phases and outcomes. Individual actions are tracked separately in To-do.</p>
        </Section>
      )}

      {sec.todo.length > 0 && (
        <Section open={open.has('todo')} onToggle={() => setOpen(s => flip(s, 'todo'))} icon="todo" label="To-do" count={`${todoDone}/${sec.todo.length} completed`}>
          {sec.todo.map((t, i) => (
            <div key={i} className={`todoitem${t.done ? ' done' : ''}${t.active && !t.done ? ' active' : ''}`}>
              <svg viewBox="0 0 16 16" aria-hidden="true">
                {t.done ? (<><circle cx="8" cy="8" r="6" /><path d="m5 8 2 2 4-4" /></>) : <circle cx="8" cy="8" r="5.5" />}
              </svg>
              <span>{t.title}</span>
            </div>
          ))}
          <div className="todo-progress"><span style={{ width: `${Math.round((todoDone / sec.todo.length) * 100)}%` }} /></div>
          <p className="todo-note">Updated automatically as the agent completes tasks.</p>
        </Section>
      )}

      {sec.liveActivity.length > 0 && (
        <Section open={open.has('activity')} onToggle={() => setOpen(s => flip(s, 'activity'))} icon="activity" label="Live activity" count={`${sec.liveActivity.length} events`}>
          {sec.liveActivity.map((e, i) => (
            <div key={i} className="event">
              <svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5.5" /><path d="M8 4.5v3.8l2.5 1.5" /></svg>
              <span>{e.label}</span>
              <span className="eventtime">{e.time}</span>
            </div>
          ))}
        </Section>
      )}

      {d.status === 'approval' && (
        <div className="state-message approvalbox">
          <strong>Approval required</strong>
          <p>{(d.approval && d.approval.copy) || 'The next action needs your approval before the agent can continue.'}</p>
          {onApprove && <button className="action primary" onClick={onApprove}>Allow changes</button>}
          {onReject && <button className="action" onClick={onReject}>Keep paused</button>}
        </div>
      )}
      {d.status === 'failed' && (
        <div className="state-message failurebox">
          <strong>Command failed</strong>
          <p>{(d.failure && d.failure.copy) || 'The last action could not be completed.'}</p>
          {onRetry && <button className="action" onClick={onRetry}>Retry command</button>}
        </div>
      )}

      <section className="completion">
        <div className="completionhead">
          <span className="completionlabel">{COMPLETION_LABEL[d.status]}</span>
          <span className="time">{TIME_LABEL[d.status]}</span>
        </div>
        {d.finalResponse?.title && <h1 className="resulttitle">{d.finalResponse.title}</h1>}
        {d.finalResponse?.copy && <p className="resultcopy">{d.finalResponse.copy}</p>}
        {sec.actionsTaken.length > 0 && (
          <>
            <div className="subhead">Key findings</div>
            <div className="metric"><span>Files inspected</span><strong>{sec.filesRead.length}</strong></div>
            <div className="metric"><span>Commands executed</span><strong>{sec.actionsTaken.length}</strong></div>
            {sec.executionPlan.length > 0 && (
              <div className="metric"><span>Plan completion</span><strong>{Math.round((msDone / sec.executionPlan.length) * 100)}%</strong></div>
            )}
          </>
        )}
        {hasOutputs && (
          <>
            <div className="subhead">Generated outputs</div>
            {d.finalResponse.outputs.map((o, i) => (
              <div key={i} className="output">
                <span className="outputicon">{o.ext || 'FILE'}</span>
                <div className="outputinfo">
                  <div className="outputname">{o.name}</div>
                  <div className="outputmeta">{o.meta || ''}</div>
                </div>
                {o.url && <a className="openlink" href={o.url} target="_blank" rel="noreferrer">Open ↗</a>}
              </div>
            ))}
          </>
        )}
        <footer className="footer">♧　♧　♧ <span className="brand">Kivora AI</span></footer>
      </section>

      {isDev && (
        <div className="statebar">
          <div className="statebarhead"><strong>Workflow state preview</strong><span>Switch states to inspect the UI</span></div>
          <div className="statebuttons">
            {['completed', 'working', 'approval', 'failed'].map(k => (
              <button key={k} className={`statebtn${preview === k ? ' selected' : ''}`} data-state={k} onClick={() => setPreview(p => (p === k ? null : k))}>
                {k === 'approval' ? 'Needs approval' : k === 'failed' ? 'Failed / retry' : k[0].toUpperCase() + k.slice(1)}
              </button>
            ))}
          </div>
          <p className="statehint">Illustrative workflow data. State controls demonstrate how the interface changes between agent states. Click the selected state again to return to live data.</p>
        </div>
      )}
    </div>
  )
}
