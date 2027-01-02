/** The company reports, made from Accounting, the subscriptions and the approved pay runs. Only which product a cost is for is saved here. */
import { query, withTransaction } from '@/lib/db.js';
import { BooksError, accounts, byMonth, productIncome, report, settings, sync } from '@/lib/books/service.js';
import { isDay, today, yearStart } from '@/lib/books/rules.js';
import { agesOf, cashOf, dealLeft, productOf, profitOf } from './rules.js';

/** Same text as migrations/1002_cost_products.sql (a test compares them). */
export const COST_PRODUCTS_SCHEMA = `
-- Which product a cost is for. what: expense:<id>, a money record, entry:<id>, or kind:<account> for a whole kind of cost.
-- product: a system or a service. Empty: shared by all.
CREATE TABLE IF NOT EXISTS cost_products (
  what TEXT PRIMARY KEY,
  product UUID,
  set_by UUID,
  set_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
`;

const need = (ok, message) => { if (!ok) throw new BooksError(message); };
const optional = async (sql, params) => { try { return (await query(sql, params)).rows; } catch (e) { if (['42P01', '42703'].includes(e?.code)) return []; throw e; } };

/** Accounting brought up to date, and the days asked for. This financial year unless somebody chose. */
async function ready({ from, to }) {
  const done = await sync(); if (!done) throw Object.assign(new BooksError('Accounting has not started yet.'), { status: 409 });
  const s = await settings(); const until = isDay(to) ? to : today(); const year = yearStart(until, s.year_start_month); const since = isDay(from) ? from : year;
  const first = since < s.start_date ? s.start_date : since;
  need(first <= until, until < s.start_date ? `Accounting starts on ${s.start_date}.` : 'The first day must come before the last day.');
  return { s, from: first, to: until, noRate: done.noRate.length };
}

/** Every entry with the first one it goes back to. `later` marks income moved between months, which moves no money. */
const TREE = `WITH RECURSIVE tree AS (
    SELECT id, id AS root, kind IN ('spread', 'earned') AS later FROM gl_entries WHERE about IS NULL
    UNION ALL SELECT e.id, t.root, t.later OR e.kind IN ('spread', 'earned') FROM gl_entries e JOIN tree t ON e.about = t.id)`;

/* ---- profit for each product ---- */

const COSTS = `${TREE}
  SELECT COALESCE('expense:' || x.id, r.source, 'entry:' || r.id) AS key, a.id AS account, a.name AS kind, MIN(r.entry_date)::text AS date,
      (ARRAY_AGG(COALESCE(x.description, r.description) ORDER BY r.number DESC))[1] AS text,
      BOOL_OR(r.source LIKE 'drais-sms:%' OR (d.part IS NOT NULL AND d.part <> 'out')) AS drais, SUM(g.debit - g.credit)::float AS amount
    FROM gl_lines g JOIN gl_accounts a ON a.id = g.account_id AND a.type = 'expense' JOIN gl_entries e ON e.id = g.entry_id JOIN tree t ON t.id = e.id JOIN gl_entries r ON r.id = t.root
    LEFT JOIN ledger l ON r.source = 'ledger:' || l.id LEFT JOIN expenses x ON x.id = l.source_id LEFT JOIN %DRAIS% d ON d.ledger_id = l.id
   WHERE e.entry_date BETWEEN $1 AND $2 GROUP BY 1, 2, 3 HAVING SUM(g.debit - g.credit) <> 0 ORDER BY date DESC, key, kind`;

async function costsOf(from, to) {
  try { return (await query(COSTS.replace('%DRAIS%', 'drais_money_rows'), [from, to])).rows; } catch (e) {
    if (e?.code !== '42P01') throw e; // DRAIS payments were never switched on here
    return (await query(COSTS.replace('%DRAIS%', '(SELECT NULL::uuid AS ledger_id, NULL::text AS part)'), [from, to])).rows;
  }
}
const choices = async () => new Map((await optional('SELECT what, product::text FROM cost_products')).map((r) => [r.what, r.product]));

