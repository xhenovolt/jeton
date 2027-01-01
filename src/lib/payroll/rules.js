/**
 * What one person gets for one month, and what the company owes for it. No database here, so it can be tested alone.
 * Every amount is in whole UGX. The rates are only starting values: they are changed under Payroll, Settings.
 */

/** PAYE for residents from 1 July 2026, one month. Each rate counts for the part of the pay above `over`. */
const PAYE = [[335000, 20], [410000, 25], [485000, 30], [10000000, 40]];
/** Local service tax for a whole year, by the pay of one month. */
const LST = [[100000, 5000], [200000, 10000], [300000, 20000], [400000, 30000], [500000, 40000], [600000, 60000], [700000, 70000], [800000, 80000], [900000, 90000], [1000000, 100000]];
export const SETTINGS = {
  paye: true, nssf: true, lst: false, twoPeople: false, marz: false,
  payeBands: PAYE.map(([over, rate]) => ({ over, rate })), nssfWorker: 5, nssfCompany: 10,
  lstBands: LST.map(([over, year]) => ({ over, year })), lstMonths: [7, 8, 9, 10],
};
export const PAYE_MODES = { bands: 'PAYE by the bands', percent: 'A fixed percentage', none: 'No tax' };
export const PAY_WAYS = { bank: 'Bank', mobile: 'Mobile money', cash: 'Cash' };
export const DUES = { paye: 'PAYE', nssf: 'NSSF', lst: 'Local service tax' };

export class PayrollError extends Error { constructor(message, status = 400) { super(message); this.status = status; } }
export const no = (message, status) => { throw new PayrollError(message, status); };
const whole = (v, what, max = 1e10) => { const n = Math.round(Number(v === '' || v == null ? 0 : v)); if (!Number.isFinite(n) || n < 0 || n > max) no(`${what} must be a number of zero or more`); return n; };
const percent = (v, what) => { const n = Number(v); if (v === '' || v == null || !Number.isFinite(n) || n < 0 || n > 100) no(`${what} must be between 0 and 100`); return n; };
export const isMonth = (m) => /^20\d\d-(0[1-9]|1[0-2])$/.test(m ?? '');
export const monthName = (m) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
export const ends = (m) => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5), 0)).toISOString().slice(0, 10);
/** PAYE, NSSF and local service tax are due on the 15th of the next month. */
export const dueDay = (m) => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5), 15)).toISOString().slice(0, 10);

export function readSettings(b) {
  const bands = (list, key, what) => {
    if (!Array.isArray(list) || !list.length || list.length > 20) no(`Keep at least one ${what} band`);
    const out = list.map((x) => ({ over: whole(x.over, `${what}: "above"`), [key]: key === 'rate' ? percent(x.rate, `${what}: the rate`) : whole(x.year, `${what}: the amount`) })).sort((a, z) => a.over - z.over);
    if (new Set(out.map((x) => x.over)).size !== out.length) no(`Two ${what} bands start at the same amount`);
    return out;
  };
  const months = [...new Set((b.lstMonths ?? []).map(Number))].filter((m) => Number.isInteger(m) && m >= 1 && m <= 12).sort((a, z) => a - z);
  if (b.lst && !months.length) no('Choose at least one month for the local service tax');
  return {
    paye: b.paye === true, nssf: b.nssf === true, lst: b.lst === true, twoPeople: b.twoPeople === true, marz: b.marz === true,
    payeBands: bands(b.payeBands, 'rate', 'PAYE'), nssfWorker: percent(b.nssfWorker, 'NSSF from the worker'), nssfCompany: percent(b.nssfCompany, 'NSSF from the company'),
    lstBands: bands(b.lstBands, 'year', 'local service tax'), lstMonths: months,
  };
}

/** Allowances, bonuses, commission, money paid back to the worker, and deductions: [{ name, amount, take, taxed }]. */
export function readExtras(list) {
  if (list != null && !Array.isArray(list)) no('The list of extras is not right');
  return (list ?? []).slice(0, 30).map((x) => {
    const name = String(x?.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 80); const amount = whole(x?.amount, name || 'An extra');
    if (!name && amount) no('Say what each extra amount is for');
    return { name, amount, take: x?.take === true, taxed: x?.take === true ? false : x?.taxed !== false };
  }).filter((x) => x.name);
}

