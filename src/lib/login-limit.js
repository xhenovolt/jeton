/**
 * Slows down password guessing.
 *
 * Counts wrong attempts in the last 15 minutes: for one person from one address,
 * for one person from anywhere, and for one address against anyone. The second
 * limit is higher so a stranger cannot easily lock a colleague out.
 *
 * LOGIN_ATTEMPT_LIMIT sets the first limit (default 8); 0 switches it all off.
 * If the counter cannot be read, sign-in still works.
 */
import { query } from '@/lib/db.js';

export const WINDOW_MINUTES = 15;

export function limits(setting = process.env.LOGIN_ATTEMPT_LIMIT) {
  const n = setting === undefined || setting === '' ? 8 : Number(setting);
  const pair = Number.isInteger(n) && n >= 0 ? n : 8;
  return { pair, email: pair * 4, ip: pair * 8 };
}

export function isBlocked({ pair, email, ip }, max = limits()) {
  if (max.pair === 0) return false;
  return pair > max.pair || email > max.email || ip > max.ip;
}

const TABLE = [
  `CREATE TABLE IF NOT EXISTS login_attempts (
     id BIGSERIAL PRIMARY KEY, email VARCHAR(255) NOT NULL, ip VARCHAR(64),
     created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`,
  'CREATE INDEX IF NOT EXISTS idx_login_attempts_email ON login_attempts (email, created_at)',
  'CREATE INDEX IF NOT EXISTS idx_login_attempts_ip ON login_attempts (ip, created_at)',
];

const clean = (email, ip) => [String(email).trim().toLowerCase().slice(0, 255), ip ? String(ip).slice(0, 64) : null];

const insert = (key) => query('INSERT INTO login_attempts (email, ip) VALUES ($1, $2)', key);

/**
 * Record this attempt BEFORE the password is checked, so many requests sent at
 * once are all counted. Returns true when it should be refused.
 */
export async function attemptIsBlocked(email, ip) {
  if (limits().pair === 0) return false;
  const key = clean(email, ip);
  try {
    try {
      await insert(key);
    } catch (e) {
      if (e?.code !== '42P01') throw e; // anything but "table does not exist"
      for (const sql of TABLE) await query(sql);
      await insert(key);
    }
    const r = await query(
      `SELECT COUNT(*) FILTER (WHERE email = $1 AND ip IS NOT DISTINCT FROM $2)::int AS pair,
              COUNT(*) FILTER (WHERE email = $1)::int AS email,
              COUNT(*) FILTER (WHERE ip = $2)::int AS ip
         FROM login_attempts
        WHERE (email = $1 OR ip = $2)
          AND created_at > NOW() - make_interval(mins => $3)`,
      [...key, WINDOW_MINUTES]
    );
    return isBlocked(r.rows[0]);
  } catch (e) {
    console.error('[login-limit] could not count attempts:', e.message);
    return false;
  }
}

/** The password was right: forget this person's attempts from here, and tidy old rows. */
export async function clearAttempts(email, ip) {
  try {
    await query(
      `DELETE FROM login_attempts
        WHERE (email = $1 AND ip IS NOT DISTINCT FROM $2)
           OR created_at < NOW() - INTERVAL '1 day'`,
      clean(email, ip)
    );
  } catch { /* the table may not exist when the limit is off */ }
}