export const PER_PAGE = 50;
async function sides(at) {
  const [income, costs, chosen, kinds] = await Promise.all([productIncome(at.s, at), costsOf(at.from, at.to), choices(), accounts()]);
  // Everything a cost can be for: products with income, systems, services, and DRAIS even where it is not in the list of systems.
  const names = new Map(income.products.filter((p) => p.name !== null).map((p) => [p.id ?? p.name, p.name]));
  for (const v of await optional('SELECT id, name FROM services ORDER BY name')) if (!names.has(v.id)) names.set(v.id, v.name);
  const drais = income.drais ? income.drais.id ?? income.drais.name : null; if (drais && !names.has(drais)) names.set(drais, income.drais.name);
  const list = costs.map((c) => ({ ...c, ...productOf(c, chosen, drais, names) }));
  const incomes = income.products.map((p) => ({ id: p.name === null ? null : p.id ?? p.name, name: p.name, amount: p.amount }));
  for (const id of new Set(list.map((c) => c.product))) if (id && !incomes.some((p) => p.id === id)) incomes.push({ id, name: names.get(id), amount: 0 });
  return { incomes, list, names, chosen, kinds };
}
export async function profit({ from, to, show = 'shared', page = 1 }) {
  const at = await ready({ from, to }); const { incomes, list, names, chosen, kinds } = await sides(at);
  const shown = show === 'all' ? list : list.filter((c) => c.product === (show === 'shared' ? null : show));
  const pages = Math.max(1, Math.ceil(shown.length / PER_PAGE)); const n = Math.min(pages, Math.max(1, Math.floor(Number(page)) || 1));
  return {
    from: at.from, to: at.to, noRate: at.noRate, ...profitOf(incomes, list), offered: [...names].filter(([id]) => id !== names.get(id)).map(([id, name]) => ({ id, name })),
    kinds: kinds.filter((k) => k.type === 'expense' && k.is_active).map((k) => ({ id: k.id, name: k.name, product: names.has(chosen.get(`kind:${k.id}`)) ? chosen.get(`kind:${k.id}`) : null })),
    list: { rows: shown.slice((n - 1) * PER_PAGE, n * PER_PAGE), total: shown.length, page: n, pages },
  };
}

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const WHAT = new RegExp(`^((expense|ledger|payroll|transfer|entry|kind):${UUID}|drais-sms:\\d{4}-\\d{2})$`);
/** Says which product a cost, or a whole kind of cost, is for. 'shared' is an answer too; 'forget' goes back to what it was by itself. */
export async function chooseProduct({ what, product }, userId) {
  need(WHAT.test(what ?? ''), 'Choose a cost.'); const id = ['shared', 'forget'].includes(product) ? null : product;
  need(id === null || new RegExp(`^${UUID}$`).test(id ?? ''), 'Choose a product.');
  if (id) need((await optional('SELECT 1 FROM systems WHERE id = $1', [id])).length || (await optional('SELECT 1 FROM services WHERE id = $1', [id])).length, 'That product is no longer there. Refresh the page.');
  await withTransaction(async (tx) => {
    await tx('SELECT pg_advisory_xact_lock(1002)'); await tx(COST_PRODUCTS_SCHEMA);
    const before = (await tx('SELECT product FROM cost_products WHERE what = $1', [what])).rows[0];
    if (product === 'forget') await tx('DELETE FROM cost_products WHERE what = $1', [what]);
    else await tx(`INSERT INTO cost_products (what, product, set_by) VALUES ($1, $2, $3) ON CONFLICT (what) DO UPDATE SET product = EXCLUDED.product, set_by = EXCLUDED.set_by, set_at = NOW()`, [what, id, userId]);
    await tx(`INSERT INTO audit_logs (user_id, action, entity_type, entity_id, details) VALUES ($1, 'COST_PRODUCT_CHOSEN', 'books', $2, $3)`, [userId, what.match(new RegExp(UUID))?.[0] ?? null, JSON.stringify({ what, from: before ? before.product ?? 'shared' : null, to: product })]);
  });
}

/* ---- the company at a glance ---- */

/** Everything from Accounting: the same sums as the income statement, the balance sheet and the profit by product. */
export async function position(range) {
  const at = await ready(range);
  const [r, months, parts, money, chart] = await Promise.all([
    report(at.s, at), byMonth(at.s, at), sides(at),
    query(`SELECT a.id, a.name, SUM(l.debit - l.credit)::float AS amount FROM gl_lines l JOIN gl_accounts a ON a.id = l.account_id AND a.money_account_id IS NOT NULL JOIN gl_entries e ON e.id = l.entry_id
      WHERE e.entry_date <= $1 GROUP BY a.id HAVING SUM(l.debit - l.credit) <> 0 ORDER BY 3 DESC`, [at.to]), accounts(),
  ]);
  const p = profitOf(parts.incomes, parts.list); const roles = new Map(chart.map((a) => [a.id, a.role])); const sum = (list) => list.reduce((n, x) => n + Math.round(x.amount * 100), 0) / 100;
  return {
    from: at.from, to: at.to, noRate: at.noRate, income: r.income.totalIncome, costs: r.income.totalExpense, profit: r.income.profit, shared: p.shared, own: (Math.round(p.costs * 100) - Math.round(p.shared * 100)) / 100,
    money: money.rows, held: sum(money.rows), owned: r.balance.totalAssets, owes: r.balance.totalLiabilities, owners: r.balance.totalEquity,
    customers: sum(r.balance.assets.filter((a) => roles.get(a.id) === 'receivable')), debts: r.balance.liabilities, staff: sum(r.balance.liabilities.filter((a) => ['pay_owed', 'nssf'].includes(roles.get(a.id)))),
    kept: sum(r.balance.equity.filter((e) => !e.id)), months: months.months,
  };
}

