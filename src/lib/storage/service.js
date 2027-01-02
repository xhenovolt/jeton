/**
 * Keeps an uploaded file, at Cloudinary or in Jeton's own database (Neon), and gives back its address.
 * Cloudinary is used when a superadmin chose it under Settings, File Storage; before anything was chosen there, the older settings of the
 * hosting still count. When Cloudinary does not answer, the file goes to the database, so that nobody's upload is lost.
 */
import { createHash } from 'node:crypto';
import { query, withTransaction } from '../db.js';
import { decryptSecret, encryptSecret, isEncryptionKeyValid } from '../encryption.js';
import { STORAGE_SCHEMA } from './schema.js';
import { MAX_NEON, PURPOSES, cleanType, no, readCloudinary, resourceOf, toSign } from './rules.js';

let ready;
export const ensureStorage = () => (ready ??= withTransaction(async (tx) => { await tx('SELECT pg_advisory_xact_lock(1010)'); await tx(STORAGE_SCHEMA); }).catch((e) => { ready = null; throw e; }));
const row = async () => { await ensureStorage(); return (await query('SELECT * FROM file_storage')).rows[0] ?? null; };
const open = (r) => { try { return r?.config ? JSON.parse(decryptSecret(r.config)) : null; } catch { return null; } };
const fromHosting = () => {
  const e = process.env; if (e.CLOUDINARY_URL) { try { return readCloudinary({ url: e.CLOUDINARY_URL }); } catch { /* not usable */ } }
  const c = { name: e.CLOUDINARY_CLOUD_NAME || e.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME, key: e.CLOUDINARY_API_KEY, secret: e.CLOUDINARY_API_SECRET }; return c.name && c.key && c.secret ? c : null;
};
/** What was set up before this page existed: a row in cloud_accounts, or the settings of the hosting. */
const older = async () => { const c = await query('SELECT cloud_name AS name, api_key AS key, api_secret AS secret FROM cloud_accounts WHERE is_active = true ORDER BY is_primary DESC LIMIT 1').then((r) => r.rows[0], () => null); return c?.name && c.key && c.secret ? c : fromHosting(); };
/** The Cloudinary account in use, or null when files go to the database. */
async function account() { const r = await row(); return r ? (r.place === 'cloudinary' ? open(r) : null) : older(); }

const sign = (c, fields) => createHash('sha1').update(toSign(fields) + c.secret).digest('hex');
const api = (c, path) => `https://api.cloudinary.com/v1_1/${c.name}/${path}`;
function signed(c, fields) { const all = { ...fields, timestamp: Math.floor(Date.now() / 1000) }; return { ...all, api_key: c.key, signature: sign(c, all) }; }
async function call(c, path, fields, file) {
  const form = new FormData(); for (const [k, v] of Object.entries(signed(c, fields))) form.append(k, String(v)); if (file) form.append('file', file.blob, file.name);
  let r; try { r = await fetch(api(c, path), { method: 'POST', body: form, signal: AbortSignal.timeout(25000) }); } catch { no('Cloudinary did not answer. Try again in a moment.', 502); }
  const j = await r.json().catch(() => ({})); if (r.ok) return j;
  no(r.status === 401 ? 'Cloudinary refuses this key and secret' : r.status === 404 ? 'Cloudinary does not know this cloud name' : `Cloudinary answered: ${String(j.error?.message ?? r.status).slice(0, 160)}`, 502);
}
const DOT = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
/** Really uploads one dot and takes it away again: a login that can only read is found out here, not by somebody's lost file. */
async function tryOut(c) { const f = await call(c, 'image/upload', { folder: 'jeton/check' }, { blob: new Blob([DOT], { type: 'image/png' }), name: 'check.png' }); await call(c, 'image/destroy', { public_id: f.public_id }).catch(() => {}); }

/* ---- settings ---- */
export async function storageSettings() {
  const r = await row(); const c = open(r); const old = r ? null : await older(); const used = (await query('SELECT COUNT(*)::int AS files, COALESCE(SUM(size), 0)::float AS bytes FROM stored_files')).rows[0];
  const people = await query('SELECT COALESCE(SUM(size), 0)::float AS bytes, COUNT(*)::int AS files FROM person_files').then((x) => x.rows[0], () => ({ files: 0, bytes: 0 }));
  return {
    place: r ? r.place : old ? 'cloudinary' : 'neon', fromHosting: !!old, name: c?.name ?? old?.name ?? r?.cloud_name ?? null, key: c ? `…${c.key.slice(-4)}` : null, hasSecret: !!c, unreadable: !!r?.config && !c, used, people,
    problem: r?.problem ? { text: r.problem, at: r.problem_at } : null, noKey: isEncryptionKeyValid() ? null : 'Add ENCRYPTION_KEY to Jeton’s settings on Vercel, any text of 16 characters or more, then redeploy. The Cloudinary login is locked with it.',
  };
}
const put = (fields, userId) => query(`INSERT INTO file_storage (one, place, cloud_name, config, updated_by) VALUES (TRUE, $1, $2, $3, $4)
  ON CONFLICT (one) DO UPDATE SET place = EXCLUDED.place, cloud_name = COALESCE(EXCLUDED.cloud_name, file_storage.cloud_name), config = COALESCE(EXCLUDED.config, file_storage.config), problem = NULL, problem_at = NULL, updated_by = EXCLUDED.updated_by, updated_at = NOW()`, [fields.place, fields.name ?? null, fields.config ?? null, userId]);
