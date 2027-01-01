import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CHART, cents, dueShares, earnedBy, entriesFor, inUgx, problemWith, roleOfCategory, yearStart } from '../src/lib/books/rules.js';
import { BOOKS_SCHEMA } from '../src/lib/books/schema.js';

const rates = [{ currency: 'USD', date: '2026-03-01', rate: '3700' }, { currency: 'USD', date: '2027-02-01', rate: '3800' }];
const row = (o) => ({ id: 'r', account_id: 'bank', currency: 'UGX', source_id: null, description: 'x', entry_date: '2027-01-05', category: null, exchange_rate: null, original_currency: null, ...o });
const made = (...rows) => entriesFor(rows, { rates, money: (id) => id, account: (x) => x.role ?? roleOfCategory(x.category) });
const only = (...rows) => { const { entries } = made(...rows); assert.equal(entries.size, 1); return [...entries.values()][0]; };
const side = (e, k) => e.lines.filter((l) => l[k] > 0).map((l) => `${l.account} ${l[k]}`).join();

test('a sale, an expense and a cancelled expense land on the right sides', () => {
  const sale = only(row({ amount: '1000', source_type: 'payment' }));
  assert.equal(side(sale, 'debit'), 'bank 1000'); assert.equal(side(sale, 'credit'), 'sales 1000');
  const spent = only(row({ amount: '-300', source_type: 'expense', category: 'Salaries' }));
  assert.equal(side(spent, 'debit'), 'salaries 300'); assert.equal(side(spent, 'credit'), 'bank 300');
  const back = only(row({ amount: '300', source_type: 'adjustment', category: 'Salaries', expense_category: 'Salaries' }));
  assert.equal(side(back, 'credit'), 'salaries 300');
});

test('moving money between our own accounts is neither income nor expense', () => {
  const t = only(row({ id: 'o', source_id: 't', source_type: 'transfer_out', amount: '-500' }), row({ id: 'i', account_id: 'cash', source_id: 't', source_type: 'transfer_in', amount: '500' }));
  assert.equal(side(t, 'debit'), 'cash 500'); assert.equal(side(t, 'credit'), 'bank 500');
});

test('changing dollars to shillings keeps one value on both sides', () => {
  const t = only(row({ id: 'o', source_id: 't', source_type: 'transfer_out', amount: '-10', currency: 'USD' }), row({ id: 'i', account_id: 'cash', source_id: 't', source_type: 'transfer_in', amount: '36500' }));
  assert.equal(side(t, 'debit'), 'cash 36500'); assert.equal(side(t, 'credit'), 'bank 36500');
  assert.equal(t.lines.find((l) => l.account === 'bank').native, -10);
});

test('hand adjustments and half transfers wait to be explained', () => {
  assert.equal(side(only(row({ amount: '9', source_type: 'adjustment' })), 'credit'), 'unexplained 9');
  assert.equal(side(only(row({ amount: '9', source_id: 't', source_type: 'transfer_in' })), 'credit'), 'unexplained 9');
});

test('a missing exchange rate is never taken as 1', () => {
  assert.equal(inUgx(row({ amount: '5', currency: 'EUR' }), rates), null);
  assert.equal(inUgx(row({ amount: '5', currency: 'USD' }), rates).ugx, 18500);
  assert.equal(inUgx(row({ amount: '100', original_currency: 'USD', exchange_rate: '1' }), rates).ugx, 370000);
  const { entries, noRate } = made(row({ amount: '5', currency: 'EUR', source_type: 'payment' }));
  assert.equal(entries.size, 0); assert.equal(noRate.length, 1);
});

test('a year paid in advance is earned month by month and adds up exactly', () => {
  const p = { amount: 1000000, earned: 0, from_date: '2027-01-10', to_date: '2028-01-09', earned_to: null };
  assert.deepEqual(dueShares(p, '2027-01-30'), []);
  const two = dueShares(p, '2027-02-28'); assert.deepEqual(two.map((x) => x.date), ['2027-01-31', '2027-02-28']);
  assert.equal(two[0].amount, earnedBy(1000000, p.from_date, p.to_date, '2027-01-31'));
  const all = dueShares(p, '2029-01-01'); assert.equal(all.length, 13); assert.equal(all.reduce((n, x) => n + x.amount, 0), 1000000); assert.equal(all.at(-1).date, '2028-01-09');
  const rest = dueShares({ ...p, earned: two[0].amount + two[1].amount, earned_to: '2027-02-28' }, '2029-01-01');
  assert.equal(rest[0].date, '2027-03-31'); assert.equal(rest.reduce((n, x) => n + x.amount, 0) + two[0].amount + two[1].amount, 1000000);
  assert.equal(dueShares({ ...p, from_date: '2027-01-10', to_date: '2027-01-20' }, '2027-01-25')[0].amount, 1000000);
});

test('hand entries must balance', () => {
  const l = (account, debit, credit) => ({ account, debit, credit });
  assert.equal(problemWith([l('a', 10, 0), l('b', 0, 10)]), null);
  assert.match(problemWith([l('a', 10, 0), l('b', 0, 9)]), /differ by UGX 1/);
  assert.ok(problemWith([l('a', 10, 10), l('b', 0, 0)])); assert.ok(problemWith([l('a', -5, 0), l('b', 0, -5)])); assert.ok(problemWith([l('a', NaN, 0), l('b', 0, 10)])); assert.ok(problemWith([]));
});

test('spending categories and financial years', () => {
  for (const [c, r] of [['Salaries', 'salaries'], ['Hardware', 'equipment'], ['Infrastructure', 'software'], ['current repairs', 'other_expense'], ['', 'other_expense'], ['Bank charges', 'charges']]) assert.equal(roleOfCategory(c), r, c);
  assert.equal(yearStart('2027-06-30', 7), '2026-07-01'); assert.equal(yearStart('2027-07-01', 7), '2027-07-01'); assert.equal(cents('0.1') + cents('0.2'), 30);
  assert.equal(new Set(CHART.map((a) => a.role)).size, CHART.length);
});

test('the migration and the tables Jeton makes itself are the same', () => {
  const sql = readFileSync(new URL('../migrations/993_proper_books.sql', import.meta.url), 'utf8');
  assert.ok(sql.endsWith(BOOKS_SCHEMA));
});
