/**
 * The company's double-entry books. They are made from the money records that Jeton already keeps
 * (ledger, expenses, transfers), so nobody types anything twice. Reading the books first brings
 * them up to date: new records are posted, and changed or deleted ones are reversed, never erased.
 */
import { randomUUID } from 'node:crypto';
import { query, withTransaction } from '@/lib/db.js';
import { BOOKS_SCHEMA } from './schema.js';
import { payrollEntries } from '@/lib/payroll/rules.js';
import { dividendEntries } from '@/lib/shareholders/rules.js';
import { monthTable } from '@/lib/reports/rules.js';
import { CHART, addDays, cents, dueShares, entriesFor, isDay, monthEnd, pair, problemWith, rateOn, roleOfCategory, smsEntries, tidy, today, yearStart } from './rules.js';

/** Something the person can put right; the message is shown to them. */
export class BooksError extends Error {}
const need = (ok, message) => { if (!ok) throw new BooksError(message); };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Rows, or none when this database has no such table or column. Only outside a transaction. */
const optional = async (sql, params) => { try { return (await query(sql, params)).rows; } catch (e) { if (['42P01', '42703'].includes(e?.code)) return []; throw e; } };

const SETTINGS = `SELECT start_date::text, closed_through::text, year_start_month, opened_at FROM gl_settings WHERE id = 1`;
export const settings = async () => (await optional(SETTINGS))[0] ?? null;
/** One writer at a time, so two people opening the page cannot post the same record twice. */
const locked = (fn) => withTransaction(async (tx) => { await tx(`SELECT pg_advisory_xact_lock(993)`); return fn(tx); });
const audit = (tx, user, action, id, details) => tx(
  `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, details) VALUES ($1, $2, 'books', $3, $4)`, [user, action, id, JSON.stringify(details)]);

const ROWS = `SELECT l.id, l.account_id, l.amount, l.currency, l.source_type, l.source_id, l.description, l.entry_date::text, l.category, l.created_at,
    to_jsonb(l)->>'original_currency' AS original_currency, to_jsonb(l)->>'exchange_rate' AS exchange_rate, e.category AS expense_category
  FROM ledger l LEFT JOIN expenses e ON e.id = l.source_id`;
const SINCE = ` WHERE l.entry_date >= $1 ORDER BY l.entry_date, l.created_at, l.id`;
/** Money that came through DRAIS already says what it was for. In one statement, so a record is never read without it. */
const withDrais = async (start) => {
  try {
    return await query(`${ROWS.replace('AS expense_category', `AS expense_category, d.role AS book_role, d.from_date::text AS covers_from, d.to_date::text AS covers_to, COALESCE(d.undone, FALSE) AS undone`)} LEFT JOIN drais_money_rows d ON d.ledger_id = l.id${SINCE}`, [start]);
  } catch (e) { if (e?.code !== '42P01') throw e; return query(ROWS + SINCE, [start]); }
};
const ratesNow = () => optional(`SELECT from_currency AS currency, rate, effective_date::date::text AS date FROM exchange_rates WHERE to_currency = 'UGX' ORDER BY effective_date, created_at`);

/** A day that can still be written on: the day itself, or the first open day after a closed month. */
const openDay = (s, date) => { const first = s.closed_through ? addDays(s.closed_through, 1) : s.start_date; return date < first ? first : date; };

/** Collects entries and writes them together, so a long first run is a few statements. */
function writer(tx, s, user) {
  const entries = []; const lines = [];
  return {
    add({ id = randomUUID(), date, description, kind, about = null, source = null, lines: own }) {
      const day = openDay(s, date);
      entries.push({ id, entry_date: day, description: day === date ? description : `${description} (dated ${date})`, kind, about, source, created_by: user ?? null });
      for (const l of own) lines.push({ entry_id: id, account_id: l.account, debit: l.debit, credit: l.credit, native_amount: l.native ?? null, native_currency: l.currency ?? null, rate: l.rate ?? null });
      return id;
    },
    async save() {
      if (!entries.length) return 0;
      await tx(`INSERT INTO gl_entries (id, entry_date, description, kind, about, source, created_by)
        SELECT id, entry_date, description, kind, about, source, created_by FROM jsonb_to_recordset($1::jsonb)
          AS x(id uuid, entry_date date, description text, kind text, about uuid, source text, created_by uuid)`, [JSON.stringify(entries)]);
      await tx(`INSERT INTO gl_lines (entry_id, account_id, debit, credit, native_amount, native_currency, rate)
        SELECT entry_id, account_id, debit, credit, native_amount, native_currency, rate FROM jsonb_to_recordset($1::jsonb)
          AS x(entry_id uuid, account_id uuid, debit numeric, credit numeric, native_amount numeric, native_currency text, rate numeric)`, [JSON.stringify(lines)]);
      return entries.splice(0).length + (lines.length = 0);
    },
  };
}

/** The entry and everything that was built on it, newest first, leaving out what is already reversed. */
const family = async (tx, id) => (await tx(
  `SELECT e.id, e.kind, e.entry_date::text, e.description FROM gl_entries e
    WHERE (e.id = $1 OR e.about = $1) AND e.kind <> 'reversal' AND NOT EXISTS (SELECT 1 FROM gl_entries r WHERE r.about = e.id AND r.kind = 'reversal')
    ORDER BY e.number DESC`, [id])).rows;

async function reverse(tx, w, list, why) {
  for (const e of list) {
    const { rows } = await tx(`SELECT account_id, debit, credit, native_amount, native_currency, rate FROM gl_lines WHERE entry_id = $1 ORDER BY id`, [e.id]);
    w.add({
      date: e.entry_date, description: `${why}: ${e.description}`, kind: 'reversal', about: e.id,
      lines: rows.map((l) => ({ account: l.account_id, debit: Number(l.credit), credit: Number(l.debit), native: l.native_amount == null ? null : -Number(l.native_amount), currency: l.native_currency, rate: l.rate })),
    });
  }
}

/** Makes sure each money account that is used has its own account in the books. */
async function moneyAccounts(tx, ids) {
  const load = async () => new Map((await tx(`SELECT id, money_account_id FROM gl_accounts WHERE money_account_id IS NOT NULL`)).rows.map((r) => [r.money_account_id, r.id]));
  const known = await load(); const missing = [...new Set(ids)].filter((id) => !known.has(id));
  if (!missing.length) return known;
  await tx(
    `INSERT INTO gl_accounts (code, name, type, money_account_id)
     SELECT (1000 + (SELECT COUNT(*) FROM gl_accounts WHERE money_account_id IS NOT NULL OR code ~ '^10[0-9][0-9]$') + ROW_NUMBER() OVER (ORDER BY a.created_at, a.id))::text, a.name, 'asset', a.id
       FROM accounts a WHERE a.id = ANY($1::uuid[])`, [missing]);
  return load();
}

