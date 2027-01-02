/**
 * Jeton's own SMS: its providers, and every message it sends.
 *
 * Each number is a row that is claimed before it is sent, so two tabs, a double press or a crash never send it twice.
 * When it is not known whether a message left, it is marked "unclear" and stays like that.
 */
import { createHmac } from 'node:crypto';
import { query, withTransaction } from '@/lib/db.js';
import { encryptSecret, decryptSecret, isEncryptionKeyValid } from '@/lib/encryption.js';
import { ADAPTERS } from './providers.js';
import { PROVIDERS, readConfig, showConfig } from './rules.js';
import { SMS_PERMISSIONS, SMS_SCHEMA } from './schema.js';

let ready = null;
export const ensureSms = () => (ready ??= (async () => {
  await withTransaction(async (tx) => { await tx('SELECT pg_advisory_xact_lock(998)'); await tx(SMS_SCHEMA); });
  // So that the rights can be given to a role under Users and Roles, Permission Manager. SMS works without them for a superadmin.
  for (const [action, text] of SMS_PERMISSIONS) {
    await query(`INSERT INTO permissions (module, action, description, name) SELECT 'sms', $1::text, $2::text, 'sms.' || $1::text WHERE NOT EXISTS (SELECT 1 FROM permissions WHERE module = 'sms' AND action = $1::text)`, [action, text])
      .catch((e) => console.error('[sms] permission', action, e.message));
  }
})().catch((e) => { ready = null; throw e; }));

const open = (row) => { try { return JSON.parse(decryptSecret(row.config)); } catch { return null; } };
const lock = (config) => encryptSecret(JSON.stringify(config));
const UNREADABLE = 'The saved login cannot be read, because ENCRYPTION_KEY has changed. Type it again.';
export const keyMissing = () => (isEncryptionKeyValid() ? null : 'Provider logins are kept in the database, locked with one key. Add ENCRYPTION_KEY to Jeton’s settings on Vercel, any text of 16 characters or more, then redeploy.');

/** The secret part of the address EgoSMS sends its delivery reports to. */
export const reportToken = () => (process.env.ENCRYPTION_KEY ? createHmac('sha256', process.env.ENCRYPTION_KEY).update('sms-report:egosms').digest('hex').slice(0, 40) : null);

const byId = async (id) => (Number.isSafeInteger(id) ? (await query('SELECT * FROM sms_providers WHERE id = $1', [id])).rows[0] ?? null : null);
const view = (r, secrets) => { const c = open(r); return { id: Number(r.id), type: r.type, name: PROVIDERS[r.type]?.name ?? r.type, role: r.role, tested: !!r.tested_at, problem: c ? r.problem : UNREADABLE, balance: r.balance == null ? null : Number(r.balance), currency: r.balance_currency, balanceAt: r.balance_at, ...(secrets ? { config: showConfig(r.type, c ?? {}), reports: r.type === 'egosms' && reportToken() ? `/api/sms/egosms/${reportToken()}` : null } : {}) }; };

export async function listProviders(mayManage) { await ensureSms(); return (await query('SELECT * FROM sms_providers ORDER BY role IS NULL, role DESC, id')).rows.map((r) => view(r, mayManage)); }

async function check(type, config) {
  const b = await ADAPTERS[type].balance(config);
  return b === null ? { ok: true } : b.ok ? { ok: true, balance: b } : { ok: false, error: b.error };
}
const keepBalance = (id, v) => query('UPDATE sms_providers SET problem = $2, balance = COALESCE($3, balance), balance_currency = CASE WHEN $3::numeric IS NULL THEN balance_currency ELSE $4 END, balance_at = CASE WHEN $3::numeric IS NULL THEN balance_at ELSE NOW() END WHERE id = $1',
  [id, v.ok ? null : v.error, v.balance?.amount ?? null, v.balance?.currency ?? null]);

/** Adds a provider, or changes the one that is there. The login is checked with the provider before it is saved. */
export async function saveProvider(type, given, userId) {
  await ensureSms();
  if (keyMissing()) return { error: keyMissing() };
  const old = (await query('SELECT * FROM sms_providers WHERE type = $1', [type])).rows[0];
  const r = readConfig(type, given, (old && open(old)) ?? {});
  if (r.error) return r;
  const v = await check(type, r.config);
  if (!v.ok) return { error: v.error };
  const id = (await query(
    `INSERT INTO sms_providers (type, config, updated_by) VALUES ($1, $2, $3)
     ON CONFLICT (type) DO UPDATE SET config = EXCLUDED.config, updated_by = EXCLUDED.updated_by, updated_at = NOW() RETURNING id`, [type, lock(r.config), userId])).rows[0].id;
  await keepBalance(id, v);
  return { id: Number(id) };
}

