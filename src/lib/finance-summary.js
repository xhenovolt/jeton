/**
 * Income and expenses from the money records, for the dashboard and the reports.
 *
 * The database views v_financial_summary and v_monthly_financials count every plus as income and every
 * minus as an expense, so moving money between two of our own accounts, or typing an opening balance,
 * raised both. They also add dollars to shillings. Same columns here, without those faults.
 * Money with no exchange rate is left out and counted in `unconverted_transactions`.
 */
import { query } from '@/lib/db.js';

const ROWS = `
  SELECT l.entry_date, CASE
      WHEN l.source_type IN ('payment', 'refund') THEN 'income'
      WHEN l.source_type = 'expense' OR e.id IS NOT NULL OR (l.source_type = 'adjustment' AND l.category = 'operations') THEN 'expense'
    END AS side, l.id, l.source_id, l.source_type, l.category, e.category AS expense_category, e.id AS expense_id,
    CASE WHEN l.currency = 'UGX' THEN l.amount ELSE l.amount * COALESCE(NULLIF(NULLIF(l.exchange_rate, 1), 0), (
      SELECT r.rate FROM exchange_rates r WHERE r.from_currency = l.currency AND r.to_currency = 'UGX' AND r.effective_date <= l.entry_date + 1 ORDER BY r.effective_date DESC LIMIT 1)) END AS ugx
  FROM ledger l LEFT JOIN expenses e ON e.id = l.source_id`;

const SUMMARY = `SELECT
    COALESCE(SUM(ugx) FILTER (WHERE side = 'income'), 0) AS total_income,
    COALESCE(-SUM(ugx) FILTER (WHERE side = 'expense'), 0) AS total_expenses,
    COALESCE(SUM(ugx), 0) AS net_position,
    COUNT(*) FILTER (WHERE side = 'income') AS income_transactions,
    COUNT(*) FILTER (WHERE side = 'expense') AS expense_transactions,
    COUNT(*) FILTER (WHERE ugx IS NULL) AS unconverted_transactions,
    COUNT(*) AS total_transactions
  FROM (${ROWS}) t`;

const MONTHLY = `SELECT DATE_TRUNC('month', entry_date)::DATE AS month,
    COALESCE(SUM(ugx) FILTER (WHERE side = 'income'), 0) AS income,
    COALESCE(-SUM(ugx) FILTER (WHERE side = 'expense'), 0) AS expenses,
    COALESCE(SUM(ugx) FILTER (WHERE side IS NOT NULL), 0) AS net,
    COUNT(*) AS transaction_count
  FROM (${ROWS}) t GROUP BY 1 ORDER BY 1 DESC LIMIT 12`;

/** The old view, only for a database without exchange rates. */
const orView = async (sql, view) => { try { return await query(sql); } catch (e) { if (!['42P01', '42703'].includes(e?.code)) throw e; return query(view); } };
export const financialSummary = () => orView(SUMMARY, `SELECT * FROM v_financial_summary`);
export const monthlyFinancials = () => orView(MONTHLY, `SELECT * FROM v_monthly_financials LIMIT 12`);

/* The Revenue, Expenses and Deals tabs of the Reports page. In UGX, from the same records as the totals above. */
const num = (n) => Number(n ?? 0);

/** What customers paid, and how. A refund lowers the total and is not a payment. */
export async function revenueSummary() {
  const { rows } = await query(
    `SELECT COALESCE(p.method, CASE WHEN t.source_id IS NULL THEN 'through_drais' END) AS method, COUNT(*) FILTER (WHERE t.source_type = 'payment' AND t.ugx > 0)::int AS count, COALESCE(SUM(t.ugx), 0) AS total
       FROM (${ROWS}) t LEFT JOIN payments p ON p.id = t.source_id WHERE t.side = 'income' AND t.ugx IS NOT NULL GROUP BY 1 ORDER BY 3 DESC`);
  const total = rows.reduce((n, r) => n + num(r.total), 0); const count = rows.reduce((n, r) => n + r.count, 0);
  return { total_revenue: total, payment_count: count, avg_payment: count ? total / count : 0, by_method: rows.map((r) => ({ ...r, total: num(r.total) })) };
}

/** What was spent, by category. An expense that was corrected or cancelled counts with its correction, once. */
export async function expenseSummary() {
  const { rows } = await query(
    `SELECT category, COUNT(*)::int AS count, SUM(ugx) AS total FROM (
        SELECT LOWER(TRIM(COALESCE(MAX(expense_category), MAX(category)))) AS category, -SUM(ugx) AS ugx FROM (${ROWS}) t WHERE side = 'expense' AND ugx IS NOT NULL GROUP BY COALESCE(expense_id, id)) x
      WHERE ugx <> 0 GROUP BY 1 ORDER BY 3 DESC`);
  const total = rows.reduce((n, r) => n + num(r.total), 0); const count = rows.reduce((n, r) => n + r.count, 0);
  return { total_expenses: total, expense_count: count, avg_expense: count ? total / count : 0, by_category: rows.map((r) => ({ ...r, total: num(r.total) })) };
}

/** Deals at today's exchange rate. One in a currency without a rate is counted but adds nothing; `unconverted` says how many. */
export async function dealSummary(deals) {
  const rates = new Map((await query(`SELECT DISTINCT ON (from_currency) from_currency AS c, rate FROM exchange_rates WHERE to_currency = 'UGX' ORDER BY from_currency, effective_date DESC, created_at DESC`).catch((e) => { if (e?.code === '42P01') return { rows: [] }; throw e; })).rows.map((r) => [r.c, num(r.rate)]));
  const by = new Map(); let value = 0; let paid = 0; let unconverted = 0;
  for (const d of deals) {
    const rate = !d.currency || d.currency === 'UGX' ? 1 : rates.get(d.currency); if (!rate) unconverted += 1;
    const v = num(d.total_amount) * (rate ?? 0); value += v; paid += num(d.paid_amount) * (rate ?? 0);
    const s = by.get(d.status) ?? { status: d.status, count: 0, total_value: 0 }; s.count += 1; s.total_value += v; by.set(d.status, s);
  }
  return { total_deals: deals.length, total_value: value, total_collected: paid, collection_rate: value ? Math.round((paid / value) * 100) : 0, unconverted, by_status: [...by.values()].sort((a, b) => b.total_value - a.total_value) };
}