/** Brings the books up to date. Returns what could not be posted and why. */
export async function sync() {
  const s = await settings();
  if (!s) return null;
  // The day the books open covers everything before it, so only later records count.
  const [{ rows: all }, rates, items] = await Promise.all([
    withDrais(s.start_date), ratesNow(), optional(`SELECT id, financial_class FROM items`),
  ]);
  // A corrected DRAIS record and the record that cancels it: both stay under Finance, neither counts here.
  const undone = new Set(all.filter((r) => r.undone).map((r) => `ledger:${r.id}`)); const rows = all.filter((r) => !r.undone);
  for (const r of all) if (r.undone && r.source_type.startsWith('transfer')) undone.add(`transfer:${r.source_id}`);
  // Money that Payroll paid out settles what a pay run already counted as a cost. Read after the rows, so none is read without it.
  const payroll = new Map((await optional(PAYROLL_MONEY, [s.start_date])).map((r) => [r.ledger_id, r.role]));
  for (const r of rows) if (payroll.has(r.id)) r.book_role = payroll.get(r.id);
  // Money from shareholders is share capital, never income, and a dividend is never a cost.
  const owners = new Map((await optional(OWNERS_MONEY, [s.start_date])).map((r) => [r.ledger_id, r.role]));
  for (const r of rows) if (owners.has(r.id)) r.book_role = owners.get(r.id);
  const classOf = new Map(items.map((i) => [i.id, i.financial_class]));
  for (const r of rows) if (tidy(r.category) === 'item_acquisition') r.item_class = classOf.get(r.source_id) ?? null;

  const noRate = await locked(async (tx) => {
    const now = (await tx(SETTINGS)).rows[0];
    const [banks, chart, chosen, have] = [
      await moneyAccounts(tx, rows.map((r) => r.account_id)),
      (await tx(`SELECT id, role FROM gl_accounts WHERE role IS NOT NULL`)).rows,
      new Map((await tx(`SELECT category, account_id FROM gl_categories`)).rows.map((c) => [c.category, c.account_id])),
      new Map((await tx(`SELECT key, entry_id, mark FROM gl_sources`)).rows.map((r) => [r.key, r])),
    ];
    const byRole = Object.fromEntries(chart.map((a) => [a.role, a.id]));
    const sms = await smsMonths(tx, byRole); const runs = await payRuns(tx, byRole, now.start_date); const dividends = await declared(tx, byRole, now.start_date);
    const ofCategory = (category) => chosen.get(category) ?? byRole[roleOfCategory(category)];
    // While SMS are counted as they are sent, buying them is paying ahead. Otherwise they would cost twice.
    if (sms.from) for (const r of rows) if (!r.book_role && r.entry_date >= sms.from && (r.expense_category || r.source_type === 'expense') && ofCategory(tidy(r.expense_category ?? r.category)) === byRole.sms_cost) r.book_role = 'sms_ahead';
    const account = (x) => (x.role ? byRole[x.role] : ofCategory(x.category));
    const wanted = entriesFor(rows, { rates, money: (id) => banks.get(id), account });
    for (const [key, e] of [...smsEntries(sms.months, account), ...payrollEntries(runs, account), ...dividendEntries(dividends, account)]) wanted.entries.set(key, e);
    // A record saved between reading the rows and taking the lock is simply posted next time; one that
    // somebody else already posted must not be reversed because our list is older.
    const live = new Set((await tx(`SELECT 'ledger:' || id AS k FROM ledger UNION SELECT 'transfer:' || source_id FROM ledger WHERE source_type LIKE 'transfer%' AND source_id IS NOT NULL`)).rows.map((r) => r.k));
    const w = writer(tx, now, null); const keep = []; const gone = [];
    for (const [key, old] of have) {
      const want = wanted.entries.get(key);
      if (want ? want.mark === old.mark : live.has(key) && !undone.has(key) && !rows.some((r) => key.endsWith(r.id) || key.endsWith(r.source_id))) continue;
      await reverse(tx, w, await family(tx, old.entry_id), want ? 'Changed' : 'Removed');
      if (!want) gone.push(key);
    }
    // A school pays for a stretch of time, so DRAIS payments are spread over it from the start.
    const covers = new Map(rows.filter((r) => r.covers_from && r.covers_to > r.covers_from && r.covers_to <= addDays(r.covers_from, 3660) && Number(r.amount) > 0).map((r) => [`ledger:${r.id}`, r])); const spread = [];
    for (const [key, e] of wanted.entries) {
      if (have.get(key)?.mark === e.mark) continue;
      const id = w.add({ date: e.date, description: e.description, kind: 'money', source: key, lines: e.lines }); keep.push({ key, mark: e.mark, entry_id: id });
      const c = covers.get(key);
      if (c) {
        const income = e.lines.find((l) => l.account === byRole[c.book_role]); const amount = income.credit;
        w.add({ date: e.date, description: `Paid in advance for ${c.covers_from} to ${c.covers_to}: ${e.description}`, kind: 'spread', about: id, lines: pair(income.account, byRole.advance, amount) });
        spread.push({ entry_id: id, income_account_id: income.account, amount, from_date: c.covers_from, to_date: c.covers_to });
      }
    }
    await w.save();
    if (spread.length) {
      await tx(`INSERT INTO gl_spreads (entry_id, income_account_id, amount, from_date, to_date) SELECT entry_id, income_account_id, amount, from_date, to_date
        FROM jsonb_to_recordset($1::jsonb) AS x(entry_id uuid, income_account_id uuid, amount numeric, from_date date, to_date date)`, [JSON.stringify(spread)]);
    }
    if (gone.length) await tx(`DELETE FROM gl_sources WHERE key = ANY($1)`, [gone]);
    if (keep.length) {
      await tx(`INSERT INTO gl_sources (key, entry_id, mark) SELECT key, entry_id, mark FROM jsonb_to_recordset($1::jsonb) AS x(key text, entry_id uuid, mark text)
        ON CONFLICT (key) DO UPDATE SET entry_id = EXCLUDED.entry_id, mark = EXCLUDED.mark`, [JSON.stringify(keep)]);
    }
    await earn(tx, now, byRole.advance);
    return wanted.noRate;
  });
  return { noRate };
}

/**
 * Where money paid by Payroll belongs, for payments and for the records that undo them. Pay runs from before accounting
 * began are not in it as a cost, so paying one of those is a cost when it is paid.
 */
