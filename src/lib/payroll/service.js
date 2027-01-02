/**
 * Payroll: who is paid what, the pay run of each month, and recording what was really paid.
 *
 * A pay run starts as a draft that can be changed freely. Approving it freezes it, makes the payslips and puts the cost
 * in Accounting. Money is only recorded when somebody says it was paid, as an expense and a ledger entry like any other
 * spending; asking a bank to pay is marked "sent" and moves nothing.
 */
import { query, withTransaction } from '../db.js';
import { rateOn } from '../books/rules.js';
import { PAYROLL_PERMISSIONS, PAYROLL_SCHEMA, SENDS_SCHEMA } from './schema.js';
import { DUES, dueDay, ends, firstPerson, isMonth, monthName, no, payOf, readPerson, readSettings, SETTINGS, wrongWith } from './rules.js';

export const isId = (v) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(String(v));
export const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Kampala' });
const isDay = (d) => /^20\d\d-\d\d-\d\d$/.test(d ?? '') && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d;
export const numbers = (r, keys) => ({ ...r, ...Object.fromEntries(keys.map((k) => [k, r[k] == null ? null : Number(r[k])])) });

let ready;
export const ensurePayroll = () => (ready ??= (async () => {
  await withTransaction(async (tx) => { await tx('SELECT pg_advisory_xact_lock(1000)'); await tx(PAYROLL_SCHEMA); });
  for (const [action, text] of PAYROLL_PERMISSIONS) {
    await query(`INSERT INTO permissions (module, action, description, name) SELECT 'payroll', $1::text, $2::text, 'payroll.' || $1::text WHERE NOT EXISTS (SELECT 1 FROM permissions WHERE module = 'payroll' AND action = $1::text)`, [action, text])
      .catch((e) => console.error('[payroll] permission', action, e.message));
  }
})().catch((e) => { ready = null; throw e; }));
/** The tables for sending through MarzPay, once the database has MarzPay at all. True when they are there. */
export async function ensureSends() {
  await ensurePayroll(); if (await hasSends(query)) return true;
  if (!(await rowsOf(query, `SELECT to_regclass('marzpay_accounts') IS NOT NULL AS ok`))[0].ok) return false;
  await locked((tx) => tx(SENDS_SCHEMA)); return true;
}
/** One change at a time, so nobody is paid twice by two people pressing at once. */
export const locked = (fn) => withTransaction(async (tx) => { await tx('SELECT pg_advisory_xact_lock(1000)'); return fn(tx); });
export const rowsOf = async (run, sql, params) => (await run(sql, params)).rows;

// ── settings and people ────────────────────────────────────────────────────
export const settingsOf = async (run) => ({ ...SETTINGS, ...(await rowsOf(run, 'SELECT value FROM payroll_settings WHERE id = 1'))[0]?.value });
export const getSettings = async () => { await ensurePayroll(); return settingsOf(query); };
export async function saveSettings(b, userId) {
  await ensurePayroll(); const v = readSettings(b);
  await query('INSERT INTO payroll_settings (id, value, updated_by) VALUES (1, $1, $2) ON CONFLICT (id) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = NOW()', [JSON.stringify(v), userId]);
  return v;
}

/** Everybody who works here, with their pay. to_jsonb because older databases lack some of these columns. */
const PEOPLE = `SELECT s.id, s.name, s.position, s.salary, COALESCE(NULLIF(s.salary_currency, ''), 'UGX') AS currency, to_jsonb(s)->>'employment_type' AS type, p.value,
    LEFT(COALESCE(to_jsonb(s)->>'hire_date', to_jsonb(s)->>'join_date'), 10) AS since
  FROM staff s LEFT JOIN payroll_people p ON p.staff_id = s.id
  WHERE COALESCE(to_jsonb(s)->>'is_active', 'true') <> 'false' AND LOWER(COALESCE(s.status::text, 'active')) NOT IN ('inactive', 'terminated', 'suspended', 'archived')`;
const personOf = (r) => ({ id: r.id, name: r.name, position: r.position, type: r.type, since: r.since, salary: r.salary == null ? 0 : Number(r.salary), currency: r.currency, set: !!r.value, ...firstPerson(r.type), ...r.value });
export const listPeople = async () => { await ensurePayroll(); return (await query(`${PEOPLE} ORDER BY s.name`)).rows.map(personOf); };

