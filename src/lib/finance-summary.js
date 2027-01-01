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
    END AS side,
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
