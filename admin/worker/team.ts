import type { Context } from 'hono'
import type { App } from './env'
import { MEMBER_SECTIONS, SECTIONS, type AuditEntry, type InviteResult, type Member, type Section, type Team } from '../shared/types'
import { owners, parseAccess } from './auth'
import { hashPassword, randomId, temporaryPassword } from './passwords'

// The owner's Team screen: invite people with a temporary password, choose what each can see, resend, remove.

const INVITE_DAYS = 7
const nowSec = () => Math.floor(Date.now() / 1000)

type Row = {
  id: string
  email: string
  name: string
  access: string
  status: 'invited' | 'active' | 'removed'
  temp_expires_at: number | null
  invited_at: number
  last_sign_in_at: number | null
}

const toMember = (r: Row): Member => ({
  id: r.id,
  email: r.email,
  name: r.name,
  access: parseAccess(r.access),
  status: r.status === 'active' ? 'active' : 'invited',
  invitedAt: r.invited_at,
  inviteExpiresAt: r.status === 'invited' ? r.temp_expires_at : null,
  lastSignInAt: r.last_sign_in_at,
})

const cleanAccess = (list: unknown): Section[] => (Array.isArray(list) ? MEMBER_SECTIONS.filter((s) => list.includes(s)) : [])

function log(c: Context<App>, action: string, target: string, detail?: unknown) {
  return c.env.DB.prepare('INSERT INTO admin_audit (actor, action, target, detail, created_at) VALUES (?, ?, ?, ?, ?)').bind(
    c.get('me').email,
    action,
    target,
    detail === undefined ? null : JSON.stringify(detail),
    nowSec(),
  )
}

export async function getTeam(c: Context<App>): Promise<Team> {
  const [rows, ownerRows, audit] = await Promise.all([
    c.env.DB.prepare(`SELECT * FROM admin_members WHERE status <> 'removed' ORDER BY invited_at DESC`).all<Row>(),
    c.env.DB.prepare(`SELECT email, name FROM users WHERE email IN (${owners(c.env).map(() => '?').join(',') || "''"})`)
      .bind(...owners(c.env))
      .all<{ email: string; name: string }>(),
    c.env.DB.prepare('SELECT actor, action, target, created_at FROM admin_audit ORDER BY created_at DESC LIMIT 20').all<{
      actor: string
      action: string
      target: string | null
      created_at: number
    }>(),
  ])
  const ownerMembers: Member[] = owners(c.env).map((email) => ({
    id: `owner:${email}`,
    email,
    name: ownerRows.results.find((o) => o.email === email)?.name ?? '',
    access: [...SECTIONS],
    status: 'owner',
    invitedAt: null,
    inviteExpiresAt: null,
    lastSignInAt: null,
  }))
  const log: AuditEntry[] = audit.results.map((a) => ({ actor: a.actor, action: a.action, target: a.target, createdAt: a.created_at }))
  return { members: [...ownerMembers, ...rows.results.map(toMember)], log }
}

/** Sets a new temporary password and emails the invitation (through the backend's AdminMail). */
async function sendInvitation(c: Context<App>, row: { id: string; email: string; name: string }): Promise<Omit<InviteResult, 'member'>> {
  const password = temporaryPassword()
  const { hash, salt } = await hashPassword(password, undefined, c.env.ADMIN_PEPPER)
  const expiresAt = nowSec() + INVITE_DAYS * 86400
  await c.env.DB.batch([
    c.env.DB.prepare(
      `UPDATE admin_members SET password_hash = ?, password_salt = ?, must_change_password = 1, temp_expires_at = ?, status = 'invited',
         failed_attempts = 0, locked_until = NULL WHERE id = ?`,
    ).bind(hash, salt, expiresAt, row.id),
    // A new temporary password signs out anything signed in with the old one.
    c.env.DB.prepare('DELETE FROM admin_sessions WHERE member_id = ?').bind(row.id),
  ])
  const origin = new URL(c.req.url).origin
  const link = `${origin}/welcome?email=${encodeURIComponent(row.email)}`
  let emailSent = false
  try {
    emailSent =
      !!c.env.ADMIN_RPC &&
      (await c.env.ADMIN_RPC.sendInvite({ to: row.email, name: row.name, inviter: c.get('me').name || 'Sayd', password, link, expiresAt }))
  } catch {
    emailSent = false
  }
  // The password is shown to the owner only when the email didn't go out, so they can pass it on another way.
  return { emailSent, link, ...(emailSent ? {} : { temporaryPassword: password }) }
}

