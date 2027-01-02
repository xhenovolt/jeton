/** When a payment needs a second person. No database here, so it can be tested alone. */
import { createHash } from 'node:crypto';

export const KINDS = {
  spend: 'Costs, and things bought', transfer: 'Transfers between accounts', adjust: 'Money taken off an account by hand',
  payroll: 'Salaries, advances, PAYE and NSSF recorded as paid', marzpay: 'Money sent through MarzPay', owners: 'Dividends and money paid back to shareholders',
  refund: 'Payments of customers taken back', journal: 'Entries written or reversed by hand in Accounting', close: 'Closing a month in Accounting',
};
/** addUp: several payments of one person and kind within 24 hours count as one. */
export const SETTINGS = { on: false, amount: 1000000, addUp: false, kinds: Object.keys(KINDS) };
/** An approval that is not used in this time has to be asked for again. */
export const DAYS = 7;

export class ApprovalError extends Error { constructor(message, status = 400) { super(message); this.status = status; } }
export const no = (message, status) => { throw new ApprovalError(message, status); };

export function cleanSettings(b) {
  const amount = Number(b?.amount); const kinds = Object.keys(KINDS).filter((k) => Array.isArray(b?.kinds) && b.kinds.includes(k));
  if (!Number.isSafeInteger(amount) || amount < 0) no('Type the amount in whole shillings');
  if (b.on === true && !kinds.length) no('Choose at least one kind of payment');
  return { on: b.on === true, amount, addUp: b.addUp === true, kinds };
}

/** In UGX. The dearer of the currency somebody typed and the currency of the account, so naming a cheap one does not help. Null: no rate is known. */
export function inUgx(amount, currencies, rates) {
  const all = [...new Set(currencies.filter(Boolean))].map((c) => (c === 'UGX' ? 1 : Number(rates.get(c)) || null));
  return all.includes(null) ? null : Math.ceil(Math.abs(amount) * Math.max(...all, 0));
}
export const needsSecond = (s, kind, ugx) => s.on && s.kinds.includes(kind) && (ugx == null || ugx > s.amount);

/** Never part of what was asked, and never stored: proof of who it is, and names the browser makes up. */
const LEFT_OUT = ['password', 'code', 'clientKey', 'seenName'];
const sorted = (v) => (Array.isArray(v) ? v.map(sorted).sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1))
  : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => [k, sorted(v[k])])) : v);
export const withoutProof = (body) => Object.fromEntries(Object.entries(body ?? {}).filter(([k]) => !LEFT_OUT.includes(k)));
/** The same only when everything that matters is the same: who gets it, from where, how much and what for. */
export const markOf = ({ method, path, body, amount, details }) => createHash('sha256').update(JSON.stringify(sorted({ method, path, body: withoutProof(body), amount: String(amount), details }))).digest('hex');

/**
 * What became of an approved payment. Refused: nothing happened, so the approval is still good.
 * Without a clear answer it may have happened, so the approval is over.
 */
export const outcome = (status) => (status < 300 ? 'used' : status < 500 ? 'approved' : 'unclear');

/** Taking out one's own pay is left out: it was approved when it was added. */
export const movesDraisMoney = (route, b) => (route === 'wallet' && b.action === 'withdraw') || (route === 'bills' && b.action === 'pay') || (route === 'pay' && ['add', 'send'].includes(b.action));