export async function savePerson(id, b, userId) {
  await ensurePayroll(); if (!isId(id)) no('Choose somebody');
  const { salary, ...value } = readPerson(b);
  return locked(async (tx) => {
    const old = (await rowsOf(tx, `${PEOPLE} AND s.id = $1 FOR UPDATE OF s`, [id]))[0] ?? no('This person no longer works here', 404);
    // The salary has one home: the staff record. Typed here it is in UGX; an unchanged one in another currency stays.
    const same = old.currency !== 'UGX' && b.keepCurrency === true;
    if (!same) await tx(`UPDATE staff SET salary = $2, salary_currency = 'UGX' WHERE id = $1`, [id, salary || null]);
    await tx('INSERT INTO payroll_people (staff_id, value, updated_by) VALUES ($1, $2, $3) ON CONFLICT (staff_id) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = NOW()', [id, JSON.stringify(value), userId]);
    return { name: old.name, before: { salary: old.salary == null ? null : Number(old.salary), currency: old.currency }, after: same ? 'unchanged' : { salary, currency: 'UGX' } };
  });
}

// ── advances ───────────────────────────────────────────────────────────────
/** salary_advances is the older table behind Finance, Salary Advances. This only adds to it. */
const hasAdvances = async (run) => (await rowsOf(run, `SELECT to_regclass('salary_advances') IS NOT NULL AS ok`))[0].ok;
/** What is still owed: only approved pay runs have taken something back. */
const LEFT_OVER = `a.amount - COALESCE((SELECT SUM(r.amount) FROM payroll_recoveries r JOIN payroll_lines l ON l.id = r.line_id JOIN payroll_runs n ON n.id = l.run_id AND n.state = 'approved' WHERE r.advance_id = a.id), 0)`;
export async function listAdvances() {
  await ensurePayroll(); if (!(await hasAdvances(query))) return null;
  return (await rowsOf(query, `SELECT a.id, a.staff_id, s.name, a.amount, a.currency, a.reason, a.status, a.created_at, t.per_month, ${LEFT_OVER} AS left_over, EXISTS (SELECT 1 FROM payroll_recoveries r WHERE r.advance_id = a.id) AS used,
      p.id AS payment_id, p.paid_on::text AS paid_on, c.name AS account
    FROM salary_advances a LEFT JOIN staff s ON s.id = a.staff_id LEFT JOIN payroll_advance_terms t ON t.advance_id = a.id
    LEFT JOIN payroll_payments p ON p.advance_id = a.id AND p.undone_at IS NULL LEFT JOIN accounts c ON c.id = p.account_id
    ORDER BY a.status IN ('recovered', 'rejected'), a.created_at DESC LIMIT 300`)).map((r) => numbers(r, ['amount', 'per_month', 'left_over']));
}
export async function addAdvance(b) {
  await ensurePayroll(); if (!(await hasAdvances(query))) no('The table for advances is missing. Run migration 949 under Control and Security, Database.', 503);
  const amount = Math.round(Number(b.amount)); const month = b.perMonth ? Math.round(Number(b.perMonth)) : null; const reason = String(b.reason ?? '').trim().slice(0, 250);
  if (!isId(b.staff)) no('Choose who it is for'); if (!(amount > 0 && amount <= 1e10)) no('Type the amount'); if (!reason) no('Say what it is for');
  if (month !== null && !(month > 0 && month <= amount)) no('What is taken back each month must be above zero and not more than the advance');
  return locked(async (tx) => {
    const a = (await rowsOf(tx, `INSERT INTO salary_advances (staff_id, amount, currency, reason) SELECT id, $2, 'UGX', $3 FROM staff WHERE id = $1 RETURNING id`, [b.staff, amount, reason]))[0] ?? no('This person is gone', 404);
    if (month) await tx('INSERT INTO payroll_advance_terms (advance_id, per_month) VALUES ($1, $2)', [a.id, month]);
    return a.id;
  });
}
export const decideAdvance = (id, yes, userId) => locked(async (tx) => (await rowsOf(tx, `UPDATE salary_advances SET status = $2, approved_by = $3, approved_at = NOW(), updated_at = NOW() WHERE id = $1 AND status = 'pending' RETURNING id`, [id, yes ? 'approved' : 'rejected', userId]))[0] ?? no('Somebody has already decided about this advance. Refresh the page.', 409));
export const giveAdvance = (id, b, userId) => locked(async (tx) => {
  const a = (await rowsOf(tx, `SELECT a.*, s.name FROM salary_advances a LEFT JOIN staff s ON s.id = a.staff_id WHERE a.id = $1 FOR UPDATE OF a`, [id]))[0] ?? no('This advance is gone', 404);
  if (a.status !== 'approved') no('Only an approved advance can be paid out. Refresh the page.', 409);
  if (a.currency !== 'UGX') no('Only an advance in UGX can be paid out here');
  const p = await spend(tx, { kind: 'advance', advance: id, amount: Number(a.amount), what: 'Salary advance', ...b }, userId);
  await tx(`UPDATE salary_advances SET status = 'disbursed', disbursed_at = NOW(), updated_at = NOW() WHERE id = $1`, [id]);
  return p;
});
/** An advance is done once approved pay runs have taken all of it back. */
const settle = (tx, runId) => tx(`UPDATE salary_advances a SET status = CASE WHEN a.amount <= COALESCE((SELECT SUM(r.amount) FROM payroll_recoveries r JOIN payroll_lines l ON l.id = r.line_id JOIN payroll_runs n ON n.id = l.run_id AND n.state = 'approved' WHERE r.advance_id = a.id), 0) THEN 'recovered' ELSE 'disbursed' END, updated_at = NOW()
  WHERE a.status IN ('disbursed', 'recovered') AND a.id IN (SELECT r.advance_id FROM payroll_recoveries r JOIN payroll_lines l ON l.id = r.line_id WHERE l.run_id = $1)`, [runId]);

