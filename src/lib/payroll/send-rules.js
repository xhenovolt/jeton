/** Rules for sending salaries through MarzPay. No database and no network here, so they can be tested alone. */
import { toE164Ug } from '../phone-ug.js';

/** From wallet.wearemarz.com/documentation: what one payment may be, in UGX. */
export const LIMITS = { mobile: [500, 10_000_000], bank: [2_500, Infinity] };
/** Published charges, used when MarzPay does not say what it took: [up to, charge]. */
const PRICES = { mobile: [[50_000, 1_000], [300_000, 1_500], [750_000, 2_800], [Infinity, 5_000]], bank: [[250_000, 5_000], [1_000_000, 7_500], [5_000_000, 10_000], [Infinity, 15_000]] };
export const usualCharge = (way, amount) => PRICES[way].find(([top]) => amount <= top)[1];
/** MarzPay allows a status check of the same payment every 10 seconds. */
export const CHECK_SECONDS = 10;
/** How long a payment MarzPay knows nothing about, or does not finish, may stay open before a person has to look. */
export const LOST_MINUTES = 30; export const SLOW_MINUTES = 24 * 60;
/** States in which the money may still move, or has moved. Nobody can be paid again while one of these is there. */
export const OPEN = ['queued', 'asked', 'sent', 'review'];

const fmt = (n) => Number(n).toLocaleString('en-US');
export const network = (phone) => { const p = /^\+256(\d{2})/.exec(phone ?? '')?.[1]; return ['76', '77', '78', '79'].includes(p) ? 'MTN' : ['70', '74', '75'].includes(p) ? 'Airtel' : 'Mobile money'; };

const flat = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
/** The bank as MarzPay calls it. Only an exact name, code or alias counts: Stanbic and Stanchart are different banks. */
export const findBank = (typed, banks) => { const t = flat(typed); return t ? banks.find((b) => [b.name, b.code, ...b.aliases].some((x) => flat(x) === t))?.name ?? null : null; };

/** Where the money goes: { way, place, number } or { problem }. */
export function whereTo(person, amount, banks) {
  const way = person?.payWay;
  if (way !== 'mobile' && way !== 'bank') return { problem: way === 'cash' ? 'Paid in cash' : 'No phone number or bank account under People' };
  const [least, most] = LIMITS[way];
  if (amount < least) return { problem: `MarzPay sends at least UGX ${fmt(least)} this way` };
  if (amount > most) return { problem: `MarzPay sends at most UGX ${fmt(most)} at once to a phone` };
  if (way === 'mobile') { const number = toE164Ug(person.payNumber); return number ? { way, place: network(number), number } : { problem: 'The phone number under People is not a Ugandan mobile number' }; }
  const number = String(person.payNumber ?? '').replace(/[\s-]/g, '');
  if (!/^[0-9A-Za-z]{5,30}$/.test(number)) return { problem: 'The account number under People is not right' };
  const place = findBank(person.payName, banks);
  return place ? { way, place, number } : { problem: person.payName ? `MarzPay does not know the bank “${person.payName}”. Choose it from the list under People.` : 'No bank under People' };
}
export const toKey = (to) => `${to.way}|${to.place}|${to.number}`;

/** Whether two names can belong to the same person: at least one name in common. */
export function sameName(a, b) {
  const parts = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z]+/).filter((x) => x.length > 2);
  const other = new Set(parts(b)); return parts(a).some((x) => other.has(x));
}

/**
 * What an answer to "send this" means. Only a clear refusal proves that nothing was sent. After a timeout, a server
 * error or an answer without an id the money may be on its way, so the payment stays open and is never sent again.
 */
export function startOutcome({ ok, status, json, uuid }) {
  const code = json?.error_code;
  if (code === 'DUPLICATE_REFERENCE') return 'unknown';
  if (status === 429 || code === 'PROCESSING_TRANSFER_EXISTS') return 'later';
  if (ok && String(json?.status ?? '').toLowerCase() === 'error') return 'refused';
  if (ok) return uuid ? 'started' : 'unknown';
  return status >= 400 && status < 500 && status !== 408 ? 'refused' : 'unknown';
}
/** Refusals that are about our account and not about this person: trying the others would only fail too. */
export const stopsAll = ({ status, json }) => status === 401 || status === 403 || ['INSUFFICIENT_BALANCE', 'ACCOUNT_FROZEN', 'SERVICE_NOT_SUBSCRIBED', 'SERVICE_NOT_AVAILABLE'].includes(json?.error_code);

/** What MarzPay says about a payment, against what we asked for. */
export function judge(p, expected) {
  const s = String(p?.status ?? '').toLowerCase();
  if (s === 'sandbox' || String(p?.mode ?? '').toLowerCase() === 'sandbox') return { kind: 'failed', reason: 'MarzPay is in sandbox mode, so no real money moved.' };
  if (s === 'failed' || s === 'cancelled') return { kind: 'failed', reason: 'MarzPay could not complete it. The money stays in the wallet.' };
  if (s !== 'completed') return { kind: 'wait' };
  if (p.currency !== 'UGX' || p.amount !== expected) return { kind: 'review', reason: `MarzPay says it sent ${p.currency ?? '?'} ${p.amount == null ? '?' : fmt(p.amount)}, not UGX ${fmt(expected)}.` };
  return { kind: 'done' };
}

const money = (m) => (m?.raw == null || !Number.isFinite(Number(m.raw)) ? null : Number(m.raw));
/** In callbacks our reference is in provider_reference, in other answers in reference. So both are kept. */
export function readPayout(body) {
  const root = body?.data ?? body ?? {}; const t = root.transaction ?? {}; const d = root.withdrawal ?? root.disbursement ?? root.send_money ?? {}; const amount = d.amount ?? t.amount;
  return { uuid: t.uuid ?? null, refs: [t.reference, t.provider_reference].filter(Boolean), status: t.status ?? d.status ?? null, mode: d.mode ?? t.mode ?? null, amount: money(amount), currency: amount?.currency ?? null, charge: money(d.charge ?? t.charge) };
}
/** A bank transfer takes no reference of ours and gives its own back. Ours is in the description. */
export function readTransfer(body) {
  const root = body?.data ?? body ?? {}; const t = root.bank_transfer ?? root.transfer ?? root;
  return { uuid: t.reference ?? t.transaction_uuid ?? null, refs: String(t.description ?? '').match(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/gi) ?? [], status: t.status ?? null, mode: t.mode ?? null, amount: money(t.amount), currency: t.amount?.currency ?? null, charge: money(t.charge_amount) };
}
