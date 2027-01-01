/** The rules of the share register. No database here, so they can be tested alone. */
export class EquityError extends Error { constructor(message, status = 400) { super(message); this.status = status; } }
export const no = (message, status) => { throw new EquityError(message, status); };

export const KINDS = { issue: 'New shares', transfer: 'Transfer', cancel: 'Shares taken back', undo: 'Correction' };
export const STATES = {
  asked: 'Waits for the other shareholder', waiting: 'Waits for approval', approved: 'Approved, not completed', done: 'Completed', refused: 'Refused', withdrawn: 'Withdrawn',
};
export const OPEN = ['asked', 'waiting', 'approved'];
/** Who took the decision outside Jeton. Pressing a button here never stands in for it. */
export const BODIES = { board: 'Board of directors', members: 'Meeting of the shareholders', articles: 'The articles allow it without a decision' };
export const FIRST_OFFER = { offered: 'Offered to the other shareholders first, and they did not take them', given_up: 'The other shareholders gave up that right in writing', not_needed: 'Not needed here' };
export const HOLDER_KINDS = { person: 'Person', company: 'Company or organisation' };
export const VALUE_KINDS = { issue: 'Price of newly issued shares', agreed: 'Price agreed between buyer and seller', inside: 'The company’s own estimate', outside: 'Valued by an independent person' };
/** in, back, dividend and tax move money on an account; before and other only say that it was paid. */
export const MONEY_KINDS = { in: 'Paid to the company', before: 'Paid before Jeton kept records', other: 'Paid with something other than money', back: 'Paid back for shares taken back', dividend: 'Dividend paid', tax: 'Tax on a dividend paid' };
export const PAYS_OUT = ['back', 'dividend', 'tax'];
export const SETTINGS = { second: false, others: false, accounts: false, requests: true };

export const isId = (v) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(String(v ?? ''));
export const isDay = (d) => /^(19|20)\d\d-\d\d-\d\d$/.test(d ?? '') && !Number.isNaN(Date.parse(`${d}T00:00:00Z`)) && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d;
export const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Kampala' }).format(new Date());
export const text = (v, max = 300) => String(v ?? '').trim().slice(0, max);
export const count = (n) => Number(n).toLocaleString('en-US');

/** A day that is not in the future. */
export function pastDay(d, what) { if (!isDay(d)) no(`Choose ${what}`); if (d > today()) no(`${what[0].toUpperCase()}${what.slice(1)} cannot be in the future`); return d; }
/** Shares are whole. */
export function wholeShares(v, what = 'the number of shares') { const n = Number(v); if (!Number.isSafeInteger(n) || n < 1 || n > 1e12) no(`Type ${what} as a whole number above zero`); return n; }
/** An amount in UGX with at most two decimals, or null when nothing was typed. */
export function amountOf(v, what, { zero = true } = {}) {
  if (v === '' || v == null) return null;
  const n = Number(v); if (!Number.isFinite(n) || n < 0 || (!zero && n === 0) || n > 1e13) no(`Type ${what} as a number${zero ? '' : ' above zero'}`);
  return Math.round(n * 100) / 100;
}

export function readClass(b) {
  const name = text(b.name, 80); if (!name) no('Give this kind of share a name, as it is written in the company’s papers');
  const votes = Number(b.votes === '' || b.votes == null ? 1 : b.votes); if (!Number.isFinite(votes) || votes < 0 || votes > 1e6) no('Type the votes of one share as a number');
  return { name, authorised: wholeShares(b.authorised, 'how many of these shares the company may issue'), par: amountOf(b.par, 'the nominal value of one share', { zero: false }), votes, note: text(b.note, 500) };
}
export function readHolder(b) {
  const name = text(b.name, 200); if (!name) no('Type the name of the shareholder'); if (!HOLDER_KINDS[b.kind]) no('Choose whether this is a person or a company');
  const email = text(b.email, 200); if (email && !/^\S+@\S+\.\S+$/.test(email)) no('The email address is not complete');
  if (b.user && !isId(b.user)) no('Choose a login from the list');
  return { name, kind: b.kind, user: b.user || null, details: { email, phone: text(b.phone, 60), address: text(b.address), idNumber: text(b.idNumber, 80), tin: text(b.tin, 40), note: text(b.note, 1000) } };
}
export const readSettings = (b) => Object.fromEntries(Object.keys(SETTINGS).map((k) => [k, b[k] === true]));

/** What somebody wants to change in the register. Undo is made from the change it corrects. */
export function readMove(b) {
  if (!['issue', 'transfer', 'cancel'].includes(b.kind)) no('Choose what changes');
  if (!isId(b.class)) no('Choose the kind of share');
  const from = b.kind === 'issue' ? null : b.from; const to = b.kind === 'cancel' ? null : b.to;
  if (from !== null && !isId(from)) no(b.kind === 'cancel' ? 'Choose whose shares are taken back' : 'Choose who gives the shares'); if (to !== null && !isId(to)) no('Choose who gets the shares');
  if (from && from === to) no('The same shareholder cannot be on both sides');
  return { kind: b.kind, class: b.class, from, to, shares: wholeShares(b.shares), price: amountOf(b.price, 'the price of one share'), note: text(b.note, 500) };
}
export function readDecision(b) {
  if (!BODIES[b.body]) no('Choose who decided this'); const reference = text(b.reference, 200); const on = pastDay(b.on, 'the day of the decision');
  if (!reference) no(b.body === 'articles' ? 'Type which article allows it' : 'Type where the decision is written, such as the number of the minutes or the resolution');
  return { body: b.body, reference, on };
}
export function readFirstOffer(kind, v) { if (kind === 'undo' || kind === 'cancel') return null; if (!FIRST_OFFER[v]) no('Say whether the other shareholders had to be asked first'); return v; }

