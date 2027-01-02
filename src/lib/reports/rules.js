/** The sums behind the company reports. No database here, so they can be tested alone. */
import { addDays, cents, monthEnd } from '../books/rules.js';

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

/* ---- month by month ---- */

/** rows: [{ month, id, name, type, amount }] of income and expense accounts. One line for each account, with a number for every month. */
export function monthTable(rows, from, to) {
  const months = monthsBetween(from, to); const at = new Map(months.map((m, i) => [m, i])); const lines = new Map(); const sums = months.map((month) => ({ month, income: 0, costs: 0, profit: 0 }));
  for (const r of rows) {
    if (!lines.has(r.id)) lines.set(r.id, { id: r.id, name: r.name, type: r.type, months: months.map(() => 0), total: 0 });
    const l = lines.get(r.id); const i = at.get(r.month); const s = sums[i]; const side = r.type === 'income' ? 'income' : 'costs';
    l.months[i] = plus(l.months[i], r.amount); l.total = plus(l.total, r.amount); s[side] = plus(s[side], r.amount); s.profit = plus(s.income, -s.costs);
  }
  const pick = (type) => [...lines.values()].filter((l) => l.type === type && l.months.some((n) => cents(n)));
  return { months: sums, income: pick('income'), costs: pick('expense') };
}

/* ---- money owed ---- */

const daysFrom = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
/**
 * How old an amount owed is. rows: [{ date, amount }] by date, above zero when more is owed. What is paid settles the oldest first.
 * Anything paid too much waits for the next amount.
 */
export function agesOf(rows, day) {
  const open = []; let ahead = 0;
  for (const r of rows) {
    let n = cents(r.amount);
    if (n > 0) { const used = Math.min(n, ahead); ahead -= used; n -= used; if (n) open.push({ date: r.date, n }); continue; }
    n = -n; while (n && open.length) { const used = Math.min(n, open[0].n); open[0].n -= used; n -= used; if (!open[0].n) open.shift(); } ahead += n;
  }
  const older = (days) => open.filter((o) => daysFrom(o.date, day) > days).reduce((n, o) => n + o.n, 0) / 100;
  return { total: (open.reduce((n, o) => n + o.n, 0) - ahead) / 100, over30: older(30), over90: older(90), oldest: open[0]?.date ?? null };
}

export const LATE = [['none', 'No day agreed'], ['later', 'Not due yet'], ['d30', '1 to 30 days late'], ['d60', '31 to 60 days late'], ['d90', '61 to 90 days late'], ['more', 'More than 90 days late']];
export const lateOf = (due, day) => { if (!due) return 'none'; const n = daysFrom(due, day); return n <= 0 ? 'later' : n <= 30 ? 'd30' : n <= 60 ? 'd60' : n <= 90 ? 'd90' : 'more'; };
/** What is left of a deal, in UGX, at today's rate. A payment in another currency counts at its own rate. Null without a rate. */
export function dealLeft({ total, currency, paid, rate }) {
  if (currency === 'UGX') return plus(total, -paid.reduce((n, p) => plus(n, p.currency === 'UGX' ? p.amount : p.ugx), 0));
  if (!rate) return null;
  const own = paid.reduce((n, p) => n + (p.currency === currency ? Number(p.amount) : Number(p.ugx) / rate), 0); return Math.round((Number(total) - own) * rate);
}
/** What customers owe: open deals of Jeton and, when there is a DRAIS list, the open invoices of schools. */
export function owedOf(deals, schools, day) {
  const rows = [...deals.map((d) => ({ ...d, id: `deal:${d.id}`, deal: d.id })), ...(schools ?? []).flatMap((s) => (s.owes ?? []).map((o) => ({ id: `drais:${o.id}`, who: s.name, what: 'DRAIS invoice', due: o.due, left: o.amount })))]
    .map((r) => ({ ...r, late: lateOf(r.due, day) })).sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999') || b.left - a.left);
  const groups = LATE.map(([id, name]) => { const own = rows.filter((r) => r.late === id); return { id, name, count: own.length, total: own.reduce((n, r) => plus(n, r.left), 0) }; }).filter((g) => g.count);
  return { rows, groups, total: rows.reduce((n, r) => plus(n, r.left), 0), late: rows.filter((r) => !['none', 'later'].includes(r.late)).reduce((n, r) => plus(n, r.left), 0) };
}

/* ---- customers kept and lost ---- */

/**
 * A DRAIS school as a customer. The end date in DRAIS decides until when it is one: staff there can give more time, or stop a school,
 * without an invoice.
 */
export function schoolCustomer(s) {
  const periods = (s.periods ?? []).map((p) => [...p]); const last = periods.reduce((a, p) => (!a || p[1] > a[1] ? p : a), null); let stopped = null;
  if (last && s.endDate) {
    if (['active', 'grace'].includes(s.state) && !s.trial && s.endDate > last[1]) last[1] = s.endDate;
    if (s.state === 'expired' && s.endDate < last[1]) stopped = addDays(s.endDate, 1);
  }
  return { id: `drais:${s.id}`, who: s.name, product: 'drais', periods, paid: s.paid, stopped };
}

/** A customer counts as lost when this many days passed after the paid time without a renewal. */
export const WAIT = 30;
/**
 * customers: [{ id, who, product, periods: [[from, to]], stopped }]. stopped: the day the customer cancelled.
 * Periods that follow each other within WAIT days are one stretch. In every month: at the start + new + back - lost = at the end.
 */
export function keptOf(customers, { day, months = 12 }) {
  const list = monthsBetween(addDays(`${day.slice(0, 7)}-01`, -31 * (months - 1)), day).slice(-months);
  const table = list.map((month) => ({ month, start: 0, fresh: 0, back: 0, renewed: 0, lost: 0, end: 0 })); const at = new Map(table.map((m) => [m.month, m]));
  const gone = []; let waiting = 0; let never = 0;
  for (const c of customers) {
    const stretches = [];
    for (const [from, to] of [...c.periods].sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]))) {
      if (from > day && !stretches.length) continue;
      const s = stretches.at(-1);
      if (s && from <= addDays(s.to, WAIT + 1)) { if (to > s.to) { s.to = to; const m = at.get((from > day ? day : from).slice(0, 7)); if (m) m.renewed += 1; } } else if (from <= day) stretches.push({ from, to });
    }
    if (!stretches.length) { never += 1; continue; }
    stretches.forEach((s, i) => {
      // The first day without the customer. Null: still a customer, or still within the days we wait.
      const stop = c.stopped && i === stretches.length - 1 && c.stopped >= s.from ? c.stopped : null; const out = stop && stop <= day ? stop : addDays(s.to, WAIT) < day ? addDays(s.to, 1) : null;
      const m = at.get(s.from.slice(0, 7)); if (m) m[i ? 'back' : 'fresh'] += 1;
      const l = out && at.get(out.slice(0, 7)); if (l) l.lost += 1;
      for (const x of table) { const first = `${x.month}-01`; const last = monthEnd(first) < day ? monthEnd(first) : day; if (s.from < first && (!out || out >= first)) x.start += 1; if (s.from <= last && (!out || out > last)) x.end += 1; }
      if (i === stretches.length - 1) { if (out) gone.push({ id: c.id, who: c.who, product: c.product, since: out, paid: c.paid ?? null }); else if (s.to < day) waiting += 1; }
    });
  }
  return { months: table, gone: gone.sort((a, b) => b.since.localeCompare(a.since)), waiting, never };
}
