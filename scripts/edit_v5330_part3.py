#!/usr/bin/env python3
# v5.33.0 part 3: server-side history gates (api/chat) + mockup eyebrow
# labels on Dashboard and Profile. Count-asserted.
import sys

def apply(path, edits):
    s = open(path).read()
    for old, new, want in edits:
        n = s.count(old)
        if n != want:
            print(f'FAIL {path}: {n} (want {want}) :: {old[:72]}')
            sys.exit(1)
        s = s.replace(old, new)
    open(path, 'w').write(s)
    print('OK', path, sum(w for _, _, w in edits))

apply('app/api/chat/route.js', [
    # helper after the imports (anchor: the systemPrompt import line)
    ("""import { buildSystemPrompt } from '@/lib/systemPrompt'""",
     """import { buildSystemPrompt } from '@/lib/systemPrompt'

// v5.33.0 — Chat History preference (AI Settings mockup, previously
// deferred): when the user turns history off, sessions are not written
// to chat_sessions. Defaults to true; failures default to true.
async function historyPersistEnabled(admin, uid) {
  try {
    const { data } = await admin.from('profiles').select('chat_history_enabled').eq('id', uid).single()
    return data?.chat_history_enabled !== false
  } catch {
    return true
  }
}""", 1),
    # gate all five persistence guards (4 upserts + the late finalize)
    ("""        if (chatUser?.id && sessionId) {""",
     """        if (chatUser?.id && sessionId && (await historyPersistEnabled(admin, chatUser.id))) {""", 2),
    ("""        if (chatUser?.id && sessionId && !interruptedFinalized) {""",
     """        if (chatUser?.id && sessionId && !interruptedFinalized && (await historyPersistEnabled(admin, chatUser.id))) {""", 1),
    ("""      if (chatUser?.id && sessionId && !interruptedFinalized) {""",
     """      if (chatUser?.id && sessionId && !interruptedFinalized && (await historyPersistEnabled(admin, chatUser.id))) {""", 1),
    ("""    if (chatUser?.id && sessionId && !interruptedFinalized) {""",
     """    if (chatUser?.id && sessionId && !interruptedFinalized && (await historyPersistEnabled(admin, chatUser.id))) {""", 1),
])

# mockup eyebrow labels (the small uppercase section labels from the
# AI Settings mockup) — Dashboard stat row + Profile account card
apply('app/dashboard/page.jsx', [
    ("""        {/* Stats — credits tile (CreditPill) sits alongside the counters */}
        <div className="grid grid-cols-3 sm:grid-cols-3 lg:grid-cols-6 gap-2 sm:gap-3 mb-7">""",
     """        {/* Stats — credits tile (CreditPill) sits alongside the counters.
            v5.33.0: the mockup's uppercase section label pattern. */}
        <p className="text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-2 ml-2">Overview</p>
        <div className="grid grid-cols-3 sm:grid-cols-3 lg:grid-cols-6 gap-2 sm:gap-3 mb-7">""", 1),
])
apply('app/profile/page.jsx', [
    ("""          {/* Right — Form */}
          <div className="lg:col-span-2">
            <div className="bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 rounded-3xl p-6 space-y-5 shadow-2xl">""",
     """          {/* Right — Form */}
          <div className="lg:col-span-2">
            {/* v5.33.0: the mockup's uppercase section label pattern */}
            <p className="text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-2 ml-2">Account</p>
            <div className="bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 rounded-3xl p-6 space-y-5 shadow-2xl">""", 1),
])
