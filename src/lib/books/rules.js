/**
 * How money records become balanced entries. No database here, so it can be tested alone.
 *
 * Money in the books is in UGX. A line is { account, debit, credit }: money coming into an
 * account of ours is a debit, and where it came from is the credit.
 */

/** The accounts the books start with. `role` is how the code finds one; names may be changed. */
export const CHART = [
  ['1100', 'Customers owe us', 'asset', 'receivable'],
  ['1200', 'Equipment', 'asset', 'equipment'],
  ['1300', 'Advances and loans to staff', 'asset', 'staff_loans'],
  ['1400', 'SMS bought ahead', 'asset', 'sms_ahead'],
  ['2000', 'We owe suppliers', 'liability', 'payable'],
  ['2100', 'Paid in advance by customers', 'liability', 'advance'],
  ['2200', 'Loans to repay', 'liability', 'loans'],
  ['2300', 'Taxes to pay', 'liability', 'taxes'],
  ['2310', 'NSSF to pay', 'liability', 'nssf'],
  ['2400', 'Salaries to pay', 'liability', 'pay_owed'],
  ['2500', 'Dividends to pay', 'liability', 'dividends_owed'],
  ['2900', 'Money not yet explained', 'liability', 'unexplained'],
  ['3000', 'Share capital', 'equity', 'capital'],
  ['3100', 'Opening balances', 'equity', 'opening'],
  ['3200', 'Taken out by owners', 'equity', 'drawings'],
  ['3300', 'Dividends declared', 'equity', 'dividends'],
  ['4000', 'Sales and services', 'income', 'sales'],
  ['4100', 'School subscriptions', 'income', 'subscriptions'],
  ['4200', 'SMS sold to schools', 'income', 'sms_income'],
  ['4900', 'Other income', 'income', 'other_income'],
  ['5000', 'Salaries', 'expense', 'salaries'],
  ['5100', 'Software and hosting', 'expense', 'software'],
  ['5200', 'Marketing', 'expense', 'marketing'],
  ['5300', 'Travel', 'expense', 'travel'],
  ['5400', 'Rent and utilities', 'expense', 'utilities'],
  ['5500', 'Professional fees', 'expense', 'professional'],
  ['5600', 'Bank and mobile money charges', 'expense', 'charges'],
  ['5700', 'SMS bought', 'expense', 'sms_cost'],
  ['5800', 'Operations', 'expense', 'operations'],
  ['5900', 'Other expenses', 'expense', 'other_expense'],
].map(([code, name, type, role]) => ({ code, name, type, role }));

const WORDS = [
  [/salar|payroll|wage/, 'salaries'],
  [/\bsms\b/, 'sms_cost'],
  [/software|hosting|infrastructure|domain|cloud|server/, 'software'],
  [/market|advert/, 'marketing'],
  [/travel|transport|fuel/, 'travel'],
  [/\brent\b|utilit|internet|airtime|electric|water/, 'utilities'],
  [/legal|accounting|consult|professional/, 'professional'],
  [/charge|\bfees?\b/, 'charges'],
  [/hardware|equipment|item_acquisition/, 'equipment'],
  [/operation/, 'operations'],
];
export const tidy = (category) => String(category ?? '').trim().toLowerCase();
/** The account a spending category belongs to unless somebody chose another. */
export const roleOfCategory = (category) => WORDS.find(([re]) => re.test(tidy(category)))?.[1] ?? 'other_expense';

export const cents = (n) => Math.round(Number(n) * 100);
const money = (n) => cents(n) / 100;

/** The rate on a day: the latest one that had started by then. Null when nobody has entered one. */
export function rateOn(rates, currency, date) {
  let best = null;
  for (const r of rates) if (r.currency === currency && r.date <= date && Number(r.rate) > 0 && (!best || r.date >= best.date)) best = r;
  return best ? Number(best.rate) : null;
}

/** What a money record is worth in UGX, or null when there is no exchange rate for it. Never assumes 1. */
export function inUgx(row, rates) {
  const amount = Number(row.amount); const own = Number(row.exchange_rate);
  if (row.currency !== 'UGX') {
    const rate = own > 0 && own !== 1 ? own : rateOn(rates, row.currency, row.entry_date);
    return rate ? { ugx: money(amount * rate), rate } : null;
  }
  // Saved as UGX although it was paid in another currency and no rate was known then.
  if (row.original_currency && row.original_currency !== 'UGX' && own === 1) {
    const rate = rateOn(rates, row.original_currency, row.entry_date);
    return rate ? { ugx: money(amount * rate), rate } : null;
  }
  return { ugx: money(amount), rate: 1 };
}

const markOf = (...rows) => JSON.stringify(rows.map((r) => [r.id, String(Number(r.amount)), r.currency, r.original_currency ?? null, r.account_id, r.entry_date, tidy(r.expense_category ?? r.category), r.item_class ?? null, ...(r.book_role ? [r.book_role] : [])]));

/** One entry between two accounts. `amount` above zero: money went into `into`. */
export function pair(into, from, amount, extra = {}) {
  const a = Math.abs(money(amount)); const plus = amount > 0;
  return [
    { account: into, debit: plus ? a : 0, credit: plus ? 0 : a, ...extra },
    { account: from, debit: plus ? 0 : a, credit: plus ? a : 0 },
  ];
}

