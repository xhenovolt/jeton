import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PAYROLL_SCHEMA, SENDS_SCHEMA } from '../src/lib/payroll/schema.js';
import { dueDay, ends, firstPerson, payOf, payrollEntries, readExtras, readPerson, readSettings, SETTINGS, taxOf, wrongWith } from '../src/lib/payroll/rules.js';
import { slipBody } from '../src/lib/payroll/slip.js';

const person = { ...firstPerson('full_time') };
const pay = (input, p = person, s = SETTINGS, m = '2027-01') => payOf({ extras: [], ...input }, p, s, m);

test('the migration is the schema the program makes', () => assert.ok(readFileSync(new URL('../migrations/1000_payroll.sql', import.meta.url), 'utf8').endsWith(PAYROLL_SCHEMA.trimStart())));
test('the migration for sending is the schema the program makes', () => assert.ok(readFileSync(new URL('../migrations/1001_payroll_sends.sql', import.meta.url), 'utf8').endsWith(SENDS_SCHEMA.trimStart())));
test('PAYE at every edge of the bands', () => {
  for (const [amount, tax] of [[0, 0], [335000, 0], [335001, 0], [410000, 15000], [485000, 33750], [500000, 38250], [1000000, 188250], [10000000, 2888250], [12000000, 3688250]]) assert.equal(taxOf(amount, SETTINGS.payeBands), tax, String(amount));
});
test('an ordinary month', () => {
  const r = pay({ basic: 1000000 });
  assert.deepEqual([r.gross, r.paye, r.nssfWorker, r.nssfCompany, r.net], [1000000, 188250, 50000, 100000, 761750]);
});
test('allowances are taxed, money paid back is not, deductions come off after tax', () => {
  const r = pay({ basic: 400000, extras: [{ name: 'Transport', amount: 100000 }, { name: 'Fuel paid back', amount: 30000, taxed: false }, { name: 'SACCO', amount: 20000, take: true }] });
  assert.deepEqual([r.gross, r.counted, r.paye, r.nssfWorker, r.taken, r.net], [530000, 500000, 38250, 25000, 20000, 446750]);
});
test('local service tax only in its months, and before PAYE', () => {
  const s = { ...SETTINGS, lst: true };
  assert.equal(pay({ basic: 1100000 }, person, s, '2027-01').lst, 0); const r = pay({ basic: 1100000 }, person, s, '2027-07');
  assert.equal(r.lst, 25000); assert.equal(r.paye, taxOf(1075000, s.payeBands));
});
test('other ways to be taxed, and switches', () => {
  assert.equal(pay({ basic: 1000000 }, { ...person, payeMode: 'percent', payePercent: 6 }).paye, 60000); assert.equal(pay({ basic: 1000000 }, firstPerson('contractor')).net, 1000000);
  assert.equal(pay({ basic: 1000000, payeHand: '0' }).paye, 0); assert.equal(pay({ basic: 1000000, payeHand: '' }).paye, 188250);
  const off = pay({ basic: 1000000 }, person, { ...SETTINGS, paye: false, nssf: false }); assert.deepEqual([off.paye, off.nssfWorker, off.nssfCompany, off.net], [0, 0, 0, 1000000]);
});
test('an advance never takes more than there is, and too many deductions stop the approval', () => {
  const r = pay({ basic: 300000, advance: 900000 }); assert.equal(r.net, 0); assert.equal(r.advance, 285000);
  const bad = pay({ basic: 100000, extras: [{ name: 'Fine', amount: 200000, take: true }] }); assert.ok(bad.net < 0);
  assert.equal(wrongWith([{ name: 'A', ...bad }, { name: 'B', gross: 0, net: 0 }, { name: 'C', gross: 1, net: 1 }]).length, 2);
});
test('what is typed is checked', () => {
  for (const b of [{ salary: -1 }, { salary: 'x' }, { payeMode: 'other' }, { payeMode: 'percent', payePercent: '' }, { payWay: 'gold' }, { extras: [{ amount: 5 }] }]) assert.throws(() => readPerson({ payeMode: 'bands', salary: 1, ...b }), JSON.stringify(b));
  assert.deepEqual(readExtras([{ name: ' ', amount: '' }]), []);
  assert.deepEqual(readSettings(SETTINGS), SETTINGS); assert.throws(() => readSettings({ ...SETTINGS, payeBands: [] })); assert.throws(() => readSettings({ ...SETTINGS, payeBands: [{ over: 1, rate: 5 }, { over: 1, rate: 6 }] })); assert.throws(() => readSettings({ ...SETTINGS, nssfWorker: '' }));
});
test('days', () => { assert.equal(ends('2028-02'), '2028-02-29'); assert.equal(dueDay('2027-12'), '2028-01-15'); });
test('Accounting: every pay run balances, and advances go where they belong', () => {
  const run = (o) => ({ id: 'r', month: '2027-01', cost_date: '2027-01-28', gross: 1000000, taken: 20000, paye: 188250, lst: 5000, nssf_worker: 50000, nssf_company: 100000, given: 0, before: 0, loose: 0, net: 736750, ...o });
  for (const o of [{}, { given: 100000, before: 50000, loose: 25000, net: 561750 }]) {
    const e = payrollEntries([run(o)], ({ role }) => role).get('payroll:r'); const sum = (k) => e.lines.reduce((n, l) => n + l[k], 0);
    assert.equal(sum('debit'), sum('credit')); const of = (r) => e.lines.filter((l) => l.account === r).reduce((n, l) => n + l.debit - l.credit, 0);
    assert.equal(of('salaries'), 1080000 - (o.loose ?? 0)); assert.equal(of('nssf'), -150000); assert.equal(of('taxes'), -193250); assert.equal(of('staff_loans'), -(o.given ?? 0) || 0); assert.equal(of('pay_owed'), -(o.net ?? 736750));
  }
  assert.equal(payrollEntries([run({ gross: 0, taken: 0, paye: 0, lst: 0, nssf_worker: 0, nssf_company: 0, net: 0 })], (x) => x.role).size, 0);
});
test('a payslip cannot carry somebody’s markup, and hides most of the account number', () => {
  const x = '<img src=x>'; const html = slipBody({ name: x, month: '2027-01', note: x, basic: 1, extras: [{ name: x, amount: 1 }], paye: 0, nssf_worker: 0, nssf_company: 0, lst: 0, advance: 0, gross: 2, net: 2, pay_state: 'unpaid', person: { position: x, payWay: 'bank', payName: x, payNumber: '1234567890' } });
  assert.ok(!html.includes('<img')); assert.ok(html.includes('ending in 7890') && !html.includes('1234567890'));
});
