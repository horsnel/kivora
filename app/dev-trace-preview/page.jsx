'use client'
// THROWAWAY capture harness — created only for the v5.55 dev-server
// state-panel screenshots; deleted before the turn ends, never shipped.
import KivoraAgentTrace from '../chat/components/KivoraAgentTrace'

const sample = {
  status: 'completed',
  startTime: Date.now() - 42000,
  endTime: Date.now(),
  toolsUsed: 2,
  context: 'Workspace · Capture harness',
  sections: {
    thoughts: ['Harness thought: verifying the dev-only state preview panel.'],
    filesRead: [],
    filesChanged: [],
    skills: [],
    actionsTaken: [
      { command: 'echo harness', status: 'completed', output: 'ok' },
      { command: 'python3 -c "print(1)"', status: 'completed', output: '1' },
    ],
    executionPlan: [], todo: [], liveActivity: [],
  },
  finalResponse: { title: 'Agent run complete.', copy: null, outputs: [] },
}

export default function Page() {
  return (
    <div style={{ maxWidth: 720, margin: '40px auto', background: '#050505', minHeight: '100vh', padding: '0 16px' }}>
      <KivoraAgentTrace data={sample} />
    </div>
  )
}
