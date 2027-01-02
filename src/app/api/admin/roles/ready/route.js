/** Ready-made roles. GET: the list, and which are there already. POST { key }: makes one. A role that exists is never changed here. */
import { NextResponse } from 'next/server';
import { query, withTransaction } from '@/lib/db.js';
import { invalidateAllPermissionCaches, requirePermission } from '@/lib/permissions.js';
import { extractRbacMetadata, logRbacEvent } from '@/lib/rbac-audit.js';
import { READY, readyRole } from '@/lib/roles/ready.js';

const words = (s) => s.replace(/[._]/g, ' ').replace(/^./, (c) => c.toUpperCase());

export async function GET(request) {
  const perm = await requirePermission(request, 'roles.manage'); if (perm instanceof NextResponse) return perm;
  try {
    const have = new Set((await query('SELECT name FROM roles WHERE name = ANY($1::text[])', [READY.map((r) => r.key)])).rows.map((r) => r.name));
    return NextResponse.json({ roles: READY.map(({ key, name, text, rights }) => ({ key, name, text, rights: rights.map(words), there: have.has(key) })) });
  } catch (e) { console.error('[ready roles]', e.message); return NextResponse.json({ error: 'The roles could not be read.' }, { status: 500 }); }
}

export async function POST(request) {
  const perm = await requirePermission(request, 'roles.manage'); if (perm instanceof NextResponse) return perm;
  const r = readyRole((await request.json().catch(() => ({}))).key); if (!r) return NextResponse.json({ error: 'Jeton does not know this role.' }, { status: 400 });
  try {
    const id = await withTransaction(async (tx) => {
      await tx('SELECT pg_advisory_xact_lock(1009)');
      if ((await tx('SELECT 1 FROM roles WHERE name = $1', [r.key])).rows[0]) return null;
      const role = (await tx('INSERT INTO roles (name, description, hierarchy_level, authority_level, alias) VALUES ($1, $2, $3, $4, $5) RETURNING id', [r.key, r.text, r.level, r.authority, r.name])).rows[0].id;
      await tx('UPDATE roles SET data_scope = $2, is_active = true WHERE id = $1', [role, r.scope]);
      // A right the program asks for can be missing in an older database. It is added, so that the role really has it.
      for (const right of r.rights) {
        const [module, action] = right.split('.');
        await tx(`INSERT INTO permissions (module, action, description, name) SELECT $1::text, $2::text, $3::text, $4::text WHERE NOT EXISTS (SELECT 1 FROM permissions WHERE module = $1 AND action = $2)`, [module, action, words(right), right]);
      }
      await tx(`INSERT INTO role_permissions (role_id, permission_id) SELECT $1, id FROM permissions WHERE module || '.' || action = ANY($2::text[])`, [role, r.rights]);
      return role;
    });
    if (!id) return NextResponse.json({ error: `There is already a role called ${r.name}. Change it in the list.` }, { status: 409 });
    await logRbacEvent({ userId: perm.auth.userId, action: 'role_created', entityType: 'role', entityId: id, details: { roleName: r.key, ready: true, rights: r.rights }, ...extractRbacMetadata(request) });
    invalidateAllPermissionCaches(); return NextResponse.json({ ok: true, id }, { status: 201 });
  } catch (e) { console.error('[ready roles]', e.message); return NextResponse.json({ error: 'The role could not be made. Nothing was changed.' }, { status: 500 }); }
}