// ── pay runs ───────────────────────────────────────────────────────────────
const LINE_NUMBERS = ['basic', 'paye_hand', 'gross', 'taken', 'counted', 'paye', 'lst', 'nssf_worker', 'nssf_company', 'advance', 'net'];
const SUMS = ['gross', 'taken', 'paye', 'lst', 'nssf_worker', 'nssf_company', 'advance', 'net'];
export const theRun = async (tx, id, state) => {
  const r = isId(id) ? (await rowsOf(tx, 'SELECT * FROM payroll_runs WHERE id = $1 FOR UPDATE', [id]))[0] : null;
  if (!r) no('This pay run is gone', 404);
  if (state && r.state !== state) no(state === 'draft' ? 'This pay run is approved, so it cannot be changed. Open it again first.' : 'This pay run is not approved yet.', 409);
  return r;
};
const touch = (tx, id, userId) => tx('UPDATE payroll_runs SET changed_by = $2 WHERE id = $1', [id, userId]);

/** Advances in hand that can still be taken back, oldest first. Without this line's own share. */
async function owed(tx, staffId, lineId = null) {
  if (!staffId || !(await hasAdvances(tx))) return [];
  return (await rowsOf(tx, `SELECT a.id, t.per_month, a.amount - COALESCE((SELECT SUM(r.amount) FROM payroll_recoveries r WHERE r.advance_id = a.id AND r.line_id IS DISTINCT FROM $2::uuid), 0) AS left_over
    FROM salary_advances a LEFT JOIN payroll_advance_terms t ON t.advance_id = a.id WHERE a.staff_id = $1 AND a.status = 'disbursed' AND a.currency = 'UGX' ORDER BY a.created_at, a.id`, [staffId, lineId]))
    .map((a) => ({ id: a.id, left: Math.floor(Number(a.left_over)), month: a.per_month == null ? null : Number(a.per_month) })).filter((a) => a.left > 0);
}

/** Works a line out and saves it, with what it takes back of each advance. */
async function put(tx, run, line, input) {
  const list = await owed(tx, line.staff_id, line.id ?? null); const most = list.reduce((n, a) => n + a.left, 0);
  const usual = list.reduce((n, a) => n + Math.min(a.left, a.month ?? a.left), 0);
  const wanted = input.advance == null || input.advance === '' ? usual : Number(input.advance);
  if (wanted > most) no(`${line.name} owes UGX ${most.toLocaleString('en-US')} in advances, so no more than that can be taken back.`);
  const p = payOf({ ...input, advance: wanted }, line.person, run.settings, run.month);
  const values = [JSON.stringify(p.extras), p.basic, p.payeHand, p.gross, p.taken, p.counted, p.paye, p.lst, p.nssfWorker, p.nssfCompany, p.advance, p.net, String(input.note ?? '').trim().slice(0, 300)];
  const id = line.id ? (await tx(`UPDATE payroll_lines SET extras = $2, basic = $3, paye_hand = $4, gross = $5, taken = $6, counted = $7, paye = $8, lst = $9, nssf_worker = $10, nssf_company = $11, advance = $12, net = $13, note = $14 WHERE id = $1`, [line.id, ...values]), line.id)
    : (await rowsOf(tx, `INSERT INTO payroll_lines (run_id, staff_id, name, person, extras, basic, paye_hand, gross, taken, counted, paye, lst, nssf_worker, nssf_company, advance, net, note) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17) RETURNING id`, [run.id, line.staff_id, line.name, JSON.stringify(line.person), ...values]))[0].id;
  await tx('DELETE FROM payroll_recoveries WHERE line_id = $1', [id]);
  // First each advance's own monthly share, then whatever more was asked for, oldest first.
  let rest = p.advance; const share = new Map(list.map((a) => [a.id, 0]));
  for (const cap of [(a) => Math.min(a.left, a.month ?? a.left), (a) => a.left]) for (const a of list) { const n = Math.min(rest, cap(a) - share.get(a.id)); if (n > 0) { share.set(a.id, share.get(a.id) + n); rest -= n; } }
  for (const [advance, amount] of share) if (amount) await tx('INSERT INTO payroll_recoveries (line_id, advance_id, amount) VALUES ($1, $2, $3)', [id, advance, amount]);
  return id;
}