export async function checkProvider(id) {
  const p = await byId(id); const c = p && open(p);
  if (!p) return { error: 'This provider is gone' };
  if (!c) return { error: UNREADABLE };
  const v = await check(p.type, c);
  await keepBalance(id, v);
  return v.ok ? { balance: v.balance ?? null } : { error: v.error };
}

/** role: 'main', 'backup' or null */
export async function setRole(id, role) {
  const p = await byId(id);
  if (!p) return { error: 'This provider is gone' };
  if (role && !p.tested_at) return { error: 'Send a test SMS with this provider first' };
  await withTransaction(async (tx) => {
    await tx('SELECT pg_advisory_xact_lock(998)');
    if (role) await tx('UPDATE sms_providers SET role = NULL WHERE role = $1', [role]);
    await tx('UPDATE sms_providers SET role = $2 WHERE id = $1', [id, role]);
  });
  return { ok: true };
}

export async function removeProvider(id) {
  const p = await byId(id);
  if (!p) return { error: 'This provider is gone' };
  if (p.role === 'main') return { error: 'This is the main provider. Choose another one first.' };
  await query('DELETE FROM sms_providers WHERE id = $1', [id]);
  return { ok: true };
}

/** Puts a message in line for a list of numbers. The same id again changes nothing, so a double press is harmless. */
export async function queueSms({ id, text, people, user, providerId = null }) {
  await ensureSms();
  await withTransaction(async (tx) => {
    const made = await tx('INSERT INTO sms_batches (id, text, provider_id, created_by, created_by_email) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (id) DO NOTHING', [id, text, providerId, user?.userId ?? null, user?.email ?? null]);
    if (made.rowCount) await tx('INSERT INTO sms_messages (batch_id, phone, name) SELECT $1, * FROM UNNEST($2::text[], $3::text[])', [id, people.map((p) => p.phone), people.map((p) => p.name ?? null)]);
  });
}

const settle = (id, s) => query('UPDATE sms_messages SET status = $2, provider = $3, provider_message_id = $4, cost = $5, error = $6 WHERE id = $1',
  [id, s.status, s.provider ?? null, s.id ?? null, s.cost == null ? null : String(s.cost), s.error ?? null]);

/** One number through the provider, then through the backup if the first one certainly did not take it. */
async function sendOne(row, text, chain) {
  let last; const before = [];
  for (const p of chain) {
    const r = await ADAPTERS[p.type].send(row.phone, text, p.config).catch(() => ({ ok: false, unclear: true, error: 'The message may have been sent, so it was not sent again.' }));
    if (r.ok) {
      await settle(row.id, { status: 'accepted', provider: p.type, id: r.id, cost: r.cost, error: before.length ? `${before.join('. ')}. Sent by the backup.`.slice(0, 500) : null });
      await query('UPDATE sms_providers SET tested_at = COALESCE(tested_at, NOW()), problem = NULL WHERE id = $1', [p.id]);
      return {};
    }
    if (r.wait) { await settle(row.id, { status: 'waiting', provider: p.type, error: r.error }); return { wait: Math.min(r.wait, 120) }; }
    last = { status: r.unclear ? 'unclear' : 'failed', provider: p.type, error: [...before, r.error].join('. ').slice(0, 500) };
    before.push(r.error);
    if (!r.refused) break;
    await query('UPDATE sms_providers SET problem = $2 WHERE id = $1', [p.id, r.error]);
  }
  await settle(row.id, last);
  return {};
}

/**
 * Sends what waits in one batch, for at most `seconds`. Answers how many still wait, and how long to pause before going on.
 * The page calls it again until nothing is left, so a long list never depends on one long request.
 */
export async function sendWaiting(batchId, seconds = 25) {
  await ensureSms();
  const batch = (await query('SELECT * FROM sms_batches WHERE id = $1', [batchId])).rows[0];
  if (!batch) return { error: 'This message is gone' };
  // Cut off while sending: nobody knows whether it left.
  await query(`UPDATE sms_messages SET status = 'unclear', error = 'Sending was cut off. The message may have been sent.' WHERE batch_id = $1 AND status = 'sending' AND tried_at < NOW() - INTERVAL '3 minutes'`, [batchId]);
  const rows = (await query(batch.provider_id ? 'SELECT * FROM sms_providers WHERE id = $1' : `SELECT * FROM sms_providers WHERE role IS NOT NULL AND $1::bigint IS NULL ORDER BY role DESC`, [batch.provider_id])).rows;
  const chain = rows.map((r) => ({ id: r.id, type: r.type, config: open(r) })).filter((p) => p.config);
  const left = async (more) => ({ left: (await query(`SELECT COUNT(*)::int AS n FROM sms_messages WHERE batch_id = $1 AND status IN ('waiting', 'sending')`, [batchId])).rows[0].n, ...more });
  if (!chain.length) return left({ error: rows.length ? UNREADABLE : 'Choose a main SMS provider first' });
  const limit = Number(chain[0].config.perMinute) || PROVIDERS[chain[0].type].rate;
  const until = Date.now() + seconds * 1000;
  while (Date.now() < until) {
    const claimed = await withTransaction(async (tx) => {
      await tx('SELECT pg_advisory_xact_lock(998, 1)'); // so that two tabs together still respect the limit
      const used = (await tx(`SELECT COUNT(*)::int AS n FROM sms_messages WHERE tried_at > NOW() - INTERVAL '1 minute'`)).rows[0].n;
      const n = Math.min(5, limit - used);
      return n <= 0 ? null : (await tx(
        `UPDATE sms_messages SET status = 'sending', tried_at = NOW() WHERE id IN (SELECT id FROM sms_messages WHERE batch_id = $1 AND status = 'waiting' ORDER BY id LIMIT $2 FOR UPDATE SKIP LOCKED) RETURNING id, phone`, [batchId, n])).rows;
    });
    if (claimed === null) return left({ wait: 10 });
    if (!claimed.length) break;
    const answers = await Promise.all(claimed.map((row) => sendOne(row, batch.text, chain)));
    const wait = Math.max(...answers.map((a) => a.wait ?? 0));
    if (wait) return left({ wait });
  }
  return left({});
}

