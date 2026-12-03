#!/usr/bin/env python3
# ════════════════════════════════════════════════════════════════════
# edit_v5330_settings.py — v5.33.0: complete the AI Settings mockup.
# Adds the three sections the v5.30.43 redesign deferred (Usage tile,
# Chat History toggle, Danger Zone / Clear all data) as REAL features:
#   Usage tile     → live credit balance + a sub-page with real counts
#   Chat History   → profiles.chat_history_enabled (migration applied),
#                    honored by BOTH the client save paths and the four
#                    server-side upserts in app/api/chat/route.js
#   Danger Zone    → ConfirmDialog two-step → DELETE /api/account/data
# The mockup's split row becomes Voice + Usage per the HTML (Effort
# stays reachable on the model page's existing Effort row).
# Every replacement asserts its expected count before applying.
# ════════════════════════════════════════════════════════════════════
import sys

F = 'app/chat/ChatClient.jsx'
s = open(F).read()

def rep(old, new, want=1):
    global s
    n = s.count(old)
    if n != want:
        print(f'FAIL: {n} (want {want}) :: {old[:72]}')
        sys.exit(1)
    s = s.replace(old, new)

# ── 1. state (right after the settings slide state) ──
rep("""  const [settingsSlideDir, setSettingsSlideDir] = useState('push') // 'push' | 'pop'""",
    """  const [settingsSlideDir, setSettingsSlideDir] = useState('push') // 'push' | 'pop'
  // v5.33.0 — mockup completion: Usage tile (real balance + counts), Chat
  // History toggle (profiles.chat_history_enabled, honored by every save
  // path) and the Danger Zone clear-all-data flow.
  const [chatHistoryOn, setChatHistoryOn] = useState(true)
  const [creditsBalance, setCreditsBalance] = useState(null)
  const [creditsPlan, setCreditsPlan] = useState(null)
  const [usageStats, setUsageStats] = useState(null)
  const [confirmClearData, setConfirmClearData] = useState(false)""")

# ── 2. load flag + balance when the user is known (both auth paths) ──
rep("""    supabasePublic.auth.getUser().then(({ data: { user } }) => {
      setUser(user)
      if (user) loadHistory(user.id)
    })""",
    """    supabasePublic.auth.getUser().then(({ data: { user } }) => {
      setUser(user)
      if (user) { loadHistory(user.id); loadSettingsExtras(user.id) }
    })""")
rep("""      setUser(session?.user ?? null)
      if (session?.user) loadHistory(session.user.id)""",
    """      setUser(session?.user ?? null)
      if (session?.user) { loadHistory(session.user.id); loadSettingsExtras(session.user.id) }""")