const taken = (month) => [`SELECT l.staff_id FROM payroll_lines l JOIN payroll_runs r ON r.id = l.run_id WHERE r.month = $1 AND l.staff_id IS NOT NULL`, [month]];
async function addPeople(tx, run, list) {
  const rates = list.some((p) => p.currency !== 'UGX') ? await rowsOf(tx, `SELECT from_currency AS currency, rate, effective_date::date::text AS date FROM exchange_rates WHERE to_currency = 'UGX' ORDER BY effective_date, created_at`) : [];
  for (const p of list) {
    const { id, name, salary, currency, extras, on, set, since, type, ...person } = p;
    const rate = currency === 'UGX' ? 1 : rateOn(rates, currency, today());
    const note = currency === 'UGX' ? '' : rate ? `${currency} ${salary.toLocaleString('en-US')} at ${rate}` : `The salary is ${currency} ${salary.toLocaleString('en-US')} and Jeton has no exchange rate for it. Type the amount in UGX.`;
    await put(tx, run, { staff_id: id, name, person }, { basic: rate ? Math.round(salary * rate) : 0, extras, note });
  }
}
/** Who belongs in a month: on payroll, with pay, already started, and not in another pay run of that month. */
const expected = async (tx, month) => { const done = new Set((await rowsOf(tx, ...taken(month))).map((r) => r.staff_id)); return (await rowsOf(tx, `${PEOPLE} ORDER BY s.name`)).map(personOf).filter((p) => p.on && (p.salary || p.extras.some((x) => !x.take)) && !done.has(p.id) && !(p.since > ends(month))); };

export async function startRun(month, userId) {
  await ensurePayroll(); if (!isMonth(month)) no('Choose a month');
  const now = today(); if (month > new Date(Date.UTC(+now.slice(0, 4), +now.slice(5, 7), 1)).toISOString().slice(0, 7)) no('That month is too far ahead');
  return locked(async (tx) => {
    const list = await expected(tx, month);
    if (!list.length) no(`There is nobody left to pay for ${monthName(month)}. Give people a salary under People, or open the pay run that is already there.`);
    const run = (await rowsOf(tx, 'INSERT INTO payroll_runs (month, settings, created_by, changed_by) VALUES ($1, $2, $3, $3) RETURNING *', [month, JSON.stringify(await settingsOf(tx)), userId]))[0];
    await addPeople(tx, run, list);
    return { id: run.id, people: list.length };
  });
}

export async function listRuns() {
  await ensurePayroll();
  const runs = (await rowsOf(query, `SELECT r.id, r.month, r.state, r.approved_at, COUNT(l.id)::int AS people, COUNT(l.id) FILTER (WHERE l.pay_state = 'paid')::int AS paid, COUNT(l.id) FILTER (WHERE l.pay_state = 'sent')::int AS sent, COUNT(l.id) FILTER (WHERE l.pay_state = 'failed')::int AS failed,
      ${SUMS.map((k) => `COALESCE(SUM(l.${k}), 0) AS ${k}`).join(', ')}, COALESCE(SUM(l.net) FILTER (WHERE l.pay_state <> 'paid'), 0) AS open
    FROM payroll_runs r LEFT JOIN payroll_lines l ON l.run_id = r.id GROUP BY r.id ORDER BY r.month DESC, r.created_at DESC LIMIT 120`)).map((r) => numbers(r, [...SUMS, 'open']));
  return runs;
}

