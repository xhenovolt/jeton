/** What a payment in DRAIS would send and to whom, for the second person. DRAIS says who an account belongs to, never the browser. */
import { extractRequestMetadata } from '../audit.js';
import { draisControl } from '../drais-control.js';
import { no } from './rules.js';

const SERVICES = { LIGHT: 'Electricity', NWSC: 'Water', DSTV: 'DStv', GOTV: 'GOtv', airtime: 'Airtime', bundle: 'Data' };
const place = (a) => [a.name, a.accountNumber ? `${a.bankName} ${a.accountNumber}` : a.phone].filter(Boolean).join(', ');

export async function draisCost(b, { params, auth, request }) {
  const route = params.path.join('/'); const base = { kind: 'marzpay', again: false, once: true, amount: b.amount };
  if (route === 'bills') return { ...base, what: `Pay ${SERVICES[b.service] ?? b.service}`, details: [['Number', b.meter], ['Phone', b.phone], ['Area', b.area], ['Package', b.itemCode]], link: '/app/dashboard/drais/control/bills' };
  if (route === 'wallet' && b.custom) return { ...base, what: `Send money to ${b.custom.phone}`, details: [['To', b.custom.phone], ['Name typed', b.custom.name], ['For', b.note]], link: '/app/dashboard/drais/control/money' };
  const r = await draisControl({ path: route, user: { id: auth.userId, name: auth.email }, ip: extractRequestMetadata(request).ip.split(',')[0].trim() }).catch(() => null);
  if (r?.status !== 200) no('Jeton could not ask DRAIS who gets this money, so nothing was sent. Try again in a moment.', 502);
  if (route === 'wallet') {
    const to = r.data.payees?.find((p) => p.id === Number(b.payeeId)); if (!to) return null; // DRAIS refuses it
    return { ...base, what: `Send money to ${to.name}`, details: [['To', place(to)], ['For', b.note]], link: '/app/dashboard/drais/control/money' };
  }
  const person = r.data.staff?.find((p) => p.userId === Number(b.userId)); if (!person) return null;
  const to = b.action === 'send' ? person.accounts?.find((a) => a.id === Number(b.accountId)) : null; if (b.action === 'send' && !to) return null;
  return { ...base, what: b.action === 'send' ? `Pay ${person.name}` : `Add pay for ${person.name}, to withdraw at any time`, details: [['To', to && place(to)], ['For', b.note]], link: '/app/dashboard/drais/control/pay' };
}
