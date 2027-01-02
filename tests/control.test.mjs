import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { HISTORY_SCHEMA, KEPT, SECRET, WATCHED } from '../src/lib/history/schema.js';
import { CONTRACTS, PAY, POINTS, SHARES, TABLES, nameOf } from '../src/lib/history/labels.js';
import { begin, who } from '../src/lib/history/who.js';
import { needsName } from '../src/lib/history/write.js';
import { READY } from '../src/lib/roles/ready.js';
import { PAIRS, findings } from '../src/lib/control-rules.js';
import { SUMS_SCHEMA } from '../src/lib/approvals/schema.js';

const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
test('the tables are the same in the migrations and in the code', () => { assert.equal(read('../migrations/1007_change_history.sql').trim(), HISTORY_SCHEMA.trim()); assert.equal(read('../migrations/1008_payment_sums.sql').trim(), SUMS_SCHEMA.trim()); });

test('everything that is watched has a plain name, and pay and shares are only for some', () => {
  for (const t of [...WATCHED, ...SECRET]) assert.ok(TABLES[t], t);
  for (const t of [...PAY, ...SHARES, ...CONTRACTS, ...Object.values(POINTS)]) assert.ok(TABLES[t], t);
  for (const t of [...WATCHED, ...SECRET].filter((x) => x.startsWith('payroll_'))) assert.ok(PAY.includes(t), t);
  for (const t of [...WATCHED, ...SECRET].filter((x) => x.startsWith('equity_'))) assert.ok(SHARES.includes(t), t);
  assert.ok(!WATCHED.some((t) => SECRET.includes(t) || KEPT.includes(t))); assert.equal(nameOf('permissions', { module: 'finance', action: 'view' }), 'finance view'); assert.equal(nameOf('users', { name: ' ', email: 'x@y' }), 'x@y');
});

test('only a change by a signed-in person to a watched table gets a name', async () => {
  const sql = "UPDATE staff SET phone = '1'"; assert.equal(needsName(sql), false);
  const signIn = async (user) => { const box = begin(new Request('http://x/api/staff?a=1', { method: 'PATCH' })); await null; box.user = user; };
  await Promise.all(['a', 'b'].map(async (u) => { await signIn(u); await new Promise((r) => setTimeout(r, u === 'a' ? 10 : 1)); assert.equal(who().user, u); assert.equal(who().via, 'PATCH /api/staff'); assert.equal(needsName(sql), true);
    for (const yes of ['INSERT INTO "payments" (id) VALUES (1)', 'with x as (select 1) delete from only public.ledger', 'insert into\n  system_settings(key) values (1)']) assert.equal(needsName(yes), true, yes);
    for (const no of ['SELECT * FROM staff', 'UPDATE staff_actions SET a = 1', 'UPDATE user_presence SET last_ping = NOW()', 'INSERT INTO notifications DEFAULT VALUES', null]) assert.equal(needsName(no), false, String(no)); }));
});

test('ready-made roles keep apart what belongs apart', () => {
  assert.equal(new Set(READY.map((r) => r.key)).size, READY.length);
  for (const r of READY) { assert.equal(new Set(r.rights).size, r.rights.length, r.key); for (const p of PAIRS) assert.ok(!(p.a.some((x) => r.rights.includes(x)) && p.b.some((x) => r.rights.includes(x))), `${r.key}: ${p.title}`); assert.ok(!r.rights.some((x) => ['roles.manage', 'users.update', 'staff.assign_any_role', 'database.superadmin'].includes(x)), r.key); }
  const has = (k, m) => READY.find((r) => r.key === k).rights.some((x) => x.startsWith(m)); assert.deepEqual(READY.find((r) => r.key === 'shareholder').rights, ['my_shares.view']);
  for (const [k, m] of [['technical_administrator', 'shareholders.'], ['technical_administrator', 'finance.'], ['technical_administrator', 'payroll.'], ['employee', 'finance.'], ['employee', 'payroll.'], ['support_staff', 'drais.control'], ['finance_administrator', 'systems.'], ['accountant', 'payroll.']]) assert.equal(has(k, m), false, `${k} ${m}`);
});

test('the control check finds what is wrong and stays quiet about the rest', () => {
  const now = new Date('2027-01-10T10:00:00'); const p = (name, rights = [], more = {}) => ({ name, role: 'x', active: true, lastLogin: '2027-01-09', gone: false, rights: new Set(rights), ...more });
  const good = { people: [p('A', [], { role: 'superadmin' }), p('B', [], { role: 'superadmin' }), p('C', ['finance.create'])], approval: { on: true, amount: 5, addUp: true }, books: { start_date: '2026-01-01', closed_through: '2026-12-31' }, watch: { watched: 9, off: 0, open: [] }, now };
  assert.ok(findings(good).every((f) => f.level === 'good'), JSON.stringify(findings(good).filter((f) => f.level !== 'good')));
  const bad = findings({ people: [p('A', [], { role: 'superadmin' }), p('Gone', [], { gone: true }), p('Off', ['roles.manage'], { active: false, gone: true }), p('Old', [], { lastLogin: '2026-01-01' }), p('Both', ['payroll.manage', 'payroll.approve', 'roles.manage'])], approval: { on: true, amount: 5 }, books: { start_date: '2026-01-01' }, watch: { watched: 9, off: 0, open: ['audit_logs'] }, now });
  const by = (t) => bad.find((f) => f.title.includes(t)); assert.deepEqual(by('left').who, ['Gone']); assert.deepEqual(by('not used').who, ['Old']); assert.deepEqual(by('prepare pay runs').who, ['Both']); assert.deepEqual(by('Strong').who, ['Both: change roles and rights']);
  assert.equal(by('for the approver').level, 'bad'); assert.equal(by('Old months').level, 'look'); assert.equal(by('not complete').level, 'bad'); assert.equal(bad[0].level, 'bad');
});

test('every address that gives a role or changes a login asks the guard first', () => {
  const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(new URL(`${e.name}/`, d)) : e.name === 'route.js' ? [new URL(e.name, d)] : [])); const open = [];
  for (const f of walk(new URL('../src/app/api/', import.meta.url))) { const s = readFileSync(f, 'utf8'); if (/INSERT INTO staff_roles|INSERT INTO staff\b|UPDATE staff SET|INSERT INTO role_permissions|DELETE FROM users|UPDATE users SET (role|\$\{updates|status)/.test(s) && !/mayNot|ownRole/.test(s)) open.push(decodeURIComponent(f.pathname.split('/api/')[1])); }
  // repair needs its own right and only links what belongs together; roles/route.js and ready make new roles nobody holds yet.
  assert.deepEqual(open.filter((f) => !['admin/identity/repair/route.js', 'admin/roles/route.js', 'admin/roles/ready/route.js'].includes(f)), []);
});