const text = (v, n = 120) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
export function readPerson(b) {
  if (!PAYE_MODES[b.payeMode]) no('Choose how this person is taxed'); if (b.payWay && !PAY_WAYS[b.payWay]) no('Choose how this person is paid');
  return {
    on: b.on !== false, salary: whole(b.salary, 'The salary'), payeMode: b.payeMode, payePercent: b.payeMode === 'percent' ? percent(b.payePercent, 'The percentage') : null,
    nssf: b.nssf === true, lst: b.lst === true, extras: readExtras(b.extras),
    payWay: b.payWay || null, payName: text(b.payName), payNumber: text(b.payNumber, 60), tin: text(b.tin, 30), nssfNumber: text(b.nssfNumber, 40),
  };
}
/** Somebody nobody has set up yet. Contractors, volunteers and the like have no PAYE and NSSF until somebody says so. */
export const firstPerson = (type) => { const own = !['contractor', 'freelancer', 'volunteer', 'consultant'].includes(String(type ?? '').toLowerCase()); return { on: true, payeMode: own ? 'bands' : 'none', payePercent: null, nssf: own, lst: own, extras: [], payWay: null, payName: '', payNumber: '', tin: '', nssfNumber: '' }; };

export const taxOf = (pay, bands) => Math.round(bands.reduce((sum, b, i) => { const top = bands[i + 1]?.over ?? Infinity; return sum + (Math.max(0, Math.min(pay, top) - b.over) * b.rate) / 100; }, 0));
const sum = (list) => list.reduce((n, x) => n + x.amount, 0);

/** input: { basic, extras, advance (wanted), payeHand }. Gives every figure of the payslip. */
export function payOf(input, person, s, month) {
  const basic = whole(input.basic, 'The basic pay'); const extras = readExtras(input.extras);
  const gross = basic + sum(extras.filter((x) => !x.take)); const taken = sum(extras.filter((x) => x.take));
  const counted = basic + sum(extras.filter((x) => !x.take && x.taxed));
  const on = person.nssf && s.nssf; const part = (p) => (on ? Math.round((counted * p) / 100) : 0);
  const months = s.lstMonths; const year = [...s.lstBands].reverse().find((b) => counted > b.over)?.year ?? 0;
  const lst = s.lst && person.lst && months.includes(+month.slice(5)) ? Math.round(year / months.length) : 0;
  const hand = input.payeHand === '' || input.payeHand == null ? null : whole(input.payeHand, 'PAYE');
  const paye = hand ?? (!s.paye || person.payeMode === 'none' ? 0 : person.payeMode === 'percent' ? Math.round((counted * person.payePercent) / 100) : taxOf(Math.max(0, counted - lst), s.payeBands));
  const nssfWorker = part(s.nssfWorker); const before = gross - taken - paye - lst - nssfWorker;
  const advance = Math.min(whole(input.advance, 'The advance'), Math.max(0, before));
  return { basic, extras, payeHand: hand, gross, taken, counted, paye, lst, nssfWorker, nssfCompany: part(s.nssfCompany), advance, net: before - advance };
}

/** What stops a pay run from being approved. */
export const wrongWith = (lines) => lines.filter((l) => l.net < 0 || l.gross <= 0).map((l) => (l.net < 0 ? `${l.name}: more is taken off than they earn.` : `${l.name} has no pay. Fill it in, or take them out.`));

/**
 * The cost of each approved run for Accounting: what people earned is a cost in that month, and everything not yet
 * handed over is owed. Paying it later moves no cost. runs: [{ id, month, cost_date, gross, taken, paye, lst, nssf_worker, nssf_company, net, given, before, loose }]
 * given, before and loose are the advances taken back: paid out in Jeton, handed out before accounting began, and never recorded as money.
 */
export function payrollEntries(runs, account) {
  const entries = new Map();
  for (const r of runs) {
    const n = (k) => Number(r[k] ?? 0); const line = (role, amount) => ({ account: account({ role }), debit: amount > 0 ? amount : 0, credit: amount < 0 ? -amount : 0 });
    const lines = [line('salaries', n('gross') - n('taken') + n('nssf_company') - n('loose')), line('taxes', -(n('paye') + n('lst'))), line('nssf', -(n('nssf_worker') + n('nssf_company'))), line('staff_loans', -n('given')), line('opening', -n('before')), line('pay_owed', -n('net'))].filter((l) => l.debit || l.credit);
    if (lines.length < 2) continue;
    entries.set(`payroll:${r.id}`, { date: r.cost_date, description: `Salaries for ${monthName(r.month)}`, mark: JSON.stringify([r.cost_date, ...lines.map((l) => l.debit - l.credit)]), lines });
  }
  return entries;
}
