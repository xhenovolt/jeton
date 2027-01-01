/**
 * What each movement of money in DRAIS becomes in Jeton's money records. No database here, so it can be tested alone.
 *
 * A row is { part, account, amount, currency, type, category, role, text, from, to, transfer }. Amount above zero: money in.
 * `role` is the account it belongs to in the books.
 */
const whole = (n) => Math.round(Number(n || 0) * 100) / 100;

/** What a withdrawal that did not go to an account of ours may have paid for. */
export const SPENT = [
  ['salaries', 'Staff pay'], ['software', 'Software and hosting'], ['marketing', 'Marketing'], ['travel', 'Travel'], ['utilities', 'Rent and utilities'],
  ['professional', 'Professional fees'], ['operations', 'Operations'], ['sms_cost', 'SMS bought'], ['other_expense', 'Something else'], ['drawings', 'Taken out by an owner'],
];

/** What one choice is remembered for: a way of paying, or a destination. */
export function placeOf(item) {
  if (item.kind === 'recorded') return { place: `method:${item.method}`, label: item.method };
  if (item.kind === 'out' && item.purpose === 'withdrawal') {
    const label = [item.payee, item.place].filter(Boolean).join(', ') || 'Destination not named';
    return { place: item.payeeId ? `payee:${item.payeeId}` : `to:${label.toLowerCase()}`, label };
  }
  return null;
}

/**
 * Returns { rows } when it is clear what happened, or { rows: [], waiting } when a person must say where the money is.
 * choice: { kind: 'account', account } | { kind: 'spent', role } | { kind: 'matched', ledger } | { kind: 'recorded' }
 */
export function rowsFor(item, { account, choice = null, charge = null }) {
  const amount = whole(item.amount); const currency = item.currency ?? 'UGX'; const who = item.school ?? (item.schoolId ? `School ${item.schoolId}` : null);
  const text = [item.text, who].filter(Boolean).join(': ') || 'DRAIS';
  const row = (part, value, type, category, role, more = {}) => ({ part, account, amount: whole(value), currency, type, category, role, text, from: null, to: null, transfer: false, ...more });
  const fee = (n) => (whole(n) > 0 ? [row('fee', -n, 'expense', 'charges', 'charges', { text: `MarzPay fee: ${text}` })] : []);
  const income = (into) => {
    if (item.purpose === 'sms') return [row('sms', amount, 'payment', 'sms', 'sms_income', { account: into })];
    if (item.purpose !== 'subscription') return [row('sale', amount, 'payment', item.purpose === 'machine' ? 'machine fee' : 'revenue', 'sales', { account: into })];
    const first = Math.min(amount, whole(item.installation)); const rest = whole(amount - first);
    return [
      ...(first > 0 ? [row('installation', first, 'payment', 'installation', 'sales', { account: into, text: `Installation, ${text}` })] : []),
      ...(rest > 0 ? [row('subscription', rest, 'payment', 'subscription', 'subscriptions', { account: into, from: item.from, to: item.to })] : []),
    ];
  };

  if (item.kind === 'online') return { rows: [...income(account), ...fee(charge)] };
  if (item.kind === 'recorded') {
    if (choice?.kind === 'recorded') return { rows: [] };
    return choice?.kind === 'account' ? { rows: income(choice.account) } : { rows: [], waiting: 'in' };
  }
  const fees = fee(item.charge); const to = item.payee ? `${item.payee}${item.place ? ` (${item.place})` : ''}` : item.place;
  if (item.purpose === 'salary') return { rows: [row('out', -amount, 'expense', 'salaries', 'salaries', { text: `Staff pay: ${to ?? 'no name'}` }), ...fees] };
  if (item.purpose === 'bill' || item.purpose === 'airtime') return { rows: [row('out', -amount, 'expense', 'utilities', 'utilities', { text: [item.service, item.text].filter(Boolean).join(': ') || 'Bill' }), ...fees] };
  const note = `Withdrawn from MarzPay${to ? ` to ${to}` : ''}${item.text ? `: ${item.text}` : ''}`;
  if (choice?.kind === 'account') {
    return { rows: [row('out', -amount, 'transfer_out', 'transfer', null, { text: note, transfer: true }), row('in', amount, 'transfer_in', 'transfer', null, { text: note, transfer: true, account: choice.account }), ...fees] };
  }
  if (choice?.kind === 'spent') return { rows: [row('out', -amount, choice.role === 'drawings' ? 'adjustment' : 'expense', choice.role === 'other_expense' ? 'other' : choice.role.replace('_', ' '), choice.role, { text: note }), ...fees] };
  // The other half was typed in by hand, so both halves meet under "not yet explained" and cancel out there.
  if (choice?.kind === 'matched') return { rows: [row('out', -amount, 'adjustment', 'transfer', 'unexplained', { text: note }), ...fees] };
  return { rows: [], waiting: 'out' };
}

/** Changes when, and only when, the rows would be different. */
export const markOf = (rows) => JSON.stringify(rows.map((r) => [r.part, r.account, r.amount, r.currency, r.type, r.role, r.from, r.to, r.day]));