/** Takes back what has not been sent yet. */
export async function stopBatch(batchId) { return (await query(`UPDATE sms_messages SET status = 'stopped' WHERE batch_id = $1 AND status = 'waiting'`, [batchId])).rowCount; }

/** For other parts of Jeton: one message to one number. Answers { ok } or { ok: false, error }. */
export async function sendSms({ id, phone, name, text, user, providerId }) {
  await queueSms({ id, text, people: [{ phone, name }], user, providerId });
  const r = await sendWaiting(id, 20);
  const m = (await query('SELECT status, error, cost FROM sms_messages WHERE batch_id = $1', [id])).rows[0];
  return ['accepted', 'delivered'].includes(m?.status) ? { ok: true, cost: m.cost } : { ok: false, error: m?.error ?? r.error ?? 'The message is still waiting' };
}

/** The last 60 messages, each with how its numbers went. */
export async function listSent() {
  await ensureSms();
  const batches = (await query(
    `SELECT b.id, b.text, b.created_by_email AS by, b.created_at AS at, COUNT(m.id)::int AS people,
            COUNT(*) FILTER (WHERE m.status IN ('accepted', 'delivered'))::int AS sent, COUNT(*) FILTER (WHERE m.status = 'delivered')::int AS delivered,
            COUNT(*) FILTER (WHERE m.status = 'failed')::int AS failed, COUNT(*) FILTER (WHERE m.status = 'unclear')::int AS unclear,
            COUNT(*) FILTER (WHERE m.status = 'stopped')::int AS stopped, COUNT(*) FILTER (WHERE m.status IN ('waiting', 'sending'))::int AS waiting,
            MIN(COALESCE(m.name, m.phone)) AS first
       FROM sms_batches b JOIN sms_messages m ON m.batch_id = b.id GROUP BY b.id ORDER BY b.created_at DESC LIMIT 60`)).rows;
  return batches;
}
export async function batchPeople(batchId) {
  await ensureSms();
  return (await query('SELECT phone, name, status, provider, cost, error, tried_at AS at, delivered_at FROM sms_messages WHERE batch_id = $1 ORDER BY id', [batchId])).rows.map((m) => ({ ...m, provider: PROVIDERS[m.provider]?.name ?? null }));
}

/** Staff and clients who have a phone number. */
export async function contacts() {
  const [staff, clients] = await Promise.all([
    query(`SELECT 'staff:' || id AS id, name, phone FROM staff WHERE COALESCE(phone, '') <> '' AND COALESCE(status, 'active') NOT IN ('terminated', 'inactive', 'resigned') ORDER BY LOWER(name)`),
    query(`SELECT 'client:' || id AS id, company_name AS name, phone FROM clients WHERE COALESCE(phone, '') <> '' ORDER BY LOWER(company_name)`),
  ]);
  return { staff: staff.rows, clients: clients.rows };
}

/** A delivery report from EgoSMS. Only a message it accepted can change, so a repeated or late report does no harm. */
export async function egoReport(body) {
  const id = body?.MsgFollowUpUniqueCode; const said = String(body?.Status ?? '').trim();
  if (typeof id !== 'string' || !/^[\w-]{8,120}$/.test(id)) return false;
  const state = /^(success|successful|delivered)$/i.test(said) ? 'delivered' : /fail|undeliver|not deliver|reject|expired/i.test(said) ? 'failed' : null;
  if (state) await query(`UPDATE sms_messages SET status = $2, delivered_at = CASE WHEN $2 = 'delivered' THEN NOW() END, error = CASE WHEN $2 = 'failed' THEN $3 ELSE error END WHERE provider = 'egosms' AND provider_message_id = $1 AND status = 'accepted'`, [id, state, `Not delivered: ${said.slice(0, 100)}`]);
  return true;
}
