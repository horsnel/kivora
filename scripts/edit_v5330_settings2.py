#!/usr/bin/env python3
# v5.33.0 part 2: Usage + Chat History sub-pages and the clear-data dialog.
# Count-asserted. Appends to the same file after part 1.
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

# ── sub-pages: Usage (real numbers only) + Chat History (real switch) ──
rep("""                {/* ══════ MORE MODELS ══════ */}""",
    """                {/* ══════ USAGE — v5.33.0, the mockup's deferred tile, now
                        backed by real data only: the credit balance from
                        /api/credits/balance and per-table row counts for
                        the signed-in user. Nothing here is estimated. ══════ */}
                {settingsCurrentPage === 'usage' && (
                  <div>
                    <div className="bg-gradient-to-br from-[#1a1a1a] to-[#0a0a0a] border border-white/10 rounded-3xl p-5 shadow-2xl relative overflow-hidden mb-3">
                      <div className="absolute -top-10 -right-10 w-32 h-32 bg-red-500/10 blur-3xl rounded-full" />
                      <div className="flex justify-between items-start mb-4">
                        <div className="w-10 h-10 rounded-xl bg-red-500/10 border border-red-500/20 text-red-500 flex items-center justify-center">
                          <IconTarget size={20} />
                        </div>
                        {creditsPlan && (
                          <span className="text-[10px] font-bold text-green-400 bg-green-500/10 px-2 py-1 rounded-full border border-green-500/20 uppercase tracking-wide">{creditsPlan}</span>
                        )}
                      </div>
                      <div className="text-[12px] text-gray-500 font-medium mb-1 uppercase tracking-wide">Credit balance</div>
                      <div className="text-xl font-bold text-white mb-1">{creditsBalance != null ? creditsBalance : 'Sign in to view usage'}</div>
                      <div className="text-[12px] text-gray-500">Credits refill with your plan. Workspace files, chats and saved items are counted below.</div>
                    </div>

                    <p className="text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-2 ml-2">Your data</p>
                    <div className="bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 rounded-3xl overflow-hidden shadow-2xl">
                      {[
                        ['Chats', 'chat_sessions'],
                        ['Saved items', 'saved_results'],
                        ['Workspace files', 'agent_files'],
                        ['Projects', 'projects'],
                        ['Tasks', 'tasks'],
                        ['Documents', 'documents'],
                      ].map(([label, key], i) => (
                        <div key={key} className={`w-full flex items-center justify-between p-4 ${i > 0 ? 'border-t border-white/5' : ''}`}>
                          <div className="text-[15px] font-medium text-white">{label}</div>
                          <div className="text-[13px] text-gray-500">{usageStats ? (usageStats[key] ?? '—') : '—'}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* ══════ CHAT HISTORY — v5.33.0, the mockup's deferred row,
                        now real: the toggle persists to
                        profiles.chat_history_enabled and every session
                        save path (client and server) honors it. ══════ */}
                {settingsCurrentPage === 'history' && (
                  <div>
                    <div className="bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 rounded-3xl overflow-hidden shadow-2xl">
                      <div className="w-full flex items-center justify-between p-4">
                        <div className="flex items-center gap-4">
                          <div className="w-10 h-10 rounded-2xl bg-gradient-to-b from-[#1a1a1a] to-[#0a0a0a] border border-white/10 flex items-center justify-center shadow-inner">
                            <IconClock size={20} className="text-gray-400" />
                          </div>
                          <div>
                            <div className="text-[15px] font-medium text-white">Save chat history</div>
                            <div className="text-[12px] text-gray-500 mt-0.5">{chatHistoryOn ? 'New chats are saved to your account.' : 'New chats are not being saved.'}</div>
                          </div>
                        </div>
                        <button
                          role="switch"
                          aria-checked={chatHistoryOn}
                          aria-label="Save chat history"
                          disabled={!user}
                          onClick={() => setChatHistoryPref(!chatHistoryOn)}
                          className={`relative w-11 h-6 rounded-full transition-colors shrink-0 disabled:opacity-40 ${chatHistoryOn ? 'bg-red-600' : 'bg-[#2a2a2a]'}`}
                        >
                          <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white transition-transform ${chatHistoryOn ? 'translate-x-5' : ''}`} />
                        </button>
                      </div>
                    </div>
                    <p className="text-[12px] text-gray-500 mt-3 ml-2 leading-relaxed">
                      When off, new conversations stay on this device only and are not written to your account. Existing history is kept until you remove it — per-chat from the sidebar, or everything at once in the Danger Zone.
                    </p>
                  </div>
                )}

                {/* ══════ MORE MODELS ══════ */}""")

# ── the Danger Zone confirm (two-step) ──
rep("""      <WorkspacePanel""",
    """      {/* v5.33.0 — Danger Zone confirm: the mockup's "Clear all data" row,
          double-confirmed here before DELETE /api/account/data runs */}
      <ConfirmDialog
        open={confirmClearData}
        title="Clear all data?"
        message="This permanently deletes your chats, saved items, workspace files, projects, tasks and documents. Your account, plan and credits stay. This cannot be undone."
        confirmLabel="Clear everything"
        cancelLabel="Cancel"
        onConfirm={() => { setConfirmClearData(false); performClearData() }}
        onCancel={() => setConfirmClearData(false)}
      />

      <WorkspacePanel""")

open(F, 'w').write(s)
print('OK ChatClient part 2 applied')
