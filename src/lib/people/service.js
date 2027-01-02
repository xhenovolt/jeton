/** Photos and papers of employees and shareholders. Taking one off hides it; the file and who removed it stay. */
import { query, withTransaction } from '../db.js';
import { ensureEquity } from '../shareholders/service.js';
import { PEOPLE_PERMISSIONS, PEOPLE_SCHEMA } from './schema.js';
import { FILE_KINDS, cleanFile, no, proofOf } from './rules.js';

export const isId = (v) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(String(v));
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Kampala' });
const COLUMN = { staff: 'staff_id', holder: 'holder_id' }; const TABLE = { staff: 'staff', holder: 'equity_holders' };
let ready;
export const ensurePeople = () => (ready ??= (async () => {
  await ensureEquity();
  await withTransaction(async (tx) => { await tx('SELECT pg_advisory_xact_lock(1009)'); await tx(PEOPLE_SCHEMA); });
  for (const [action, text] of PEOPLE_PERMISSIONS) await query(`INSERT INTO permissions (module, action, description, name) SELECT 'people_papers', $1::text, $2::text, 'people_papers.' || $1::text WHERE NOT EXISTS (SELECT 1 FROM permissions WHERE module = 'people_papers' AND action = $1::text)`, [action, text]).catch((e) => console.error('[people] permission', action, e.message));
})().catch((e) => { ready = null; throw e; }));

const person = async (run, who, id) => (COLUMN[who] && isId(id) && (await run(`SELECT p.id, p.name, to_jsonb(p)->>'kind' AS kind FROM ${TABLE[who]} p WHERE p.id = $1`, [id])).rows[0]) || no('This person was not found', 404);
/** papers false: only the photo, for people who may see the list but not the papers. */
export async function filesOf(who, id, papers) {
  await ensurePeople(); const p = await person(query, who, id);
  const files = (await query(`SELECT f.id, f.kind, f.name, f.number, f.expires_on::text AS expires, f.type, f.size, f.created_at, (SELECT COALESCE(NULLIF(to_jsonb(u)->>'name', ''), NULLIF(to_jsonb(u)->>'full_name', ''), u.email) FROM users u WHERE u.id = f.created_by) AS by
    FROM person_files f WHERE f.${COLUMN[who]} = $1 AND f.removed_at IS NULL AND ($2::boolean OR f.kind = 'photo') ORDER BY f.created_at DESC`, [id, papers])).rows;
  const company = who === 'holder' && p.kind === 'company';
  return { name: p.name, company, photo: files.find((f) => f.kind === 'photo')?.id ?? null, files: files.filter((f) => f.kind !== 'photo'), proof: papers ? proofOf(files, { company, today: today() }) : null };
}
/** For lists: everybody's photo, and whether the company knows who they are. */
export async function overview(who, papers) {
  await ensurePeople();
  const all = (await query(`SELECT p.id, p.name, to_jsonb(p)->>'kind' AS kind, COALESCE((SELECT json_agg(json_build_object('id', f.id, 'kind', f.kind, 'expires', f.expires_on::text)) FROM person_files f WHERE f.${COLUMN[who]} = p.id AND f.removed_at IS NULL), '[]'::json) AS files FROM ${TABLE[who]} p`)).rows;
  return Object.fromEntries(all.map(({ id, name, kind, files }) => { const company = who === 'holder' && kind === 'company'; return [id, { name, photo: files.find((f) => f.kind === 'photo')?.id ?? null, proof: papers ? proofOf(files, { company, today: today() }) : null, company }]; }));
}
export async function addFile(who, id, info, bytes, userId) {
  const f = cleanFile(info, bytes); await ensurePeople();
  return withTransaction(async (tx) => {
    const p = await person(tx, who, id); await tx('SELECT pg_advisory_xact_lock(1009, hashtext($1))', [id]);
    if (FILE_KINDS[f.kind].one) await tx(`UPDATE person_files SET removed_by = $3, removed_at = NOW() WHERE ${COLUMN[who]} = $1 AND kind = $2 AND removed_at IS NULL`, [id, f.kind, userId]);
    const file = (await tx(`INSERT INTO person_files (${COLUMN[who]}, kind, name, number, expires_on, type, size, content, created_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`, [id, f.kind, f.name, f.number, f.expires, f.type, bytes.length, bytes, userId])).rows[0].id;
    return { file, kind: f.kind, person: p.name, [who]: id };
  });
}
/** Whose file it is, so that the right can be checked before anything is read. */
export async function aboutFile(id) { await ensurePeople(); return (isId(id) && (await query(`SELECT id, kind, name, staff_id, holder_id FROM person_files WHERE id = $1 AND removed_at IS NULL`, [id])).rows[0]) || no('This file is not there any more', 404); }
export const contentOf = async (id) => (await query('SELECT name, type, content FROM person_files WHERE id = $1 AND removed_at IS NULL', [id])).rows[0] ?? no('This file is not there any more', 404);
export async function removeFile(id, userId) { if (!(await query('UPDATE person_files SET removed_by = $2, removed_at = NOW() WHERE id = $1 AND removed_at IS NULL RETURNING id', [id, userId])).rows.length) no('This file is already removed', 409); }