/* ---- money owed ---- */

const RATES = `SELECT DISTINCT ON (from_currency) from_currency AS currency, rate::float FROM exchange_rates WHERE to_currency = 'UGX' AND effective_date::date <= $1 ORDER BY from_currency, effective_date DESC, created_at DESC`;
/** What customers and the company owe today. scope: { clause, params } for the deals (d) somebody may see; null when they may see none. */
export async function owed(_, scope) {
  const day = today(); const started = !!(await sync());
  const [deals, rates, lines, typed] = await Promise.all([
    !scope ? [] : query(
      `SELECT d.id, COALESCE(c.company_name, d.client_name, 'No name') AS who, d.title AS what, COALESCE(d.due_date, d.end_date)::text AS due, d.status, d.total_amount::float AS total, d.currency,
          COALESCE((SELECT jsonb_agg(jsonb_build_object('amount', p.amount, 'currency', p.currency, 'ugx', COALESCE(p.amount_ugx, p.amount))) FROM payments p WHERE p.deal_id = d.id AND p.status = 'completed'), '[]') AS paid
         FROM deals d LEFT JOIN clients c ON c.id = d.client_id WHERE d.status IN ('accepted', 'in_progress', 'completed', 'disputed')${scope.clause}`, scope.params).then((r) => r.rows),
    optional(RATES, [day]),
    // Each amount with what corrected it, on the day it arose.
    !started ? [] : query(`${TREE} SELECT a.id, a.name, a.type, a.role, r.entry_date::text AS date, SUM(g.credit - g.debit)::float AS amount
        FROM gl_lines g JOIN gl_accounts a ON a.id = g.account_id AND (a.type = 'liability' OR a.role = 'receivable') JOIN gl_entries e ON e.id = g.entry_id AND e.entry_date <= $1 JOIN tree t ON t.id = e.id JOIN gl_entries r ON r.id = t.root
       GROUP BY a.id, r.id HAVING SUM(g.credit - g.debit) <> 0 ORDER BY a.code, r.entry_date, r.number`, [day]).then((r) => r.rows),
    optional('SELECT id, name, amount::float, currency FROM liabilities ORDER BY created_at DESC'),
  ]);
  const rate = new Map(rates.map((r) => [r.currency, r.rate])); const open = []; const noRate = [];
  for (const { paid, total, currency, ...d } of deals) { const left = dealLeft({ total, currency: currency || 'UGX', paid, rate: rate.get(currency) }); if (left === null) noRate.push({ ...d, currency }); else if (left > 0) open.push({ ...d, left }); }
  const by = new Map(); for (const l of lines) { if (!by.has(l.id)) by.set(l.id, { id: l.id, name: l.name, role: l.role, rows: [] }); by.get(l.id).rows.push({ date: l.date, amount: l.role === 'receivable' ? -l.amount : l.amount }); }
  const all = [...by.values()].map(({ rows, ...a }) => ({ ...a, ...agesOf(rows, day) })).filter((a) => a.total);
  return { day, started, deals: open, noRate, sees: !!scope, written: all.find((a) => a.role === 'receivable') ?? null, debts: all.filter((a) => !['receivable', 'advance', 'unexplained'].includes(a.role)), ahead: all.find((a) => a.role === 'advance')?.total ?? 0, unexplained: all.find((a) => a.role === 'unexplained')?.total ?? 0, typed };
}

/* ---- cash flow ---- */