const PAYROLL_MONEY = `SELECT x.ledger_id, CASE WHEN p.kind = 'advance' THEN 'staff_loans'
      WHEN NOT EXISTS (SELECT 1 FROM payroll_runs r WHERE r.state = 'approved' AND r.cost_date >= $1 AND (r.id = p.run_id OR (p.run_id IS NULL AND r.month = p.month))) THEN 'salaries'
      WHEN p.kind = 'pay' THEN 'pay_owed' WHEN p.kind = 'nssf' THEN 'nssf' ELSE 'taxes' END AS role
    FROM payroll_payments p CROSS JOIN LATERAL (VALUES (p.ledger_id), (p.undo_ledger_id)) x(ledger_id) WHERE x.ledger_id IS NOT NULL`;
/** Approved pay runs as sums, with the advances they take back. Makes the accounts they need the first time. */
async function payRuns(tx, byRole, start) {
  if (!(await tx(`SELECT to_regclass('payroll_runs') IS NOT NULL AS ok`)).rows[0].ok) return [];
  await makeAccounts(tx, byRole, [['2310', 'NSSF to pay', 'liability', 'nssf', 2899], ['2400', 'Salaries to pay', 'liability', 'pay_owed', 2899]]);
  // An advance paid out by Payroll is money staff owe. One given before accounting began was never counted here, and
  // one that was only marked as given is already a cost, if its money was recorded at all.
  const advances = (await tx(`SELECT to_regclass('salary_advances') IS NOT NULL AS ok`)).rows[0].ok;
  return (await tx(
    `SELECT r.id, r.month, r.cost_date::text, t.*, COALESCE(v.given, 0) AS given, COALESCE(v.before, 0) AS before, COALESCE(v.loose, 0) AS loose
       FROM payroll_runs r
       CROSS JOIN LATERAL (SELECT SUM(gross) AS gross, SUM(taken) AS taken, SUM(paye) AS paye, SUM(lst) AS lst, SUM(nssf_worker) AS nssf_worker, SUM(nssf_company) AS nssf_company, SUM(net) AS net FROM payroll_lines WHERE run_id = r.id) t
       LEFT JOIN LATERAL (
         SELECT SUM(c.amount) FILTER (WHERE p.paid_on >= $1) AS given, SUM(c.amount) FILTER (WHERE COALESCE(p.paid_on, a.disbursed_at::date) < $1) AS before,
             SUM(c.amount) FILTER (WHERE p.id IS NULL AND COALESCE(a.disbursed_at::date >= $1, TRUE)) AS loose
           FROM payroll_recoveries c JOIN payroll_lines l ON l.id = c.line_id AND l.run_id = r.id
           LEFT JOIN ${advances ? 'salary_advances' : '(SELECT NULL::uuid AS id, NULL::timestamp AS disbursed_at)'} a ON a.id = c.advance_id
           LEFT JOIN payroll_payments p ON p.advance_id = c.advance_id AND p.undone_at IS NULL) v ON TRUE
      WHERE r.state = 'approved' AND r.cost_date >= $1`, [start])).rows;
}

/** Accounts that accounting started without, because they came later. On the number they have in the chart, or the next free one. */
async function makeAccounts(tx, byRole, list) {
  for (const [code, name, type, role, last] of list) {
    byRole[role] ??= (await tx(
      `INSERT INTO gl_accounts (code, name, type, role) SELECT n::text, $2, $3, $4 FROM generate_series($1::int, $5::int) n
        WHERE NOT EXISTS (SELECT 1 FROM gl_accounts WHERE code = n::text) ORDER BY n LIMIT 1 RETURNING id`, [code, name, type, role, last])).rows[0].id;
  }
}

/** Money between the company and its shareholders. A dividend declared before accounting began is taken from the owners' share when it is paid. */
const OWNERS_MONEY = `SELECT x.ledger_id, CASE WHEN m.kind IN ('in', 'back') THEN 'capital' WHEN d.declared_on < $1 THEN 'dividends' WHEN m.kind = 'tax' THEN 'taxes' ELSE 'dividends_owed' END AS role
    FROM equity_money m LEFT JOIN equity_dividends d ON d.id = m.dividend_id CROSS JOIN LATERAL (VALUES (m.ledger_id), (m.undo_ledger_id)) x(ledger_id) WHERE x.ledger_id IS NOT NULL`;
async function declared(tx, byRole, start) {
  if (!(await tx(`SELECT to_regclass('equity_dividend_lines') IS NOT NULL AS ok`)).rows[0].ok) return [];
  await makeAccounts(tx, byRole, [['2500', 'Dividends to pay', 'liability', 'dividends_owed', 2899], ['3300', 'Dividends declared', 'equity', 'dividends', 3999]]);
  return (await tx(`SELECT d.id, c.name || ' shares' || CASE WHEN d.note <> '' THEN ', ' || d.note ELSE '' END AS name, d.declared_on::text AS on, SUM(l.gross) AS gross, SUM(l.tax) AS tax
      FROM equity_dividends d JOIN equity_classes c ON c.id = d.class_id JOIN equity_dividend_lines l ON l.dividend_id = d.id WHERE d.state = 'declared' AND d.declared_on >= $1 GROUP BY d.id, c.name`, [start])).rows;
}

/** SMS sent per month when that cost is counted from DRAIS: { from, months }. Makes the account it needs the first time. */
async function smsMonths(tx, byRole) {
  if (!(await tx(`SELECT to_regclass('drais_money_setup') IS NOT NULL AS ok`)).rows[0].ok) return { from: null, months: [] };
  const from = (await tx(`SELECT sms_from::text FROM drais_money_setup WHERE id = 1`)).rows[0]?.sms_from ?? null;
  if (!from) return { from, months: [] };
  if (!byRole.sms_ahead) {
    const [code, name, type] = ['1400', 'SMS bought ahead', 'asset'];
    byRole.sms_ahead = (await tx(
      `INSERT INTO gl_accounts (code, name, type, role) SELECT n::text, $2, $3, 'sms_ahead' FROM generate_series($1::int, 1999) n
        WHERE NOT EXISTS (SELECT 1 FROM gl_accounts WHERE code = n::text) ORDER BY n LIMIT 1 RETURNING id`, [code, name, type])).rows[0].id;
  }
  return { from, months: (await tx(`SELECT month, units, cost_each, complete FROM drais_money_sms WHERE month >= $1 ORDER BY month`, [from.slice(0, 7)])).rows };
}