/** For the control check: who works here or owns shares without the company knowing who they are. */
export async function unknownPeople() {
  await ensurePeople(); const [staff, holders] = await Promise.all([overview('staff', true), overview('holder', true)]);
  const names = (await query(`SELECT id, name FROM staff WHERE COALESCE(is_active, TRUE) AND COALESCE(status, '') NOT IN ('terminated', 'inactive', 'resigned') UNION ALL SELECT id, name FROM equity_holders`)).rows;
  return names.map((n) => ({ name: n.name, ...(staff[n.id] ?? holders[n.id]) }));
}

const LINK = `(to_jsonb(u)->>'staff_id' = s.id::text OR to_jsonb(s)->>'user_id' = u.id::text OR to_jsonb(s)->>'linked_user_id' = u.id::text)`;
/** Does this login belong to somebody who works here? */
export const isStaff = async (userId) => (await query(`SELECT 1 FROM users u JOIN staff s ON ${LINK} WHERE u.id = $1 LIMIT 1`, [userId])).rows.length > 0;
/** The official photo first; else the picture somebody chose themselves. */
export async function faces(userId, all) {
  await ensurePeople();
  const own = (await query(`SELECT u.id, NULLIF(to_jsonb(u)->>'profile_image_url', '') AS picked, (SELECT f.id FROM staff s JOIN person_files f ON f.staff_id = s.id AND f.kind = 'photo' AND f.removed_at IS NULL WHERE ${LINK} LIMIT 1) AS photo,
    (SELECT f.id FROM equity_holders h JOIN person_files f ON f.holder_id = h.id AND f.kind = 'photo' AND f.removed_at IS NULL WHERE h.user_id = u.id AND u.id = $1 LIMIT 1) AS held FROM users u WHERE $2::boolean OR u.id = $1`, [userId, all])).rows;
  const staff = all ? (await query(`SELECT staff_id, id FROM person_files WHERE staff_id IS NOT NULL AND kind = 'photo' AND removed_at IS NULL`)).rows : []; const at = (id) => `/api/people/files/${id}`;
  return { users: Object.fromEntries(own.map((u) => [u.id, u.photo ? at(u.photo) : u.held ? at(u.held) : u.picked]).filter(([, x]) => x)), staff: Object.fromEntries(staff.map((s) => [s.staff_id, at(s.id)])) };
}
/** Is this the photo of the person who asks? */
export const isOwnPhoto = async (fileId, userId) => (await query(`SELECT 1 FROM person_files f WHERE f.id = $1 AND f.kind = 'photo' AND (EXISTS (SELECT 1 FROM equity_holders h WHERE h.id = f.holder_id AND h.user_id = $2) OR EXISTS (SELECT 1 FROM staff s JOIN users u ON ${LINK} WHERE s.id = f.staff_id AND u.id = $2))`, [fileId, userId])).rows.length > 0;
