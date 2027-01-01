/**
 * The company's double-entry books. They are made from the money records that Jeton already keeps
 * (ledger, expenses, transfers), so nobody types anything twice. Reading the books first brings
 * them up to date: new records are posted, and changed or deleted ones are reversed, never erased.
 */
import { randomUUID } from 'node:crypto';
import { query, withTransaction } from '@/lib/db.js';
import { BOOKS_SCHEMA } from './schema.js';
import { CHART, addDays, cents, dueShares, entriesFor, isDay, monthEnd, pair, problemWith, rateOn, roleOfCategory, tidy, today, yearStart } from './rules.js';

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
  const [{ rows }, rates, items] = await Promise.all([
    query(`${ROWS} WHERE l.entry_date >= $1 ORDER BY l.entry_date, l.created_at, l.id`, [s.start_date]), ratesNow(), optional(`SELECT id, financial_class FROM items`),
  ]);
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
    const wanted = entriesFor(rows, { rates, money: (id) => banks.get(id), account: (x) => (x.role ? byRole[x.role] : chosen.get(x.category) ?? byRole[roleOfCategory(x.category)]) });
    // A record saved between reading the rows and taking the lock is simply posted next time; one that
    // somebody else already posted must not be reversed because our list is older.
    const live = new Set((await tx(`SELECT 'ledger:' || id AS k FROM ledger UNION SELECT 'transfer:' || source_id FROM ledger WHERE source_type LIKE 'transfer%' AND source_id IS NOT NULL`)).rows.map((r) => r.k));
    const w = writer(tx, now, null); const keep = []; const gone = [];
    for (const [key, old] of have) {
      const want = wanted.entries.get(key);
      if (want ? want.mark === old.mark : live.has(key) && !rows.some((r) => key.endsWith(r.id) || key.endsWith(r.source_id))) continue;
      await reverse(tx, w, await family(tx, old.entry_id), want ? 'Changed' : 'Removed');
      if (!want) gone.push(key);
    }
    for (const [key, e] of wanted.entries) {
      if (have.get(key)?.mark === e.mark) continue;
      keep.push({ key, mark: e.mark, entry_id: w.add({ date: e.date, description: e.description, kind: 'money', source: key, lines: e.lines }) });
    }
    await w.save();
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
  need(isDay(date), 'Choose the date the books start.');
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
  need(isDay(start) && start.endsWith('-01'), 'The books must start on the first day of a month.');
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
      need(rowCount, 'Somebody else has just opened the books. Refresh the page.');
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
      need(rate, `There is no exchange rate for ${a.currency} on ${start}. Add one under Settings, then open the books.`);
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
  need(!a.money_account_id, `${a.name} holds real money. Record money going in or out under Finance, and the books follow by themselves.`);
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
    need(date >= s.start_date, `The books start on ${s.start_date}.`);
    need(!s.closed_through || date > s.closed_through, `The books are closed up to ${s.closed_through}.`);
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
  need(e.kind === 'manual', 'This entry follows a money record. Correct it under Finance, and the books follow by themselves.');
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
  const trial = rows.filter((r) => cents(r.total)).map((r) => ({ id: r.id, code: r.code, name: r.name, debit: r.total > 0 ? r.total : 0, credit: r.total < 0 ? -r.total : 0 }));
  return {
    from: since, to: until,
    income: { income, expense, totalIncome: sum(income), totalExpense: sum(expense), profit: (cents(sum(income)) - cents(sum(expense))) / 100 },
    balance: { assets, liabilities, equity, totalAssets: sum(assets), totalLiabilities: sum(liabilities), totalEquity: sum(equity) },
    trial: { rows: trial, debit: trial.reduce((n, r) => n + cents(r.debit), 0) / 100, credit: trial.reduce((n, r) => n + cents(r.credit), 0) / 100 },
  };
}

/** Everything a person should look at. Nothing here is corrected by itself. */
export async function toCheck(s, { noRate }) {
  const since = [s.start_date];
  const [unexplained, late, payments, expenses, payouts, accountsNow] = await Promise.all([
    query(
      `SELECT r.id, r.entry_date::text AS date, r.description, SUM(l.credit - l.debit)::float AS amount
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
  ]);
  return {
    unexplained: unexplained.rows, noRate: noRate.map((r) => ({ id: r.id, date: r.entry_date, description: r.description, amount: Number(r.amount), currency: r.original_currency && r.original_currency !== 'UGX' ? r.original_currency : r.currency })),
    late: late.rows, notEntered: [...payments.rows.map((r) => ({ ...r, what: 'Payment' })), ...expenses.rows.map((r) => ({ ...r, what: 'Expense' })), ...payouts.map((r) => ({ ...r, what: 'Staff pay' }))],
    differences: accountsNow.rows.filter((a) => cents(a.jeton) !== cents(a.books)),
  };
}
