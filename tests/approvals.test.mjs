import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SETTINGS, cleanSettings, inUgx, markOf, movesDraisMoney, needsSecond, outcome, withoutProof } from '../src/lib/approvals/rules.js';
import { APPROVALS_SCHEMA } from '../src/lib/approvals/schema.js';

test('the tables are the same in the migration and in the code', () => assert.equal(readFileSync(new URL('../migrations/1003_payment_approvals.sql', import.meta.url), 'utf8').trim(), APPROVALS_SCHEMA.trim()));

test('off until somebody switches it on, and only for the kinds chosen', () => {
  assert.equal(needsSecond(SETTINGS, 'spend', 9e9), false); const s = cleanSettings({ on: true, amount: 1000, kinds: ['spend', 'nonsense'] });
  assert.deepEqual(s, { on: true, amount: 1000, addUp: false, kinds: ['spend'] });
  assert.deepEqual([needsSecond(s, 'spend', 1000), needsSecond(s, 'spend', 1001), needsSecond(s, 'transfer', 5000), needsSecond(s, 'spend', null)], [false, true, false, true]);
  for (const bad of [{ on: true, amount: '', kinds: [] }, { on: true, amount: -1, kinds: ['spend'] }, { on: true, amount: 1.5, kinds: ['spend'] }, { on: true, amount: null, kinds: null }]) assert.throws(() => cleanSettings(bad));
});

test('other currencies: the dearer one counts, and without a rate it always waits', () => {
  const rates = new Map([['USD', 3700], ['KES', 28]]);
  assert.equal(inUgx(-100, ['UGX'], rates), 100); assert.equal(inUgx(100, ['USD'], rates), 370000); assert.equal(inUgx(100, ['KES', 'USD'], rates), 370000); assert.equal(inUgx(1000, ['KES', 'UGX'], rates), 28000); assert.equal(inUgx(1, ['EUR', 'UGX'], rates), null);
});

test('an approval fits exactly what was asked', () => {
  const p = { method: 'POST', path: '/x', amount: 5, details: [['To', 'A']], body: { a: 1, ids: ['b', 'a'], password: 'one', code: '1', clientKey: 'k', seenName: 'n' } }; const same = markOf(p);
  assert.equal(markOf({ ...p, body: { ids: ['a', 'b'], a: 1, password: 'two' } }), same);
  for (const other of [{ body: { ...p.body, a: 2 } }, { body: { ...p.body, extra: 1 } }, { amount: 6 }, { path: '/y' }, { method: 'PATCH' }, { details: [['To', 'B']] }]) assert.notEqual(markOf({ ...p, ...other }), same);
  assert.deepEqual(withoutProof(p.body), { a: 1, ids: ['b', 'a'] });
});

test('a refusal keeps the approval, a lost answer ends it', () => assert.deepEqual([200, 201, 400, 403, 409, 500, 504].map(outcome), ['used', 'used', 'approved', 'approved', 'approved', 'unclear', 'unclear']));

test('what moves money in DRAIS', () => {
  const yes = [['wallet', 'withdraw'], ['bills', 'pay'], ['pay', 'send'], ['pay', 'add']]; const not = [['pay', 'withdraw'], ['wallet', 'recheck'], ['bills', 'check'], ['schools/1/billing', 'pay']];
  for (const [r, action] of yes) assert.equal(movesDraisMoney(r, { action }), true); for (const [r, action] of not) assert.equal(movesDraisMoney(r, { action }), false);
});
