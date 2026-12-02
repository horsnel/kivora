// ════════════════════════════════════════════════════════════════════
// GET|POST|PATCH|DELETE /api/workspace/tasks — v5.31.1
// Task management inside the expanded Workspace (public.tasks,
// owner-scoped). tasks.project_id references projects ON DELETE SET
// NULL, so deleting a project detaches but never destroys tasks.
//
//   GET    ?view=all|today|upcoming|overdue|completed|project &project_id=
//   POST   { title, notes?, priority?, status?, due_date?, project_id?,
//            subtasks?, file_links? }            → create
//   PATCH  { id, ...fields }                    → update (never silently
//            overwrites: every field is explicit; the AI tools in
//            v5.31.2 must show intent before calling this)
//   DELETE ?id=                 → permanent delete (UI routes through
//            ConfirmDialog first)
// ════════════════════════════════════════════════════════════════════
import { resolveUserAndAdmin } from '@/lib/authUser'

export const runtime = 'edge'

const PRIORITIES = ['low', 'medium', 'high', 'urgent']
const STATUSES = ['todo', 'in_progress', 'done']
const json = (body, status = 200) =>
  Response.json(body, { status, headers: { 'cache-control': 'no-store' } })

const cleanDate = (d) => {
  if (!d) return null
  const s = String(d)
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null
}
const cleanSubtasks = (st) => {
  if (!Array.isArray(st)) return undefined
  return st.slice(0, 30).map((s, i) => ({
    id: String(s?.id || `st_${Date.now()}_${i}`),
    title: String(s?.title || '').slice(0, 200),
    done: !!s?.done,
  }))
}
const cleanLinks = (ls) => {
  if (!Array.isArray(ls)) return undefined
  return ls.slice(0, 20).map((l) => ({
    workspace: String(l?.workspace || 'default').slice(0, 40),
    path: String(l?.path || '').slice(0, 240),
    name: String(l?.name || l?.path || '').slice(0, 200),
  }))
}

export async function GET(req) {
  const { user, admin } = await resolveUserAndAdmin(req)
  if (!user || !admin) return json({ ok: false, error: 'unauthenticated' }, 401)
  const u = new URL(req.url)
  const view = u.searchParams.get('view') || 'all'
  const projectId = u.searchParams.get('project_id')
  try {
    let q = admin.from('tasks').select('*').eq('user_id', user.id).order('updated_at', { ascending: false }).limit(500)
    if (projectId) q = q.eq('project_id', projectId)
    if (view === 'completed') q = q.eq('status', 'done')
    else if (view !== 'all') q = q.neq('status', 'done')
    const { data, error } = await q
    if (error) return json({ ok: false, error: 'db_error', detail: error.message }, 500)
    let tasks = data || []
    const today = new Date().toISOString().slice(0, 10)
    if (view === 'today') tasks = tasks.filter((t) => t.due_date === today)
    if (view === 'overdue') tasks = tasks.filter((t) => t.due_date && t.due_date < today)
    if (view === 'upcoming') tasks = tasks.filter((t) => t.due_date && t.due_date > today)
    return json({ ok: true, tasks })
  } catch (e) {
    return json({ ok: false, error: 'server_error', detail: String(e?.message || '').slice(0, 200) }, 500)
  }
}

export async function POST(req) {
  const { user, admin } = await resolveUserAndAdmin(req)
  if (!user || !admin) return json({ ok: false, error: 'unauthenticated' }, 401)
  const b = await req.json().catch(() => null)
  const title = String(b?.title || '').trim().slice(0, 200)
  if (!title) return json({ ok: false, error: 'bad_request', detail: 'title required' }, 400)
  try {
    const row = {
      user_id: user.id,
      project_id: b?.project_id || null,
      title,
      notes: String(b?.notes || '').slice(0, 4000),
      priority: PRIORITIES.includes(b?.priority) ? b.priority : 'medium',
      status: STATUSES.includes(b?.status) ? b.status : 'todo',
      due_date: cleanDate(b?.due_date),
      subtasks: cleanSubtasks(b?.subtasks) || [],
      file_links: cleanLinks(b?.file_links) || [],
    }
    const { data, error } = await admin.from('tasks').insert(row).select().single()
    if (error) return json({ ok: false, error: 'db_error', detail: error.message }, 500)
    return json({ ok: true, task: data })
  } catch (e) {
    return json({ ok: false, error: 'server_error', detail: String(e?.message || '').slice(0, 200) }, 500)
  }
}

export async function PATCH(req) {
  const { user, admin } = await resolveUserAndAdmin(req)
  if (!user || !admin) return json({ ok: false, error: 'unauthenticated' }, 401)
  const b = await req.json().catch(() => null)
  if (!b?.id) return json({ ok: false, error: 'bad_request', detail: 'id required' }, 400)
  const patch = { updated_at: new Date().toISOString() }
  if (typeof b.title === 'string' && b.title.trim()) patch.title = b.title.trim().slice(0, 200)
  if (typeof b.notes === 'string') patch.notes = b.notes.slice(0, 4000)
  if (PRIORITIES.includes(b.priority)) patch.priority = b.priority
  if (STATUSES.includes(b.status)) patch.status = b.status
  if (b.due_date !== undefined) patch.due_date = cleanDate(b.due_date)
  if (b.project_id !== undefined) patch.project_id = b.project_id || null
  const st = cleanSubtasks(b.subtasks)
  if (st !== undefined) patch.subtasks = st
  const ls = cleanLinks(b.file_links)
  if (ls !== undefined) patch.file_links = ls
  try {
    const { data, error } = await admin.from('tasks').update(patch).eq('user_id', user.id).eq('id', b.id).select().single()
    if (error) return json({ ok: false, error: 'db_error', detail: error.message }, 500)
    if (!data) return json({ ok: false, error: 'not_found' }, 404)
    return json({ ok: true, task: data })
  } catch (e) {
    return json({ ok: false, error: 'server_error', detail: String(e?.message || '').slice(0, 200) }, 500)
  }
}

export async function DELETE(req) {
  const { user, admin } = await resolveUserAndAdmin(req)
  if (!user || !admin) return json({ ok: false, error: 'unauthenticated' }, 401)
  const id = new URL(req.url).searchParams.get('id')
  if (!id) return json({ ok: false, error: 'bad_request', detail: 'id required' }, 400)
  try {
    const { error } = await admin.from('tasks').delete().eq('user_id', user.id).eq('id', id)
    if (error) return json({ ok: false, error: 'db_error', detail: error.message }, 500)
    return json({ ok: true })
  } catch (e) {
    return json({ ok: false, error: 'server_error', detail: String(e?.message || '').slice(0, 200) }, 500)
  }
}
