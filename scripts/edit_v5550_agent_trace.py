#!/usr/bin/env python3
# ════════════════════════════════════════════════════════════════════
# edit_v5550_agent_trace.py — v5.55.0
#   Integrates <KivoraAgentTrace /> into the chat pipeline, driven by
#   REAL /api/chat stream events:
#     reasoning → Thoughts · status start → Actions taken + toolsUsed
#     status exec → Files changed (real executed code, typing viewer)
#     status done → action completes/fails + output · done/error →
#     endTime, completion, persisted msg.trace via applyChatMeta.
#   When a row has a trace it supersedes the Reasoning block + task
#   board (subsets of the same data); legacy rows render as before.
# ════════════════════════════════════════════════════════════════════

def edit(path, pairs):
    s = open(path).read()
    n = 0
    for old, new, cnt in pairs:
        c = s.count(old)
        assert c == cnt, f'{path}: match {c} != {cnt} for {old[:80]!r}'
        s = s.replace(old, new)
        n += 1
    open(path, 'w').write(s)
    print(f'{path}: {n}/{len(pairs)} edits applied')

edit('app/chat/ChatClient.jsx', [
    # 1. import
    ("import UserAvatar from '@/components/UserAvatar'",
     "import UserAvatar from '@/components/UserAvatar'\nimport KivoraAgentTrace from './components/KivoraAgentTrace'", 1),
    # 2. collector state + helpers (after liveExec decl)
    ("  const [liveExec, setLiveExec] = useState(null)",
     """  const [liveExec, setLiveExec] = useState(null)
  // v5.55 — AgentTrace collector: accumulates REAL stream events into the
  // AgentTraceData contract (see components/KivoraAgentTrace.jsx header).
  // Mutable ref + tick counter: reasoning chunks arrive faster than
  // React state updates should; traceBump() schedules the re-render.
  const traceRef = useRef(null)
  const [traceTick, setTraceTick] = useState(0)
  const traceBump = () => setTraceTick(t => t + 1)
  const traceHasContent = t => !!(t && (Number(t.toolsUsed) > 0 || (t.sections && (
    (t.sections.actionsTaken || []).length || (t.sections.thoughts || []).length ||
    (t.sections.liveActivity || []).length || (t.sections.filesChanged || []).length ||
    (t.sections.todo || []).length))))
  // v5.55 — per-row trace: streaming rows read the live collector (only
  // once real agent activity exists); settled rows read msg.trace.
  const traceFor = (msg, streamingRow) => {
    void traceTick
    if (streamingRow) {
      const t = traceRef.current
      return t && traceHasContent(t) ? t : null
    }
    return msg.trace || null
  }""", 1),
    # 3. hydration guard (after the checkpoint hydrate block)
    ("""      } else delete msg.checkpoint
    } else delete msg.checkpoint
  }""",
     """      } else delete msg.checkpoint
    } else delete msg.checkpoint
  }
  // v5.55 — hydrate the persisted agent trace with the same shape guard.
  if (msg.trace != null) {
    const ok = typeof msg.trace === 'object' && !Array.isArray(msg.trace)
      && (Number(msg.trace.toolsUsed) > 0
        || (msg.trace.sections && Array.isArray(msg.trace.sections.actionsTaken) && msg.trace.sections.actionsTaken.length > 0))
    if (!ok) delete msg.trace
  }""", 1),
    # 4. send() init — fresh collector per turn
    ("""        let acc = ''
        let finalEvent = null""",
     """        let acc = ''
        let finalEvent = null
        // v5.55 — fresh AgentTrace collector per turn (drives the live
        // trace; applyChatMeta stamps the persisted msg.trace on settle)
        traceRef.current = { status: 'working', startTime: Date.now(), endTime: null, toolsUsed: 0, sections: { thoughts: [], filesRead: [], filesChanged: [], skills: [], actionsTaken: [], executionPlan: [], todo: [], liveActivity: [] }, finalResponse: null, failure: null, approval: null, _thoughtsBuf: '' }""", 1),
    # 5. reasoning hook
    ("""              liveReasoningRef.current = (liveReasoningRef.current + String(evt.v || '')).slice(-8000)
              setLiveReasoning(liveReasoningRef.current)""",
     """              liveReasoningRef.current = (liveReasoningRef.current + String(evt.v || '')).slice(-8000)
              setLiveReasoning(liveReasoningRef.current)
              if (traceRef.current) { traceRef.current._thoughtsBuf = (traceRef.current._thoughtsBuf + String(evt.v || '')).slice(-6000); traceBump() }""", 1),
    # 6. tool-start hook (tail of the start branch)
    ("            } else if (evt.type === 'status' && evt.phase === 'exec') {",
     """              if (traceRef.current) {
                const t = traceRef.current
                const buf = String(t._thoughtsBuf || '').trim()
                if (buf) { t.sections.thoughts.push(...buf.split(/\\n+/).map(x => x.trim()).filter(Boolean).slice(0, 6)); t.sections.thoughts = t.sections.thoughts.slice(-8) }
                t._thoughtsBuf = ''
                t.sections.actionsTaken.push({ command: String(evt.tool).slice(0, 40), status: 'active', output: '' })
                t.toolsUsed += 1
                t.sections.liveActivity.push({ label: `Tool started: ${String(evt.tool).slice(0, 40)}`, time: new Date().toTimeString().slice(0, 8) })
                traceBump()
              }
            } else if (evt.type === 'status' && evt.phase === 'exec') {""", 1),
    # 7. exec hook (before the Bolt terminal card)
    ("              // v5.30.50 — the inline Bolt terminal card mirrors the run",
     """              if (traceRef.current) {
                const t = traceRef.current
                t.sections.filesChanged.push({
                  name: `exec-${LANG_NAMES[evt.language_id] || 'code'}`,
                  meta: 'Executed · live',
                  lines: String(evt.code || '').split('\\n').slice(0, 24).map(l => ['ctx', l]),
                })
                t.sections.liveActivity.push({ label: `Executing ${LANG_NAMES[evt.language_id] || 'code'}`, time: new Date().toTimeString().slice(0, 8) })
                traceBump()
              }
              // v5.30.50 — the inline Bolt terminal card mirrors the run""", 1),
    # 8. tool-done hook (after the exec refresh)
    ("              if (liveExecRef.current) refreshAgentFiles()",
     """              if (liveExecRef.current) refreshAgentFiles()
              if (traceRef.current) {
                const t = traceRef.current
                const okDone = evt.success !== false
                const act = [...t.sections.actionsTaken].reverse().find(a => a.status === 'active' && (!evt.tool || a.command === evt.tool))
                if (act) {
                  act.status = okDone ? 'completed' : 'failed'
                  if (evt.output) act.output = String(evt.output).slice(0, 220)
                }
                const fc = t.sections.filesChanged.find(f => f.meta === 'Executed · live')
                if (fc) fc.meta = `Executed · exit ${evt.exit_code != null ? evt.exit_code : (okDone ? 0 : 1)}`
                t.sections.liveActivity.push({ label: `${okDone ? 'Completed' : 'Failed'}: ${String(evt.tool || 'tool').slice(0, 40)}`, time: new Date().toTimeString().slice(0, 8) })
                traceBump()
              }""", 1),
    # 9. settle — hand the live trace over
    ("""        setLiveTasks([])
        setLiveExec(null)
        const data = finalEvent || {}""",
     """        setLiveTasks([])
        setLiveExec(null)
        // v5.55 — the live trace handed over to msg.trace (applyChatMeta)
        traceRef.current = null
        setTraceTick(0)
        const data = finalEvent || {}""", 1),
    # 10. applyChatMeta — finalize + stamp msg.trace
    ("  const applyChatMeta = (msg, data, res) => {",
     """  const applyChatMeta = (msg, data, res) => {
    // v5.55 — finalize the AgentTrace collector and stamp msg.trace (the
    // persisted form; restored history renders it via traceFor). Only
    // turns with real agent activity carry a trace.
    if (traceRef.current) {
      const t = traceRef.current
      const buf = String(t._thoughtsBuf || '').trim()
      if (buf) { t.sections.thoughts.push(...buf.split(/\\n+/).map(x => x.trim()).filter(Boolean).slice(0, 6)); t.sections.thoughts = t.sections.thoughts.slice(-8) }
      t._thoughtsBuf = ''
      const failedTurn = !!(data && data.error)
      t.endTime = Date.now()
      t.status = failedTurn ? 'failed' : 'completed'
      if (failedTurn) t.failure = { copy: String((data && data.message) || 'The last action could not be completed.').slice(0, 200) }
      t.sections.actionsTaken.forEach(a => { if (a.status === 'active') a.status = failedTurn ? 'failed' : 'completed' })
      if (t.toolsUsed > 0 || t.sections.thoughts.length > 0 || t.sections.actionsTaken.length > 0) {
        t.finalResponse = { title: failedTurn ? 'The agent run hit an error.' : 'Agent run complete.', copy: null, outputs: [] }
        msg.trace = {
          status: t.status, startTime: t.startTime, endTime: t.endTime, toolsUsed: t.toolsUsed,
          sections: {
            thoughts: t.sections.thoughts.slice(-8),
            filesRead: [], filesChanged: t.sections.filesChanged.slice(-4), skills: [],
            actionsTaken: t.sections.actionsTaken.slice(-12).map(a => ({ command: a.command, status: a.status, output: a.output })),
            executionPlan: [], todo: [],
            liveActivity: t.sections.liveActivity.slice(-12),
          },
          finalResponse: t.finalResponse, failure: t.failure, approval: null,
        }
      }
      traceRef.current = null
    }""", 1),
    # 11. render — trace mount (supersedes the subset blocks)
    ("                    {/* ── v5.30.49 Reasoning block ──",
     """                    {/* ── v5.55 — KivoraAgentTrace: the unified agent-workflow
                        surface, fed by the REAL /api/chat event stream
                        (reasoning → Thoughts, status start/exec/done →
                        Actions taken + Files changed, done → completion).
                        Renders only when the turn actually ran tools;
                        when it does, it supersedes the Reasoning block and
                        task board (subsets of the same data). The final
                        text response still renders below the trace in the
                        standard message bubble. ── */}
                    {msg.role === 'assistant' && traceFor(msg, isStreamingRow) && (
                      <KivoraAgentTrace data={traceFor(msg, isStreamingRow)} onRetry={() => rerunFrom(i)} />
                    )}
                    {/* ── v5.30.49 Reasoning block ──""", 1),
    # 12. legacy blocks yield to the trace
    ("                    {msg.role === 'assistant' && (msg.reasoning || (isStreamingRow && (liveReasoning || liveToolName))) && (",
     "                    {msg.role === 'assistant' && !traceFor(msg, isStreamingRow) && (msg.reasoning || (isStreamingRow && (liveReasoning || liveToolName))) && (", 1),
    ("                    {msg.role === 'assistant' && (isStreamingRow\n                      ? liveTasks.length > 0",
     "                    {msg.role === 'assistant' && !traceFor(msg, isStreamingRow) && (isStreamingRow\n                      ? liveTasks.length > 0", 1),
])

print('v5.55.0 transform complete')