/** Counts the finished months of income that was paid in advance. */
async function earn(tx, s, advance) {
  const { rows } = await tx(
    `SELECT p.entry_id, p.income_account_id, p.amount, p.earned, p.from_date::text, p.to_date::text, p.earned_to::text, e.description, e.entry_date::text
       FROM gl_spreads p JOIN gl_entries e ON e.id = p.entry_id
      WHERE p.earned < p.amount AND NOT EXISTS (SELECT 1 FROM gl_entries r WHERE r.about = e.id AND r.kind = 'reversal')`);
  const w = writer(tx, s, null);
  for (const p of rows) {
    const shares = dueShares(p, today());
    if (!shares.length) continue;
    let sum = Number(p.earned);
    for (const x of shares) {
      sum += x.amount;
      if (x.amount > 0) w.add({ date: x.date < p.entry_date ? p.entry_date : x.date, description: `Earned by ${x.date}: ${p.description}`, kind: 'earned', about: p.entry_id, lines: pair(advance, p.income_account_id, x.amount) });
    }
    await tx(`UPDATE gl_spreads SET earned = $2, earned_to = $3 WHERE entry_id = $1`, [p.entry_id, sum, shares.at(-1).date]);
  }
  await w.save();
}

/* ---- opening, closing ---- */

/** Each money account with what Jeton's own records say it held at the end of the day before `date`. */
export async function balancesBefore(date) {
  need(isDay(date), 'Choose the date accounting starts.');
  return (await query(
    `SELECT a.id, a.name, a.type, a.currency, COALESCE(SUM(l.amount) FILTER (WHERE l.entry_date < $1), 0)::float AS amount
       FROM accounts a LEFT JOIN ledger l ON l.account_id = a.id GROUP BY a.id ORDER BY a.name`, [date])).rows;
}

/** The opening balances the books hold now, for correcting them. */
export const openingNow = async () => (await query(
  `SELECT a.id, a.name, a.type, a.currency, COALESCE((SELECT SUM(l.native_amount) FROM gl_lines l JOIN gl_entries e ON e.id = l.entry_id JOIN gl_accounts g ON g.id = l.account_id
      WHERE g.money_account_id = a.id AND e.kind = 'opening'), 0)::float AS amount FROM accounts a ORDER BY a.name`)).rows;

/** Opens the books with the real balance of each money account, or corrects those balances later. */
export async function openBooks({ startDate, yearStartMonth = 1, balances }, user) {
  const before = await settings();
  const start = before?.start_date ?? startDate;
  need(isDay(start) && start.endsWith('-01'), 'Accounting must start on the first day of a month.');
  need(start <= today(), 'The start date cannot be in the future.');
  const month = Number(yearStartMonth);
  need(Number.isInteger(month) && month >= 1 && month <= 12, 'Choose the month your financial year starts.');
  need(Array.isArray(balances) && balances.every((b) => UUID.test(b.id) && Number.isFinite(Number(b.amount))), 'Fill in a number for every account.');
  const [accounts, rates] = await Promise.all([query(`SELECT id, name, currency FROM accounts`), ratesNow()]);
  const known = new Map(accounts.rows.map((a) => [a.id, a]));
  await locked(async (tx) => {
    if (!before) {
      await tx(BOOKS_SCHEMA);
      const { rowCount } = await tx(`INSERT INTO gl_settings (id, start_date, year_start_month, opened_by) VALUES (1, $1, $2, $3) ON CONFLICT (id) DO NOTHING`, [start, month, user]);
      need(rowCount, 'Somebody else has just started accounting. Refresh the page.');
      await tx(`INSERT INTO gl_accounts (code, name, type, role) SELECT code, name, type, role FROM jsonb_to_recordset($1::jsonb) AS x(code text, name text, type text, role text) ON CONFLICT (code) DO NOTHING`, [JSON.stringify(CHART)]);
    } else {
      need(!before.closed_through, 'Open the closed months again before correcting the opening balances.');
      await tx(`UPDATE gl_settings SET year_start_month = $1 WHERE id = 1`, [month]);
    }
    const s = (await tx(SETTINGS)).rows[0];
    const banks = await moneyAccounts(tx, balances.map((b) => b.id));
    const opening = (await tx(`SELECT id FROM gl_accounts WHERE role = 'opening'`)).rows[0].id;
    const have = new Map((await tx(
      `SELECT l.account_id, SUM(l.native_amount) AS n FROM gl_lines l JOIN gl_entries e ON e.id = l.entry_id WHERE e.kind = 'opening' AND l.native_amount IS NOT NULL GROUP BY 1`)).rows.map((r) => [r.account_id, Number(r.n)]));
    const w = writer(tx, s, user);
    for (const b of balances) {
      const a = known.get(b.id); need(a, 'One of the accounts no longer exists. Refresh the page.');
      const diff = (cents(b.amount) - cents(have.get(banks.get(b.id)) ?? 0)) / 100;
      if (!diff) continue;
      const rate = a.currency === 'UGX' ? 1 : rateOn(rates, a.currency, start);
      need(rate, `There is no exchange rate for ${a.currency} on ${start}. Add one under Settings, then start accounting.`);
      w.add({ date: start, description: `${before ? 'Opening balance corrected' : 'Opening balance'}: ${a.name}`, kind: 'opening', lines: pair(banks.get(b.id), opening, diff * rate, { native: diff, currency: a.currency, rate }) });
    }
    await w.save();
    await audit(tx, user, before ? 'BOOKS_OPENING_CORRECTED' : 'BOOKS_OPENED', null, { start, yearStartMonth: month, balances });
  });
}

/** Closes the next month, or opens the last closed one again. */
export async function closeMonth({ again }, user) {
  await sync();
  await locked(async (tx) => {
    const s = (await tx(SETTINGS)).rows[0];
    let to;
    if (again) {
      need(s.closed_through, 'No month is closed.');
      const prev = addDays(`${s.closed_through.slice(0, 7)}-01`, -1);
      to = prev < s.start_date ? null : prev;
    } else {
      to = monthEnd(s.closed_through ? addDays(s.closed_through, 1) : s.start_date);
      need(to < today(), 'This month is not over yet, so it cannot be closed.');
    }
    await tx(`UPDATE gl_settings SET closed_through = $1 WHERE id = 1`, [to]);
    await audit(tx, user, again ? 'BOOKS_MONTH_REOPENED' : 'BOOKS_MONTH_CLOSED', null, { month: (again ? s.closed_through : to).slice(0, 7) });
  });
}

/* ---- accounts ---- */

export const accounts = async () => (await query(`SELECT id, code, name, type, role, money_account_id IS NOT NULL AS money, is_active FROM gl_accounts ORDER BY code`)).rows;

