// ════════════════════════════════════════════════════════════════════
// GET|POST|PATCH|DELETE /api/workspace/projects — v5.31.1
// Projects inside the expanded Kivora Workspace (public.projects,
// owner-scoped). Every response is the authenticated user's rows only.
//
//   GET    ?id=...            → one project + its linked counts
//   GET                       → all projects, newest activity first
//   POST   { name, description?, objective?, status?, start_date?,
//            target_date?, milestones? }      → create
//   PATCH  { id, ...fields }  → update (status transitions, milestones,
//            dates, texts). Archiving = status:'archived', nothing lost.
//   DELETE ?id= &force=1      → delete; refuses (409) while tasks or
//            documents are linked unless force=1, which DETACHES them
//            (project_id = null) rather than destroying anything —
//            the brief's "respect relationships" rule.
//
// Auth: Bearer token (resolveUserAndAdmin). runtime=edge is mandatory
// for next-on-pages (v5.22 lesson).
// ════════════════════════════════════════════════════════════════════
import { resolveUserAndAdmin } from '@/lib/authUser'

export const runtime = 'edge'

const STATUSES = ['not_started', 'in_progress', 'on_hold', 'completed', 'archived']
const json = (body, status = 200) =>
  Response.json(body, { status, headers: { 'cache-control': 'no-store' } })

const cleanDate = (d) => {
  if (!d) return null
  const s = String(d)
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null
}
const cleanMilestones = (ms) => {
  if (!Array.isArray(ms)) return undefined
  return ms.slice(0, 20).map((m, i) => ({
    id: String(m?.id || `ms_${Date.now()}_${i}`),
    title: String(m?.title || '').slice(0, 200),
    done: !!m?.done,
    date: cleanDate(m?.date),
  }))
}

export async function GET(req) {
  const { user, admin } = await resolveUserAndAdmin(req)
  if (!user || !admin) return json({ ok: false, error: 'unauthenticated' }, 401)
  const id = new URL(req.url).searchParams.get('id')
  try {
    if (id) {
      const { data, error } = await admin.from('projects').select('*').eq('user_id', user.id).eq('id', id).maybeSingle()
      if (error) return json({ ok: false, error: 'db_error', detail: error.message }, 500)
      if (!data) return json({ ok: false, error: 'not_found' }, 404)
      const t = await admin.from('tasks').select('id, status').eq('project_id', id)
      const tasks = t.data || []
      return json({ ok: true, project: data, linked: { tasks_total: tasks.length, tasks_done: tasks.filter((x) => x.status === 'done').length } })
    }
    const { data, error } = await admin
      .from('projects')
      .select('*')
      .eq('user_id', user.id)
      .order('updated_at', { ascending: false })
      .limit(200)
    if (error) return json({ ok: false, error: 'db_error', detail: error.message }, 500)
    // linked task counts, computed once for the whole list
    const tl = await admin.from('tasks').select('project_id, status').eq('user_id', user.id).limit(1000)
    const byProject = {}
    for (const x of tl.data || []) {
      if (!x.project_id) continue
      byProject[x.project_id] = byProject[x.project_id] || { total: 0, done: 0 }
      byProject[x.project_id].total++
      if (x.status === 'done') byProject[x.project_id].done++
    }
    const projects = (data || []).map((p) => ({ ...p, tasks_total: byProject[p.id]?.total || 0, tasks_done: byProject[p.id]?.done || 0 }))
    return json({ ok: true, projects })
  } catch (e) {
    return json({ ok: false, error: 'server_error', detail: String(e?.message || '').slice(0, 200) }, 500)
  }
}

export async function POST(req) {
  const { user, admin } = await resolveUserAndAdmin(req)
  if (!user || !admin) return json({ ok: false, error: 'unauthenticated' }, 401)
  const b = await req.json().catch(() => null)
  const name = String(b?.name || '').trim().slice(0, 160)
  if (!name) return json({ ok: false, error: 'bad_request', detail: 'name required' }, 400)
  try {
    const row = {
      user_id: user.id,
      name,
      description: String(b?.description || '').slice(0, 4000),
      objective: String(b?.objective || '').slice(0, 2000),
      status: STATUSES.includes(b?.status) ? b.status : 'not_started',
      start_date: cleanDate(b?.start_date),
      target_date: cleanDate(b?.target_date),
      milestones: cleanMilestones(b?.milestones) || [],
    }
    const { data, error } = await admin.from('projects').insert(row).select().single()
    if (error) return json({ ok: false, error: 'db_error', detail: error.message }, 500)
    return json({ ok: true, project: data })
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
  if (typeof b.name === 'string' && b.name.trim()) patch.name = b.name.trim().slice(0, 160)
  if (typeof b.description === 'string') patch.description = b.description.slice(0, 4000)
  if (typeof b.objective === 'string') patch.objective = b.objective.slice(0, 2000)
  if (STATUSES.includes(b.status)) patch.status = b.status
  if (b.start_date !== undefined) patch.start_date = cleanDate(b.start_date)
  if (b.target_date !== undefined) patch.target_date = cleanDate(b.target_date)
  const ms = cleanMilestones(b.milestones)
  if (ms !== undefined) patch.milestones = ms
  try {
    const { data, error } = await admin.from('projects').update(patch).eq('user_id', user.id).eq('id', b.id).select().single()
    if (error) return json({ ok: false, error: 'db_error', detail: error.message }, 500)
    if (!data) return json({ ok: false, error: 'not_found' }, 404)
    return json({ ok: true, project: data })
  } catch (e) {
    return json({ ok: false, error: 'server_error', detail: String(e?.message || '').slice(0, 200) }, 500)
  }
}

export async function DELETE(req) {
  const { user, admin } = await resolveUserAndAdmin(req)
  if (!user || !admin) return json({ ok: false, error: 'unauthenticated' }, 401)
  const u = new URL(req.url)
  const id = u.searchParams.get('id')
  const force = u.searchParams.get('force') === '1'
  if (!id) return json({ ok: false, error: 'bad_request', detail: 'id required' }, 400)
  try {
    const own = await admin.from('projects').select('id').eq('user_id', user.id).eq('id', id).maybeSingle()
    if (!own.data) return json({ ok: false, error: 'not_found' }, 404)
    const t = await admin.from('tasks').select('id').eq('project_id', id)
    const d = await admin.from('documents').select('id').eq('project_id', id)
    const linked = (t.data?.length || 0) + (d.data?.length || 0)
    if (linked > 0 && !force) {
      return json({ ok: false, error: 'linked_items', detail: `${linked} linked item(s)`, linked }, 409)
    }
    if (force) {
      // detach, never destroy: tasks and documents keep existing, unlinked
      await admin.from('tasks').update({ project_id: null }).eq('project_id', id)
      await admin.from('documents').update({ project_id: null }).eq('project_id', id)
    }
    const { error } = await admin.from('projects').delete().eq('user_id', user.id).eq('id', id)
    if (error) return json({ ok: false, error: 'db_error', detail: error.message }, 500)
    return json({ ok: true, detached: force ? linked : 0 })
  } catch (e) {
    return json({ ok: false, error: 'server_error', detail: String(e?.message || '').slice(0, 200) }, 500)
  }
}
