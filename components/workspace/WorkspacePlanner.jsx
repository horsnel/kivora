'use client'
// ════════════════════════════════════════════════════════════════════
// WorkspacePlanner (v5.31.1) — the planning area that connects tasks
// and projects: a month calendar (plus an upcoming list) over task due
// dates, project target dates and milestone dates. Navigates between
// dates; tapping an item jumps to its section. No external calendar
// integration, per the brief.
// ════════════════════════════════════════════════════════════════════
import { useEffect, useState, useCallback, useMemo } from 'react'

const MONTHS_AHEAD = 30

export default function WorkspacePlanner({ getToken, t, goTo }) {
  const [tasks, setTasks] = useState(null)
  const [projects, setProjects] = useState(null)
  const [cursor, setCursor] = useState(() => { const d = new Date(); return { y: d.getFullYear(), m: d.getMonth() } })
  const [selected, setSelected] = useState(null) // 'YYYY-MM-DD'
  const [mode, setMode] = useState('month') // month | upcoming
  const [failed, setFailed] = useState(false)
  const [signedOut, setSignedOut] = useState(false)

  const headers = async () => {
    const token = (await getToken?.()) || ''
    return token ? { Authorization: `Bearer ${token}` } : {}
  }

  const load = useCallback(async () => {
    setTasks(null)
    setFailed(false)
    setSignedOut(false)
    try {
      const h = await headers()
      const [tr, pr] = await Promise.all([
        fetch('/api/workspace/tasks?view=all', { headers: h }),
        fetch('/api/workspace/projects', { headers: h }),
      ])
      if (tr.status === 401) { setSignedOut(true); setTasks([]); return }
      const tj = await tr.json()
      const pj = await pr.json().catch(() => null)
      if (!tj.ok) setFailed(true); else setTasks(tj.tasks || [])
      if (pj?.ok) setProjects(pj.projects || [])
    } catch { setFailed(true) }
  }, [getToken]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load() }, [load])

  // items on a date: task deadlines, project targets, milestone dates
  const itemsOn = useCallback((dateStr) => {
    const out = []
    for (const x of tasks || []) {
      if (x.due_date === dateStr && x.status !== 'done') out.push({ kind: 'task', label: x.title, priority: x.priority, status: x.status })
    }
    for (const p of projects || []) {
      if (p.target_date === dateStr) out.push({ kind: 'project', label: p.name, status: p.status })
      for (const m of p.milestones || []) {
        if (m.date === dateStr) out.push({ kind: 'milestone', label: `${p.name}: ${m.title}`, done: m.done })
      }
    }
    return out
  }, [tasks, projects])

  const grid = useMemo(() => {
    const first = new Date(cursor.y, cursor.m, 1)
    const startDow = first.getDay() // 0 Sunday
    const daysInMonth = new Date(cursor.y, cursor.m + 1, 0).getDate()
    const cells = []
    for (let i = 0; i < startDow; i++) cells.push(null)
    for (let d = 1; d <= daysInMonth; d++) cells.push(`${cursor.y}-${String(cursor.m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`)
    while (cells.length % 7 !== 0) cells.push(null)
    return cells
  }, [cursor])

  const upcoming = useMemo(() => {
    const todayStr = new Date().toISOString().slice(0, 10)
    const end = new Date(Date.now() + MONTHS_AHEAD * 86400000).toISOString().slice(0, 10)
    const out = []
    for (const x of tasks || []) {
      if (x.due_date && x.status !== 'done' && x.due_date >= todayStr && x.due_date <= end) out.push({ date: x.due_date, kind: 'task', label: x.title })
    }
    for (const p of projects || []) {
      if (p.target_date && p.target_date >= todayStr && p.target_date <= end && p.status !== 'completed' && p.status !== 'archived') out.push({ date: p.target_date, kind: 'project', label: p.name })
      for (const m of p.milestones || []) {
        if (m.date && !m.done && m.date >= todayStr && m.date <= end) out.push({ date: m.date, kind: 'milestone', label: `${p.name}: ${m.title}` })
      }
    }
    return out.sort((a, b) => a.date.localeCompare(b.date)).slice(0, 12)
  }, [tasks, projects])

  if (signedOut) {
    return (
      <div className="px-6 py-12 text-center">
        <p className="text-[13.5px] text-[#a3a3a3] leading-relaxed mb-4">{t('vfs.signin')}</p>
        <a href="/auth" className="inline-block px-5 py-2.5 rounded-xl bg-[#f87171] text-white text-[13px] font-semibold hover:bg-[#ef4444] transition-colors">{t('vfs.signin_cta')}</a>
      </div>
    )
  }

  const todayStr = new Date().toISOString().slice(0, 10)
  const monthLabel = new Date(cursor.y, cursor.m, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
  const weekdayShort = [...Array(7)].map((_, i) => new Date(2024, 8, 1 + i).toLocaleDateString(undefined, { weekday: 'narrow' })) // Sep 1 2024 was a Sunday
  const move = (delta) => setCursor(({ y, m }) => { const nm = m + delta; return { y: y + Math.floor(nm / 12), m: ((nm % 12) + 12) % 12 } })

  const KindDot = ({ kind }) => (
    <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: kind === 'task' ? '#f87171' : kind === 'project' ? '#38bdf8' : '#facc15' }} />
  )

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="shrink-0 px-3 pt-1 pb-2 flex items-center gap-1.5">
        {['month', 'upcoming'].map((m) => (
          <button key={m} type="button" onClick={() => setMode(m)} className={`px-2.5 h-8 rounded-lg border text-[11.5px] font-medium transition-colors ${mode === m ? 'bg-[#f87171]/15 border-[#f87171]/40 text-[#f87171]' : 'bg-[#1c1c1c] border-[#2a2a2a] text-[#e5e5e5] hover:border-[#404040]'}`}>
            {t(m === 'month' ? 'ws.plan.calendar' : 'ws.plan.upcoming')}
          </button>
        ))}
        {mode === 'month' && (
          <div className="ml-auto flex items-center gap-1">
            <button type="button" onClick={() => move(-1)} aria-label={t('ws.back')} className="w-8 h-8 rounded-lg bg-[#1c1c1c] border border-[#2a2a2a] text-[#a3a3a3] hover:text-white flex items-center justify-center transition-colors">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6" /></svg>
            </button>
            <span className="text-[12px] text-white font-medium px-1.5 min-w-[110px] text-center">{monthLabel}</span>
            <button type="button" onClick={() => move(1)} aria-label={t('ws.plan.next')} className="w-8 h-8 rounded-lg bg-[#1c1c1c] border border-[#2a2a2a] text-[#a3a3a3] hover:text-white flex items-center justify-center transition-colors">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M9 18l6-6-6-6" /></svg>
            </button>
          </div>
        )}
      </div>

      <div className="flex-1 overflow-y-auto overscroll-contain px-2 pb-2">
        {tasks === null && (
          <div className="flex items-center justify-center py-14">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" className="animate-spin text-[#f87171]"><circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2.4" opacity="0.2" /><path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /></svg>
          </div>
        )}
        {failed && <p className="px-6 py-12 text-center text-[13px] text-[#737373]">{t('ws.error')}</p>}

        {mode === 'month' && tasks !== null && !failed && (
          <>
            <div className="grid grid-cols-7 gap-0.5 px-0.5 mb-1">
              {weekdayShort.map((d, i) => <div key={i} className="text-center text-[9px] uppercase text-[#525252] font-semibold py-1">{d}</div>)}
            </div>
            <div className="grid grid-cols-7 gap-0.5 px-0.5">
              {grid.map((dateStr, i) => {
                if (!dateStr) return <div key={`e${i}`} className="aspect-square rounded-lg bg-transparent" />
                const day = Number(dateStr.slice(8))
                const items = itemsOn(dateStr)
                const isToday = dateStr === todayStr
                const isSel = dateStr === selected
                return (
                  <button
                    key={dateStr}
                    type="button"
                    onClick={() => setSelected(isSel ? null : dateStr)}
                    className={`aspect-square rounded-lg p-1 flex flex-col items-center transition-colors border ${isSel ? 'bg-[#f87171]/15 border-[#f87171]/50' : isToday ? 'bg-white/[0.06] border-[#404040]' : 'bg-[#141414] border-[#1f1f1f] hover:border-[#333333]'}`}
                  >
                    <span className={`text-[10.5px] leading-none ${isToday ? 'text-[#f87171] font-bold' : 'text-[#a3a3a3]'}`}>{day}</span>
                    {items.length > 0 && (
                      <span className="flex gap-0.5 mt-1 flex-wrap justify-center max-w-full">
                        {items.slice(0, 3).map((it, j) => <KindDot key={j} kind={it.kind} />)}
                        {items.length > 3 && <span className="text-[7px] text-[#525252] leading-none">+{items.length - 3}</span>}
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
            <div className="flex items-center gap-3 px-1.5 mt-2 mb-1 text-[9px] text-[#525252]">
              <span className="flex items-center gap-1"><KindDot kind="task" />{t('ws.nav.tasks')}</span>
              <span className="flex items-center gap-1"><KindDot kind="project" />{t('ws.nav.projects')}</span>
              <span className="flex items-center gap-1"><KindDot kind="milestone" />{t('ws.proj.milestones')}</span>
            </div>

            {selected && (
              <div className="rounded-2xl bg-[#141414] border border-[#262626] p-3 mt-1 mx-0.5">
                <p className="text-[11.5px] font-semibold text-white mb-1.5">{new Date(`${selected}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })}</p>
                {itemsOn(selected).length === 0 && <p className="text-[11.5px] text-[#525252]">{t('ws.plan.dayEmpty')}</p>}
                {itemsOn(selected).map((it, i) => (
                  <button key={i} type="button" onClick={() => goTo(it.kind === 'task' ? 'tasks' : 'projects')} className="w-full flex items-center gap-2 px-1 py-1.5 rounded-lg hover:bg-white/[0.04] text-left">
                    <KindDot kind={it.kind} />
                    <span className="flex-1 text-[12px] text-[#d4d4d4] truncate">{it.label}</span>
                  </button>
                ))}
              </div>
            )}
          </>
        )}

        {mode === 'upcoming' && tasks !== null && !failed && (
          <div className="rounded-2xl bg-[#141414] border border-[#262626] p-2 mx-0.5">
            {upcoming.length === 0 && <p className="text-[12.5px] text-[#525252] text-center py-6 px-4">{t('ws.plan.empty')}</p>}
            {upcoming.map((it, i) => (
              <button key={i} type="button" onClick={() => goTo(it.kind === 'task' ? 'tasks' : 'projects')} className="w-full flex items-center gap-2.5 px-2 py-2 rounded-lg hover:bg-white/[0.04] text-left">
                <span className="text-[10.5px] text-[#a3a3a3] shrink-0 w-12">{new Date(`${it.date}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>
                <KindDot kind={it.kind} />
                <span className="flex-1 min-w-0 text-[12.5px] text-[#d4d4d4] truncate">{it.label}</span>
                {it.date === todayStr && <span className="text-[9px] uppercase font-bold text-[#f87171] shrink-0">{t('ws.plan.today')}</span>}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
