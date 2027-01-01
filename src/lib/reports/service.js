/** The company reports, made from Accounting, the subscriptions and the approved pay runs. Only which product a cost is for is saved here. */
import { query, withTransaction } from '@/lib/db.js';
import { BooksError, accounts, productIncome, settings, sync } from '@/lib/books/service.js';
import { isDay, today, yearStart } from '@/lib/books/rules.js';
import { cashOf, productOf, profitOf } from './rules.js';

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
export async function profit({ from, to, show = 'shared', page = 1 }) {
  const at = await ready({ from, to });
  const [income, costs, chosen, kinds] = await Promise.all([productIncome(at.s, at), costsOf(at.from, at.to), choices(), accounts()]);
  // Everything a cost can be for: products with income, systems, services, and DRAIS even where it is not in the list of systems.
  const names = new Map(income.products.filter((p) => p.name !== null).map((p) => [p.id ?? p.name, p.name]));
  for (const v of await optional('SELECT id, name FROM services ORDER BY name')) if (!names.has(v.id)) names.set(v.id, v.name);
  const drais = income.drais ? income.drais.id ?? income.drais.name : null; if (drais && !names.has(drais)) names.set(drais, income.drais.name);
  const list = costs.map((c) => ({ ...c, ...productOf(c, chosen, drais, names) }));
  const incomes = income.products.map((p) => ({ id: p.name === null ? null : p.id ?? p.name, name: p.name, amount: p.amount }));
  for (const id of new Set(list.map((c) => c.product))) if (id && !incomes.some((p) => p.id === id)) incomes.push({ id, name: names.get(id), amount: 0 });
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
    optional(`SELECT DISTINCT ON (from_currency) from_currency AS currency, rate::float FROM exchange_rates WHERE to_currency = 'UGX' AND effective_date::date <= $1 ORDER BY from_currency, effective_date DESC, created_at DESC`, [day]),
    optional('SELECT name FROM systems'),
  ]);
  return { day, own, rates: Object.fromEntries(rates.map((r) => [r.currency, r.rate])), names: Object.fromEntries(names.map((n) => [n.name.toLowerCase(), n.name])) };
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
