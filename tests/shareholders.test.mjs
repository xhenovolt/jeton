import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { EQUITY_SCHEMA } from '../src/lib/shareholders/schema.js';
import { CHART } from '../src/lib/books/rules.js';
import { registerBody, statementBody } from '../src/lib/shareholders/paper.js';
import { amountOf, dividendEntries, fileType, heldBy, issuedOf, pastDay, readClass, readDecision, readDividend, readFirstOffer, readHolder, readMove, registerOf, sharesOut, shortfall, standing, wholeShares } from '../src/lib/shareholders/rules.js';

const [A, B, C, K, P] = [1, 2, 3, 4, 5].map((n) => `00000000-0000-4000-8000-00000000000${n}`);
const mv = (from_id, to_id, shares, on, class_id = K) => ({ class_id, from_id, to_id, shares, on });
const k = { id: K, name: 'Ordinary', authorised: 1000, votes: 1 };

test('the migration is the schema the program makes', () => assert.ok(readFileSync(new URL('../migrations/1005_shareholders.sql', import.meta.url), 'utf8').endsWith(EQUITY_SCHEMA.trimStart())));

test('ownership is the sum of the completed changes, on any day', () => {
  const moves = [mv(null, A, 600, '2024-01-10'), mv(null, B, 200, '2024-03-01'), mv(A, B, 100, '2025-06-01'), mv(B, null, 50, '2026-01-01')];
  assert.equal(heldBy(standing(moves, '2024-02-01'), K, A), 600); assert.equal(heldBy(standing(moves, '2024-02-01'), K, B), 0);
  const now = standing(moves); assert.deepEqual([heldBy(now, K, A), heldBy(now, K, B), issuedOf(now, K)], [500, 250, 750]); assert.equal(shortfall(moves), null);
});
test('nobody can hold less than nothing on any day, even for a while', () => {
  const s = shortfall([mv(null, A, 100, '2024-05-01'), mv(A, B, 60, '2024-04-01')]); assert.deepEqual([s.holder_id, s.on, s.shares], [A, '2024-04-01', 60]);
  assert.equal(shortfall([mv(null, A, 100, '2024-05-01'), mv(A, B, 60, '2024-05-01')]), null);
});
test('a correction on the same day leaves nothing behind, and cannot pull shares from under somebody', () => {
  const wrong = [mv(null, A, 100, '2024-05-01'), mv(A, null, 100, '2024-05-01')]; assert.equal(heldBy(standing(wrong, '2024-05-01'), K, A), 0); assert.equal(shortfall(wrong), null);
  assert.ok(shortfall([...wrong, mv(A, B, 10, '2024-06-01')]));
});
test('the register: parts add up, votes follow the kind of share', () => {
  const p = { id: P, name: 'Preference', authorised: 500, votes: 0 }; const r = registerOf([k, p], [{ id: A }, { id: B }, { id: C }], [mv(null, A, 300, '2024-01-01'), mv(null, B, 100, '2024-01-01'), mv(null, B, 100, '2024-01-01', P)], '2024-01-01');
  assert.equal(r.issued, 500); assert.deepEqual(r.classes.map((c) => c.left), [600, 400]); assert.deepEqual(r.holders.map((h) => h.percent), [60, 40, 0]); assert.deepEqual(r.holders.map((h) => h.votes), [75, 25, 0]); assert.equal(r.holders[1].parts.length, 2);
  assert.deepEqual(registerOf([k], [{ id: A }], [], '2024-01-01').holders[0].percent, 0);
});
test('what may be typed', () => {
  for (const bad of [0, -1, 1.5, '', 'x', 1e15, null]) assert.throws(() => wholeShares(bad)); assert.equal(wholeShares('12'), 12);
  assert.equal(amountOf('', 'x'), null); assert.equal(amountOf('0', 'x'), 0); assert.throws(() => amountOf('0', 'x', { zero: false })); assert.throws(() => amountOf(-1, 'x')); assert.throws(() => amountOf('abc', 'x'));
  for (const bad of ['2027-02-30', '9999-01-01', '2999-01-01', '', null, '1/2/2024']) assert.throws(() => pastDay(bad, 'the day')); assert.equal(pastDay('2024-02-29', 'the day'), '2024-02-29');
  assert.throws(() => readClass({ name: '', authorised: 5 })); assert.throws(() => readClass({ name: 'O', authorised: 5, votes: -1 })); assert.deepEqual(readClass({ name: ' O ', authorised: '5' }), { name: 'O', authorised: 5, par: null, votes: 1, note: '' });
  assert.throws(() => readHolder({ name: 'A', kind: 'x' })); assert.throws(() => readHolder({ name: 'A', kind: 'person', email: 'a' })); assert.equal(readHolder({ name: 'A', kind: 'person' }).user, null);
});
test('a change has the right two sides', () => {
  const b = { class: K, from: A, to: B, shares: 5, price: '' };
  assert.deepEqual([readMove({ ...b, kind: 'issue' }).from, readMove({ ...b, kind: 'cancel' }).to], [null, null]); assert.throws(() => readMove({ ...b, kind: 'transfer', to: A })); assert.throws(() => readMove({ ...b, kind: 'transfer', from: '' })); assert.throws(() => readMove({ ...b, kind: 'undo' })); assert.equal(readMove({ ...b, kind: 'transfer' }).price, null);
});
test('no approval without the decision the company took', () => {
  const ok = { body: 'board', on: '2024-01-01', reference: 'Minutes 4' }; assert.deepEqual(readDecision(ok), ok);
  for (const bad of [{ ...ok, body: 'superadmin' }, { ...ok, reference: ' ' }, { ...ok, on: '' }]) assert.throws(() => readDecision(bad));
  assert.throws(() => readFirstOffer('transfer', '')); assert.throws(() => readFirstOffer('issue', undefined)); assert.equal(readFirstOffer('undo'), null);
});
test('a dividend goes to whoever held shares on the day, in whole shillings', () => {
  const d = readDividend({ class: K, each: '33.33', tax: '15', heldOn: '2025-01-01' }); const lines = sharesOut({ class_id: K, ...d }, standing([mv(null, A, 100, '2024-01-01'), mv(null, B, 7, '2024-01-01'), mv(null, C, 50, '2025-02-01')], d.heldOn));
  assert.deepEqual(lines, [{ holder_id: A, shares: 100, gross: 3333, tax: 500, net: 2833 }, { holder_id: B, shares: 7, gross: 233, tax: 35, net: 198 }]);
  assert.throws(() => readDividend({ class: K, each: 5, tax: '', heldOn: '2025-01-01' })); assert.throws(() => readDividend({ class: K, each: 5, tax: 101, heldOn: '2025-01-01' }));
});
test('in Accounting a dividend balances, and is neither income nor a cost', () => {
  const type = Object.fromEntries(CHART.map((a) => [a.role, a.type])); const entries = dividendEntries([{ id: 'x', name: 'Ordinary', on: '2027-02-01', gross: '3566', tax: '535' }, { id: 'y', name: 'O', on: '2027-02-01', gross: '10', tax: '0' }], (x) => x.role);
  for (const e of entries.values()) { assert.equal(e.lines.reduce((n, l) => n + l.debit - l.credit, 0), 0); for (const l of e.lines) assert.ok(['equity', 'liability'].includes(type[l.account]), l.account); } assert.equal(entries.get('dividend:y').lines.length, 2);
});
test('files are known by what they are, not by their name', () => {
  assert.equal(fileType(Buffer.from('%PDF-1.7 x')), 'application/pdf'); assert.equal(fileType(Buffer.from([0xff, 0xd8, 0xff, 0xe0])), 'image/jpeg'); assert.equal(fileType(Buffer.from('<html><script>')), null); assert.equal(fileType(Buffer.alloc(0)), null);
});
test('nothing typed can become part of a printed page', () => {
  const x = '<img src=x onerror=alert(1)>'; const h = { id: A, name: x, shares: 1, percent: 100, votes: 100, parts: [{ class_id: K, name: x, shares: 1, percent: 100 }] };
  const a = registerBody({ on: '2027-01-01', classes: [{ ...k, name: x, issued: 1, left: 999 }], holders: [h] }); const b = statementBody({ holder: h, moves: [{ state: 'done', kind: 'issue', number: 1, class: x, to_id: A, shares: 1, done_on: '2027-01-01' }], money: [], dividends: [] }, '2027-01-01');
  for (const t of [a, b]) { assert.ok(!t.includes('<img')); assert.ok(t.includes('&lt;img')); }
});