export async function saveAccount({ id, code, name, type, active }, user) {
  const title = String(name ?? '').trim();
  need(title && title.length <= 80, 'Give the account a name of up to 80 letters.');
  await locked(async (tx) => {
    if (id) {
      need(UUID.test(id), 'Choose an account.');
      const old = (await tx(`SELECT role, money_account_id FROM gl_accounts WHERE id = $1`, [id])).rows[0];
      need(old, 'That account no longer exists.');
      need(active !== false || (!old.role && !old.money_account_id), 'Jeton uses this account by itself, so it stays on.');
      await tx(`UPDATE gl_accounts SET name = $2, is_active = $3 WHERE id = $1`, [id, title, active !== false]);
    } else {
      need(/^\d{4}$/.test(code ?? ''), 'The number must have four digits.');
      need(['asset', 'liability', 'equity', 'income', 'expense'].includes(type), 'Choose what kind of account it is.');
      need(!/^10/.test(code), 'Numbers starting with 10 are for your money accounts.');
      const { rowCount } = await tx(`INSERT INTO gl_accounts (code, name, type) VALUES ($1, $2, $3) ON CONFLICT (code) DO NOTHING`, [code, title, type]);
      need(rowCount, `Number ${code} is already used.`);
    }
    await audit(tx, user, 'BOOKS_ACCOUNT_SAVED', id ?? null, { code, name: title, type, active });
  });
}

/** Spending categories in use, each with the account it goes to. */
export async function categories() {
  const [{ rows }, list] = await Promise.all([
    query(`SELECT LOWER(TRIM(c.category)) AS category, COUNT(*)::int AS used, MAX(g.account_id::text) AS account_id FROM (
        SELECT category FROM expenses UNION ALL SELECT category FROM ledger WHERE source_type = 'expense' AND source_id NOT IN (SELECT id FROM expenses)) c
      LEFT JOIN gl_categories g ON g.category = LOWER(TRIM(c.category)) WHERE TRIM(c.category) <> '' GROUP BY 1 ORDER BY 1`), accounts()]);
  const byRole = Object.fromEntries(list.filter((a) => a.role).map((a) => [a.role, a.id]));
  return rows.map((r) => ({ ...r, chosen: !!r.account_id, account_id: r.account_id ?? byRole[roleOfCategory(r.category)] }));
}

/** An account that a person may choose: in use, and not one of the money accounts. */
async function choosable(tx, id) {
  need(UUID.test(id ?? ''), 'Choose an account.');
  const a = (await tx(`SELECT id, name, type, money_account_id, is_active FROM gl_accounts WHERE id = $1`, [id])).rows[0];
  need(a?.is_active, 'That account is not in use.');
  need(!a.money_account_id, `${a.name} holds real money. Record money going in or out under Finance, and Accounting follows by itself.`);
  return a;
}

export const saveCategory = ({ category, accountId }, user) => locked(async (tx) => {
  need(tidy(category), 'Choose a category.');
  const a = await choosable(tx, accountId);
  await tx(`INSERT INTO gl_categories (category, account_id) VALUES ($1, $2) ON CONFLICT (category) DO UPDATE SET account_id = EXCLUDED.account_id`, [tidy(category), accountId]);
  await audit(tx, user, 'BOOKS_CATEGORY_SAVED', null, { category: tidy(category), account: a.name });
});

/* ---- entries ---- */

export async function writeEntry({ date, description, lines }, user) {
  await sync();
  return locked(async (tx) => {
    const s = (await tx(SETTINGS)).rows[0]; const text = String(description ?? '').trim();
    need(isDay(date), 'Choose a date.'); need(date <= today(), 'The date cannot be in the future.');
    need(date >= s.start_date, `Accounting starts on ${s.start_date}.`);
    need(!s.closed_through || date > s.closed_through, `Accounting is closed up to ${s.closed_through}.`);
    need(text, 'Say what this entry is for.');
    const clean = (lines ?? []).map((l) => ({ account: l.account, debit: cents(l.debit || 0) / 100, credit: cents(l.credit || 0) / 100 }));
    const wrong = problemWith(clean); need(!wrong, wrong);
    for (const l of clean) await choosable(tx, l.account);
    const w = writer(tx, s, user); const id = w.add({ date, description: text.slice(0, 300), kind: 'manual', lines: clean });
    await w.save(); await audit(tx, user, 'BOOKS_ENTRY_WRITTEN', id, { date, description: text, lines: clean });
    return id;
  });
}

async function liveEntry(tx, id) {
  need(UUID.test(id ?? ''), 'Choose an entry.');
  const list = await family(tx, id); const e = list.find((x) => x.id === id);
  need(e, 'That entry has already been reversed. Refresh the page.');
  return { e, list };
}
/** Where the other side of an entry sits now, after any moves: [{ account_id, name, type, net }]. */
const otherSides = async (tx, list) => (await tx(
  `SELECT a.id AS account_id, a.name, a.type, SUM(l.debit - l.credit)::float AS net FROM gl_lines l JOIN gl_accounts a ON a.id = l.account_id
    WHERE l.entry_id = ANY($1::uuid[]) AND a.money_account_id IS NULL GROUP BY a.id HAVING SUM(l.debit - l.credit) <> 0`, [list.map((x) => x.id)])).rows;

/** Says where money really belongs. Adds an entry; the first one stays as it was. */
export async function moveEntry({ id, accountId }, user) {
  await sync();
  await locked(async (tx) => {
    const s = (await tx(SETTINGS)).rows[0]; const { e, list } = await liveEntry(tx, id);
    need(e.kind === 'money', 'Only money that came in or went out can be moved. Reverse a hand-written entry instead.');
    need(!list.some((x) => x.kind === 'spread'), 'This income is spread over months. Stop spreading it first.');
    const sides = await otherSides(tx, list);
    need(sides.length === 1, 'This is money moved between your own accounts, so there is nothing to choose.');
    const to = await choosable(tx, accountId); const from = sides[0];
    need(from.account_id !== to.id, `It is already under ${to.name}.`);
    const w = writer(tx, s, user);
    w.add({ date: e.entry_date, description: `Moved from ${from.name} to ${to.name}: ${e.description}`, kind: 'moved', about: id, lines: pair(to.id, from.account_id, from.net) });
    await w.save(); await audit(tx, user, 'BOOKS_ENTRY_MOVED', id, { from: from.name, to: to.name });
  });
}

/** Reverses a hand-written entry. Money records are corrected where they were recorded. */
export const undoEntry = ({ id }, user) => locked(async (tx) => {
  const s = (await tx(SETTINGS)).rows[0]; const { e, list } = await liveEntry(tx, id);
  need(e.kind === 'manual', 'This entry follows a money record. Correct it under Finance, and Accounting follows by itself.');
  const w = writer(tx, s, user); await reverse(tx, w, list, 'Reversed'); await w.save();
  await audit(tx, user, 'BOOKS_ENTRY_REVERSED', id, { description: e.description });
});