/* ---- who owns what ---- */

const key = (c, h) => `${c}:${h}`;
/**
 * moves: completed changes [{ class_id, from_id, to_id, shares, on }]. Ownership is never stored; it is always the sum of these.
 * A correction is a change the other way on the same day. Returns Map('class:holder' -> shares).
 */
export function standing(moves, on = '9999') {
  const held = new Map(); const add = (c, h, n) => { if (h) held.set(key(c, h), (held.get(key(c, h)) ?? 0) + n); };
  for (const m of moves) if (m.on <= on) { add(m.class_id, m.from_id, -m.shares); add(m.class_id, m.to_id, m.shares); }
  return held;
}
export const heldBy = (held, classId, holderId) => held.get(key(classId, holderId)) ?? 0;
export const issuedOf = (held, classId) => [...held].reduce((n, [k, v]) => n + (k.startsWith(`${classId}:`) ? v : 0), 0);

/** Null when every day adds up, otherwise { class_id, holder_id, on, shares } for the first day somebody would hold less than nothing. */
export function shortfall(moves) {
  for (const on of [...new Set(moves.map((m) => m.on))].sort()) for (const [k, v] of standing(moves, on)) if (v < 0) { const [class_id, holder_id] = k.split(':'); return { class_id, holder_id, on, shares: -v }; }
  return null;
}

/** The register on one day: classes with what is issued and left, and holders with their part of the shares and of the votes. */
export function registerOf(classes, holders, moves, on) {
  const held = standing(moves, on); const issued = classes.map((c) => issuedOf(held, c.id));
  const all = issued.reduce((a, b) => a + b, 0); const votes = classes.reduce((n, c, i) => n + issued[i] * c.votes, 0);
  const people = holders.map((h) => {
    const parts = classes.map((c) => ({ class_id: c.id, name: c.name, shares: heldBy(held, c.id, h.id), votes: c.votes })).filter((p) => p.shares);
    const shares = parts.reduce((n, p) => n + p.shares, 0); const own = parts.reduce((n, p) => n + p.shares * p.votes, 0);
    return { id: h.id, parts: parts.map((p) => ({ class_id: p.class_id, name: p.name, shares: p.shares, percent: percent(p.shares, issued[classes.findIndex((c) => c.id === p.class_id)]) })), shares, percent: percent(shares, all), votes: percent(own, votes) };
  });
  return { classes: classes.map((c, i) => ({ id: c.id, issued: issued[i], left: c.authorised - issued[i] })), issued: all, holders: people };
}
export const percent = (part, all) => (all > 0 ? (part / all) * 100 : 0);

/* ---- dividends ---- */

export function readDividend(b) {
  if (!isId(b.class)) no('Choose the kind of share'); const each = amountOf(b.each, 'the dividend for one share', { zero: false }); if (each === null) no('Type the dividend for one share');
  const tax = b.tax === '' || b.tax == null ? null : Number(b.tax); if (tax === null) no('Type the tax to keep back in percent, or 0 when there is none'); if (!(tax >= 0 && tax <= 100)) no('The tax must be between 0 and 100 percent');
  const payOn = b.payOn || null; if (payOn && !isDay(payOn)) no('Choose the day it should be paid');
  return { class: b.class, each, tax, heldOn: pastDay(b.heldOn, 'the day that decides who gets it'), payOn, note: text(b.note, 300) };
}
/** Whole shillings for everybody who held shares on the day that decides. */
export function sharesOut({ class_id, each, tax }, held) {
  return [...held].filter(([k, n]) => k.startsWith(`${class_id}:`) && n > 0).map(([k, shares]) => {
    const gross = Math.round(shares * each); const kept = Math.round((gross * tax) / 100);
    return { holder_id: k.split(':')[1], shares, gross, tax: kept, net: gross - kept };
  }).filter((l) => l.gross > 0);
}

/**
 * What a declared dividend does in Accounting: it takes from what belongs to the owners, and is owed until it is paid.
 * It is never a cost. rows: [{ id, name, on, gross, tax }]
 */
export function dividendEntries(rows, account) {
  const out = new Map();
  for (const r of rows) {
    const gross = Number(r.gross); const tax = Number(r.tax); const line = (role, debit, credit) => ({ account: account({ role }), debit, credit });
    const lines = [line('dividends', gross, 0), line('dividends_owed', 0, gross - tax), line('taxes', 0, tax)].filter((l) => l.debit || l.credit);
    if (gross > 0) out.set(`dividend:${r.id}`, { date: r.on, description: `Dividend declared: ${r.name}`, mark: JSON.stringify([r.on, gross, tax]), lines });
  }
  return out;
}

/** What a file really is, by how it starts. Only these may be kept. */
export function fileType(b) {
  if (b.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  return null;
}
