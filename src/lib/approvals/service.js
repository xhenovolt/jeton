/** Payments waiting for a second person: asking, deciding, and using an approval once. */
import { query } from '../db.js';
import { hasPermission } from '../permissions.js';
import { logAuthEvent } from '../audit.js';
import { createNotification } from '../communication-notifications.js';
import { APPROVALS_SCHEMA, SUMS_SCHEMA } from './schema.js';
import { DAYS, KINDS, SETTINGS, cleanSettings, no } from './rules.js';

let ready;
const ensure = () => (ready ??= (async () => {
  await query(APPROVALS_SCHEMA); await query(SUMS_SCHEMA);
  await query(`INSERT INTO permissions (module, action, description, name) SELECT 'finance', 'approve', 'Approve payments above the approval limit', 'finance.approve' WHERE NOT EXISTS (SELECT 1 FROM permissions WHERE module = 'finance' AND action = 'approve')`)
    .catch((e) => console.error('[approvals] permission', e.message));
})().catch((e) => { ready = null; throw e; }));

const rows = async (sql, params) => (await query(sql, params)).rows;
const isId = (v) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v ?? '');
const NAME = (id) => `(SELECT COALESCE(NULLIF(to_jsonb(u)->>'name', ''), NULLIF(to_jsonb(u)->>'full_name', ''), u.email) FROM users u WHERE u.id = ${id})`;

/** Read for every payment. Without the table nobody has switched anything on. */
export async function approvalSettings() {
  try { return { ...SETTINGS, ...(await rows('SELECT value FROM payment_approval_settings WHERE id = 1'))[0]?.value }; } catch (e) { if (e?.code === '42P01') return SETTINGS; throw e; }
}
export const mayApprove = (auth) => hasPermission(auth.userId, 'finance', 'approve', auth.role);

/** Everybody who can approve, by name. */
export async function approvers() {
  const people = await rows(`SELECT id, role, ${NAME('v.id')} AS name FROM users v WHERE is_active = true ORDER BY 3`);
  const can = await Promise.all(people.map((p) => hasPermission(p.id, 'finance', 'approve', p.role)));
  return people.filter((_, i) => can[i]).map(({ id, name }) => ({ id, name }));
}
const tell = (ids, from, title, message, type = 'info') => Promise.all(ids.map((id) => createNotification({ recipientUserId: id, actorUserId: from, type, title, message, actionUrl: '/app/payment-approvals' })));

export async function saveSettings(b, userId, meta) {
  await ensure(); const before = await approvalSettings(); const value = cleanSettings(b);
  await query('INSERT INTO payment_approval_settings (id, value, changed_by) VALUES (1, $1, $2) ON CONFLICT (id) DO UPDATE SET value = EXCLUDED.value, changed_by = EXCLUDED.changed_by, changed_at = NOW()', [JSON.stringify(value), userId]);
  await logAuthEvent('PAYMENT_APPROVAL_SETTINGS', userId, { before, after: value }, meta);
  const text = value.on ? `Payments above UGX ${value.amount.toLocaleString('en-US')} now need a second person.` : 'Payments no longer need a second person.';
  await tell((await approvers()).map((p) => p.id).filter((id) => id !== userId), userId, 'Approval limit changed', text, 'warning');
  return value;
}

const FRESH = `decided_at > NOW() - INTERVAL '${DAYS} days'`;
/** What the page shows: my own requests, and everybody's for those who may approve. */
export async function listApprovals(auth) {
  await ensure(); const all = await mayApprove(auth);
  const list = await rows(`SELECT id, asked_by = $1 AS mine, ${NAME('a.asked_by')} AS asked_by, kind, what, details, link, amount::float, currency, ugx::float, path, method,
      CASE WHEN asked_by = $1 THEN body END AS body, CASE WHEN state = 'approved' AND NOT (${FRESH}) THEN 'expired' WHEN state = 'using' AND used_at < NOW() - INTERVAL '5 minutes' THEN 'unclear' ELSE state END AS state,
      reason, created_at, ${NAME('a.decided_by')} AS decided_by, decided_at, decided_at + INTERVAL '${DAYS} days' AS until, used_at
    FROM payment_approvals a WHERE asked_by = $1 OR $2 ORDER BY state = 'waiting' DESC, created_at DESC LIMIT 200`, [auth.userId, all]);
  return { list, mayApprove: all };
}

export async function decide(id, yes, reason, auth, meta) {
  if (!isId(id)) no('This request is gone', 404); await ensure();
  const why = String(reason ?? '').trim().slice(0, 300); if (!yes && !why) no('Say why, so that the person knows what to change');
  const r = (await rows(`UPDATE payment_approvals SET state = $2, reason = $3, decided_by = $4, decided_at = NOW() WHERE id = $1 AND state = 'waiting' AND asked_by <> $4 RETURNING *`, [id, yes ? 'approved' : 'rejected', why, auth.userId]))[0];
  if (!r) {
    const now = (await rows('SELECT state, asked_by FROM payment_approvals WHERE id = $1', [id]))[0] ?? no('This request is gone', 404);
    no(now.asked_by === auth.userId ? 'You asked for this yourself, so somebody else has to decide' : 'Somebody has already decided this. Refresh the page.', now.asked_by === auth.userId ? 403 : 409);
  }
  await logAuthEvent(yes ? 'PAYMENT_APPROVED' : 'PAYMENT_REJECTED', auth.userId, { request: id, what: r.what, amount: r.amount, currency: r.currency, asked_by: r.asked_by, reason: why }, meta);
  await tell([r.asked_by], auth.userId, yes ? 'Payment approved' : 'Payment not approved', yes ? `${r.what}. Finish it within ${DAYS} days under Payment Approvals.` : `${r.what}. ${why}`, yes ? 'success' : 'warning');
}