export async function getRun(id) {
  await ensurePayroll(); if (!isId(id)) no('This pay run is gone', 404);
  const r = (await rowsOf(query, `SELECT r.*, r.cost_date::text AS cost_date, c.name AS created_name, a.name AS approved_name FROM payroll_runs r LEFT JOIN users c ON c.id = r.created_by LEFT JOIN users a ON a.id = r.approved_by WHERE r.id = $1`, [id]))[0] ?? no('This pay run is gone', 404);
  const [lines, payments, out] = await Promise.all([
    rowsOf(query, 'SELECT * FROM payroll_lines WHERE run_id = $1 ORDER BY name, id', [id]),
    rowsOf(query, `SELECT p.id, p.amount, p.paid_on::text AS paid_on, p.reference, p.undone_at, p.undo_reason, a.name AS account, u.name AS by, (SELECT COUNT(*)::int FROM payroll_lines l WHERE l.payment_id = p.id) AS people FROM payroll_payments p JOIN accounts a ON a.id = p.account_id LEFT JOIN users u ON u.id = p.created_by WHERE p.run_id = $1 ORDER BY p.created_at DESC`, [id]),
    r.state === 'draft' ? expected(query, r.month) : [],
  ]);
  const list = lines.map((l) => numbers(l, LINE_NUMBERS));
  return {
    id: r.id, month: r.month, state: r.state, settings: r.settings, costDate: r.cost_date, createdBy: r.created_name, approvedBy: r.approved_name, approvedAt: r.approved_at, writers: [r.created_by, r.changed_by],
    lines: list, payments: payments.map((p) => numbers(p, ['amount'])), wrong: wrongWith(list), missing: out.map((p) => ({ id: p.id, name: p.name })),
  };
}

export const changeLine = (runId, lineId, b, userId) => locked(async (tx) => {
  const run = await theRun(tx, runId, 'draft');
  const line = (await rowsOf(tx, 'SELECT * FROM payroll_lines WHERE id = $1 AND run_id = $2', [lineId, runId]))[0] ?? no('This person is no longer in the pay run. Refresh the page.', 409);
  await put(tx, run, line, b); await touch(tx, runId, userId);
  return line.name;
});
export const dropLine = (runId, lineId, userId) => locked(async (tx) => { await theRun(tx, runId, 'draft'); const r = (await rowsOf(tx, 'DELETE FROM payroll_lines WHERE id = $1 AND run_id = $2 RETURNING name', [lineId, runId]))[0] ?? no('This person is no longer in the pay run. Refresh the page.', 409); await touch(tx, runId, userId); return r.name; });
export const addLine = (runId, staffId, userId) => locked(async (tx) => {
  const run = await theRun(tx, runId, 'draft'); const list = (await expected(tx, run.month)).filter((p) => p.id === staffId);
  if (!list.length) no('This person is already in a pay run for this month, or has no pay. Refresh the page.', 409);
  await addPeople(tx, run, list); await touch(tx, runId, userId); return list[0].name;
});
/** Throws the draft's own changes away and reads salaries, settings and people again. */
export const redo = (runId, userId) => locked(async (tx) => {
  const run = await theRun(tx, runId, 'draft');
  await tx('DELETE FROM payroll_lines WHERE run_id = $1', [runId]);
  run.settings = await settingsOf(tx); await tx('UPDATE payroll_runs SET settings = $2, changed_by = $3 WHERE id = $1', [runId, JSON.stringify(run.settings), userId]);
  await addPeople(tx, run, await expected(tx, run.month));
});
export const dropRun = (runId) => locked(async (tx) => {
  const r = await theRun(tx, runId, 'draft');
  if ((await rowsOf(tx, 'SELECT 1 FROM payroll_payments WHERE run_id = $1 LIMIT 1', [runId])).length) no('Money was once recorded for this pay run, so it stays. Change it and approve it again.', 409);
  await tx('DELETE FROM payroll_runs WHERE id = $1', [runId]); return r.month;
});

