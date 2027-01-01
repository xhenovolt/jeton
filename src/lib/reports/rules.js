/** The sums behind the company reports. No database here, so they can be tested alone. */
import { cents } from '../books/rules.js';

const plus = (a, b) => (cents(a) + cents(b)) / 100;

/* ---- profit for each product ---- */

/** Which product a cost is for: what somebody chose for it, what came with it from DRAIS, the choice for its kind, otherwise shared (null). */
export function productOf(cost, chosen, drais, known) {
  // A product that was removed since counts as no choice.
  const pick = (what) => (chosen.has(what) && (chosen.get(what) === null || known.has(chosen.get(what))) ? { product: chosen.get(what), by: what.startsWith('kind:') ? 'kind' : 'hand' } : null);
  return pick(cost.key) ?? (cost.drais && drais ? { product: drais, by: 'drais' } : null) ?? pick(`kind:${cost.account}`) ?? { product: null, by: null };
}

/** incomes: [{ id, name, amount }], id null for income without a product. costs: [{ product, amount }]. The profit adds up to the income statement. */
export function profitOf(incomes, costs) {
  const list = incomes.filter((p) => p.id != null).map((p) => ({ id: p.id, name: p.name, income: p.amount, costs: 0 }));
  const by = new Map(list.map((p) => [p.id, p])); let shared = 0;
  for (const c of costs) { const p = by.get(c.product); if (p) p.costs = plus(p.costs, c.amount); else shared = plus(shared, c.amount); }
  const loose = incomes.filter((p) => p.id == null).reduce((n, p) => plus(n, p.amount), 0);
  const income = incomes.reduce((n, p) => plus(n, p.amount), 0); const spent = costs.reduce((n, c) => plus(n, c.amount), 0);
  return { products: list.map((p) => ({ ...p, profit: plus(p.income, -p.costs) })), loose, shared, income, costs: spent, profit: plus(income, -spent) };
}

/** Shared costs divided over the products by what each brought in. Whole shillings; the last one takes the rest. Null when no product has income. */
export function divide(shared, products) {
  const earning = products.filter((p) => p.income > 0); const total = earning.reduce((n, p) => n + p.income, 0);
  if (!total) return null;
  let left = shared; const parts = new Map();
  earning.forEach((p, i) => { const part = i === earning.length - 1 ? left : Math.round((shared * p.income) / total); parts.set(p.id, part); left = plus(left, -part); });
  return parts;
}

/* ---- cash flow ---- */

export const GROUPS = [['customers', 'From customers'], ['running', 'Running the company'], ['things', 'Equipment and other things owned'], ['owners', 'Owners and loans'], ['unknown', 'Not explained yet']];
const GROUP = { receivable: 'customers', advance: 'customers', equipment: 'things', staff_loans: 'running', sms_ahead: 'running', payable: 'running', taxes: 'running', nssf: 'running', pay_owed: 'running', unexplained: 'unknown' };
const BY_TYPE = { income: 'customers', expense: 'running', asset: 'things', liability: 'owners', equity: 'owners' };
/** An amount owed is named for what paying it means. */
const PAID = { receivable: 'Customers paying what they owed', payable: 'Suppliers', taxes: 'Taxes', nssf: 'NSSF', pay_owed: 'Salaries', staff_loans: 'Advances and loans to staff', sms_ahead: 'SMS bought', capital: 'Share capital', dividends_owed: 'Dividends', dividends: 'Dividends' };
export const groupOf = ({ role, type }) => GROUP[role] ?? BY_TYPE[type];

/** Every month from..to as 'YYYY-MM'. */
export function monthsBetween(from, to) {
  const out = []; let y = +from.slice(0, 4); let m = +from.slice(5, 7);
  for (;;) { const k = `${y}-${String(m).padStart(2, '0')}`; if (k > to.slice(0, 7)) return out; out.push(k); m += 1; if (m > 12) { m = 1; y += 1; } }
}

/**
 * rows: [{ month, role, type, name, amount }], amount above zero for money that came in. Money moved between our own accounts is not among them.
 * In each month a line counts as in or out by its own sum, so a refund lowers what customers paid.
 */
export function cashOf(rows, { opening, from, to }) {
  const months = monthsBetween(from, to); const at = new Map(months.map((m, i) => [m, i])); const lines = new Map();
  for (const r of rows) {
    const name = PAID[r.role] ?? r.name; const group = groupOf(r); const key = `${group}:${name}`; // salaries paid from two accounts are one line
    if (!lines.has(key)) lines.set(key, { group, name, months: months.map(() => 0), total: 0 });
    const l = lines.get(key); const i = at.get(r.month); if (i == null) continue;
    l.months[i] = plus(l.months[i], r.amount); l.total = plus(l.total, r.amount);
  }
  const all = [...lines.values()].filter((l) => l.months.some((n) => cents(n)));
  let balance = opening;
  const sums = months.map((month, i) => {
    const into = all.reduce((n, l) => plus(n, Math.max(0, l.months[i])), 0); const out = all.reduce((n, l) => plus(n, Math.max(0, -l.months[i])), 0);
    balance = plus(balance, plus(into, -out)); return { month, in: into, out, end: balance };
  });
  const groups = GROUPS.map(([id, name]) => { const own = all.filter((l) => l.group === id).sort((a, b) => b.total - a.total); return { id, name, lines: own, total: own.reduce((n, l) => plus(n, l.total), 0) }; }).filter((g) => g.lines.length);
  return { opening, closing: balance, months: sums, groups };
}

/* ---- recurring income ---- */

/** A price for a number of days, as an amount each month. 30 days is a month, 90 three and 365 twelve. */
export const eachMonth = (price, days) => (days < 25 ? (price * 365) / 12 / days : price / Math.round(days / 30.44));

/**
 * own: subscriptions kept in Jeton [{ id, client, system, plan, price, currency, days, ends }] that run today. schools: the DRAIS list, or null without it.
 * With the DRAIS list, DRAIS subscriptions typed into Jeton are left out, so no school counts twice. rates: { USD: 3700 }.
 */
export function recurringOf(own, schools, rates) {
  const rows = []; const out = { trial: 0, stopped: 0, noPrice: [], noRate: [], twice: 0 };
  for (const s of own) {
    if (schools && s.system === 'drais') { out.twice += 1; continue; }
    const rate = s.currency === 'UGX' ? 1 : rates[s.currency]; const row = { id: s.id, who: s.client, product: s.system, plan: s.plan, ends: s.ends, grace: false };
    if (!rate) { out.noRate.push({ ...row, currency: s.currency }); continue; }
    rows.push({ ...row, month: Math.round(eachMonth(Number(s.price), s.days) * rate) });
  }
  for (const s of schools ?? []) {
    if (s.state === 'expired') { out.stopped += 1; continue; }
    if (s.trial) { out.trial += 1; continue; }
    const row = { id: `drais:${s.id}`, who: s.name, product: 'drais', plan: s.plan, ends: s.endDate, grace: s.state === 'grace' };
    if (s.perMonth == null) out.noPrice.push(row); else rows.push({ ...row, month: s.perMonth });
  }
  rows.sort((a, b) => b.month - a.month || a.who.localeCompare(b.who));
  const products = new Map(); for (const r of rows) { const p = products.get(r.product) ?? { product: r.product, count: 0, month: 0 }; p.count += 1; p.month += r.month; products.set(r.product, p); }
  const month = rows.reduce((n, r) => n + r.month, 0);
  return { rows, ...out, month, year: month * 12, products: [...products.values()].sort((a, b) => b.month - a.month) };
}