export async function invite(c: Context<App>) {
  const body = await c.req.json<{ email?: string; name?: string; access?: unknown }>().catch(() => ({}) as Record<string, undefined>)
  const email = (body.email ?? '').trim().toLowerCase()
  const name = (body.name ?? '').trim().slice(0, 80)
  const access = cleanAccess(body.access)
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) return c.json({ error: 'bad_email', message: 'Enter a valid email address.' }, 400)
  if (owners(c.env).includes(email)) return c.json({ error: 'owner', message: 'That email is already an owner.' }, 400)
  if (access.length === 0) return c.json({ error: 'no_access', message: 'Choose at least one section they can see.' }, 400)

  const existing = await c.env.DB.prepare('SELECT * FROM admin_members WHERE email = ?').bind(email).first<Row>()
  if (existing && existing.status !== 'removed') return c.json({ error: 'exists', message: 'This person is already on the team. Use Resend instead.' }, 409)
  const t = nowSec()
  const id = existing?.id ?? randomId()
  const placeholder = await hashPassword(crypto.randomUUID(), undefined, c.env.ADMIN_PEPPER)
  await c.env.DB.batch([
    existing
      ? c.env.DB.prepare(`UPDATE admin_members SET name = ?, access = ?, invited_by = ?, invited_at = ?, last_sign_in_at = NULL WHERE id = ?`).bind(
          name,
          JSON.stringify(access),
          c.get('me').email,
          t,
          id,
        )
      : c.env.DB.prepare(
          `INSERT INTO admin_members (id, email, name, access, password_hash, password_salt, invited_by, invited_at, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).bind(id, email, name, JSON.stringify(access), placeholder.hash, placeholder.salt, c.get('me').email, t, t),
    log(c, 'member.invited', email, { access }),
  ])
  const sent = await sendInvitation(c, { id, email, name })
  const row = await c.env.DB.prepare('SELECT * FROM admin_members WHERE id = ?').bind(id).first<Row>()
  return c.json({ member: toMember(row!), ...sent } satisfies InviteResult)
}

export async function resend(c: Context<App>) {
  const row = await c.env.DB.prepare(`SELECT * FROM admin_members WHERE id = ? AND status <> 'removed'`).bind(c.req.param('id')).first<Row>()
  if (!row) return c.json({ error: 'not_found', message: 'No such team member.' }, 404)
  const sent = await sendInvitation(c, row)
  await log(c, 'member.invite_resent', row.email).run()
  const fresh = await c.env.DB.prepare('SELECT * FROM admin_members WHERE id = ?').bind(row.id).first<Row>()
  return c.json({ member: toMember(fresh!), ...sent } satisfies InviteResult)
}

export async function setAccess(c: Context<App>) {
  const body = await c.req.json<{ access?: unknown; name?: string }>().catch(() => ({}) as Record<string, undefined>)
  const access = cleanAccess(body.access)
  if (access.length === 0) return c.json({ error: 'no_access', message: 'Choose at least one section, or remove them from the team.' }, 400)
  const row = await c.env.DB.prepare(`SELECT * FROM admin_members WHERE id = ? AND status <> 'removed'`).bind(c.req.param('id')).first<Row>()
  if (!row) return c.json({ error: 'not_found', message: 'No such team member.' }, 404)
  await c.env.DB.batch([
    c.env.DB.prepare('UPDATE admin_members SET access = ? WHERE id = ?').bind(JSON.stringify(access), row.id),
    log(c, 'member.access_changed', row.email, { access }),
  ])
  return c.json({ member: toMember({ ...row, access: JSON.stringify(access) }) })
}

export async function remove(c: Context<App>) {
  const row = await c.env.DB.prepare(`SELECT * FROM admin_members WHERE id = ? AND status <> 'removed'`).bind(c.req.param('id')).first<Row>()
  if (!row) return c.json({ error: 'not_found', message: 'No such team member.' }, 404)
  await c.env.DB.batch([
    c.env.DB.prepare(`UPDATE admin_members SET status = 'removed', access = '[]' WHERE id = ?`).bind(row.id),
    c.env.DB.prepare('DELETE FROM admin_sessions WHERE member_id = ?').bind(row.id),
    log(c, 'member.removed', row.email),
  ])
  return c.json({ ok: true })
}
