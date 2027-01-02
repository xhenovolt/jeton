/**
 * Bank check: the money records of one account put next to its statement. Somebody ticks what is on the statement; what is left
 * is money the bank does not know yet, or a record that is missing or wrong. Nothing here changes a money record.
 */
import { query, withTransaction } from '../db.js';
import { BooksError, settings } from './service.js';
import { cents, isDay, today } from './rules.js';

/** Same text as migrations/1006_bank_checks.sql (a test compares them). */
export const BANK_SCHEMA = `
-- Checking a bank, mobile money or cash account against its statement.
-- account_id is the account in Accounting. left_over: what was still different when the check was finished, with the reason in note.
CREATE TABLE IF NOT EXISTS bank_checks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES gl_accounts(id),
  until_day DATE NOT NULL,
  statement NUMERIC(18,2) NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  left_over NUMERIC(18,2),
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  done_by UUID,
  done_at TIMESTAMPTZ,
  CHECK (done_at IS NULL OR (left_over IS NOT NULL AND (left_over = 0 OR note <> '')))
);
CREATE UNIQUE INDEX IF NOT EXISTS bank_checks_one_open ON bank_checks (account_id) WHERE done_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS bank_checks_day ON bank_checks (account_id, until_day) WHERE done_at IS NOT NULL;
-- The lines of Accounting that are on a statement. Each line is on one statement only.
CREATE TABLE IF NOT EXISTS bank_check_lines (
  line_id BIGINT PRIMARY KEY REFERENCES gl_lines(id),
  check_id UUID NOT NULL REFERENCES bank_checks(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS bank_check_lines_check ON bank_check_lines (check_id);
`;

const need = (ok, message) => { if (!ok) throw new BooksError(message); };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const plus = (...list) => list.reduce((n, x) => n + cents(x), 0) / 100;
let ready;
const ensure = () => (ready ??= withTransaction(async (tx) => { await tx('SELECT pg_advisory_xact_lock(1006)'); await tx(BANK_SCHEMA); }).catch((e) => { ready = null; throw e; }));
const locked = async (fn) => { await ensure(); return withTransaction(async (tx) => { await tx('SELECT pg_advisory_xact_lock(1006)'); return fn(tx); }); };
const audit = (tx, user, action, id, details) => tx(`INSERT INTO audit_logs (user_id, action, entity_type, entity_id, details) VALUES ($1, $2, 'books', $3, $4)`, [user, action, id, JSON.stringify(details)]);
const BY = `(SELECT COALESCE(NULLIF(to_jsonb(u)->>'name', ''), NULLIF(to_jsonb(u)->>'full_name', ''), u.email) FROM users u WHERE u.id = c.done_by) AS by`;
const CHECK = `SELECT c.id, c.account_id AS account, c.until_day::text AS until, c.statement::float, c.note, c.left_over::float AS left, c.done_at, ${BY} FROM bank_checks c`;

/** Every line of an account up to a day, in the money of the account. `start`: an opening balance, which needs no tick. */
const LINES = `WITH RECURSIVE tree AS (
    SELECT e.id, e.id AS root, e.kind = 'opening' AS start FROM gl_entries e WHERE e.about IS NULL
    UNION ALL SELECT e.id, t.root, t.start FROM gl_entries e JOIN tree t ON e.about = t.id)
  SELECT l.id::text, e.entry_date::text AS date, e.description, e.id AS entry, CASE WHEN e.kind = 'reversal' THEN e.about END AS reverses, t.start,
      COALESCE(l.native_amount, l.debit - l.credit)::float AS amount, b.check_id AS "check"
    FROM gl_lines l JOIN gl_entries e ON e.id = l.entry_id JOIN tree t ON t.id = e.id LEFT JOIN bank_check_lines b ON b.line_id = l.id
   WHERE l.account_id = $1 AND e.entry_date <= $2 ORDER BY e.entry_date, e.number, l.id`;

/**
 * The sums of one check. `open`: what can be ticked. A record and the one that cancels it are left out while neither was ticked:
 * together they are nothing, and no statement shows them.
 */
export function checkOf(lines, id, statement) {
  const loose = new Map(lines.filter((l) => !l.start && !l.check).map((l) => [l.entry, l])); const gone = new Set();
  for (const l of loose.values()) if (l.reverses && loose.has(l.reverses)) { gone.add(l.entry); gone.add(l.reverses); }
  const before = lines.filter((l) => l.start || (l.check && l.check !== id)).reduce((n, l) => plus(n, l.amount), 0);
  const open = lines.filter((l) => !l.start && (l.check ? l.check === id : !gone.has(l.entry))).map((l) => ({ id: l.id, date: l.date, description: l.description, amount: l.amount, on: !!l.check }));
  const ticked = open.reduce((n, l) => plus(n, l.on ? l.amount : 0), 0); const rest = open.reduce((n, l) => plus(n, l.on ? 0 : l.amount), 0);
  return { before, ticked, rest, recorded: plus(before, ticked, rest), left: plus(statement, -before, -ticked), open };
}

/** Every money account, what Accounting says is in it, and its last check. */
export async function bankList() {
  await ensure();
  const [accounts, checks] = await Promise.all([
    query(`SELECT a.id, a.name, COALESCE(m.currency, 'UGX') AS currency, a.is_active AS active, COALESCE((SELECT SUM(COALESCE(l.native_amount, l.debit - l.credit)) FROM gl_lines l WHERE l.account_id = a.id), 0)::float AS held
        FROM gl_accounts a LEFT JOIN accounts m ON m.id = a.money_account_id WHERE a.money_account_id IS NOT NULL ORDER BY a.code`),
    query(`${CHECK} ORDER BY c.until_day DESC`),
  ]);
  return { accounts: accounts.rows.map((a) => { const own = checks.rows.filter((c) => c.account === a.id); return { ...a, open: own.find((c) => !c.done_at) ?? null, done: own.filter((c) => c.done_at) }; }) };
}

