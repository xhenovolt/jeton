/** Looks for what makes a mistake or a fraud easy: too many rights in one hand, forgotten logins, switched-off controls. Changes nothing. */
import { query } from './db.js';
import { approvalSettings } from './approvals/service.js';
import { settings as accounting } from './books/service.js';
import { findings } from './control-rules.js';
import { watching } from './history/service.js';
import { unknownPeople } from './people/service.js';
import { getUserPermissions } from './permissions.js';

const rows = async (sql, p) => (await query(sql, p)).rows;
export async function controlCheck() {
  const list = await rows(`SELECT u.id, u.role, to_jsonb(u) AS j, (SELECT to_jsonb(s) FROM staff s WHERE to_jsonb(u)->>'staff_id' = s.id::text OR to_jsonb(s)->>'user_id' = u.id::text OR to_jsonb(s)->>'linked_user_id' = u.id::text LIMIT 1) AS s FROM users u WHERE COALESCE(u.role, '') NOT IN ('system')`);
  const people = await Promise.all(list.map(async ({ id, role, j, s }) => ({
    name: j.name || j.full_name || j.email, role, active: j.is_active !== false && !['disabled', 'suspended', 'pending'].includes(j.status), lastLogin: j.last_login ?? j.last_login_at ?? j.created_at ?? null,
    gone: !!s && (s.is_active === false || ['terminated', 'inactive', 'resigned'].includes(s.status)), rights: new Set(role === 'superadmin' ? [] : await getUserPermissions(id)),
  })));
  const [approval, books, watch, known] = await Promise.all([approvalSettings(), accounting(), watching(), unknownPeople()]);
  return { at: new Date().toISOString(), list: findings({ people, approval, books, watch, known }) };
}