/** Saves a Cloudinary login after trying it out, or only changes where new files go. Files that exist stay where they are. */
export async function saveStorage(b, userId) {
  const r = await row(); const given = ['url', 'name', 'key', 'secret'].some((k) => String(b[k] ?? '').trim()); if (!['neon', 'cloudinary'].includes(b.place)) no('Choose where new files go');
  if (!given) { if (b.place === 'neon') { await put({ place: 'neon' }, userId); return { place: 'neon' }; } const c = open(r) ?? (r ? null : await older()) ?? no('Type the details of the Cloudinary account'); await tryOut(c); await put({ place: 'cloudinary', ...(r ? {} : { name: c.name, config: lock(c) }) }, userId); return { place: 'cloudinary', name: c.name }; }
  const c = readCloudinary(b, open(r) ?? {}); await tryOut(c); await put({ place: b.place, name: c.name, config: lock(c) }, userId); return { place: b.place, name: c.name };
}
function lock(c) { if (!isEncryptionKeyValid()) no('Add ENCRYPTION_KEY to Jeton’s settings on Vercel first, then redeploy. The secret is never saved unlocked.', 503); return encryptSecret(JSON.stringify(c)); }
const note = (text) => query('UPDATE file_storage SET problem = $1, problem_at = NOW()', [text]).catch(() => {});

/* ---- files ---- */
/** So that a large file can go straight to Cloudinary, past the limit of the hosting. null: send it to Jeton. */
export async function ticket(purpose, type) {
  const c = await account(); if (!c) return null; const kind = resourceOf(cleanType(type)); return { url: api(c, `${kind}/upload`), fields: signed(c, { folder: PURPOSES[purpose] ?? no('Unknown use') }), host: `https://res.cloudinary.com/${c.name}/` };
}
/** Is this an address this company's own storage gave out? Nothing else may be saved as somebody's picture. */
export async function isOurs(url) { const c = await account(); return /^\/api\/files\/[0-9a-f-]{36}$/.test(url) || (!!c && url.startsWith(`https://res.cloudinary.com/${c.name}/`)); }
export async function keepFile({ purpose, name, type, bytes, userId }) {
  if (!PURPOSES[purpose]) no('Unknown use'); if (!bytes?.length) no('The file is empty'); const kind = cleanType(type); const label = String(name || 'File').replace(/[\r\n\t]+/g, ' ').slice(0, 200); const c = await account(); let trouble = null;
  if (c) {
    try { const f = await call(c, `${resourceOf(kind)}/upload`, { folder: PURPOSES[purpose] }, { blob: new Blob([bytes], { type: kind }), name: label }); return { place: 'cloudinary', account: c.name, url: f.secure_url, id: f.public_id, width: f.width ?? null, height: f.height ?? null, format: f.format ?? null }; } catch (e) { trouble = e.message; console.error('[storage]', e.message); await note(e.message); }
  }
  if (bytes.length > MAX_NEON) no(trouble ? `${trouble}. Jeton’s own storage takes at most 4 MB, so this file was not saved.` : 'The file is too big. Jeton’s own storage takes at most 4 MB. A superadmin can set up Cloudinary under Settings, File Storage.', 413);
  await ensureStorage(); const id = (await query('INSERT INTO stored_files (purpose, name, type, size, content, created_by) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id', [purpose, label, kind, bytes.length, bytes, userId])).rows[0].id;
  return { place: 'neon', account: null, url: `/api/files/${id}`, id, width: null, height: null, format: label.match(/\.([a-z0-9]{1,8})$/i)?.[1]?.toLowerCase() ?? null };
}
export async function storedFile(id) { await ensureStorage(); return (/^[0-9a-f-]{36}$/i.test(id) && (await query('SELECT purpose, name, type, size, content FROM stored_files WHERE id = $1', [id])).rows[0]) || no('This file is not there', 404); }