/** Counts income month by month over the time it pays for, or stops doing so. */
export async function spreadEntry({ id, from, to, stop }, user) {
  await sync();
  await locked(async (tx) => {
    const s = (await tx(SETTINGS)).rows[0]; const { e, list } = await liveEntry(tx, id); const w = writer(tx, s, user);
    const advance = (await tx(`SELECT id FROM gl_accounts WHERE role = 'advance'`)).rows[0].id;
    const parts = list.filter((x) => ['spread', 'earned'].includes(x.kind));
    if (stop) {
      need(parts.length, 'This income is not spread.');
      await reverse(tx, w, parts, 'Stopped'); await w.save();
      await tx(`DELETE FROM gl_spreads WHERE entry_id = $1`, [id]);
    } else {
      need(!parts.length, 'This income is already spread. Stop that first.');
      need(['money', 'manual'].includes(e.kind), 'Only income can be spread.');
      need(isDay(from) && isDay(to) && to >= from, 'Choose the first and the last day this payment covers.');
      need(to <= addDays(from, 3660), 'That is more than ten years.');
      const sides = (await otherSides(tx, list)).filter((x) => x.type === 'income' && x.net < 0);
      need(sides.length === 1, 'Only an entry with one kind of income can be spread.');
      const amount = -sides[0].net;
      w.add({ date: e.entry_date, description: `Paid in advance for ${from} to ${to}: ${e.description}`, kind: 'spread', about: id, lines: pair(sides[0].account_id, advance, amount) });
      await w.save();
      await tx(`INSERT INTO gl_spreads (entry_id, income_account_id, amount, from_date, to_date) VALUES ($1, $2, $3, $4, $5)`, [id, sides[0].account_id, amount, from, to]);
      await earn(tx, s, advance);
    }
    await audit(tx, user, stop ? 'BOOKS_SPREAD_STOPPED' : 'BOOKS_SPREAD', id, { from, to });
  });
}

const PER_PAGE = 50;
/** The journal, newest first, or one account with its running balance. */
export async function entries({ account, from, to, page = 1 }) {
  const where = []; const params = [];
  const add = (sql, v) => { params.push(v); where.push(sql.replace('?', `$${params.length}`)); };
  if (isDay(from)) add('e.entry_date >= ?', from);
  if (isDay(to)) add('e.entry_date <= ?', to);
  if (UUID.test(account ?? '')) add('EXISTS (SELECT 1 FROM gl_lines x WHERE x.entry_id = e.id AND x.account_id = ?)', account);
  const sql = where.length ? `WHERE ${where.join(' AND ')}` : ''; const n = Math.max(1, Math.floor(Number(page)) || 1);
  const [list, count] = await Promise.all([
    query(
      `SELECT e.id, e.number::int, e.entry_date::text AS date, e.description, e.kind, e.about, u.name AS by,
          EXISTS (SELECT 1 FROM gl_entries r WHERE r.about = e.id AND r.kind = 'reversal') AS reversed,
          (SELECT jsonb_build_object('from', p.from_date, 'to', p.to_date, 'amount', p.amount, 'earned', p.earned) FROM gl_spreads p WHERE p.entry_id = e.id) AS spread,
          (SELECT jsonb_agg(jsonb_build_object('account', a.id, 'code', a.code, 'name', a.name, 'type', a.type, 'money', a.money_account_id IS NOT NULL, 'debit', l.debit, 'credit', l.credit) ORDER BY l.id)
             FROM gl_lines l JOIN gl_accounts a ON a.id = l.account_id WHERE l.entry_id = e.id) AS lines
        FROM gl_entries e LEFT JOIN users u ON u.id = e.created_by ${sql} ORDER BY e.entry_date DESC, e.number DESC LIMIT ${PER_PAGE} OFFSET ${(n - 1) * PER_PAGE}`, params),
    query(`SELECT COUNT(*)::int AS n FROM gl_entries e ${sql}`, params),
  ]);
  return { rows: list.rows, total: count.rows[0].n, page: n, pages: Math.max(1, Math.ceil(count.rows[0].n / PER_PAGE)) };
}

/* ---- reports ---- */

/** Trial balance, income statement and balance sheet, all from the same sums. Amounts are positive on their normal side. */
export async function report(s, { from, to }) {
  const until = isDay(to) ? to : today();
  const year = yearStart(until, s.year_start_month); const first = year < s.start_date ? s.start_date : year;
  const since = isDay(from) ? from : first;
  need(since <= until, 'The first day must come before the last day.');
  const { rows } = await query(
    `SELECT a.id, a.code, a.name, a.type, a.role,
        COALESCE(SUM(l.debit - l.credit), 0)::float AS total,
        COALESCE(SUM(l.debit - l.credit) FILTER (WHERE e.entry_date >= $1), 0)::float AS period,
        COALESCE(SUM(l.debit - l.credit) FILTER (WHERE e.entry_date >= $3), 0)::float AS this_year
       FROM gl_accounts a JOIN gl_lines l ON l.account_id = a.id JOIN gl_entries e ON e.id = l.entry_id AND e.entry_date <= $2
      GROUP BY a.id ORDER BY a.code`, [since, until, year]);
  const pick = (type, key, sign) => rows.filter((r) => r.type === type && cents(r[key])).map((r) => ({ id: r.id, code: r.code, name: r.name, amount: (sign * cents(r[key])) / 100 }));
  const sum = (list) => list.reduce((n, x) => n + cents(x.amount), 0) / 100;
  const profit = (key) => -rows.filter((r) => ['income', 'expense'].includes(r.type)).reduce((n, r) => n + cents(r[key]), 0) / 100;
  const income = pick('income', 'period', -1); const expense = pick('expense', 'period', 1);
  const assets = pick('asset', 'total', 1); const liabilities = pick('liability', 'total', -1); const equity = pick('equity', 'total', -1);
  const kept = (cents(profit('total')) - cents(profit('this_year'))) / 100; const now = profit('this_year');
  if (kept) equity.push({ name: 'Profit kept from earlier years', amount: kept });
  if (now) equity.push({ name: 'Profit this financial year', amount: now });
  // How the owners' share changed in these days. The ends add up to the balance sheet.
  const earned = profit('period'); const earlier = (cents(profit('total')) - cents(earned)) / 100;
  const owners = [...rows.filter((r) => r.type === 'equity').map((r) => ({ id: r.id, name: r.name, start: (cents(r.period) - cents(r.total)) / 100, change: -cents(r.period) / 100, end: -cents(r.total) / 100 })), { name: 'Profit', start: earlier, change: earned, end: profit('total') }]
    .filter((r) => r.start || r.change || r.end);
  const trial = rows.filter((r) => cents(r.total)).map((r) => ({ id: r.id, code: r.code, name: r.name, debit: r.total > 0 ? r.total : 0, credit: r.total < 0 ? -r.total : 0 }));
  return {
    from: since, to: until,
    income: { income, expense, totalIncome: sum(income), totalExpense: sum(expense), profit: (cents(sum(income)) - cents(sum(expense))) / 100 },
    balance: { assets, liabilities, equity, totalAssets: sum(assets), totalLiabilities: sum(liabilities), totalEquity: sum(equity) },
    owners,
    trial: { rows: trial, debit: trial.reduce((n, r) => n + cents(r.debit), 0) / 100, credit: trial.reduce((n, r) => n + cents(r.credit), 0) / 100 },
  };
}

