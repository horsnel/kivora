export const runtime = 'edge'

import { createClient } from '@supabase/supabase-js'
import { getEnvVar } from '@/lib/cfEnv'

/**
 * DELETE /api/account/data  — v5.33.0 "Clear all data" (AI Settings mockup).
 *
 * Permanently deletes every user-owned data row: chat sessions, saved
 * results, agent workspace files, projects, tasks and documents. The
 * auth account and profile row are untouched — the user keeps their
 * login, plan and credits. Auth: Bearer access token, owner-scoped
 * deletes only. This is the single destructive endpoint behind the
 * AI Settings Danger Zone, which confirms twice in the UI.
 */
export async function DELETE(req) {
  try {
    const authHeader = req.headers.get('authorization') || ''
    const accessToken = authHeader.replace(/^Bearer\s+/i, '')
    if (!accessToken) {
      return Response.json({ error: 'Sign in to clear your data.' }, { status: 401 })
    }

    const supaUrl = await getEnvVar('NEXT_PUBLIC_SUPABASE_URL')
    const supaAnon = await getEnvVar('NEXT_PUBLIC_SUPABASE_ANON_KEY')
    const serviceKey = await getEnvVar('SUPABASE_SERVICE_ROLE_KEY')
    if (!supaUrl || !supaAnon || !serviceKey) {
      return Response.json({ error: 'Server not configured.' }, { status: 500 })
    }

    const userClient = createClient(supaUrl, supaAnon, {
      global: { headers: { Authorization: `Bearer ${accessToken}` } },
    })
    const { data: { user }, error } = await userClient.auth.getUser()
    if (error || !user) {
      return Response.json({ error: 'Session expired.' }, { status: 401 })
    }

    const admin = createClient(supaUrl, serviceKey)
    const tables = ['chat_sessions', 'saved_results', 'agent_files', 'projects', 'tasks', 'documents']
    const cleared = {}
    for (const table of tables) {
      const { data, error: delError } = await admin
        .from(table)
        .delete()
        .eq('user_id', user.id)
        .select('id')
      if (delError) {
        return Response.json({ error: `Failed to clear ${table}.`, table }, { status: 500 })
      }
      cleared[table] = (data || []).length
    }

    return Response.json({ ok: true, cleared })
  } catch (err) {
    return Response.json({ error: 'Unexpected error.' }, { status: 500 })
  }
}
