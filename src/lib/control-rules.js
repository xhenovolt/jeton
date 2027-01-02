/** What the control check looks for. No database here, so it can be tested alone. */
import { missing } from './people/rules.js';
const QUIET = 90;
/** Two rights that should not be in one hand. Superadmins are left out: they hold everything, so they are counted instead. */
export const PAIRS = [
  { title: 'Record payments and approve them', a: ['finance.create', 'finance.manage', 'finance.ledger_entry', 'expenses.create'], b: ['finance.approve'], why: 'Nobody can approve their own payment, but two people with both rights can approve for each other.' },
  { title: 'Prepare pay runs and approve them', a: ['payroll.manage'], b: ['payroll.approve'], why: 'One person could add somebody to the payroll and approve it alone.' },
  { title: 'Approve pay runs and pay them', a: ['payroll.approve'], b: ['payroll.pay', 'payroll.send'], why: 'Approving and paying is safer with two people.' },
  { title: 'Prepare share changes and approve them', a: ['shareholders.manage'], b: ['shareholders.approve'], why: 'A change of ownership is safer with two people.' },
];
const STRONG = { 'roles.manage': 'change roles and rights', 'staff.assign_any_role': 'give any role', 'users.update': 'change logins', 'users.delete': 'delete logins', 'backups.restore': 'put back a backup' };
const hit = (rights, list) => list.some((r) => rights.has(r));

/** people: [{ name, role, active, lastLogin, gone, rights: Set }] */
export function findings({ people, approval, books, watch, known = [], now = new Date() }) {
  const out = []; const add = (level, title, text, who = [], href = null) => out.push({ level, title, text, who, href });
  const on = people.filter((p) => p.active); const top = on.filter((p) => p.role === 'superadmin'); const rest = on.filter((p) => p.role !== 'superadmin'); const names = (l) => l.map((p) => p.name).sort();
  const gone = on.filter((p) => p.gone);
  if (gone.length) add('bad', 'People who left can still sign in', 'Their staff record is closed, but the login still works. Switch it off.', names(gone), '/app/admin/users'); else add('good', 'Nobody who left can still sign in', 'Every closed staff record has its login switched off.');
  const unknown = known.map((p) => ({ name: p.name, lack: missing(p) })).filter((p) => p.lack.length);
  if (unknown.length) add('look', 'People without a photo or a copy of their ID', 'Add them on the Team page, or on the page of the shareholder.', unknown.map((p) => `${p.name}: ${p.lack.join(', ')}`).sort(), '/app/staff');
  else if (known.length) add('good', 'The company knows who everybody is', 'Every employee and shareholder has a photo and a valid ID copy.');
  const old = on.filter((p) => !p.gone && (!p.lastLogin || now - new Date(p.lastLogin) > QUIET * 864e5));
  if (old.length) add('look', `Logins not used for ${QUIET} days`, 'Switch off what nobody needs. It can be switched on again.', names(old), '/app/admin/users');
  if (top.length > 2) add('look', `${top.length} superadmins`, 'A superadmin can do everything, without a second person. One or two are enough for most companies.', names(top), '/app/admin/users');
  else if (top.length === 1) add('look', 'Only one superadmin', 'If this person loses access, nobody can give it back. A second one, kept for emergencies, helps.', names(top), '/app/admin/users');
  else add('good', `${top.length} superadmins`, 'They can do everything, so keep it this small.', names(top));
  for (const pair of PAIRS) { const both = rest.filter((p) => hit(p.rights, pair.a) && hit(p.rights, pair.b)); if (both.length) add('look', `Can do both: ${pair.title.toLowerCase()}`, pair.why, names(both), '/app/admin/role-permissions'); else add('good', `Separate: ${pair.title.toLowerCase()}`, 'No single person has both rights, apart from superadmins.'); }
  const strong = rest.map((p) => ({ name: p.name, can: Object.entries(STRONG).filter(([r]) => p.rights.has(r)).map(([, t]) => t) })).filter((p) => p.can.length);
  if (strong.length) add('look', 'Strong rights outside the superadmins', 'These rights open the door to others. Check that each person needs them.', strong.map((p) => `${p.name}: ${p.can.join(', ')}`).sort(), '/app/admin/role-permissions');
  const second = on.filter((p) => p.role === 'superadmin' || p.rights.has('finance.approve'));
  if (!approval.on) add('look', 'Large payments need no second person', 'The approval limit is switched off. You can switch it on whenever you want.', [], '/app/settings/approvals');
  else if (second.length < 2) add('bad', 'Nobody can approve a large payment for the approver', 'The approval limit is on, but only one person can approve, and nobody can approve their own.', names(second), '/app/settings/approvals');
  else add('good', 'Large payments need a second person', `Above UGX ${approval.amount.toLocaleString('en-US')}. ${approval.addUp ? 'Smaller payments of one day are added up.' : 'Smaller payments are not added up.'}`, [], '/app/settings/approvals');
  if (!books) add('look', 'Accounting has not started', 'Without it nobody sees when the money and the records disagree.', [], '/app/finance/books');
  else { const first = new Date(now.getFullYear(), now.getMonth() - 2, 1); const from = new Date(`${books.closed_through ?? books.start_date}T00:00:00`); if (from < first) add('look', 'Old months in Accounting are still open', `${books.closed_through ? `Closed up to ${books.closed_through}.` : 'No month is closed yet.'} An open month can still be changed.`, [], '/app/finance/books'); else add('good', 'Accounting is closed up to date', 'Old months cannot be changed.'); }
  if (watch.open.length || watch.off || !watch.watched) add('bad', 'The change history is not complete', 'Some records are not watched or not protected. Open Audit Logs once, and tell your developer if this stays.', watch.open, '/app/admin/audit-logs');
  else add('good', 'Every important change is written down', `${watch.watched} kinds of records are watched, and audit records cannot be changed or deleted.`, [], '/app/admin/audit-logs');
  const order = { bad: 0, look: 1, good: 2 }; return out.sort((a, b) => order[a.level] - order[b.level]);
}
