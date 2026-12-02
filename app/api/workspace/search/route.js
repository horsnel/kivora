// ════════════════════════════════════════════════════════════════════
// GET /api/workspace/search?q=... — v5.31.1
// One typed search across the whole Workspace, strictly owner-scoped:
//   files      → agent_files.path (names carry their folders)
//   projects   → projects.name + description
//   tasks      → tasks.title + notes
//   documents  → documents.title + body (supported content search)
// Results are typed so the UI can label what was found; per-type limits
// keep the response snappy. No cross-user data can appear: every query
// filters by the authenticated user's id.
// ════════════════════════════════════════════════════════════════════
import { resolveUserAndAdmin } from '@/lib/authUser'

export const runtime = 'edge'

const json = (body, status = 200) =>
  Response.json(body, { status, headers: { 'cache-control': 'no-store' } })

export async function GET(req) {
  const { user, admin } = await resolveUserAndAdmin(req)
  if (!user || !admin) return json({ ok: false, error: 'unauthenticated' }, 401)
  const raw = String(new URL(req.url).searchParams.get('q') || '').trim()
  if (raw.length < 2) return json({ ok: true, results: { files: [], projects: [], tasks: [], documents: [] }, query: raw })
  const q = raw.replace(/[%_,()]/g, ' ').trim()
  const like = `%${q}%`
  const PER_TYPE = 12
  try {
    const [f, p, t, d] = await Promise.all([
      admin.from('agent_files')
        .select('path, workspace, mime, size, updated_at')
        .eq('user_id', user.id).is('deleted_at', null).ilike('path', like)
        .order('updated_at', { ascending: false }).limit(PER_TYPE),
      admin.from('projects')
        .select('id, name, description, status, target_date, updated_at')
        .eq('user_id', user.id).or(`name.ilike.${like},description.ilike.${like}`)
        .order('updated_at', { ascending: false }).limit(PER_TYPE),
      admin.from('tasks')
        .select('id, title, notes, status, priority, due_date, project_id, updated_at')
        .eq('user_id', user.id).or(`title.ilike.${like},notes.ilike.${like}`)
        .order('updated_at', { ascending: false }).limit(PER_TYPE),
      admin.from('documents')
        .select('id, title, folder, body, updated_at')
        .eq('user_id', user.id).or(`title.ilike.${like},body.ilike.${like}`)
        .order('updated_at', { ascending: false }).limit(PER_TYPE),
    ])
    const documents = (d.data || []).map(({ body, ...rest }) => {
      const idx = body.toLowerCase().indexOf(q.toLowerCase())
      const excerpt = idx >= 0 ? body.slice(Math.max(0, idx - 60), idx + 120).trim() : ''
      return { ...rest, excerpt }
    })
    return json({
      ok: true,
      query: raw,
      results: {
        files: f.data || [],
        projects: p.data || [],
        tasks: t.data || [],
        documents,
      },
    })
  } catch (e) {
    return json({ ok: false, error: 'server_error', detail: String(e?.message || '').slice(0, 200) }, 500)
  }
}
