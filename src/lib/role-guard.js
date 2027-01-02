/**
 * Who may give a role to whom, and who may change whose account. In front of every route that does one of these.
 *
 * A superadmin may do everything. Everybody else: never the superadmin role, never the account of a superadmin,
 * never their own role, and never a role above their own authority unless they hold staff.assign_any_role.
 */
import { NextResponse } from 'next/server';
import { query } from './db.js';
import { getUserAuthorityLevel, hasPermission } from './permissions.js';

const refuse = (error) => NextResponse.json({ success: false, error }, { status: 403 });
const isId = (v) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v ?? '');
const top = (name) => String(name ?? '').toLowerCase().replace(/[^a-z]/g, '') === 'superadmin';

/** roles: ids or names. users, staff: whose account it is about. Returns the refusal, or null. */
export async function mayNot(auth, { roles = [], users = [], staff = [] }) {
  if (auth.role === 'superadmin') return null;
  const people = [...users, ...staff].filter(isId);
  if (people.length) {
    // The link between a person and their login is kept in several columns, so all of them count.
    const found = (await query(
      `SELECT DISTINCT u.id, u.role FROM users u LEFT JOIN staff s ON u.staff_id = s.id OR to_jsonb(s)->>'user_id' = u.id::text OR to_jsonb(s)->>'linked_user_id' = u.id::text
        WHERE u.id = ANY($1::uuid[]) OR s.id = ANY($1::uuid[])`, [people])).rows;
    if (found.some((u) => top(u.role))) return refuse('Only a superadmin can change the account of a superadmin.');
    if (roles.length && found.some((u) => u.id === auth.userId)) return refuse('You cannot change your own role. Ask a superadmin.');
  }
  const wanted = roles.filter(Boolean).map(String); if (!wanted.length) return null;
  if (wanted.some(top)) return refuse('Only a superadmin can make somebody a superadmin.');
  const list = (await query('SELECT id::text, name, authority_level FROM roles WHERE id::text = ANY($1::text[]) OR name = ANY($1::text[])', [wanted])).rows;
  if (list.some((r) => top(r.name))) return refuse('Only a superadmin can make somebody a superadmin.');
  if (await hasPermission(auth.userId, 'staff', 'assign_any_role', auth.role)) return null;
  const own = (await getUserAuthorityLevel(auth.userId)) ?? 0; const high = list.find((r) => (r.authority_level ?? 0) > own);
  return high ? refuse(`The role ${high.name} has more authority than yours, so you cannot give it. Ask a superadmin.`) : null;
}

/** A role one holds oneself is changed by a superadmin, otherwise everybody who manages roles could give themselves every right. */
export async function ownRole(auth, roleId) {
  if (auth.role === 'superadmin' || !isId(roleId)) return null;
  const own = (await query(
    `SELECT 1 FROM users u LEFT JOIN staff s ON u.staff_id = s.id WHERE u.id = $1
       AND (EXISTS (SELECT 1 FROM staff_roles sr WHERE sr.staff_id = s.id AND sr.role_id = $2) OR EXISTS (SELECT 1 FROM roles r WHERE r.id = $2 AND r.name = u.role))`, [auth.userId, roleId])).rows[0];
  return own ? refuse('You hold this role yourself, so only a superadmin can change it.') : null;
}

/** Gives a role exactly these rights. Only what differs is touched, so the change history shows what really changed. */
export async function setRoleRights(roleId, ids) {
  await query('DELETE FROM role_permissions WHERE role_id = $1 AND NOT (permission_id::text = ANY($2::text[]))', [roleId, ids.map(String)]);
  await query(`INSERT INTO role_permissions (role_id, permission_id) SELECT $1, p.id FROM permissions p WHERE p.id::text = ANY($2::text[])
    AND NOT EXISTS (SELECT 1 FROM role_permissions rp WHERE rp.role_id = $1 AND rp.permission_id = p.id) ON CONFLICT DO NOTHING`, [roleId, ids.map(String)]);
}
