import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cashOf, divide, eachMonth, monthsBetween, productOf, profitOf, recurringOf } from '../src/lib/reports/rules.js';
import { COST_PRODUCTS_SCHEMA } from '../src/lib/reports/service.js';

test('the table is the same in the migration and in the code', () => assert.equal(readFileSync(new URL('../migrations/1002_cost_products.sql', import.meta.url), 'utf8').trim(), COST_PRODUCTS_SCHEMA.trim()));

test('which product a cost is for: one choice, then DRAIS, then its kind', () => {
  const known = new Set(['a', 'b', 'd']); const cost = { key: 'expense:1', account: 'x' }; const of = (c, chosen) => productOf(c, new Map(chosen), 'd', known);
  assert.deepEqual(of(cost, []), { product: null, by: null }); assert.deepEqual(of(cost, [['kind:x', 'a']]), { product: 'a', by: 'kind' });
  assert.deepEqual(of({ ...cost, drais: true }, [['kind:x', 'a']]), { product: 'd', by: 'drais' }); assert.deepEqual(of({ ...cost, drais: true }, [['expense:1', null]]), { product: null, by: 'hand' });
  assert.deepEqual(of(cost, [['expense:1', null], ['kind:x', 'a']]), { product: null, by: 'hand' }); assert.deepEqual(of(cost, [['expense:1', 'gone'], ['kind:x', 'b']]), { product: 'b', by: 'kind' });
  assert.equal(productOf({ ...cost, drais: true }, new Map(), null, known).product, null);
});

test('profit adds up whatever is shared, loose or divided', () => {
  const p = profitOf([{ id: 'a', name: 'A', amount: 1000.1 }, { id: 'b', name: 'B', amount: 0 }, { id: null, name: null, amount: 50 }], [{ product: 'a', amount: 300.2 }, { product: 'b', amount: 40 }, { product: null, amount: 100 }]);
  assert.deepEqual([p.products.map((x) => x.profit), p.loose, p.shared, p.income, p.costs, p.profit], [[699.9, -40], 50, 100, 1050.1, 440.2, 609.9]);
  const parts = divide(100, [{ id: 'a', income: 1 }, { id: 'b', income: 1 }, { id: 'c', income: 1 }, { id: 'n', income: 0 }]);
  assert.deepEqual([...parts], [['a', 33], ['b', 33], ['c', 34]]); assert.equal(divide(100, [{ id: 'a', income: 0 }]), null);
});

test('cash flow: groups, refunds and the running balance', () => {
  assert.deepEqual(monthsBetween('2026-11-05', '2027-02-01'), ['2026-11', '2026-12', '2027-01', '2027-02']);
  const row = (month, role, type, amount, name = role) => ({ month, role, type, name, amount });
  const c = cashOf([row('2027-01', 'sales', 'income', 1000), row('2027-01', 'capital', 'equity', 5000), row('2027-01', 'pay_owed', 'liability', -300), row('2027-01', 'salaries', 'expense', -200, 'Salaries'), row('2027-02', 'sales', 'income', -100), row('2027-02', 'loans', 'liability', -50), row('2027-02', null, 'asset', -25, 'Land')], { opening: 10, from: '2027-01-01', to: '2027-02-28' });
  assert.deepEqual(c.months, [{ month: '2027-01', in: 6000, out: 500, end: 5510 }, { month: '2027-02', in: 0, out: 175, end: 5335 }]); assert.equal(c.closing, 5335);
  assert.deepEqual(c.groups.map((g) => [g.id, g.total]), [['customers', 900], ['running', -500], ['things', -25], ['owners', 4950]]); assert.equal(c.groups[1].lines.length, 1);
});

test('recurring income counts nobody twice and says what it leaves out', () => {
  assert.deepEqual([eachMonth(50000, 30), eachMonth(300000, 90), eachMonth(1200000, 365), eachMonth(50000, 31), Math.round(eachMonth(7000, 7))], [50000, 100000, 100000, 50000, 30417]);
  const own = [{ id: 1, client: 'X', system: 'drais', price: 100, currency: 'UGX', days: 30 }, { id: 2, client: 'Y', system: 'xhaira', price: '10', currency: 'USD', days: 30 }, { id: 3, client: 'Z', system: 'xhaira', price: 10, currency: 'EUR', days: 30 }];
  const schools = [{ id: 1, name: 'S1', state: 'active', trial: false, perMonth: 500 }, { id: 2, name: 'S2', state: 'grace', trial: false, perMonth: 300 }, { id: 3, name: 'S3', state: 'active', trial: true, perMonth: 300 }, { id: 4, name: 'S4', state: 'expired', trial: false, perMonth: 300 }, { id: 5, name: 'S5', state: 'active', trial: false, perMonth: null }];
  const r = recurringOf(own, schools, { USD: 3700 });
  assert.deepEqual([r.month, r.year, r.rows.length, r.twice, r.trial, r.stopped, r.noPrice.length, r.noRate.length], [37800, 453600, 3, 1, 1, 1, 1, 1]);
  assert.equal(recurringOf(own, null, {}).month, 100);
});