async function theCheck(run, id, state) {
  need(UUID.test(id ?? ''), 'Choose a check.'); const c = (await run(`${CHECK} WHERE c.id = $1`, [id])).rows[0];
  need(c, 'This check is no longer there. Refresh the page.'); if (state === 'open') need(!c.done_at, 'This check is already finished. Refresh the page.');
  return c;
}
/** One check with its lines. A finished one shows what was ticked and what was still open on that day. */
export async function bankOne({ id }) {
  await ensure(); const c = await theCheck(query, id);
  return { ...c, ...checkOf((await query(LINES, [c.account, c.until])).rows, c.id, c.statement) };
}

const amount = (v) => { const n = typeof v === 'string' && v.trim() === '' ? NaN : Number(v); need(Number.isFinite(n) && Math.abs(n) < 1e14, 'Type the balance on the statement.'); return cents(n) / 100; };
/** Starts a check, or changes the day or the balance of the one that is open. */
export const bankStart = ({ account, until, statement }, user) => locked(async (tx) => {
  const sum = amount(statement); need(UUID.test(account ?? '') && (await tx('SELECT 1 FROM gl_accounts WHERE id = $1 AND money_account_id IS NOT NULL', [account])).rows.length, 'Choose an account.');
  need(isDay(until) && until <= today(), 'Choose the last day on the statement. It cannot be in the future.');
  const s = await settings(); need(until >= s.start_date, `Accounting starts on ${s.start_date}. Choose that day or a later one.`);
  const last = (await tx('SELECT MAX(until_day)::text AS day FROM bank_checks WHERE account_id = $1 AND done_at IS NOT NULL', [account])).rows[0].day;
  need(!last || until > last, `This account is already checked up to ${last}. Choose a later day.`);
  const { id } = (await tx(`INSERT INTO bank_checks (account_id, until_day, statement, created_by) VALUES ($1, $2, $3, $4)
    ON CONFLICT (account_id) WHERE done_at IS NULL DO UPDATE SET until_day = EXCLUDED.until_day, statement = EXCLUDED.statement RETURNING id`, [account, until, sum, user])).rows[0];
  await tx('DELETE FROM bank_check_lines b USING gl_lines l, gl_entries e WHERE b.check_id = $1 AND l.id = b.line_id AND e.id = l.entry_id AND e.entry_date > $2', [id, until]);
  return id;
});
export const bankTick = ({ id, lines, on }, user) => locked(async (tx) => {
  const c = await theCheck(tx, id, 'open'); need(Array.isArray(lines) && lines.length && lines.length <= 20000 && lines.every((x) => /^\d{1,18}$/.test(x)) && typeof on === 'boolean', 'Nothing was ticked.');
  if (on) {
    const may = new Set(checkOf((await tx(LINES, [c.account, c.until])).rows, c.id, 0).open.map((l) => l.id)); need(lines.every((x) => may.has(x)), 'One of these records changed in the meantime. Refresh the page.');
    await tx('INSERT INTO bank_check_lines (line_id, check_id) SELECT x::bigint, $2 FROM unnest($1::text[]) x ON CONFLICT (line_id) DO NOTHING', [lines, c.id]);
  } else await tx('DELETE FROM bank_check_lines WHERE check_id = $2 AND line_id = ANY($1::bigint[])', [lines, c.id]);
});
/** With a difference it can still be finished, but only with the reason written down. The difference stays visible in the next check. */
export const bankFinish = ({ id, note }, user) => locked(async (tx) => {
  const c = await theCheck(tx, id, 'open'); const sums = checkOf((await tx(LINES, [c.account, c.until])).rows, c.id, c.statement); const text = String(note ?? '').trim().slice(0, 1000);
  need(!cents(sums.left) || text.length >= 3, 'The account does not agree with the statement yet. Write down why before you finish.');
  await tx('UPDATE bank_checks SET left_over = $2, note = $3, done_by = $4, done_at = NOW() WHERE id = $1', [c.id, sums.left, text, user]);
  await audit(tx, user, 'BANK_CHECK_FINISHED', c.id, { account: c.account, until: c.until, statement: c.statement, left: sums.left });
});
export const bankReopen = ({ id }, user) => locked(async (tx) => {
  const c = await theCheck(tx, id); need(c.done_at, 'This check is not finished yet.');
  need(!(await tx('SELECT 1 FROM bank_checks WHERE account_id = $1 AND (done_at IS NULL OR until_day > $2)', [c.account, c.until])).rows.length, 'Only the last check can be opened again, and only while no other check of this account is open.');
  await tx('UPDATE bank_checks SET done_at = NULL, done_by = NULL, left_over = NULL WHERE id = $1', [c.id]); await audit(tx, user, 'BANK_CHECK_REOPENED', c.id, { account: c.account, until: c.until });
});
/** Takes an unfinished check away with its ticks. */
export const bankDrop = ({ id }, user) => locked(async (tx) => { const c = await theCheck(tx, id, 'open'); await tx('DELETE FROM bank_checks WHERE id = $1', [c.id]); await audit(tx, user, 'BANK_CHECK_DROPPED', c.id, { account: c.account, until: c.until }); });