export async function withdrawRequest(id, auth, meta) {
  if (!isId(id)) no('This request is gone', 404); await ensure();
  const r = (await rows(`UPDATE payment_approvals SET state = 'withdrawn', reason = CASE WHEN state IN ('unclear', 'using') THEN 'The answer got lost. Checked by the person who asked.' ELSE reason END WHERE id = $1 AND asked_by = $2 AND (state IN ('waiting', 'approved', 'unclear') OR (state = 'using' AND used_at < NOW() - INTERVAL '5 minutes')) RETURNING what`, [id, auth.userId]))[0] ?? no('This can no longer be taken back. Refresh the page.', 409);
  await logAuthEvent('PAYMENT_REQUEST_WITHDRAWN', auth.userId, { request: id, what: r.what }, meta);
}

/** Takes an approval for exactly this, or puts the request in the list. { use: id } or { waiting, fresh }. */
export async function take(auth, p, meta) {
  await ensure(); const key = [auth.userId, p.mark];
  await query(`UPDATE payment_approvals SET state = 'unclear' WHERE asked_by = $1 AND mark = $2 AND state = 'using' AND used_at < NOW() - INTERVAL '5 minutes'`, key);
  await query(`UPDATE payment_approvals SET state = 'withdrawn', reason = 'Not used in time' WHERE asked_by = $1 AND mark = $2 AND state = 'approved' AND NOT (${FRESH})`, key);
  const mine = (await rows(`UPDATE payment_approvals SET state = 'using', used_at = NOW(), client_key = $3 WHERE asked_by = $1 AND mark = $2 AND state = 'approved' RETURNING id`, [...key, p.clientKey]))[0];
  if (mine) return { use: mine.id };
  // The answer got lost and the person pressed again. DRAIS carries out one client key once, so this cannot pay twice.
  if (p.clientKey) { const again = (await rows(`SELECT id FROM payment_approvals WHERE asked_by = $1 AND mark = $2 AND client_key = $3 AND state IN ('unclear', 'used') AND used_at > NOW() - INTERVAL '1 day' LIMIT 1`, [...key, p.clientKey]))[0]; if (again) return { use: again.id }; }
  const made = (await rows(`INSERT INTO payment_approvals (asked_by, kind, what, details, link, amount, currency, ugx, mark, method, path, body) VALUES ($1, $3, $4, $5, $6, $7, $8, $9, $2, $10, $11, $12)
    ON CONFLICT (asked_by, mark) WHERE state IN ('waiting', 'approved', 'using') DO NOTHING RETURNING id`, [...key, p.kind, p.what, JSON.stringify(p.details), p.link, p.amount, p.currency, p.ugx, p.method, p.path, p.body ? JSON.stringify(p.body) : null]))[0];
  if (!made) return { busy: (await rows(`SELECT state FROM payment_approvals WHERE asked_by = $1 AND mark = $2 AND state IN ('waiting', 'approved', 'using')`, key))[0]?.state === 'using' };
  const others = (await approvers()).filter((x) => x.id !== auth.userId);
  await logAuthEvent('PAYMENT_APPROVAL_ASKED', auth.userId, { request: made.id, kind: KINDS[p.kind], what: p.what, amount: p.amount, currency: p.currency }, meta);
  await tell(others.map((x) => x.id), auth.userId, p.always ? 'Something needs your approval' : 'A payment needs your approval', p.always ? p.what : `${p.what}, ${p.currency} ${Number(p.amount).toLocaleString('en-US')}`, 'warning');
  return { others };
}
export async function settle(id, state, auth, meta) {
  const r = (await rows(`UPDATE payment_approvals SET state = $2 WHERE id = $1 AND state IN ('using', 'unclear') RETURNING what`, [id, state]))[0];
  if (r) await logAuthEvent(state === 'used' ? 'PAYMENT_APPROVAL_USED' : state === 'approved' ? 'PAYMENT_APPROVAL_KEPT' : 'PAYMENT_APPROVAL_UNCLEAR', auth.userId, { request: id, what: r.what }, meta);
}
/** Counts a small payment before it is carried out, so two at the same moment see each other. Gives everything of the last 24 hours. */
export async function countSmall(userId, kind, ugx) {
  await ensure(); const id = (await rows('INSERT INTO payment_day_sums (who, kind, ugx) VALUES ($1, $2, $3) RETURNING id', [userId, kind, ugx]))[0].id;
  return { id, sum: (await rows(`SELECT SUM(ugx)::float AS sum FROM payment_day_sums WHERE who = $1 AND kind = $2 AND at > NOW() - INTERVAL '24 hours'`, [userId, kind]))[0].sum };
}
export const forgetSmall = (id) => query('DELETE FROM payment_day_sums WHERE id = $1', [id]);
/** Latest known price of each currency in UGX. */
export async function ratesNow() {
  try { return new Map((await rows(`SELECT DISTINCT ON (from_currency) from_currency AS c, rate::float AS r FROM exchange_rates WHERE to_currency = 'UGX' ORDER BY from_currency, effective_date DESC, created_at DESC`)).map((x) => [x.c, x.r])); } catch (e) { if (e?.code === '42P01') return new Map(); throw e; }
}
/** Name and currency of our accounts. */
export async function accountsOf(ids) {
  const list = ids.filter(isId); return new Map((list.length ? await rows('SELECT id, name, currency FROM accounts WHERE id = ANY($1::uuid[])', [list]) : []).map((a) => [a.id, a]));
}