# ── 3. the loader function + clear-data action (before settingsPush) ──
rep("""  const settingsPush = useCallback((page) => {""",
    """  // v5.33.0 — chat-history flag + credit balance for the settings mockup
  const loadSettingsExtras = useCallback(async (uid) => {
    if (!supabasePublic) return
    try {
      const { data } = await supabasePublic
        .from('profiles')
        .select('chat_history_enabled')
        .eq('id', uid)
        .single()
      if (data) setChatHistoryOn(data.chat_history_enabled !== false)
    } catch {}
    try {
      const { data: { session } } = await supabasePublic.auth.getSession()
      if (session?.access_token) {
        const res = await fetch('/api/credits/balance', {
          headers: { Authorization: `Bearer ${session.access_token}` },
        })
        if (res.ok) {
          const info = await res.json()
          setCreditsBalance(info.raw_balance ?? null)
          setCreditsPlan(info.plan?.name || null)
        }
      }
    } catch {}
  }, [])

  // v5.33.0 — real per-user counts for the Usage sub-page (no fakes)
  const loadUsageStats = useCallback(async (uid) => {
    if (!supabasePublic || !uid) return
    const tables = ['chat_sessions', 'saved_results', 'agent_files', 'projects', 'tasks', 'documents']
    const entries = await Promise.all(tables.map(async (tb) => {
      try {
        const { count } = await supabasePublic.from(tb).select('id', { count: 'exact', head: true }).eq('user_id', uid)
        return [tb, count ?? 0]
      } catch { return [tb, null] }
    }))
    setUsageStats(Object.fromEntries(entries))
  }, [])

  // v5.33.0 — Danger Zone: clear every user-owned row (two-step in UI)
  async function performClearData() {
    try {
      const { data: { session } } = await supabasePublic.auth.getSession()
      if (!session?.access_token) throw new Error('auth')
      const res = await fetch('/api/account/data', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${session.access_token}` },
      })
      if (!res.ok) throw new Error(await res.text().catch(() => 'failed'))
      showFeedback({ variant: 'toast', message: 'All data cleared. Reloading…' })
      setTimeout(() => { window.location.reload() }, 1200)
    } catch {
      showFeedback({ variant: 'toast', message: 'Could not clear data. Please try again.' })
    }
  }

  // v5.33.0 — persist the Chat History toggle (RLS: owner-scoped update)
  async function setChatHistoryPref(next) {
    if (!user || !supabasePublic) return
    const prev = chatHistoryOn
    setChatHistoryOn(next)
    try {
      const { error } = await supabasePublic
        .from('profiles')
        .update({ chat_history_enabled: next })
        .eq('id', user.id)
      if (error) throw error
      showFeedback({ variant: 'toast', message: next ? 'Chat history on. New chats will be saved.' : 'Chat history off. New chats will not be saved.' })
    } catch {
      setChatHistoryOn(prev)
      showFeedback({ variant: 'toast', message: 'Could not update the setting. Please try again.' })
    }
  }

  const settingsPush = useCallback((page) => {""")

# ── 4. honor the flag on the two client-side persistence writes ──
rep("""    if (user && supabasePublic) {
      try {
        await supabasePublic
          .from('chat_sessions')
          .update(patch)""",
    """    if (chatHistoryOn && user && supabasePublic) {
      try {
        await supabasePublic
          .from('chat_sessions')
          .update(patch)""")
rep("""        supabasePublic
          .from('chat_sessions')
          .update({ messages: stamped })""",
    """        if (chatHistoryOn) supabasePublic
          .from('chat_sessions')
          .update({ messages: stamped })""")

# ── 5. header titles for the two new sub-pages ──
rep("""                  {settingsCurrentPage === 'voice' && 'Voice'}""",
    """                  {settingsCurrentPage === 'voice' && 'Voice'}
                  {settingsCurrentPage === 'usage' && 'Usage'}
                  {settingsCurrentPage === 'history' && 'Chat History'}""")

# ── 6. root: mockup split row = Voice + Usage (Effort stays on the model page) ──
rep("""                      <button
                        onClick={() => settingsPush('effort')}
                        className="flex-1 bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 rounded-3xl p-4 flex flex-col items-center justify-center gap-2 hover:bg-[#111] transition-colors shadow-lg"
                      >
                        <div className="w-8 h-8 rounded-full bg-[#161616] flex items-center justify-center text-gray-400">
                          <IconTarget size={16} />
                        </div>
                        <div className="text-center">
                          <div className="text-[13px] font-medium text-white">Effort</div>
                          <div className="text-[10px] text-gray-500 mt-0.5 truncate max-w-full px-1">{(EFFORT_LEVELS.find(l => l.level === effort) || EFFORT_LEVELS[0]).label}</div>
                        </div>
                      </button>""",
    """                      <button
                        onClick={() => { settingsPush('usage'); if (user) loadUsageStats(user.id) }}
                        className="flex-1 bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 rounded-3xl p-4 flex flex-col items-center justify-center gap-2 hover:bg-[#111] transition-colors shadow-lg"
                      >
                        <div className="w-8 h-8 rounded-full bg-[#161616] flex items-center justify-center text-gray-400">
                          <IconTarget size={16} />
                        </div>
                        <div className="text-center">
                          <div className="text-[13px] font-medium text-white">Usage</div>
                          <div className="text-[10px] text-gray-500 mt-0.5 truncate max-w-full px-1">
                            {creditsBalance != null ? `${creditsBalance} credits${creditsPlan ? ' · ' + creditsPlan : ''}` : 'Sign in for usage'}
                          </div>
                        </div>
                      </button>""")

