/** What a payment of Payroll would cost, for the second person. Names stay in Payroll: not everybody who approves may see salaries. */
import { query } from '../db.js';
import { DUES, monthName } from '../payroll/rules.js';
import { isId } from '../payroll/service.js';

const people = (n) => `${n} ${n === 1 ? 'person' : 'people'}`; const rows = async (sql, p) => (await query(sql, p)).rows;
const common = (b) => [['Date', b.date], ['Reference', b.reference]];

export async function salariesCost(run, b) {
  if (!isId(run) || !Array.isArray(b.ids) || !b.ids.length || !b.ids.every(isId)) return null;
  const r = (await rows(`SELECT r.month, COUNT(*)::int AS n, SUM(l.net)::float AS amount FROM payroll_lines l JOIN payroll_runs r ON r.id = l.run_id WHERE r.id = $1 AND r.state = 'approved' AND l.id = ANY($2::uuid[]) GROUP BY r.month`, [run, b.ids]))[0];
  return r && { kind: 'payroll', what: `Salaries for ${monthName(r.month)}, ${people(r.n)}`, amount: r.amount, accounts: [b.account], details: common(b), link: `/app/payroll/${run}` };
}
export const dueCost = (b) => DUES[b.kind] && Number(b.amount) > 0 && { kind: 'payroll', what: `${DUES[b.kind]} for ${monthName(b.month)}`, amount: Math.round(Number(b.amount)), accounts: [b.account], details: common(b), link: '/app/payroll' };
export async function advanceCost(b) {
  const a = isId(b.id) && (await rows(`SELECT a.amount::float AS amount, a.currency, a.reason, s.name FROM salary_advances a LEFT JOIN staff s ON s.id = a.staff_id WHERE a.id = $1 AND a.status = 'approved'`, [b.id]))[0];
  return a && { kind: 'payroll', what: `Salary advance for ${a.name ?? 'somebody'}`, amount: a.amount, currency: a.currency, accounts: [b.account], details: [['For', a.reason], ...common(b)], link: '/app/payroll' };
}
/** The amounts are what the person saw. Sending refuses anything that differs from the pay run. */
export async function sendCost(b) {
  if (!isId(b.run) || !isId(b.wallet) || !Array.isArray(b.people) || !b.people.length) return null;
  const [run, wallet] = await Promise.all([rows('SELECT month FROM payroll_runs WHERE id = $1', [b.run]), rows('SELECT name FROM marzpay_accounts WHERE id = $1', [b.wallet])]); if (!run[0]) return null;
  return { kind: 'marzpay', again: false, what: `Send salaries for ${monthName(run[0].month)} through MarzPay, ${people(b.people.length)}`, amount: b.people.reduce((n, p) => n + Math.abs(Number(p?.amount)), 0), details: [['From', wallet[0]?.name]], link: `/app/payroll/${b.run}` };
}
