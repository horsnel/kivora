// ════════════════════════════════════════════════════════════════════
// GET|POST|PATCH|DELETE /api/workspace/documents — v5.31.1
// Documents and notes for the expanded Workspace (public.documents,
// owner-scoped). Plain markdown bodies; folders are a text column
// (no new table); project_id links with ON DELETE SET NULL.
//
//   GET    ?id=...             → one document (full body)
//   GET    ?q=&folder=&project_id=&limit=  → list (title/folder only,
//             no bodies — keeps the list light)
//   POST   { title, body?, folder?, project_id? }        → create
//   PATCH  { id, title?, body?, folder?, project_id? }   → update
//   DELETE ?id=           → permanent delete (UI confirms first)
// ════════════════════════════════════════════════════════════════════
import { resolveUserAndAdmin } from '@/lib/authUser'

export const runtime = 'edge'

const json = (body, status = 200) =>
  Response.json(body, { status, headers: { 'cache-control': 'no-store' } })

const cleanFolder = (f) => {
  const s = String(f || '').trim().replace(/^\/+|\/+$/g, '')
  return /^[A-Za-z0-9._ -]{0,120}$/.test(s) ? s : undefined
}

export async function GET(req) {
  const { user, admin } = await resolveUserAndAdmin(req)
  if (!user || !admin) return json({ ok: false, error: 'unauthenticated' }, 401)
  const u = new URL(req.url)
  const id = u.searchParams.get('id')
  try {
    if (id) {
      const { data, error } = await admin.from('documents').select('*').eq('user_id', user.id).eq('id', id).maybeSingle()
      if (error) return json({ ok: false, error: 'db_error', detail: error.message }, 500)
      if (!data) return json({ ok: false, error: 'not_found' }, 404)
      return json({ ok: true, document: data })
    }
    let q = admin
      .from('documents')
      .select('id, title, folder, project_id, created_at, updated_at')
      .eq('user_id', user.id)
      .order('updated_at', { ascending: false })
      .limit(Math.min(Number(u.searchParams.get('limit')) || 200, 500))
    const folder = cleanFolder(u.searchParams.get('folder'))
    if (folder) q = q.eq('folder', folder)
    if (u.searchParams.get('project_id')) q = q.eq('project_id', u.searchParams.get('project_id'))
    const search = String(u.searchParams.get('q') || '').replace(/[%_,()]/g, ' ').trim()
    if (search) q = q.ilike('title', `%${search}%`)
    const { data, error } = await q
    if (error) return json({ ok: false, error: 'db_error', detail: error.message }, 500)
    return json({ ok: true, documents: data || [] })
  } catch (e) {
    return json({ ok: false, error: 'server_error', detail: String(e?.message || '').slice(0, 200) }, 500)
  }
}

export async function POST(req) {
  const { user, admin } = await resolveUserAndAdmin(req)
  if (!user || !admin) return json({ ok: false, error: 'unauthenticated' }, 401)
  const b = await req.json().catch(() => null)
  const title = String(b?.title || '').trim().slice(0, 200) || 'Untitled'
  const folder = cleanFolder(b?.folder)
  if (folder === undefined && b?.folder != null && String(b.folder).trim() !== '') {
    return json({ ok: false, error: 'bad_request', detail: 'bad folder name' }, 400)
  }
  try {
    const row = {
      user_id: user.id,
      project_id: b?.project_id || null,
      title,
      body: String(b?.body || '').slice(0, 400_000),
      folder: folder || '',
    }
    const { data, error } = await admin.from('documents').insert(row).select().single()
    if (error) return json({ ok: false, error: 'db_error', detail: error.message }, 500)
    return json({ ok: true, document: data })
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
  if (typeof b.body === 'string') patch.body = b.body.slice(0, 400_000)
  if (b.folder !== undefined) {
    const folder = cleanFolder(b.folder)
    if (folder === undefined) return json({ ok: false, error: 'bad_request', detail: 'bad folder name' }, 400)
    patch.folder = folder
  }
  if (b.project_id !== undefined) patch.project_id = b.project_id || null
  try {
    const { data, error } = await admin.from('documents').update(patch).eq('user_id', user.id).eq('id', b.id).select().single()
    if (error) return json({ ok: false, error: 'db_error', detail: error.message }, 500)
    if (!data) return json({ ok: false, error: 'not_found' }, 404)
    return json({ ok: true, document: data })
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
    const { error } = await admin.from('documents').delete().eq('user_id', user.id).eq('id', id)
    if (error) return json({ ok: false, error: 'db_error', detail: error.message }, 500)
    return json({ ok: true })
  } catch (e) {
    return json({ ok: false, error: 'server_error', detail: String(e?.message || '').slice(0, 200) }, 500)
  }
}