/** Income and costs of every month, for each account. The totals are those of the income statement. */
export async function byMonth(s, { from, to }) {
  const until = isDay(to) ? to : today(); const year = yearStart(until, s.year_start_month); const since = isDay(from) ? from : year < s.start_date ? s.start_date : year;
  need(since <= until, 'The first day must come before the last day.');
  const { rows } = await query(
    `SELECT to_char(e.entry_date, 'YYYY-MM') AS month, a.id, a.code, a.name, a.type, SUM(CASE WHEN a.type = 'income' THEN l.credit - l.debit ELSE l.debit - l.credit END)::float AS amount
       FROM gl_lines l JOIN gl_accounts a ON a.id = l.account_id AND a.type IN ('income', 'expense') JOIN gl_entries e ON e.id = l.entry_id
      WHERE e.entry_date BETWEEN $1 AND $2 GROUP BY 1, a.id ORDER BY a.code`, [since, until]);
  return { from: since, to: until, ...monthTable(rows, since, until) };
}

/** Every line of one account with the balance after it. The balance is positive on the side where the account normally is. */
export async function history({ account, from, to, page = 1, all }, s) {
  need(UUID.test(account ?? ''), 'Choose an account.'); const a = (await query('SELECT id, code, name, type FROM gl_accounts WHERE id = $1', [account])).rows[0]; need(a, 'Choose an account.');
  const until = isDay(to) ? to : today(); const year = yearStart(until, s.year_start_month); const since = isDay(from) ? from : year < s.start_date ? s.start_date : year; need(since <= until, 'The first day must come before the last day.');
  const sign = ['asset', 'expense'].includes(a.type) ? 1 : -1; const size = all ? 20000 : 100; const n = all ? 1 : Math.max(1, Math.floor(Number(page)) || 1);
  const [before, sums, list] = await Promise.all([
    query('SELECT COALESCE(SUM(l.debit - l.credit), 0)::float AS n FROM gl_lines l JOIN gl_entries e ON e.id = l.entry_id WHERE l.account_id = $1 AND e.entry_date < $2', [a.id, since]),
    query('SELECT COUNT(*)::int AS count, COALESCE(SUM(l.debit), 0)::float AS debit, COALESCE(SUM(l.credit), 0)::float AS credit FROM gl_lines l JOIN gl_entries e ON e.id = l.entry_id WHERE l.account_id = $1 AND e.entry_date BETWEEN $2 AND $3', [a.id, since, until]),
    query(
      `SELECT l.id::text, e.number::int, e.entry_date::text AS date, e.description, e.kind, l.debit::float, l.credit::float, SUM(l.debit - l.credit) OVER (ORDER BY e.entry_date, e.number, l.id)::float AS run
         FROM gl_lines l JOIN gl_entries e ON e.id = l.entry_id WHERE l.account_id = $1 AND e.entry_date BETWEEN $2 AND $3 ORDER BY e.entry_date, e.number, l.id LIMIT ${size} OFFSET ${(n - 1) * size}`, [a.id, since, until]),
  ]);
  const start = cents(before.rows[0].n); const { count, debit, credit } = sums.rows[0];
  return {
    account: a, from: since, to: until, start: (sign * start) / 100, debit, credit, end: (sign * (start + cents(debit) - cents(credit))) / 100,
    rows: list.rows.map(({ run, ...r }) => ({ ...r, balance: (sign * (start + cents(run))) / 100 })), total: count, page: n, pages: Math.max(1, Math.ceil(count / size)),
  };
}

/**
 * Income for each product the company sells. A payment belongs to the system (or service) chosen on its deal; money that came
 * through DRAIS belongs to the product chosen for that connection. Hand-written income has no product.
 */
export async function productIncome(s, { from, to }) {
  const until = isDay(to) ? to : today(); const year = yearStart(until, s.year_start_month);
  const since = isDay(from) ? from : year < s.start_date ? s.start_date : year;
  need(since <= until, 'The first day must come before the last day.');
  const [{ rows }, systems, drais] = await Promise.all([
    query(
      `WITH RECURSIVE tree AS (SELECT id, id AS root FROM gl_entries WHERE about IS NULL UNION ALL SELECT e.id, t.root FROM gl_entries e JOIN tree t ON e.about = t.id)
       SELECT COALESCE(y.id, v.id) AS product_id, COALESCE(y.name, v.name) AS product, l.metadata->>'drais' IS NOT NULL AS drais, a.name AS account, a.code, SUM(g.credit - g.debit)::float AS amount
         FROM gl_lines g JOIN gl_accounts a ON a.id = g.account_id AND a.type = 'income' JOIN gl_entries e ON e.id = g.entry_id JOIN tree t ON t.id = e.id JOIN gl_entries r ON r.id = t.root
         LEFT JOIN ledger l ON r.source = 'ledger:' || l.id LEFT JOIN payments p ON p.id = l.source_id LEFT JOIN deals d ON d.id = p.deal_id LEFT JOIN systems y ON y.id = d.system_id LEFT JOIN services v ON v.id = d.service_id
        WHERE e.entry_date BETWEEN $1 AND $2 GROUP BY 1, 2, 3, 4, 5 HAVING SUM(g.credit - g.debit) <> 0 ORDER BY a.code`, [since, until]),
    optional(`SELECT id, name FROM systems WHERE status <> 'archived' ORDER BY name`),
    optional(`SELECT d.system_id, y.name FROM drais_money_setup d LEFT JOIN systems y ON y.id = d.system_id WHERE d.id = 1`),
  ]);
  const products = new Map(systems.map((y) => [y.id, { id: y.id, name: y.name, amount: 0, parts: [] }]));
  for (const r of rows) {
    const id = r.drais ? drais[0]?.system_id : r.product_id; const name = r.drais ? drais[0]?.name ?? 'DRAIS' : r.product;
    const key = id ?? name ?? ''; if (!products.has(key)) products.set(key, { id: id ?? null, name: name ?? null, amount: 0, parts: [] });
    const p = products.get(key); p.amount = (cents(p.amount) + cents(r.amount)) / 100;
    const part = p.parts.find((x) => x.name === r.account); if (part) part.amount = (cents(part.amount) + cents(r.amount)) / 100; else p.parts.push({ name: r.account, amount: r.amount });
  }
  const list = [...products.values()].sort((a, b) => (a.name === null) - (b.name === null) || b.amount - a.amount || a.name.localeCompare(b.name));
  return { from: since, to: until, products: list, drais: drais[0] ? { id: drais[0].system_id, name: drais[0].name ?? 'DRAIS' } : null, total: list.reduce((n, p) => n + cents(p.amount), 0) / 100 };
}

