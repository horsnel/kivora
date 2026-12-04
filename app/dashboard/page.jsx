'use client'
import { useState, useEffect, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { supabasePublic } from '@/lib/supabase'
import { authFetch } from '@/lib/authFetch'
import { IconBookmark, IconChat, IconTrash, IconArrowRight, IconMail, IconClock, IconCode, IconBook, IconFlame, IconTarget, IconPlus, IconClose, IconCheck, IconSearch, IconStar, IconMoney, IconLightning, IconGlobe } from '@/components/Icons'
import { useTranslation } from '@/components/LanguageProvider'
import ConfirmDialog from '@/components/ConfirmDialog'
import CreditPill from '@/components/CreditPill'
import InstallPrompt from '@/components/InstallPrompt'
import { BentoLabel, BentoHeroChip, BentoList, BentoChip } from '@/components/bento'

function IconActivity({ size = 16, className = '' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" className={className}>
      <path d="M2 14l3-6 3 4 3-8 3 6" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
  )
}

// Human-readable tool type labels
const TOOL_LABELS = {
  chat: 'AI Chat',
  study_homework: 'Homework Helper',
  study_essay: 'Essay Outliner',
  study_research: 'Research Summarizer',
  study_citation: 'Citation Generator',
  study_coding: 'Coding Practice',
  study_notes: 'Study Notes Generator',
  devtools_code_explainer: 'Code Explainer',
  devtools_regex: 'Regex Generator',
  devtools_json_formatter: 'JSON Formatter',
  devtools_readme: 'README Generator',
  devtools_sql_builder: 'SQL Builder',
  devtools_api_analyzer: 'API Analyzer',
  devtools_code_reviewer: 'Code Reviewer',
  devtools_math_solver: 'Math Solver',
  devtools_email_writer: 'Email Writer',
  devtools_cold_email: 'Cold Email',
  devtools_pitch_writer: 'Pitch Writer',
  devtools_job_desc: 'Job Description',
  devtools_sop_writer: 'SOP Writer',
  devtools_terminal: 'Terminal Helper',
  devtools_text_improver: 'Text Improver',
  devtools_translator: 'Translator',
  devtools_summariser: 'Summariser',
  devtools_api_tester: 'API Tester',
  devtools_diff_checker: 'Diff Checker',
  devtools_base64: 'Base64',
  devtools_jwt_decoder: 'JWT Decoder',
  devtools_csv_analyser: 'CSV Analyser',
  devtools_data_to_schema: 'Schema Generator',
  devtools_git_helper: 'Git Helper',
  devtools_env_checker: 'Env Auditor',
  explore: 'Explore',
  reelpen: 'ReelPen',
  vision: 'Vision',
  image_gen: 'Image Generation',
  image3d: '3D Viewer',
  sandbox: 'Sandbox',
}

const TOOL_CATEGORIES = {
  chat: 'Chat',
  study_homework: 'StudyDesk',
  study_essay: 'StudyDesk',
  study_research: 'StudyDesk',
  study_citation: 'StudyDesk',
  study_coding: 'StudyDesk',
  study_notes: 'StudyDesk',
  devtools_code_explainer: 'DevTools',
  devtools_regex: 'DevTools',
  devtools_json_formatter: 'DevTools',
  devtools_readme: 'DevTools',
  devtools_sql_builder: 'DevTools',
  devtools_api_analyzer: 'DevTools',
  devtools_code_reviewer: 'DevTools',
  devtools_math_solver: 'DevTools',
  devtools_email_writer: 'DevTools',
  devtools_cold_email: 'DevTools',
  devtools_pitch_writer: 'DevTools',
  devtools_job_desc: 'DevTools',
  devtools_sop_writer: 'DevTools',
  devtools_terminal: 'DevTools',
  devtools_text_improver: 'DevTools',
  devtools_translator: 'DevTools',
  devtools_summariser: 'DevTools',
  devtools_api_tester: 'DevTools',
  devtools_diff_checker: 'DevTools',
  devtools_base64: 'DevTools',
  devtools_jwt_decoder: 'DevTools',
  devtools_csv_analyser: 'DevTools',
  devtools_data_to_schema: 'DevTools',
  devtools_git_helper: 'DevTools',
  devtools_env_checker: 'DevTools',
  explore: 'Explore',
  reelpen: 'ReelPen',
  vision: 'Vision',
  image_gen: 'Image Gen',
  image3d: '3D Viewer',
  sandbox: 'Sandbox',
}

// Icon colors per category
const CATEGORY_COLORS = {
  Chat: { dot: 'bg-red-500', text: 'text-red-400' },
  StudyDesk: { dot: 'bg-emerald-400', text: 'text-emerald-400' },
  DevTools: { dot: 'bg-blue-400', text: 'text-blue-400' },
  Explore: { dot: 'bg-amber-400', text: 'text-amber-400' },
  ReelPen: { dot: 'bg-pink-400', text: 'text-pink-400' },
  Vision: { dot: 'bg-cyan-400', text: 'text-cyan-400' },
  'Image Gen': { dot: 'bg-purple-400', text: 'text-purple-400' },
  '3D Viewer': { dot: 'bg-indigo-400', text: 'text-indigo-400' },
  Sandbox: { dot: 'bg-yellow-400', text: 'text-yellow-400' },
}

function formatDuration(ms) {
  if (!ms || ms < 1000) return '<1s'
  const seconds = Math.floor(ms / 1000)
  if (seconds < 60) return `${seconds}s`
  const minutes = Math.floor(seconds / 60)
  const remainingSeconds = seconds % 60
  if (minutes < 60) return remainingSeconds > 0 ? `${minutes}m ${remainingSeconds}s` : `${minutes}m`
  const hours = Math.floor(minutes / 60)
  const remainingMinutes = minutes % 60
  return `${hours}h ${remainingMinutes}m`
}

function formatDurationShort(ms) {
  if (!ms || ms < 1000) return '0m'
  const minutes = Math.floor(ms / 60000)
  if (minutes < 60) return `${minutes}m`
  const hours = Math.floor(minutes / 60)
  const remainingMinutes = minutes % 60
  return remainingMinutes > 0 ? `${hours}h ${remainingMinutes}m` : `${hours}h`
}

/** Compute streak info from session data */
function computeStreak(sessions) {
  if (!sessions || sessions.length === 0) return { current: 0, best: 0 }

  // Group sessions by date string (YYYY-MM-DD)
  const daySet = new Set()
  sessions.forEach(s => {
    if (s.created_at) {
      const d = new Date(s.created_at)
      daySet.add(`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`)
    }
  })

  const days = [...daySet].sort().reverse() // most recent first
  if (days.length === 0) return { current: 0, best: 0 }

  // Current streak: count consecutive days from today backwards
  const today = new Date()
  const todayStr = `${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}-${String(today.getDate()).padStart(2,'0')}`
  const yesterday = new Date(today)
  yesterday.setDate(yesterday.getDate() - 1)
  const yesterdayStr = `${yesterday.getFullYear()}-${String(yesterday.getMonth()+1).padStart(2,'0')}-${String(yesterday.getDate()).padStart(2,'0')}`

  let currentStreak = 0
  // Start from today or yesterday (to handle mid-day)
  let checkDate = daySet.has(todayStr) ? today : daySet.has(yesterdayStr) ? yesterday : null
  if (checkDate) {
    while (true) {
      const ds = `${checkDate.getFullYear()}-${String(checkDate.getMonth()+1).padStart(2,'0')}-${String(checkDate.getDate()).padStart(2,'0')}`
      if (daySet.has(ds)) {
        currentStreak++
        checkDate.setDate(checkDate.getDate() - 1)
      } else {
        break
      }
    }
  }

  // Best streak: find longest consecutive run in all days
  const sortedDays = [...daySet].sort()
  let bestStreak = 1
  let runStreak = 1
  for (let i = 1; i < sortedDays.length; i++) {
    const prev = new Date(sortedDays[i-1])
    const curr = new Date(sortedDays[i])
    const diff = Math.round((curr - prev) / (1000 * 60 * 60 * 24))
    if (diff === 1) {
      runStreak++
      bestStreak = Math.max(bestStreak, runStreak)
    } else {
      runStreak = 1
    }
  }
  if (sortedDays.length === 0) bestStreak = 0

  return { current: currentStreak, best: Math.max(bestStreak, currentStreak) }
}

/** Build weekly heatmap data (last 4 weeks) */
function buildWeeklyHeatmap(sessions) {
  // 7 columns (Mon-Sun), 4 rows (weeks)
  const heatmap = Array.from({ length: 4 }, () => Array.from({ length: 7 }, () => 0))

  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const dayOfWeek = today.getDay() // 0=Sun, 1=Mon...
  const adjustedDay = dayOfWeek === 0 ? 6 : dayOfWeek - 1 // 0=Mon, 6=Sun

  // Count sessions per day for last 28 days
  const dayCounts = {}
  sessions.forEach(s => {
    if (s.created_at) {
      const d = new Date(s.created_at)
      const ds = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`
      dayCounts[ds] = (dayCounts[ds] || 0) + 1
    }
  })

  // Fill in the 4x7 grid
  for (let w = 3; w >= 0; w--) {
    for (let d = 0; d < 7; d++) {
      const daysAgo = (3 - w) * 7 + (adjustedDay - d)
      const cellDate = new Date(today)
      cellDate.setDate(cellDate.getDate() - daysAgo)
      const ds = `${cellDate.getFullYear()}-${String(cellDate.getMonth()+1).padStart(2,'0')}-${String(cellDate.getDate()).padStart(2,'0')}`
      heatmap[w][d] = dayCounts[ds] || 0
    }
  }

  return heatmap
}

export default function DashboardPage() {
  const router = useRouter()
  const { t } = useTranslation()
  // v5.17 — pending destructive action for the confirm card
  const [pendingDelete, setPendingDelete] = useState(null)
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  const [saves, setSaves] = useState([])
  const [chats, setChats] = useState([])
  const [contactMsgs, setContactMsgs] = useState([])
  const [isAdmin, setIsAdmin] = useState(false)
  const [tab, setTab] = useState('saved')
  const [expandedMsg, setExpandedMsg] = useState(null)
  const [activityData, setActivityData] = useState(null)
  const [activityRange, setActivityRange] = useState('week')
  const [allTimeSessions, setAllTimeSessions] = useState([])

  // ── Goals state (moved from home page) ──
  const [goals, setGoals] = useState([])
  const [showGoalModal, setShowGoalModal] = useState(false)
  const [newGoalType, setNewGoalType] = useState('template')
  const [customGoalTitle, setCustomGoalTitle] = useState('')
  const [customGoalMilestones, setCustomGoalMilestones] = useState('')
  const [showGapAnalysis, setShowGapAnalysis] = useState(null)
  const [gapInput, setGapInput] = useState({ current: '', target: '' })

  useEffect(() => { checkAuth() }, [])

  async function checkAuth() {
    if (!supabasePublic) { router.push('/auth'); return }
    try {
      const { data: { user } } = await supabasePublic.auth.getUser()
      if (!user) { router.push('/auth'); return }
      setUser(user)
      // Check if user has completed onboarding — redirect if not. Also grab
      // is_admin to gate the Messages tab (contact submissions are admin-only).
      const { data: profile } = await supabasePublic.from('profiles').select('onboarding_done, is_admin').eq('id', user.id).single()
      setIsAdmin(!!profile?.is_admin)
      if (!profile?.onboarding_done) { router.push('/onboarding'); return }
      await Promise.all([loadSaves(user.id), loadChats(user.id), loadMessages(), loadAllTimeSessions(user.id)])
      // Load goals from localStorage
      try {
        const saved = localStorage.getItem('kv_discover_goals')
        if (saved) setGoals(JSON.parse(saved))
      } catch (_) {}
      setLoading(false)
    } catch (err) {
      console.error('Dashboard auth check failed:', err)
      router.push('/auth')
    }
  }

  async function loadSaves(id) {
    if (!supabasePublic) return
    try {
      const { data } = await supabasePublic.from('saved_results').select('*').eq('user_id', id).order('created_at', { ascending: false })
      if (data) setSaves(data)
    } catch {}
  }

  async function loadChats(id) {
    if (!supabasePublic) return
    try {
      const { data } = await supabasePublic.from('chat_sessions').select('id,messages,updated_at').eq('user_id', id).order('updated_at', { ascending: false }).limit(20)
      if (data) setChats(data)
    } catch {}
  }

  async function loadMessages() {
    try {
      // Contact submissions are admin-only — non-admins get 403 and an empty list
      const res = await authFetch('/api/messages')
      if (res.ok) {
        const data = await res.json()
        setContactMsgs(data.submissions || [])
      } else {
        setContactMsgs([])
      }
    } catch {}
  }

  async function loadAllTimeSessions(userId) {
    try {
      const res = await authFetch('/api/study-sessions?range=all')
      if (res.ok) {
        const data = await res.json()
        setAllTimeSessions(data.sessions || [])
      }
    } catch {}
  }

  async function loadActivity(range) {
    try {
      if (!user) return
      const res = await authFetch(`/api/study-sessions?range=${range || activityRange}`)
      if (res.ok) {
        const data = await res.json()
        setActivityData(data)
      }
    } catch {}
  }

  // Load activity when tab is switched to activity/tools or range changes
  useEffect(() => {
    if ((tab === 'activity' || tab === 'tools') && user) loadActivity()
  }, [tab, activityRange, user])

  async function deleteSave(id) {
    if (!supabasePublic) return
    try {
      await supabasePublic.from('saved_results').delete().eq('id', id)
      setSaves(p => p.filter(s => s.id !== id))
    } catch {}
  }

  // v5.17 — deletes route through the "Are you sure?" card
  function requestDelete(kind, id) {
    setPendingDelete({ kind, id })
  }

  async function markRead(id) {
    await authFetch(`/api/messages?markRead=${id}`)
    setContactMsgs(p => p.map(m => m.id === id ? { ...m, read: true } : m))
  }

  async function deleteMessage(id) {
    await authFetch('/api/messages', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) })
    setContactMsgs(p => p.filter(m => m.id !== id))
    if (expandedMsg === id) setExpandedMsg(null)
  }

  const unreadCount = contactMsgs.filter(m => !m.read).length

  // ── Goal helpers ──
  const GOAL_TEMPLATES = [
    { label: 'Win a Scholarship', icon: IconStar, milestones: ['Research scholarships', 'Prepare documents', 'Write essays', 'Get recommendations', 'Submit applications', 'Follow up'] },
    { label: 'Land an Internship', icon: IconTarget, milestones: ['Build portfolio', 'Prepare resume', 'Network & apply', 'Practice interviews', 'Accept offer', 'Onboard & perform'] },
    { label: 'Start a Side Hustle', icon: IconMoney, milestones: ['Validate idea', 'Build MVP', 'Find first customers', 'Optimize process', 'Scale revenue', 'Automate'] },
    { label: 'Learn a New Skill', icon: IconLightning, milestones: ['Choose skill & resources', 'Set schedule', 'Practice daily', 'Build projects', 'Get feedback', 'Teach others'] },
    { label: 'Get a Remote Job', icon: IconGlobe, milestones: ['Identify target roles', 'Optimize profiles', 'Build presence', 'Apply strategically', 'Ace interviews', 'Negotiate offer'] },
  ]

  function addTemplateGoal(template) {
    const newGoal = {
      id: Date.now(),
      title: template.label,
      milestones: template.milestones.map(m => ({ text: m, done: false })),
      type: 'template',
      createdAt: new Date().toISOString(),
    }
    setGoals(prev => [newGoal, ...prev])
    setShowGoalModal(false)
  }

  function addCustomGoal() {
    if (!customGoalTitle.trim()) return
    const milestones = customGoalMilestones
      .split('\n').map(s => s.trim()).filter(Boolean)
      .map(text => ({ text, done: false }))
    const newGoal = {
      id: Date.now(),
      title: customGoalTitle.trim(),
      milestones: milestones.length > 0 ? milestones : [{ text: 'Get started', done: false }],
      type: 'custom',
      createdAt: new Date().toISOString(),
    }
    setGoals(prev => [newGoal, ...prev])
    setShowGoalModal(false)
    setCustomGoalTitle('')
    setCustomGoalMilestones('')
  }

  function toggleMilestone(goalId, milestoneIndex) {
    setGoals(prev => prev.map(g => {
      if (g.id !== goalId) return g
      const updated = [...g.milestones]
      updated[milestoneIndex] = { ...updated[milestoneIndex], done: !updated[milestoneIndex].done }
      return { ...g, milestones: updated }
    }))
  }

  function deleteGoal(goalId) {
    setGoals(prev => prev.filter(g => g.id !== goalId))
  }

  function goalProgress(goal) {
    if (!goal.milestones.length) return 0
    return Math.round((goal.milestones.filter(m => m.done).length / goal.milestones.length) * 100)
  }

  // Persist goals
  useEffect(() => {
    try { localStorage.setItem('kv_discover_goals', JSON.stringify(goals)) } catch (_) {}
  }, [goals])

  // Streak calculation from all-time sessions
  const streakInfo = useMemo(() => computeStreak(allTimeSessions), [allTimeSessions])

  // Weekly heatmap from all-time sessions
  const heatmapData = useMemo(() => buildWeeklyHeatmap(allTimeSessions), [allTimeSessions])
  const heatmapMax = useMemo(() => {
    const max = Math.max(...heatmapData.flat(), 1)
    return max
  }, [heatmapData])

  if (loading) return (
    <div className="min-h-screen bg-[#0a0a0a]">
      <div className="max-w-5xl mx-auto px-4 py-10">
        <div className="flex items-start justify-between mb-8">
          <div className="flex items-center gap-3">
            <div className="skeleton w-9 h-9 rounded-xl" />
            <div>
              <div className="skeleton w-24 h-5 rounded mb-1.5" />
              <div className="skeleton w-36 h-3 rounded" />
            </div>
          </div>
          <div className="skeleton w-20 h-7 rounded-lg" />
        </div>
        <div className="skeleton rounded-2xl h-[86px] mb-6" />
        <div className="skeleton border border-white/5 p-1 rounded-2xl mb-6 h-10" />
        <div className="space-y-2">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="skeleton border border-white/5 rounded-3xl h-16" />
          ))}
        </div>
      </div>
    </div>
  )

  // Compute activity stats for the overview card
  const activitySessions = activityData?.sessions || []
  const totalTimeMs = activityData?.stats?.totalTimeMs || 0
  const totalSessions = activityData?.stats?.totalSessions || 0
  const toolBreakdown = activityData?.stats?.toolBreakdown || {}
  const subjectBreakdown = activityData?.stats?.subjectBreakdown || {}

  // Group tool breakdown by category (Chat, StudyDesk, DevTools)
  const categoryBreakdown = {}
  Object.entries(toolBreakdown).forEach(([tool, data]) => {
    const cat = TOOL_CATEGORIES[tool] || 'Other'
    if (!categoryBreakdown[cat]) categoryBreakdown[cat] = { count: 0, timeMs: 0 }
    categoryBreakdown[cat].count += data.count
    categoryBreakdown[cat].timeMs += data.timeMs
  })

  // Top subjects sorted by count
  const topSubjects = Object.entries(subjectBreakdown).sort((a, b) => b[1] - a[1]).slice(0, 8)

  // Heatmap color for a cell value
  function heatmapColor(count) {
    if (count === 0) return 'bg-[#1a1a1a]'
    const ratio = count / heatmapMax
    if (ratio < 0.25) return 'bg-red-900/40'
    if (ratio < 0.5) return 'bg-red-700/50'
    if (ratio < 0.75) return 'bg-red-600/60'
    return 'bg-red-500/80'
  }

  return (
    <main className="min-h-screen bg-[#0a0a0a]">
      <InstallPrompt />
      <div className="max-w-5xl mx-auto px-4 py-10">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 mb-7 animate-fade-up">
          <h1 className="text-3xl font-semibold text-white tracking-tight">{t('dashboard.title')}</h1>
        </div>

        {/* v5.34.0 — Bento overview (the AI Settings composition):
            a featured Study Streak hero (the Active Model pattern) beside
            the Weekly Activity glass card, then the compact stat tiles
            (the Voice/Usage split-row pattern). CreditPill keeps its own
            established look inside the tile row. */}
        <BentoLabel>Overview</BentoLabel>
        {/* v5.40.0 — compact featured band: one row = icon | label + value + best | action.
            Weekly Activity takes the wide side; best-streak is secondary inline info. */}
        <div className={`grid grid-cols-1 ${allTimeSessions.length > 0 ? 'lg:grid-cols-3' : ''} gap-3 mb-3`}>
          <div className={`bg-gradient-to-br from-[#1a1a1a] to-[#0a0a0a] rounded-2xl p-4 relative overflow-hidden flex items-center gap-3.5 ${allTimeSessions.length > 0 ? '' : 'lg:col-span-3'}`}>
            <div className="absolute -top-10 -right-10 w-32 h-32 bg-red-500/10 blur-3xl rounded-full" />
            <BentoHeroChip><IconFlame size={18} /></BentoHeroChip>
            <div className="relative flex-1 min-w-0">
              <div className="text-[10px] text-gray-500 font-medium uppercase tracking-wide">{t('dashboard.study_streak')}</div>
              <div className="flex items-baseline gap-2 mt-0.5">
                <span className="text-2xl font-bold text-white tracking-tight leading-none">
                  {streakInfo.current > 0 && <IconFlame size={14} className="inline text-orange-400 mr-0.5 -mt-1" />}
                  {streakInfo.current}d
                </span>
                <span className="text-[11px] text-gray-500">Best {streakInfo.best}d</span>
              </div>
            </div>
            <button onClick={() => setTab('activity')} className="relative shrink-0 px-3.5 py-2 bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-medium text-white rounded-lg transition-colors">
              {t('dashboard.tab_activity')}
            </button>
          </div>

          {allTimeSessions.length > 0 && (
            <div className="bg-[#0a0a0a]/80 backdrop-blur-xl rounded-2xl p-4 lg:col-span-2">
              <div className="flex items-center gap-2 mb-2.5">
                <div className="w-6 h-6 bg-red-600/10 rounded-lg flex items-center justify-center">
                  <IconActivity size={14} className="text-red-400" />
                </div>
                <span className="text-caption text-muted">{t('dashboard.weekly_activity')}</span>
              </div>
              <div className="space-y-1">
                {/* Day labels header */}
                <div className="grid grid-cols-7 gap-1 mb-1">
                  {['M','T','W','T','F','S','S'].map((d, i) => (
                    <div key={i} className="text-[9px] text-muted2 text-center font-medium">{d}</div>
                  ))}
                </div>
                {/* Heatmap rows (week 0 = oldest, week 3 = current) */}
                {heatmapData.map((week, wi) => (
                  <div key={wi} className="grid grid-cols-7 gap-1">
                    {week.map((count, di) => (
                      <div
                        key={di}
                        className={`aspect-square rounded-sm ${heatmapColor(count)} transition-colors`}
                        title={count > 0 ? `${count} session${count !== 1 ? 's' : ''}` : 'No activity'}
                      />
                    ))}
                  </div>
                ))}
              </div>
              <div className="flex items-center gap-2 mt-2">
                <span className="text-[9px] text-muted2">Less</span>
                <div className="flex gap-0.5">
                  <div className="w-2.5 h-2.5 rounded-sm bg-[#1a1a1a]" />
                  <div className="w-2.5 h-2.5 rounded-sm bg-red-900/40" />
                  <div className="w-2.5 h-2.5 rounded-sm bg-red-700/50" />
                  <div className="w-2.5 h-2.5 rounded-sm bg-red-600/60" />
                  <div className="w-2.5 h-2.5 rounded-sm bg-red-500/80" />
                </div>
                <span className="text-[9px] text-muted2">More</span>
              </div>
            </div>
          )}
        </div>

        {/* v5.40.0 — one coherent statistics surface: consistent icon chip,
            number typography and secondary labels; CreditPill shares the
            hierarchy instead of dangling beside it. Cells deep-link into tabs. */}
        <div className={`bg-[#0a0a0a]/80 backdrop-blur-xl rounded-2xl grid grid-cols-2 sm:grid-cols-4 ${isAdmin ? 'lg:grid-cols-5' : ''} mb-6 overflow-hidden`}>
          {[
            { key: 'goals', label: 'Goals', value: goals.length, Icon: IconTarget, tab: 'goals' },
            { key: 'saved', label: t('dashboard.saved'), value: saves.length, Icon: IconBookmark, tab: 'saved' },
            { key: 'chats', label: t('dashboard.chats'), value: chats.length, Icon: IconChat, tab: 'chats' },
            ...(isAdmin ? [{ key: 'messages', label: t('dashboard.messages'), value: contactMsgs.length, Icon: IconMail, tab: 'messages' }] : []),
          ].map(stat => (
            <button key={stat.key} onClick={() => setTab(stat.tab)}
              className="flex flex-col items-center justify-center gap-1.5 py-4 px-3 min-h-[86px] hover:bg-white/[0.04] active:bg-white/[0.06] transition-colors cursor-pointer">
              <div className="w-8 h-8 rounded-full bg-[#161616] flex items-center justify-center text-gray-400">
                <stat.Icon size={14} />
              </div>
              <div className="text-xl font-semibold text-white tracking-tight leading-none">{stat.value}</div>
              <div className="text-[11px] text-gray-500">{stat.label}</div>
            </button>
          ))}
          <div className="min-h-[86px] flex items-center justify-center"><CreditPill /></div>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 p-1 rounded-2xl mb-5 overflow-x-auto scrollbar-hide shadow-lg">
          {[
            { id: 'saved', label: t('dashboard.tab_saved'), shortLabel: t('dashboard.tab_saved'), Icon: IconBookmark },
            { id: 'goals', label: 'Goals', shortLabel: 'Goals', Icon: IconTarget },
            { id: 'tools', label: 'Tools', shortLabel: 'Tools', Icon: IconCode },
            { id: 'chats', label: t('dashboard.tab_chats'), shortLabel: t('dashboard.chats'), Icon: IconChat },
            ...(isAdmin ? [{ id: 'messages', label: `${t('dashboard.tab_messages')}${unreadCount > 0 ? ` (${unreadCount})` : ''}`, shortLabel: unreadCount > 0 ? `Msgs (${unreadCount})` : 'Msgs', Icon: IconMail }] : []),
            { id: 'activity', label: t('dashboard.tab_activity'), shortLabel: t('dashboard.tab_activity'), Icon: IconActivity },
          ].map(tabItem => (
            <button key={tabItem.id} onClick={() => setTab(tabItem.id)}
              className={`flex items-center justify-center gap-1.5 py-2 px-3 sm:px-3 rounded-lg text-caption sm:text-body font-medium transition-all whitespace-nowrap shrink-0 ${
                tab === tabItem.id ? 'bg-white/5 text-white' : 'text-muted hover:text-white'
              }`}>
              <tabItem.Icon size={14} /> <span className="hidden sm:inline">{tabItem.label}</span><span className="sm:hidden">{tabItem.shortLabel}</span>
            </button>
          ))}
        </div>

        {/* Goals */}
        {tab === 'goals' && (
          <div className="space-y-4">
            {/* Header */}
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <IconTarget size={16} className="text-red-500" />
                <h2 className="font-semibold text-sm tracking-tight text-muted">{t('discover.goals.title')}</h2>
                {goals.length > 0 && (
                  <span className="text-[10px] font-mono text-muted bg-[#141414] px-2 py-0.5 rounded-full">{goals.length}</span>
                )}
              </div>
              <button
                onClick={() => setShowGoalModal(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs font-semibold transition-colors press"
              >
                <IconPlus size={12} /> {t('discover.goals.new')}
              </button>
            </div>

            {goals.length === 0 ? (
              <div className="bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 rounded-3xl p-8 text-center shadow-lg">
                <div className="w-10 h-10 bg-[#1a1a1a] rounded-xl flex items-center justify-center mx-auto mb-3">
                  <IconTarget size={18} className="text-muted" />
                </div>
                <h3 className="font-semibold text-sm mb-1.5 tracking-tight text-muted">{t('discover.goals.empty')}</h3>
                <p className="text-muted text-xs mb-4 max-w-xs mx-auto">{t('discover.goals.empty.desc')}</p>
                <button
                  onClick={() => setShowGoalModal(true)}
                  className="text-red-500 hover:text-red-400 text-xs font-medium transition-colors"
                >
                  {t('discover.goals.create_first')}
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {goals.map((goal, gi) => {
                  const progress = goalProgress(goal)
                  const completedSteps = goal.milestones.filter(m => m.done).length
                  const isGapOpen = showGapAnalysis === gi

                  return (
                    <div key={goal.id} className="bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 rounded-3xl overflow-hidden shadow-lg">
                      <div className="p-4">
                        <div className="flex items-center justify-between mb-3">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-10 h-10 rounded-2xl bg-gradient-to-b from-[#1a1a1a] to-[#0a0a0a] border border-white/10 flex items-center justify-center shrink-0 shadow-inner">
                              <IconTarget size={16} className="text-gray-400" />
                            </div>
                            <div className="min-w-0">
                              <h3 className="font-semibold text-sm tracking-tight truncate text-muted">{goal.title}</h3>
                              <p className="text-[10px] text-muted">{t('discover.goals.milestones', { done: completedSteps, total: goal.milestones.length })}</p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className={`text-xs font-mono font-semibold ${progress === 100 ? 'text-green-400' : 'text-muted'}`}>
                              {progress}%
                            </span>
                            <button onClick={() => requestDelete('goal', goal.id)} className="text-muted2 hover:text-red-400 transition-colors">
                              <IconClose size={12} />
                            </button>
                          </div>
                        </div>

                        {/* Progress bar */}
                        <div className="w-full h-1.5 bg-[#1a1a1a] rounded-full overflow-hidden mb-3">
                          <div
                            className="h-full rounded-full transition-all duration-500"
                            style={{
                              width: `${progress}%`,
                              background: progress === 100 ? '#16a34a' : '#dc2626',
                            }}
                          />
                        </div>

                        {/* Milestones */}
                        <div className="space-y-1.5">
                          {goal.milestones.map((m, mi) => (
                            <button
                              key={mi}
                              onClick={() => toggleMilestone(goal.id, mi)}
                              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left transition-colors text-xs ${
                                m.done
                                  ? 'bg-green-500/5'
                                  : 'hover:bg-[#161616]'
                              }`}
                            >
                              <div className={`w-4 h-4 rounded flex items-center justify-center shrink-0 transition-colors ${
                                m.done ? 'bg-green-600' : 'bg-[#1a1a1a]'
                              }`}>
                                {m.done && <IconCheck size={9} className="text-white" />}
                              </div>
                              <span className={m.done ? 'text-muted line-through' : 'text-[#d4d4d4]'}>{m.text}</span>
                            </button>
                          ))}
                        </div>

                        {/* Gap Analysis toggle */}
                        <button
                          onClick={() => setShowGapAnalysis(isGapOpen ? null : gi)}
                          className="mt-3 flex items-center gap-1.5 text-xs text-red-400 hover:text-red-300 transition-colors"
                        >
                          <IconSearch size={11} />
                          {isGapOpen ? t('discover.goals.gap.hide') : t('discover.goals.gap.show')}
                        </button>
                      </div>

                      {/* Gap Analysis panel */}
                      {isGapOpen && (
                        <div className="border-t border-white/5 p-4 animate-fade-in">
                          <p className="text-[10px] uppercase tracking-widest text-muted font-semibold mb-3">{t('discover.goals.gap.title', { title: goal.title })}</p>
                          <div className="space-y-2 mb-3">
                            <div>
                              <label className="text-[10px] text-muted block mb-1">{t('discover.goals.gap.current_label')}</label>
                              <input
                                className="w-full bg-[#141414] border border-[#262626] rounded-lg px-3 py-2 text-xs text-white placeholder-[#404040] focus:outline-none transition-colors"
                                placeholder={t('discover.goals.gap.current_placeholder')}
                                value={gapInput.current}
                                onChange={e => setGapInput(prev => ({ ...prev, current: e.target.value }))}
                              />
                            </div>
                            <div>
                              <label className="text-[10px] text-muted block mb-1">{t('discover.goals.gap.target_label')}</label>
                              <input
                                className="w-full bg-[#141414] border border-[#262626] rounded-lg px-3 py-2 text-xs text-white placeholder-[#404040] focus:outline-none transition-colors"
                                placeholder={t('discover.goals.gap.target_placeholder')}
                                value={gapInput.target}
                                onChange={e => setGapInput(prev => ({ ...prev, target: e.target.value }))}
                              />
                            </div>
                          </div>
                          {gapInput.current && gapInput.target && (
                            <div className="bg-[#141414] rounded-lg p-3">
                              <div className="grid grid-cols-2 gap-3">
                                <div>
                                  <p className="text-[10px] text-green-400 font-semibold mb-1">{t('discover.goals.gap.have')}</p>
                                  <div className="space-y-1">
                                    {gapInput.current.split(',').map((s, i) => (
                                      <div key={i} className="flex items-center gap-1.5 text-xs text-[#d4d4d4]">
                                        <IconCheck size={10} className="text-green-400 shrink-0" />
                                        {s.trim()}
                                      </div>
                                    ))}
                                  </div>
                                </div>
                                <div>
                                  <p className="text-[10px] text-red-400 font-semibold mb-1">{t('discover.goals.gap.need')}</p>
                                  <div className="space-y-1">
                                    {gapInput.target.split(',').map((s, i) => (
                                      <div key={i} className="flex items-center gap-1.5 text-xs text-[#d4d4d4]">
                                        <div className="w-2.5 h-2.5 rounded-full bg-red-500/20 shrink-0" />
                                        {s.trim()}
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}

        {/* Goal Creation Modal */}
        {showGoalModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" onClick={() => setShowGoalModal(false)}>
            <div className="bg-[#0c0c0c] border border-white/10 rounded-3xl w-full max-w-lg max-h-[85vh] overflow-y-auto animate-scale-in shadow-2xl" onClick={e => e.stopPropagation()}>
              <div className="flex items-center justify-between p-5 border-b border-[#1a1a1a]">
                <h3 className="font-semibold text-sm tracking-tight text-muted">{t('discover.modal.title')}</h3>
                <button onClick={() => setShowGoalModal(false)} className="text-muted hover:text-white transition-colors">
                  <IconClose size={14} />
                </button>
              </div>

              <div className="flex gap-1 p-4 pb-0">
                <button
                  onClick={() => setNewGoalType('template')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                    newGoalType === 'template' ? 'bg-red-600 text-white' : 'bg-[#0a0a0a] text-muted hover:text-white'
                  }`}
                >
                  {t('discover.modal.template')}
                </button>
                <button
                  onClick={() => setNewGoalType('custom')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                    newGoalType === 'custom' ? 'bg-red-600 text-white' : 'bg-[#0a0a0a] text-muted hover:text-white'
                  }`}
                >
                  {t('discover.modal.custom')}
                </button>
              </div>

              {newGoalType === 'template' ? (
                <div className="p-4 space-y-2">
                  {GOAL_TEMPLATES.map(template => {
                    const TemplateIcon = template.icon
                    return (
                      <button
                        key={template.label}
                        onClick={() => addTemplateGoal(template)}
                        className="w-full flex items-start gap-3 p-3 bg-[#0c0c0c] rounded-2xl text-left transition-all hover:bg-[#161616]"
                      >
                        <div className="w-8 h-8 bg-[#141414] rounded-lg flex items-center justify-center shrink-0 mt-0.5">
                          <TemplateIcon size={14} className="text-muted" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold mb-1 text-muted">{template.label}</p>
                          <div className="flex flex-wrap gap-1">
                            {template.milestones.map((m, i) => (
                              <span key={i} className="text-[9px] text-muted2 bg-[#141414] px-1.5 py-0.5 rounded">{m}</span>
                            ))}
                          </div>
                        </div>
                      </button>
                    )
                  })}
                </div>
              ) : (
                <div className="p-4 space-y-3">
                  <div>
                    <label className="text-[10px] text-muted block mb-1.5">{t('discover.modal.goal_title')}</label>
                    <input
                      className="w-full bg-[#0a0a0a] border border-[#262626] rounded-lg px-3 py-2.5 text-xs text-white placeholder-[#404040] focus:outline-none transition-colors"
                      placeholder={t('discover.modal.goal_title_placeholder')}
                      value={customGoalTitle}
                      onChange={e => setCustomGoalTitle(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-muted block mb-1.5">{t('discover.modal.milestones')}</label>
                    <textarea
                      className="w-full bg-[#0a0a0a] border border-[#262626] rounded-lg px-3 py-2.5 text-xs text-white placeholder-[#404040] focus:outline-none transition-colors min-h-[120px] resize-none"
                      placeholder={`Build portfolio\nPrepare resume\nApply to 20 companies\nPractice interviews\nAccept offer`}
                      value={customGoalMilestones}
                      onChange={e => setCustomGoalMilestones(e.target.value)}
                    />
                  </div>
                  <button
                    onClick={addCustomGoal}
                    disabled={!customGoalTitle.trim()}
                    className="w-full bg-red-600 hover:bg-red-700 disabled:opacity-40 text-white py-2.5 rounded-lg text-xs font-semibold transition-colors press"
                  >
                    {t('discover.modal.create')}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Tools Usage */}
        {tab === 'tools' && (
          !activityData ? (
            <div className="space-y-4">
              <div className="skeleton border border-white/5 rounded-3xl p-5 h-48" />
              <div className="skeleton border border-white/5 rounded-3xl p-5 h-64" />
            </div>
          ) : totalSessions === 0 ? (
            <Empty icon={<IconCode size={20} className="text-[#2e2e2e]" />} title="No tool usage yet" desc="Use any tool on the platform while signed in to see your usage stats here." action={{ label: 'Try a tool', href: '/research' }} router={router} />
          ) : (
            <div className="space-y-4">
              {/* Category overview cards */}
              {Object.keys(categoryBreakdown).length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {Object.entries(categoryBreakdown)
                    .sort((a, b) => b[1].count - a[1].count)
                    .map(([cat, data]) => {
                      const colors = CATEGORY_COLORS[cat] || { dot: 'bg-[#404040]', text: 'text-[#888]' }
                      return (
                        <div key={cat} className="bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 rounded-3xl p-4 shadow-lg">
                          <div className="flex items-center gap-2 mb-2">
                            <div className={`w-2.5 h-2.5 rounded-full ${colors.dot}`} />
                            <span className={`text-[13px] font-semibold ${colors.text}`}>{cat}</span>
                          </div>
                          <div className="text-2xl font-bold tracking-tight text-white">{data.count}</div>
                          <div className="text-[11px] text-muted mt-0.5">session{data.count !== 1 ? 's' : ''} · {formatDurationShort(data.timeMs)}</div>
                        </div>
                      )
                    })}
                </div>
              )}

              {/* Per-tool breakdown */}
              {Object.keys(toolBreakdown).length > 0 && (
                <div className="bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 rounded-3xl p-5 shadow-lg">
                  <h3 className="font-semibold text-body mb-4 text-muted">Tool Breakdown</h3>
                  <div className="space-y-1.5">
                    {Object.entries(toolBreakdown)
                      .sort((a, b) => b[1].count - a[1].count)
                      .map(([tool, data]) => {
                        const cat = TOOL_CATEGORIES[tool] || 'Other'
                        const colors = CATEGORY_COLORS[cat] || { dot: 'bg-[#404040]', text: 'text-[#888]' }
                        const maxCount = Math.max(...Object.values(toolBreakdown).map(d => d.count), 1)
                        const pct = Math.round((data.count / maxCount) * 100)
                        return (
                          <div key={tool} className="flex items-center gap-3">
                            <div className={`w-2 h-2 rounded-full shrink-0 ${colors.dot}`} />
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center justify-between mb-1">
                                <span className="text-[13px] text-[#d4d4d4] truncate">{TOOL_LABELS[tool] || tool}</span>
                                <div className="flex items-center gap-2 shrink-0">
                                  <span className="text-[11px] font-mono text-muted">{data.count}×</span>
                                  <span className="text-[10px] text-muted2">{formatDurationShort(data.timeMs)}</span>
                                </div>
                              </div>
                              <div className="h-1 bg-[#1a1a1a] rounded-full overflow-hidden">
                                <div className={`h-full rounded-full transition-all ${colors.dot} opacity-60`} style={{ width: `${pct}%` }} />
                              </div>
                            </div>
                          </div>
                        )
                      })}
                  </div>
                </div>
              )}
            </div>
          )
        )}

        {/* Saved */}
        {tab === 'saved' && (
          saves.length === 0 ? (
            <Empty icon={<IconBookmark size={20} className="text-[#2e2e2e]" />} title={t('dashboard.empty_saved')} desc="Explore an opportunity and click Save to bookmark it here." action={{ label: 'Start exploring', href: '/research' }} router={router} />
          ) : (
            <BentoList>
              {saves.map((save, i) => (
                <div key={save.id} className={`w-full flex items-center justify-between gap-4 p-4 hover:bg-[#111] transition-colors group ${i > 0 ? 'border-t border-white/5' : ''}`}>
                  <div className="flex items-center gap-4 min-w-0">
                    <BentoChip><IconBookmark size={18} className="text-gray-400" /></BentoChip>
                    <button onClick={() => router.push(`/explore/${save.result_slug}`)} className="flex-1 text-left min-w-0">
                      <div className="text-[15px] font-medium text-white hover:text-red-400 transition-colors leading-snug truncate">{save.query}</div>
                      <div className="text-[13px] text-gray-500 mt-0.5">Saved {new Date(save.created_at).toLocaleDateString()}</div>
                    </button>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button onClick={() => router.push(`/explore/${save.result_slug}`)} className="text-gray-600 hover:text-white transition-colors p-1">
                      <IconArrowRight size={14} />
                    </button>
                    <button onClick={() => requestDelete('save', save.id)} className="text-gray-600 hover:text-red-500 transition-colors p-1">
                      <IconTrash size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </BentoList>
          )
        )}

        {/* Chats */}
        {tab === 'chats' && (
          chats.length === 0 ? (
            <Empty icon={<IconChat size={20} className="text-[#2e2e2e]" />} title={t('dashboard.empty_chats')} desc="Chat sessions are saved when you're signed in." action={{ label: 'Start a chat', href: '/chat' }} router={router} />
          ) : (
            <BentoList>
              {chats.map((chat, i) => {
                const msgs = chat.messages || []
                const first = msgs.find(m => m.role === 'user')
                return (
                  <div key={chat.id} className={`w-full flex items-center justify-between gap-4 p-4 group ${i > 0 ? 'border-t border-white/5' : ''}`}>
                    <div className="flex items-center gap-4 min-w-0">
                      <BentoChip><IconChat size={18} className="text-gray-400" /></BentoChip>
                      <div className="min-w-0">
                        <div className="text-[15px] font-medium text-white mb-0.5 line-clamp-1 leading-snug">{first?.content || 'Chat session'}</div>
                        <div className="flex items-center gap-3 text-[13px] text-gray-500">
                          <span>{msgs.length} msg{msgs.length !== 1 ? 's' : ''}</span>
                          <span>·</span>
                          <span>{new Date(chat.updated_at).toLocaleDateString()}</span>
                        </div>
                      </div>
                    </div>
                    <button onClick={() => router.push('/chat')} className="text-gray-600 hover:text-white transition-colors p-1 shrink-0" aria-label="Open chat">
                      <IconArrowRight size={14} />
                    </button>
                  </div>
                )
              })}
            </BentoList>
          )
        )}

        {/* Messages */}
        {tab === 'messages' && (
          contactMsgs.length === 0 ? (
            <Empty icon={<IconMail size={20} className="text-[#2e2e2e]" />} title={t('dashboard.empty_messages')} desc="Contact form submissions will appear here." action={{ label: 'View contact page', href: '/contact' }} router={router} />
          ) : (
            <BentoList>
              {contactMsgs.map((msg, i) => (
                <div key={msg.id} className={`w-full px-4 py-4 transition-colors ${msg.read ? '' : 'bg-red-950/10'} ${i > 0 ? 'border-t border-white/5' : ''}`}>
                  <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2 sm:gap-3">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1 flex-wrap">
                        {!msg.read && <span className="w-1.5 h-1.5 bg-red-500 rounded-full shrink-0" />}
                        <span className="text-body text-white font-medium truncate">{msg.name || t('dashboard.anonymous')}</span>
                        <span className="text-caption text-muted2">{new Date(msg.created_at).toLocaleDateString()}</span>
                      </div>
                      <a href={`mailto:${msg.email}`} className="text-caption text-red-400 hover:text-red-300 transition-colors break-all">{msg.email}</a>
                      <div className="flex items-center gap-2 mt-1.5">
                        <span className="text-caption font-medium text-muted bg-[#1a1a1a] border border-[#262626] px-2 py-0.5 rounded-full truncate max-w-full">{msg.subject}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0 self-start">
                      <button
                        onClick={() => {
                          if (expandedMsg === msg.id) { setExpandedMsg(null) }
                          else { setExpandedMsg(msg.id); if (!msg.read) markRead(msg.id) }
                        }}
                        className="text-caption text-muted hover:text-white border border-[#262626] hover:border-[#3a3a3a] px-2.5 py-1 rounded-lg transition-all"
                      >
                        {expandedMsg === msg.id ? t('dashboard.hide') : t('dashboard.view')}
                      </button>
                      <button onClick={() => requestDelete('message', msg.id)} className="text-muted2 hover:text-red-500 transition-colors p-1">
                        <IconTrash size={14} />
                      </button>
                    </div>
                  </div>
                  {expandedMsg === msg.id && (
                    <div className="mt-3 pt-3 border-t border-white/5">
                      <p className="text-body text-[#d4d4d4] leading-relaxed whitespace-pre-wrap">{msg.message}</p>
                    </div>
                  )}
                </div>
              ))}
            </BentoList>
          )
        )}

        {/* Activity */}
        {tab === 'activity' && (
          !activityData ? (
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-3">
                {Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} className="skeleton border border-white/5 rounded-3xl p-5 h-28" />
                ))}
              </div>
              <div className="skeleton border border-white/5 rounded-3xl p-5 h-48" />
            </div>
          ) : totalSessions === 0 ? (
            <Empty icon={<IconActivity size={20} className="text-[#2e2e2e]" />} title={t('dashboard.empty_activity')} desc="Use StudyDesk, DevTools, or Chat while signed in to see your stats here." action={{ label: 'Try StudyDesk', href: '/study' }} router={router} />
          ) : (
            <div className="space-y-4">
              {/* Range selector */}
              <div className="flex gap-1 bg-[#141414] border border-[#262626] p-1 rounded-lg">
                {[
                  { id: 'week', label: t('dashboard.this_week') },
                  { id: 'month', label: t('dashboard.this_month') },
                  { id: 'all', label: t('dashboard.all_time') },
                ].map(r => (
                  <button key={r.id} onClick={() => setActivityRange(r.id)}
                    className={`flex-1 py-1.5 px-3 rounded-md text-caption font-medium transition-all ${
                      activityRange === r.id ? 'bg-[#262626] text-white' : 'text-muted hover:text-white'
                    }`}>
                    {r.label}
                  </button>
                ))}
              </div>

              {/* Overview stats */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 rounded-3xl p-5 shadow-lg">
                  <div className="flex items-center gap-2 mb-3">
                    <div className="w-6 h-6 bg-red-600/10 rounded-lg flex items-center justify-center">
                      <IconClock size={14} className="text-red-400" />
                    </div>
                    <span className="text-caption text-muted">{t('dashboard.time_spent')}</span>
                  </div>
                  <div className="font-bold text-headline tracking-tight">{formatDuration(totalTimeMs)}</div>
                </div>
                <div className="bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 rounded-3xl p-5 shadow-lg">
                  <div className="flex items-center gap-2 mb-3">
                    <div className="w-6 h-6 bg-red-600/10 rounded-lg flex items-center justify-center">
                      <IconActivity size={14} className="text-red-400" />
                    </div>
                    <span className="text-caption text-muted">{t('dashboard.sessions')}</span>
                  </div>
                  <div className="font-bold text-headline tracking-tight">{totalSessions}</div>
                </div>
                <div className="bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 rounded-3xl p-5 shadow-lg">
                  <div className="flex items-center gap-2 mb-3">
                    <div className="w-6 h-6 bg-red-600/10 rounded-lg flex items-center justify-center">
                      <IconBook size={14} className="text-red-400" />
                    </div>
                    <span className="text-caption text-muted">{t('dashboard.subjects')}</span>
                  </div>
                  <div className="font-bold text-headline tracking-tight">{Object.keys(subjectBreakdown).length}</div>
                </div>
              </div>

              {/* Category + Subject breakdown — 2 columns on desktop */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* Category breakdown */}
                {Object.keys(categoryBreakdown).length > 0 && (
                  <div className="bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 rounded-3xl p-5 shadow-lg">
                    <h3 className="font-semibold text-body mb-4 text-muted">{t('dashboard.tool_categories')}</h3>
                    <div className="space-y-3">
                      {Object.entries(categoryBreakdown)
                        .sort((a, b) => b[1].timeMs - a[1].timeMs)
                        .map(([cat, data]) => {
                        const maxTime = Math.max(...Object.values(categoryBreakdown).map(d => d.timeMs), 1)
                        const pct = Math.round((data.timeMs / maxTime) * 100)
                        return (
                          <div key={cat}>
                            <div className="flex items-center justify-between mb-1.5">
                              <span className="text-body text-[#d4d4d4]">{cat}</span>
                              <span className="text-caption text-muted font-mono">{formatDurationShort(data.timeMs)} · {data.count} session{data.count !== 1 ? 's' : ''}</span>
                            </div>
                            <div className="h-1.5 bg-[#1a1a1a] rounded-full overflow-hidden">
                              <div className="h-full bg-red-600 rounded-full transition-all" style={{ width: `${pct}%` }} />
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )}

                {/* Subject breakdown */}
                {topSubjects.length > 0 && (
                  <div className="bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 rounded-3xl p-5 shadow-lg">
                    <h3 className="font-semibold text-body mb-4 text-muted">{t('dashboard.subjects')}</h3>
                    <div className="flex flex-wrap gap-2">
                      {topSubjects.map(([subject, count]) => (
                        <span key={subject} className="text-caption text-[#d4d4d4] bg-[#1a1a1a] border border-[#262626] px-3 py-1.5 rounded-full font-medium">
                          {subject} <span className="text-muted ml-1">{count}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Recent sessions */}
              {activitySessions.length > 0 && (
                <div className="bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 rounded-3xl p-5 shadow-lg">
                  <h3 className="font-semibold text-body mb-4 text-muted">{t('dashboard.recent_sessions')}</h3>
                  <div className="space-y-2">
                    {activitySessions.slice(0, 15).map(s => {
                      const duration = s.duration_ms || (s.ended_at && s.started_at ? new Date(s.ended_at) - new Date(s.started_at) : null)
                      return (
                        <div key={s.id} className="flex flex-col sm:flex-row sm:items-center sm:justify-between py-2 border-b border-[#1a1a1a] last:border-0 gap-1 sm:gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className={`w-2 h-2 rounded-full shrink-0 ${
                              (CATEGORY_COLORS[TOOL_CATEGORIES[s.tool_type]] || {}).dot || 'bg-[#404040]'
                            }`} />
                            <div className="min-w-0">
                              <div className="text-body text-[#d4d4d4] truncate">{TOOL_LABELS[s.tool_type] || s.tool_type}</div>
                              {s.input_summary && (
                                <div className="text-caption text-muted2 truncate">{s.input_summary}</div>
                              )}
                            </div>
                          </div>
                          <div className="flex items-center gap-2 sm:gap-3 text-caption text-muted pl-5 sm:pl-0">
                            {duration != null && <span className="font-mono">{formatDuration(duration)}</span>}
                            {s.subject && <span className="bg-[#1a1a1a] border border-[#262626] px-2 py-0.5 rounded-full text-caption truncate max-w-[120px]">{s.subject}</span>}
                            <span>{new Date(s.created_at).toLocaleDateString('en', { month: 'short', day: 'numeric' })}</span>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}
            </div>
          )
        )}
      </div>

      {/* v5.17 — delete confirmation card */}
      <ConfirmDialog
        open={!!pendingDelete}
        title={t('common.delete_confirm_title')}
        message={t('common.delete_confirm_body')}
        confirmLabel={t('common.delete_confirm_action')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => {
          if (!pendingDelete) return
          const { kind, id } = pendingDelete
          setPendingDelete(null)
          if (kind === 'save') deleteSave(id)
          else if (kind === 'message') deleteMessage(id)
          else if (kind === 'goal') deleteGoal(id)
        }}
        onCancel={() => setPendingDelete(null)}
      />
    </main>
  )
}

function Empty({ icon, title, desc, action, router }) {
  return (
    <div className="text-center py-16">
      <div className="w-10 h-10 bg-[#141414] rounded-xl flex items-center justify-center mx-auto mb-4">{icon}</div>
      <h3 className="font-semibold mb-1.5 tracking-tight text-muted">{title}</h3>
      <p className="text-muted text-body mb-4">{desc}</p>
      <button onClick={() => router.push(action.href)} className="text-red-500 hover:text-red-400 text-body flex items-center gap-1 mx-auto">
        {action.label} <IconArrowRight size={14} />
      </button>
    </div>
  )
}