/** Money that came in and went out of our own accounts. Opening balances and moves between our accounts are neither. */
export async function cash(range) {
  const at = await ready(range);
  const [rows, before] = await Promise.all([
    query(
      `${TREE} SELECT to_char(e.entry_date, 'YYYY-MM') AS month, a.role, a.type, a.name, SUM(g.credit - g.debit)::float AS amount
        FROM gl_lines g JOIN gl_accounts a ON a.id = g.account_id AND a.money_account_id IS NULL JOIN gl_entries e ON e.id = g.entry_id JOIN tree t ON t.id = e.id AND NOT t.later JOIN gl_entries r ON r.id = t.root
       WHERE e.entry_date BETWEEN $1 AND $2 AND r.kind <> 'opening' AND EXISTS (SELECT 1 FROM gl_lines m JOIN gl_accounts b ON b.id = m.account_id AND b.money_account_id IS NOT NULL WHERE m.entry_id = r.id)
       GROUP BY 1, a.id HAVING SUM(g.credit - g.debit) <> 0 ORDER BY 1, a.code`, [at.from, at.to]),
    query(
      `${TREE} SELECT COALESCE(SUM(g.debit - g.credit), 0)::float AS opening
        FROM gl_lines g JOIN gl_accounts a ON a.id = g.account_id AND a.money_account_id IS NOT NULL JOIN gl_entries e ON e.id = g.entry_id JOIN tree t ON t.id = e.id JOIN gl_entries r ON r.id = t.root
       WHERE e.entry_date < $1 OR (r.kind = 'opening' AND e.entry_date <= $2)`, [at.from, at.to]),
  ]);
  return { from: at.from, to: at.to, noRate: at.noRate, ...cashOf(rows.rows, { opening: before.rows[0].opening, from: at.from, to: at.to }) };
}

/* ---- recurring income ---- */

/** Subscriptions kept in Jeton that run today. The DRAIS ones come from DRAIS, to those who may see them. */
export async function recurring() {
  const day = today();
  const [own, rates, names] = await Promise.all([
    optional(
      `SELECT s.id, c.company_name AS client, LOWER(s.system) AS system, p.name AS plan, y.price::float, y.currency, y.duration_days AS days, s.end_date::text AS ends
         FROM subscriptions s JOIN clients c ON c.id = s.client_id JOIN pricing_plans p ON p.id = s.plan_id JOIN pricing_cycles y ON y.id = s.pricing_cycle_id
        WHERE s.status = 'active' AND s.start_date <= $1 AND s.end_date >= $1`, [day]),
    optional(RATES, [day]),
    optional('SELECT name FROM systems'),
  ]);
  return { day, own, rates: Object.fromEntries(rates.map((r) => [r.currency, r.rate])), names: Object.fromEntries(names.map((n) => [n.name.toLowerCase(), n.name])) };
}

/** Every subscription kept in Jeton with the times it was paid or renewed for. DRAIS sends the same for its schools. */
export async function renewals() {
  const [rows, names] = await Promise.all([
    optional(
      `SELECT s.id, c.company_name AS who, LOWER(s.system) AS product, s.start_date::text AS starts, s.end_date::text AS ends, s.status, (s.cancelled_at AT TIME ZONE 'Africa/Kampala')::date::text AS stopped,
          (SELECT jsonb_agg(jsonb_build_array(h.period_start, h.period_end) ORDER BY h.period_start) FROM subscription_billing_history h WHERE h.subscription_id = s.id AND h.amount > 0 AND h.event_type IN ('payment', 'renewal', 'upgrade', 'downgrade')) AS periods
         FROM subscriptions s JOIN clients c ON c.id = s.client_id WHERE s.status <> 'trial'`),
    optional('SELECT name FROM systems'),
  ]);
  return { day: today(), own: rows.map(({ starts, periods, ...s }) => ({ ...s, stopped: s.status === 'cancelled' ? s.stopped : null, periods: periods ?? [[starts, s.ends]] })), names: Object.fromEntries(names.map((n) => [n.name.toLowerCase(), n.name])) };
}

/* ---- payroll ---- */

/** What approved pay runs cost, month by month. Sums only: nobody's own pay is in it. */
export async function payroll({ from, to }) {
  const until = /^\d{4}-\d{2}$/.test(to ?? '') ? to : today().slice(0, 7); const year = (await settings())?.year_start_month ?? 1;
  const since = /^\d{4}-\d{2}$/.test(from ?? '') ? from : yearStart(`${until}-01`, year).slice(0, 7);
  need(since <= until, 'The first month must come before the last month.');
  const rows = await optional(
    `SELECT r.month, COUNT(DISTINCT COALESCE(l.staff_id, l.id))::int AS people, SUM(l.gross - l.taken)::float AS earned, SUM(l.nssf_company)::float AS nssf_company, SUM(l.nssf_worker)::float AS nssf_worker,
        SUM(l.paye)::float AS paye, SUM(l.lst)::float AS lst, SUM(l.advance)::float AS advance, SUM(l.net)::float AS net, COALESCE(SUM(l.net) FILTER (WHERE l.pay_state <> 'paid'), 0)::float AS open
       FROM payroll_runs r JOIN payroll_lines l ON l.run_id = r.id WHERE r.state = 'approved' AND r.month BETWEEN $1 AND $2 GROUP BY r.month ORDER BY r.month`, [since, until]);
  return { from: since, to: until, months: rows.map((r) => ({ ...r, cost: r.earned + r.nssf_company })) };
}