/** Everything a person should look at. Nothing here is corrected by itself. */
export async function toCheck(s, { noRate }) {
  const since = [s.start_date];
  const [unexplained, late, payments, expenses, payouts, accountsNow, matched] = await Promise.all([
    query(
      `SELECT r.id, r.source, r.entry_date::text AS date, r.description, SUM(l.credit - l.debit)::float AS amount
         FROM gl_entries r JOIN gl_entries e ON e.id = r.id OR (e.about = r.id AND e.kind <> 'reversal')
         JOIN gl_lines l ON l.entry_id = e.id JOIN gl_accounts a ON a.id = l.account_id AND a.role = 'unexplained'
        WHERE r.kind = 'money' AND NOT EXISTS (SELECT 1 FROM gl_entries x WHERE x.about = r.id AND x.kind = 'reversal')
        GROUP BY r.id HAVING SUM(l.credit - l.debit) <> 0 ORDER BY r.entry_date, r.number`),
    query(`SELECT l.id, l.entry_date::text AS date, l.description, l.amount::float, l.currency FROM ledger l WHERE l.entry_date < $1 AND l.created_at > $2 ORDER BY l.entry_date LIMIT 100`, [s.start_date, s.opened_at]),
    query(`SELECT p.id, p.payment_date::text AS date, d.title AS description, p.amount::float, p.currency FROM payments p LEFT JOIN deals d ON d.id = p.deal_id
        WHERE p.status = 'completed' AND p.ledger_entry_id IS NULL AND p.payment_date >= $1 ORDER BY 2 LIMIT 100`, since),
    query(`SELECT id, expense_date::text AS date, description, amount::float, currency FROM expenses WHERE status <> 'void' AND ledger_entry_id IS NULL AND expense_date >= $1 ORDER BY 2 LIMIT 100`, since),
    optional(`SELECT p.id, p.payout_date::text AS date, COALESCE(p.description, p.payout_type) AS description, p.amount::float, p.currency FROM payouts p WHERE p.status IN ('processed', 'completed') AND p.payout_date >= $1 ORDER BY 2 LIMIT 100`, since),
    query(
      `SELECT a.id, a.name, a.currency, COALESCE((SELECT SUM(amount) FROM ledger WHERE account_id = a.id), 0)::float AS jeton,
          COALESCE((SELECT SUM(l.native_amount) FROM gl_lines l JOIN gl_accounts g ON g.id = l.account_id WHERE g.money_account_id = a.id), 0)::float AS books
        FROM accounts a ORDER BY a.name`),
    // A withdrawal from DRAIS and the deposit somebody typed in for it: two halves of one move.
    optional(`SELECT 'ledger:' || r.ledger_id AS a, 'ledger:' || (d.choice->>'ledger') AS b FROM drais_money d JOIN drais_money_rows r ON r.key = d.key AND r.part = 'out' AND NOT r.undone WHERE d.choice->>'kind' = 'matched'`),
  ]);
  const open = new Set(unexplained.rows.map((r) => r.source)); const paired = new Set(matched.filter((m) => open.has(m.a) && open.has(m.b)).flatMap((m) => [m.a, m.b]));
  return {
    unexplained: unexplained.rows.filter((r) => !paired.has(r.source)), noRate: noRate.map((r) => ({ id: r.id, date: r.entry_date, description: r.description, amount: Number(r.amount), currency: r.original_currency && r.original_currency !== 'UGX' ? r.original_currency : r.currency })),
    late: late.rows, notEntered: [...payments.rows.map((r) => ({ ...r, what: 'Payment' })), ...expenses.rows.map((r) => ({ ...r, what: 'Expense' })), ...payouts.map((r) => ({ ...r, what: 'Staff pay' }))],
    differences: accountsNow.rows.filter((a) => cents(a.jeton) !== cents(a.books)),
  };
}

/** What a second person reads before a hand-written entry, its reversal, or the closing of a month. Nothing when it would be refused anyway. */
export async function costOf(what, b) {
  const s = await settings(); if (!s) return null; const link = '/app/finance/books';
  if (what === 'close') {
    const to = monthEnd(s.closed_through ? addDays(s.closed_through, 1) : s.start_date);
    return to < today() ? { kind: 'close', always: true, what: `Accounting of ${to.slice(0, 7)} closed`, amount: 0, details: [['Up to', to]], link } : null;
  }
  const say = (text, lines, more = []) => ({ kind: 'journal', what: text, amount: lines.reduce((n, l) => n + Number(l.debit || 0), 0), details: [...more, ...lines.map((l) => [Number(l.debit) > 0 ? 'Debit' : 'Credit', `${l.name}, UGX ${(Number(l.debit) || Number(l.credit) || 0).toLocaleString('en-US')}`])], link });
  if (what === 'undo') {
    if (!UUID.test(b.id ?? '')) return null;
    const list = (await query(`SELECT e.description, e.entry_date::text AS day, a.name, l.debit::float, l.credit::float FROM gl_entries e JOIN gl_lines l ON l.entry_id = e.id JOIN gl_accounts a ON a.id = l.account_id WHERE e.id = $1 AND e.kind = 'manual' ORDER BY l.id`, [b.id])).rows;
    return list.length ? say(`Reversed in Accounting: ${list[0].description}`, list, [['Written on', list[0].day]]) : null;
  }
  if (!Array.isArray(b.lines) || !b.lines.length || !b.lines.every((l) => UUID.test(l?.account ?? ''))) return null;
  const names = new Map((await query('SELECT id, name FROM gl_accounts WHERE id = ANY($1::uuid[])', [b.lines.map((l) => l.account)])).rows.map((a) => [a.id, a.name]));
  return say(`Written in Accounting: ${String(b.description ?? '').slice(0, 200)}`, b.lines.map((l) => ({ ...l, name: names.get(l.account) ?? 'an account' })), [['Date', b.date]]);
}