/** Where the other side of a single money record belongs: a role, or { category } to look up. */
function otherSide(row) {
  if (row.book_role) return { role: row.book_role }; // already known, such as money that came through DRAIS
  const t = row.source_type;
  if (row.expense_category || t === 'expense' || t === 'reversal' || (t === 'adjustment' && tidy(row.category) === 'operations')) {
    if (row.item_class && row.item_class !== 'asset') return { category: 'other' };
    return { category: tidy(row.expense_category ?? row.category) || 'other' };
  }
  if (t === 'payment' || t === 'refund') return { role: 'sales' };
  if (t === 'initial_balance') return { role: 'opening' };
  return { role: 'unexplained' }; // hand adjustments, half a transfer, anything new
}

/**
 * Every money record since the books began, as the entries that should stand for it.
 * money(id) and account(where) give the book accounts. Returns { entries: Map(key -> entry), noRate: [row] }.
 */
export function entriesFor(rows, { rates, money: bank, account }) {
  const entries = new Map(); const noRate = []; const transfers = new Map(); const singles = [];
  for (const r of rows) {
    if (r.source_id && /^transfer_(in|out)$/.test(r.source_type)) transfers.set(r.source_id, [...(transfers.get(r.source_id) ?? []), r]);
    else singles.push(r);
  }
  for (const [id, legs] of transfers) {
    const out = legs.find((r) => Number(r.amount) < 0); const into = legs.find((r) => Number(r.amount) > 0);
    if (legs.length !== 2 || !out || !into) { singles.push(...legs); continue; }
    // One move, one value: the UGX side where there is one, otherwise what left.
    const a = inUgx(out, rates); const b = inUgx(into, rates);
    const value = into.currency === 'UGX' ? b ?? a : a ?? b;
    if (!value) { noRate.push(out); continue; }
    const ugx = Math.abs(value.ugx);
    const [dr] = pair(bank(into.account_id), null, ugx, native(into, ugx));
    const [cr] = pair(bank(out.account_id), null, -ugx, native(out, ugx));
    entries.set(`transfer:${id}`, { date: into.entry_date, description: out.description, mark: markOf(out, into), lines: [dr, cr] });
  }
  for (const r of singles) {
    const v = inUgx(r, rates);
    if (!v) { noRate.push(r); continue; }
    if (!cents(v.ugx)) continue;
    entries.set(`ledger:${r.id}`, { date: r.entry_date, description: r.description, mark: markOf(r), lines: pair(bank(r.account_id), account(otherSide(r)), v.ugx, native(r, v.ugx)) });
  }
  return { entries, noRate };
}
const native = (r, ugx) => ({ native: Number(r.amount), currency: r.currency, rate: Number(r.amount) ? Math.abs(Number(ugx) / Number(r.amount)) : 1 });

/* ---- days ---- */
const DAY = 86400000;
const at = (d) => Date.parse(`${d}T00:00:00Z`);
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
export const isDay = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d ?? '') && !Number.isNaN(at(d)) && iso(at(d)) === d;
export const addDays = (d, n) => iso(at(d) + n * DAY);
export const monthEnd = (d) => iso(Date.UTC(+d.slice(0, 4), +d.slice(5, 7), 0));
export const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Kampala' }).format(new Date());
/** The first day of the financial year that `date` falls in. */
export function yearStart(date, month) {
  const y = +date.slice(0, 4) - (+date.slice(5, 7) < month ? 1 : 0);
  return `${y}-${String(month).padStart(2, '0')}-01`;
}

/** How much of a payment covering from..to has been earned by the end of `date`. Whole shillings; exact on the last day. */
export function earnedBy(amount, from, to, date) {
  if (date < from) return 0;
  if (date >= to) return Number(amount);
  return Math.round((Number(amount) * ((at(date) - at(from)) / DAY + 1)) / ((at(to) - at(from)) / DAY + 1));
}

/** The month ends up to `now` whose share is still to be counted: [{ date, amount }]. */
export function dueShares({ amount, earned, from_date: from, to_date: to, earned_to: done }, now) {
  const shares = []; let sum = Number(earned);
  let end = monthEnd(done ? addDays(done, 1) : from);
  while (sum < Number(amount)) {
    const date = end > to ? to : end;
    if (date > now) break;
    const share = money(earnedBy(amount, from, to, date) - sum);
    shares.push({ date, amount: share }); sum += share;
    if (date === to) break;
    end = monthEnd(addDays(end, 1));
  }
  return shares;
}

/** Hand-written lines: null when right, otherwise what is wrong. */
export function problemWith(lines) {
  if (!Array.isArray(lines) || lines.length < 2) return 'An entry needs at least two lines.';
  let sum = 0;
  for (const l of lines) {
    const d = cents(l.debit || 0); const c = cents(l.credit || 0);
    if (!l.account) return 'Choose an account on every line.';
    if (!(d >= 0 && c >= 0) || (d > 0) === (c > 0)) return 'Each line needs one amount above zero: either in or out.';
    sum += d - c;
  }
  return sum ? `The two sides must be equal. They differ by UGX ${Math.abs(sum / 100).toLocaleString('en-US')}.` : null;
}

/** The months of SMS whose cost can be counted: over, fully known, and with a price. One entry each, on the last day. */
export function smsEntries(months, account) {
  const entries = new Map();
  for (const m of months) {
    const amount = money(Number(m.units) * Number(m.cost_each));
    if (!m.complete || !(amount > 0)) continue;
    entries.set(`drais-sms:${m.month}`, {
      date: monthEnd(`${m.month}-01`), mark: JSON.stringify([Number(m.units), Number(m.cost_each)]),
      description: `SMS sent in ${m.month}: ${Number(m.units).toLocaleString('en-US')} at UGX ${Number(m.cost_each)} each`, lines: pair(account({ role: 'sms_cost' }), account({ role: 'sms_ahead' }), amount),
    });
  }
  return entries;
}
