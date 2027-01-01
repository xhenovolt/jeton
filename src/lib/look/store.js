/** The company's look and login page, in the system_settings table. Reading never fails and never waits long. */
import { query } from '@/lib/db.js';
import { cleanLogin } from './login.js';
import { cleanLook } from './looks.js';

const KEYS = { look: 'company_look', login: 'login_page' };
const parse = (v) => { try { return JSON.parse(v); } catch { return null; } };
const KEEP_MS = 30_000; let kept = null; let at = 0; let asking = null;

async function read() {
  const { rows } = await query(`SELECT key, value FROM system_settings WHERE key = ANY($1)`, [Object.values(KEYS)]);
  const get = (k) => parse(rows.find((r) => r.key === k)?.value ?? 'null');
  const look = get(KEYS.look);
  kept = { look: look ? cleanLook(look) : null, login: cleanLogin(get(KEYS.login)) }; at = Date.now();
  return kept;
}

/** { look, login }. Every page needs this, so a sleeping database must not hold the page up: then the last known or the normal look. */
export async function appearance() {
  if (kept && Date.now() - at < KEEP_MS) return kept;
  asking ??= read().catch((e) => { if (e?.code !== '42P01') console.error('[appearance]', e?.message); return null; }).finally(() => { asking = null; });
  const slow = new Promise((done) => setTimeout(() => done(null), 1200));
  return (await Promise.race([asking, slow])) ?? kept ?? { look: null, login: cleanLogin(null) };
}

/** Saves one part. `value` null for the look means: no company look. */
export async function saveAppearance(part, value, userId) {
  const clean = part === 'look' ? (value ? cleanLook(value) : null) : cleanLogin(value);
  await query(
    `INSERT INTO system_settings (key, value, description, updated_by, updated_at) VALUES ($1, $2, $3, $4, NOW())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = NOW()`,
    [KEYS[part], JSON.stringify(clean), part === 'look' ? 'Look for everyone who has not chosen their own' : 'How the login page looks, and its greetings', userId]);
  await query(`INSERT INTO audit_logs (user_id, action, entity_type, details) VALUES ($1, $2, 'system_settings', $3)`, [userId, part === 'look' ? 'COMPANY_LOOK_CHANGED' : 'LOGIN_PAGE_CHANGED', JSON.stringify(clean)]);
  at = 0;
  return clean;
}