# ── 7. root: Chat History row in the Personalization list ──
rep("""                        <div className="flex items-center gap-2">
                          <span className="text-[13px] text-gray-500">{customSystemPrompt ? 'Custom' : 'Default'}</span>
                          <IconChevronRight size={16} className="text-gray-600" />
                        </div>
                      </button>
                    </div>""",
    """                        <div className="flex items-center gap-2">
                          <span className="text-[13px] text-gray-500">{customSystemPrompt ? 'Custom' : 'Default'}</span>
                          <IconChevronRight size={16} className="text-gray-600" />
                        </div>
                      </button>
                      {/* v5.33.0 — the mockup's Chat History row (was deferred
                          for lack of a backend; now real, see setChatHistoryPref) */}
                      <button
                        onClick={() => settingsPush('history')}
                        className="w-full flex items-center justify-between p-4 active:bg-[#161616] transition-colors group border-t border-white/5"
                      >
                        <div className="flex items-center gap-4">
                          <div className="w-10 h-10 rounded-2xl bg-gradient-to-b from-[#1a1a1a] to-[#0a0a0a] border border-white/10 flex items-center justify-center shadow-inner group-hover:border-gray-500/30 transition-colors">
                            <IconClock size={20} className="text-gray-400" />
                          </div>
                          <div className="text-left">
                            <div className="text-[15px] font-medium text-white">Chat History</div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-[13px] text-gray-500">{chatHistoryOn ? 'On' : 'Off'}</span>
                          <IconChevronRight size={16} className="text-gray-600" />
                        </div>
                      </button>
                    </div>""")

# ── 8. root: Danger Zone section (mockup verbatim structure, real action) ──
rep("""                        <div className="flex items-center gap-2">
                          <span className="text-[13px] text-gray-500">{customSystemPrompt ? 'Custom' : 'Default'}</span>
                          <IconChevronRight size={16} className="text-gray-600" />
                        </div>
                      </button>
                      {/* v5.33.0 — the mockup's Chat History row (was deferred""",
    """                        <div className="flex items-center gap-2">
                          <span className="text-[13px] text-gray-500">{customSystemPrompt ? 'Custom' : 'Default'}</span>
                          <IconChevronRight size={16} className="text-gray-600" />
                        </div>
                      </button>
                      {/* v5.33.0 — the mockup's Chat History row (was deferred""", 1)  # no-op guard: keep ordering explicit

rep("""                    </div>
                  </div>
                )}

                {/* ══════ MODEL SELECTOR ══════ */}""",
    """                    </div>

                    {/* v5.33.0 — Danger Zone (mockup): real clear-all-data,
                        double-confirmed via ConfirmDialog before the API call */}
                    <p className="text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-2 ml-2">Danger Zone</p>
                    <div className="bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 rounded-3xl overflow-hidden shadow-2xl">
                      <button
                        onClick={() => setConfirmClearData(true)}
                        className="w-full flex items-center justify-between p-4 active:bg-red-500/10 transition-colors text-red-500"
                      >
                        <div className="flex items-center gap-4">
                          <div className="w-10 h-10 flex items-center justify-center">
                            <IconTrash size={20} />
                          </div>
                          <div className="text-[15px] font-medium">Clear all data</div>
                        </div>
                      </button>
                    </div>
                  </div>
                )}

                {/* ══════ MODEL SELECTOR ══════ */}""")

# extend the icon import with IconClock + IconTrash
rep("IconRefresh, IconBookmark, IconBookmarkFill, IconQuote, IconTrending, IconVideo, IconEdit, IconShare } from '@/components/Icons'",
    "IconRefresh, IconBookmark, IconBookmarkFill, IconQuote, IconTrending, IconVideo, IconEdit, IconShare, IconClock, IconTrash } from '@/components/Icons'")
open(F, 'w').write(s)
print('OK ChatClient part 1 applied')