export const approveRun = (runId, userId) => locked(async (tx) => {
  const run = await theRun(tx, runId, 'draft'); const lines = (await rowsOf(tx, 'SELECT * FROM payroll_lines WHERE run_id = $1', [runId])).map((l) => numbers(l, LINE_NUMBERS));
  if (!lines.length) no('There is nobody in this pay run'); const wrong = wrongWith(lines); if (wrong.length) no(wrong[0]);
  if ((await settingsOf(tx)).twoPeople && [run.created_by, run.changed_by].includes(userId)) no('You prepared this pay run, so somebody else has to approve it. This can be switched off under Payroll, Settings.', 403);
  // The cost belongs to the month that was worked, whenever it is approved.
  const t = today(); const last = ends(run.month); const day = t > last ? last : t < `${run.month}-01` ? `${run.month}-01` : t;
  await tx(`UPDATE payroll_runs SET state = 'approved', cost_date = $2, approved_by = $3, approved_at = NOW() WHERE id = $1`, [runId, day, userId]);
  await tx(`UPDATE payroll_lines SET pay_state = CASE WHEN net = 0 THEN 'paid' ELSE 'unpaid' END, pay_note = '', payment_id = NULL WHERE run_id = $1`, [runId]);
  if (await hasAdvances(tx)) await settle(tx, runId);
  return { month: run.month, people: lines.length, net: lines.reduce((n, l) => n + l.net, 0) };
});
export const reopenRun = (runId) => locked(async (tx) => {
  const run = await theRun(tx, runId, 'approved');
  if ((await rowsOf(tx, `SELECT 1 FROM payroll_lines WHERE run_id = $1 AND (pay_state = 'sent' OR payment_id IS NOT NULL) LIMIT 1`, [runId])).length) no('Somebody in this pay run has been paid, or a payment is on its way. Undo that first.', 409);
  if ((await rowsOf(tx, `SELECT 1 FROM payroll_payments WHERE month = $1 AND kind IN ('paye', 'nssf', 'lst') AND undone_at IS NULL LIMIT 1`, [run.month])).length) no(`PAYE, NSSF or local service tax for ${monthName(run.month)} has been paid. Undo that first, under PAYE and NSSF.`, 409);
  await tx(`UPDATE payroll_runs SET state = 'draft', cost_date = NULL, approved_by = NULL, approved_at = NULL WHERE id = $1`, [runId]);
  await tx(`UPDATE payroll_lines SET pay_state = 'unpaid', pay_note = '' WHERE run_id = $1`, [runId]);
  if (await hasAdvances(tx)) await settle(tx, runId);
  return run.month;
});

// ── money ──────────────────────────────────────────────────────────────────
export const moneyAccounts = async () => (await query(`SELECT id, name FROM accounts WHERE is_active AND currency = 'UGX' ORDER BY name`)).rows;
/** Records money that left (gone: it has left already, so an account closed since is no reason to refuse): an expense and its ledger entry, as Finance, Expenses does, plus what Payroll knows about it. */
export async function spend(tx, { kind, run = null, month = null, advance = null, amount, what, account, date, reference, gone = false }, userId) {
  if (!isId(account)) no('Choose the account it was paid from'); if (!isDay(date)) no('Choose the day it was paid'); if (date > today()) no('The day cannot be in the future');
  const a = (await rowsOf(tx, `SELECT name FROM accounts WHERE id = $1 AND (is_active OR $2) AND currency = 'UGX'`, [account, gone]))[0] ?? no('Choose an account in UGX that is in use');
  const ref = String(reference ?? '').trim().slice(0, 120);
  const e = (await rowsOf(tx, `INSERT INTO expenses (account_id, amount, currency, category, description, expense_date, is_recurring, status, tags, notes, created_by) VALUES ($1, $2, 'UGX', 'salaries', $3, $4, FALSE, 'recorded', '{}', $5, $6) RETURNING id`, [account, amount, what, date, ref ? `Payroll. Reference ${ref}` : 'Payroll', userId]))[0].id;
  const l = (await rowsOf(tx, `INSERT INTO ledger (account_id, amount, currency, source_type, source_id, description, category, entry_date, created_by) VALUES ($1, $2, 'UGX', 'expense', $3, $4, 'salaries', $5, $6) RETURNING id`, [account, -amount, e, what, date, userId]))[0].id;
  await tx('UPDATE expenses SET ledger_entry_id = $1 WHERE id = $2', [l, e]);
  const id = (await rowsOf(tx, `INSERT INTO payroll_payments (kind, run_id, month, advance_id, account_id, amount, paid_on, reference, expense_id, ledger_id, created_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`, [kind, run, month, advance, account, amount, date, ref, e, l, userId]))[0].id;
  return { id, amount, account: a.name };
}

