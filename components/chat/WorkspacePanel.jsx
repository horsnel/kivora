'use client'
// ════════════════════════════════════════════════════════════════════
// WorkspacePanel (v5.31.0) — thin wrapper that keeps the original Chat
// entry point alive: the message bar's folder button still opens the
// Workspace, now rendered by the expanded WorkspaceShell (Overview,
// Files, and more areas as they land). Same props as before plus the
// v5.31.0 `workspace` prop: the panel opens on the CURRENT chat's
// workspace by default, fixing the v5.27 mismatch where files saved in
// a chat were invisible in the panel opened from that same chat. The
// scope switch inside reaches the global view across chats.
// ════════════════════════════════════════════════════════════════════
import WorkspaceShell from '@/components/workspace/WorkspaceShell'

export default function WorkspacePanel({ open, onClose, getToken, t, workspace = 'default' }) {
  return <WorkspaceShell open={open} onClose={onClose} getToken={getToken} t={t} workspace={workspace} />
}
