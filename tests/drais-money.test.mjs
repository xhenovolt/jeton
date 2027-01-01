import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { markOf, placeOf, rowsFor } from '../src/lib/drais-money/rules.js';
import { DRAIS_MONEY_SCHEMA } from '../src/lib/drais-money/schema.js';
import { entriesFor, smsEntries } from '../src/lib/books/rules.js';

const sum = (rows, account) => rows.filter((r) => r.account === account).reduce((n, r) => n + r.amount, 0);
const sold = { kind: 'online', purpose: 'subscription', amount: 500000, installation: 100000, from: '2027-01-01', to: '2027-12-31', school: 'Hill', text: 'DRAIS Pro' };
const out = { kind: 'out', purpose: 'withdrawal', amount: 200000, charge: 1500, payee: 'Ann', place: 'Bank ...1234', payeeId: 4 };

test('an online subscription: installation once, the plan over its time, the fee as a cost', () => {
  const { rows } = rowsFor(sold, { account: 'marz', charge: 15000 });
  assert.deepEqual(rows.map((r) => [r.part, r.amount, r.role]), [['installation', 100000, 'sales'], ['subscription', 400000, 'subscriptions'], ['fee', -15000, 'charges']]);
  assert.equal(rows[1].from, '2027-01-01'); assert.equal(rows[0].from, null); assert.equal(sum(rows, 'marz'), 485000);
});
test('SMS and machines go to their own income', () => {
  assert.equal(rowsFor({ kind: 'online', purpose: 'sms', amount: 9000 }, { account: 'm' }).rows[0].role, 'sms_income');
  assert.equal(rowsFor({ kind: 'online', purpose: 'machine', amount: 9000 }, { account: 'm' }).rows[0].role, 'sales');
});
test('a payment somebody recorded waits until it is known where the money is', () => {
  const cash = { ...sold, kind: 'recorded', method: 'cash' };
  assert.deepEqual(rowsFor(cash, { account: 'marz' }), { rows: [], waiting: 'in' });
  assert.equal(sum(rowsFor(cash, { account: 'marz', choice: { kind: 'account', account: 'box' } }).rows, 'box'), 500000);
  assert.deepEqual(rowsFor(cash, { account: 'marz', choice: { kind: 'recorded' } }), { rows: [] });
  assert.equal(placeOf(cash).place, 'method:cash'); assert.equal(placeOf(sold), null);
});
test('a withdrawal to our own account is neither income nor expense; its fee is a cost', () => {
  assert.equal(rowsFor(out, { account: 'marz' }).waiting, 'out');
  const { rows } = rowsFor(out, { account: 'marz', choice: { kind: 'account', account: 'bank' } });
  assert.equal(sum(rows, 'marz'), -201500); assert.equal(sum(rows, 'bank'), 200000); assert.ok(rows.slice(0, 2).every((r) => r.transfer && !r.role));
  assert.equal(rowsFor(out, { account: 'marz', choice: { kind: 'spent', role: 'drawings' } }).rows[0].type, 'adjustment');
  assert.equal(placeOf(out).place, 'payee:4');
});
test('staff pay and bills need no question', () => {
  assert.equal(rowsFor({ ...out, purpose: 'salary' }, { account: 'm' }).rows[0].role, 'salaries');
  assert.equal(rowsFor({ ...out, purpose: 'bill', service: 'LIGHT' }, { account: 'm' }).rows[0].role, 'utilities');
});
test('the mark changes only with the money', () => {
  const a = rowsFor(sold, { account: 'm', charge: 5 }).rows; const b = rowsFor({ ...sold, text: 'other words' }, { account: 'm', charge: 5 }).rows;
  assert.equal(markOf(a), markOf(b)); assert.notEqual(markOf(a), markOf(rowsFor(sold, { account: 'm' }).rows)); assert.equal(markOf([]), '[]');
});
test('a known role decides the account, and old records keep their mark', () => {
  const row = { id: 'r', account_id: 'bank', currency: 'UGX', source_id: null, description: 'x', entry_date: '2027-01-05', source_type: 'payment', amount: 10 };
  const go = (r) => [...entriesFor([r], { rates: [], money: (i) => i, account: (x) => x.role }).entries.values()][0];
  assert.equal(go({ ...row, book_role: 'sms_income' }).lines[1].account, 'sms_income'); assert.equal(go(row).lines[1].account, 'sales');
  assert.equal(JSON.parse(go(row).mark)[0].length, 8);
});
test('SMS count once the month is over and the cost is known', () => {
  const months = [{ month: '2027-01', units: 100, cost_each: 27, complete: true }, { month: '2027-02', units: 5, cost_each: null, complete: true }, { month: '2027-03', units: 5, cost_each: 27, complete: false }];
  const e = smsEntries(months, (x) => x.role); assert.deepEqual([...e.keys()], ['drais-sms:2027-01']);
  assert.equal(e.get('drais-sms:2027-01').date, '2027-01-31'); assert.equal(e.get('drais-sms:2027-01').lines[0].debit, 2700);
});
test('the migration is the schema the program makes', () => {
  assert.ok(readFileSync(new URL('../migrations/995_drais_money.sql', import.meta.url), 'utf8').endsWith(DRAIS_MONEY_SCHEMA.trimStart()));
});