export const hasSends = async (run) => (await rowsOf(run, `SELECT to_regclass('payroll_sends') IS NOT NULL AS ok`))[0].ok;
export const chosen = async (tx, runId, ids, states) => {
  const list = [...new Set(ids ?? [])]; if (!list.length || !list.every(isId)) no('Choose at least one person');
  const lines = await rowsOf(tx, 'SELECT id, name, net, pay_state FROM payroll_lines WHERE run_id = $1 AND id = ANY($2::uuid[]) FOR UPDATE', [runId, list]);
  const not = lines.find((l) => !states.includes(l.pay_state));
  if (lines.length !== list.length || not) no(`${not ? `${not.name} is already ${not.pay_state === 'paid' ? 'paid' : 'marked'}` : 'Somebody is no longer in this pay run'}. Refresh the page; nothing was changed.`, 409);
  if ((await hasSends(tx)) && (await rowsOf(tx, `SELECT 1 FROM payroll_sends WHERE line_id = ANY($1::uuid[]) AND state IN ('queued', 'asked', 'sent', 'review') LIMIT 1`, [list])).length) no('MarzPay is still busy with the payment of somebody you chose. Jeton records it by itself when it is done.', 409);
  return lines;
};
/** The money has arrived. Several people paid together from one account are one payment, as on the bank statement. */
export const payLines = (runId, b, userId) => locked(async (tx) => {
  const run = await theRun(tx, runId, 'approved'); const lines = await chosen(tx, runId, b.ids, ['unpaid', 'sent', 'failed']);
  const p = await spend(tx, { kind: 'pay', run: runId, month: run.month, amount: lines.reduce((n, l) => n + Number(l.net), 0), what: `Salaries for ${monthName(run.month)}, ${lines.length} ${lines.length === 1 ? 'person' : 'people'}`, account: b.account, date: b.date, reference: b.reference }, userId);
  await tx(`UPDATE payroll_lines SET pay_state = 'paid', payment_id = $2, pay_note = '' WHERE id = ANY($1::uuid[])`, [lines.map((l) => l.id), p.id]);
  return { ...p, people: lines.length };
});
/** Sent but not confirmed, or failed. Neither moves money in Jeton. */
export const markLines = (runId, b, state) => locked(async (tx) => {
  await theRun(tx, runId, 'approved'); const lines = await chosen(tx, runId, b.ids, state === 'sent' ? ['unpaid', 'failed'] : ['sent']);
  await tx('UPDATE payroll_lines SET pay_state = $2, pay_note = $3 WHERE id = ANY($1::uuid[])', [lines.map((l) => l.id), state, String(b.note ?? '').trim().slice(0, 200)]);
  return lines.length;
});

/** What is owed to URA, NSSF and the district for each month, from approved pay runs. */
export async function listDues(run = query) {
  await ensurePayroll();
  const [months, paid] = await Promise.all([
    rowsOf(run, `SELECT r.month, SUM(l.paye) AS paye, SUM(l.nssf_worker + l.nssf_company) AS nssf, SUM(l.lst) AS lst FROM payroll_runs r JOIN payroll_lines l ON l.run_id = r.id WHERE r.state = 'approved' GROUP BY 1 ORDER BY 1 DESC`),
    rowsOf(run, `SELECT p.id, p.kind, p.month, p.amount, p.paid_on::text AS paid_on, p.reference, a.name AS account FROM payroll_payments p JOIN accounts a ON a.id = p.account_id WHERE p.kind IN ('paye', 'nssf', 'lst') AND p.undone_at IS NULL ORDER BY p.created_at`),
  ]);
  return months.flatMap((m) => Object.keys(DUES).map((kind) => { const list = paid.filter((p) => p.month === m.month && p.kind === kind).map((p) => numbers(p, ['amount'])); const amount = Number(m[kind]); return { month: m.month, kind, due: dueDay(m.month), amount, left: amount - list.reduce((n, p) => n + p.amount, 0), payments: list }; }).filter((d) => d.amount || d.payments.length));
}
export const payDue = (b, userId) => locked(async (tx) => {
  if (!DUES[b.kind] || !isMonth(b.month)) no('Choose what was paid');
  const d = (await listDues(tx)).find((x) => x.kind === b.kind && x.month === b.month); const amount = Math.round(Number(b.amount));
  if (!d || d.left <= 0) no('There is nothing left to pay for this. Refresh the page.', 409);
  if (!(amount > 0)) no('Type the amount'); if (amount > d.left) no(`Only UGX ${d.left.toLocaleString('en-US')} is left to pay. Record interest or a penalty under Finance, Expenses.`);
  return spend(tx, { kind: b.kind, month: b.month, amount, what: `${DUES[b.kind]} for ${monthName(b.month)}`, account: b.account, date: b.date, reference: b.reference }, userId);
});

