import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { agesOf, dealLeft, keptOf, lateOf, monthTable, owedOf, schoolCustomer } from '../src/lib/reports/rules.js';
import { BANK_SCHEMA, checkOf } from '../src/lib/books/bank.js';

test('the bank check tables are the same in the migration and in the code', () => assert.equal(readFileSync(new URL('../migrations/1006_bank_checks.sql', import.meta.url), 'utf8').trim(), BANK_SCHEMA.trim()));

test('months add up to the same profit', () => {
  const t = monthTable([{ month: '2027-01', id: 1, name: 'Sales', type: 'income', amount: 100.1 }, { month: '2027-03', id: 1, name: 'Sales', type: 'income', amount: 50 }, { month: '2027-01', id: 2, name: 'Rent', type: 'expense', amount: 30.05 }], '2027-01-01', '2027-03-31');
  assert.deepEqual(t.income[0].months, [100.1, 0, 50]); assert.equal(t.income[0].total, 150.1); assert.deepEqual(t.months[0], { month: '2027-01', income: 100.1, costs: 30.05, profit: 70.05 }); assert.equal(t.months[1].profit, 0);
});

test('what is paid settles the oldest amount first', () => {
  const day = '2027-06-30'; const row = (date, amount) => ({ date, amount });
  assert.deepEqual(agesOf([row('2027-01-01', 100), row('2027-05-15', 50), row('2027-06-20', -120)], day), { total: 30, over30: 30, over90: 0, oldest: '2027-05-15' });
  assert.deepEqual(agesOf([row('2027-01-01', -40), row('2027-01-02', 100)], day), { total: 60, over30: 60, over90: 60, oldest: '2027-01-02' });
  assert.equal(agesOf([row('2027-01-01', 10), row('2027-02-01', -25)], day).total, -15);
});

test('what is left of a deal, in its own money', () => {
  const p = (amount, currency, ugx) => ({ amount, currency, ugx });
  assert.equal(dealLeft({ total: 1000000, currency: 'UGX', paid: [p(100, 'USD', 370000), p(30000, 'UGX', 30000)], rate: undefined }), 600000);
  assert.equal(dealLeft({ total: 1000, currency: 'USD', paid: [p(400, 'USD', 1500000), p(400000, 'UGX', 400000)], rate: 4000 }), 2000000);
  assert.equal(dealLeft({ total: 1000, currency: 'USD', paid: [], rate: undefined }), null);
});

test('money owed by how late it is', () => {
  const day = '2027-03-31'; assert.deepEqual([null, '2027-03-31', '2027-03-30', '2027-03-01', '2027-02-28', '2027-01-30', '2026-12-30'].map((d) => lateOf(d, day)), ['none', 'later', 'd30', 'd30', 'd60', 'd60', 'more']);
  const o = owedOf([{ id: 1, who: 'A', due: null, left: 10 }, { id: 2, who: 'B', due: '2027-04-10', left: 20 }], [{ name: 'S', owes: [{ id: 9, amount: 30, due: '2027-03-01' }] }, { name: 'T' }], day);
  assert.deepEqual([o.total, o.late, o.rows.map((r) => r.id)], [60, 30, ['drais:9', 'deal:2', 'deal:1']]); assert.deepEqual(o.groups.map((g) => g.total), [10, 20, 30]);
});

test('customers kept and lost: every month adds up', () => {
  const day = '2027-06-15'; const c = (id, periods, stopped = null) => ({ id, who: id, product: 'x', periods, stopped });
  const k = keptOf([
    c('old', [['2025-01-01', '2026-12-31'], ['2027-01-01', '2027-12-31']]), // kept, renewed in January
    c('late', [['2026-06-01', '2027-05-31']]), // ended 15 days ago: not lost yet
    c('lost', [['2027-01-10', '2027-02-09']]), // lost from 10 February
    c('back', [['2026-08-01', '2026-10-31'], ['2027-03-05', '2027-09-05']]), // lost in November, back in March
    c('slow', [['2027-01-01', '2027-01-31'], ['2027-02-20', '2027-12-31']]), // paid 20 days late: one stretch
    c('left', [['2026-09-01', '2027-08-31']], '2027-04-20'), c('none', []), c('soon', [['2027-07-01', '2027-07-31']]),
  ], { day });
  assert.equal(k.months.length, 12); assert.equal(k.months[0].month, '2026-07'); assert.equal(k.months.at(-1).month, '2027-06');
  for (const [i, m] of k.months.entries()) { assert.equal(m.start + m.fresh + m.back - m.lost, m.end, m.month); if (i) assert.equal(m.start, k.months[i - 1].end, m.month); }
  const at = (m) => k.months.find((x) => x.month === m); assert.deepEqual([at('2027-01').fresh, at('2027-01').renewed, at('2027-02').lost, at('2027-02').renewed, at('2026-11').lost, at('2027-03').back, at('2027-04').lost], [2, 1, 1, 1, 1, 1, 1]);
  assert.deepEqual(k.gone.map((g) => [g.id, g.since]), [['left', '2027-04-20'], ['lost', '2027-02-10']]); assert.deepEqual([k.waiting, k.never, k.months.at(-1).end], [1, 2, 4]);
});

test('a school that DRAIS gave more time, or stopped', () => {
  const s = (state, endDate, trial = false) => schoolCustomer({ id: 1, name: 'S', state, trial, endDate, periods: [['2026-01-01', '2026-06-30']], paid: 5 });
  assert.deepEqual(s('active', '2027-12-31').periods, [['2026-01-01', '2027-12-31']]); assert.deepEqual(s('expired', '2026-06-30').periods, [['2026-01-01', '2026-06-30']]);
  assert.equal(s('expired', '2026-03-31').stopped, '2026-04-01'); assert.deepEqual(schoolCustomer({ id: 2, state: 'active', endDate: '2027-12-31', periods: [] }).periods, []);
  assert.equal(keptOf([s('active', '2027-12-31')], { day: '2027-01-15' }).months.at(-1).end, 1);
});

test('bank check: what is ticked, what is left, and records that cancel each other', () => {
  const l = (id, entry, amount, more = {}) => ({ id, entry, amount, date: '2027-01-02', description: id, reverses: null, start: false, check: null, ...more });
  const lines = [l('1', 'a', 1000, { start: true }), l('2', 'b', 500, { check: 'old' }), l('3', 'c', -200, { check: 'now' }), l('4', 'd', 70), l('5', 'e', 40), l('6', 'f', -40, { reverses: 'e' }), l('7', 'g', 500 * -1, { reverses: 'b' })];
  const c = checkOf(lines, 'now', 1370);
  assert.deepEqual([c.before, c.ticked, c.rest, c.recorded, c.left], [1500, -200, -430, 870, 70]);
  assert.deepEqual(c.open.map((x) => [x.id, x.on]), [['3', true], ['4', false], ['7', false]]); // 5 and 6 are nothing together; 7 cancels something the bank already showed
});