/** A payment that came back or was recorded by mistake. The first record stays; a second one brings the money back. */
export const undoPayment = (id, reason, userId) => locked(async (tx) => {
  const why = String(reason ?? '').trim().slice(0, 200); if (!why) no('Say why');
  const p = isId(id) ? (await rowsOf(tx, 'SELECT * FROM payroll_payments WHERE id = $1 FOR UPDATE', [id]))[0] : null;
  if (!p) no('This payment is gone', 404); if (p.undone_at) no('This payment has already been undone. Refresh the page.', 409);
  if (p.kind === 'advance') {
    if ((await rowsOf(tx, 'SELECT 1 FROM payroll_recoveries WHERE advance_id = $1 LIMIT 1', [p.advance_id])).length) no('Some of this advance is already taken back in a pay run. Take it out there first.', 409);
    await tx(`UPDATE salary_advances SET status = 'approved', disbursed_at = NULL, updated_at = NOW() WHERE id = $1`, [p.advance_id]);
  }
  const e = (await rowsOf(tx, `UPDATE expenses SET status = 'void' WHERE id = $1 RETURNING description`, [p.expense_id]))[0];
  const l = (await rowsOf(tx, `INSERT INTO ledger (account_id, amount, currency, source_type, source_id, description, category, entry_date, created_by) VALUES ($1, $2, 'UGX', 'adjustment', $3, $4, 'salaries', $5, $6) RETURNING id`, [p.account_id, Number(p.amount), p.expense_id, `VOID: ${e?.description ?? 'Payroll'}`, today(), userId]))[0].id;
  await tx('UPDATE payroll_payments SET undo_ledger_id = $2, undone_by = $3, undone_at = NOW(), undo_reason = $4 WHERE id = $1', [id, l, userId, why]);
  await tx(`UPDATE payroll_lines SET pay_state = 'unpaid', payment_id = NULL, pay_note = $2 WHERE payment_id = $1`, [id, `Undone: ${why}`]);
  if (await hasSends(tx)) await tx(`UPDATE payroll_sends SET state = 'undone', reason = $2 WHERE payment_id = $1`, [id, why]);
  return { kind: p.kind, month: p.month, amount: Number(p.amount), reason: why };
});
/** Whether an expense was made by Payroll, so it is not undone behind its back. */
export const isPayrollExpense = async (id) => { try { return (await query('SELECT 1 FROM payroll_payments WHERE expense_id = $1 AND undone_at IS NULL', [id])).rows.length > 0; } catch (e) { if (e?.code === '42P01') return false; throw e; } };

// ── payslips ───────────────────────────────────────────────────────────────
export async function staffOf(userId) {
  return (await query(`SELECT s.id, s.name FROM staff s WHERE s.id = (SELECT staff_id FROM users WHERE id = $1) OR s.user_id = $1 ORDER BY s.id = (SELECT staff_id FROM users WHERE id = $1) DESC NULLS LAST LIMIT 1`, [userId])).rows[0] ?? null;
}
const SLIP = `SELECT l.*, r.month, r.approved_at, p.paid_on::text AS paid_on FROM payroll_lines l JOIN payroll_runs r ON r.id = l.run_id AND r.state = 'approved' LEFT JOIN payroll_payments p ON p.id = l.payment_id`;
export async function mySlips(userId) {
  await ensurePayroll(); const me = await staffOf(userId); if (!me) return { me: null, slips: [], advances: [] };
  const [slips, advances] = await Promise.all([rowsOf(query, `${SLIP} WHERE l.staff_id = $1 ORDER BY r.month DESC, r.created_at DESC`, [me.id]), hasAdvances(query).then((ok) => (ok ? rowsOf(query, `SELECT a.id, a.amount, a.reason, a.status, a.created_at, ${LEFT_OVER} AS left_over FROM salary_advances a WHERE a.staff_id = $1 ORDER BY a.created_at DESC`, [me.id]) : []))]);
  return { me: me.name, slips: slips.map((l) => ({ id: l.id, month: l.month, gross: Number(l.gross), net: Number(l.net), state: l.pay_state, paidOn: l.paid_on })), advances: advances.map((a) => numbers(a, ['amount', 'left_over'])) };
}
export async function getSlip(id) { await ensurePayroll(); const l = isId(id) ? (await rowsOf(query, `${SLIP} WHERE l.id = $1`, [id]))[0] : null; return l ? numbers(l, LINE_NUMBERS) : no('This payslip is not there, or its pay run is not approved yet', 404); }
