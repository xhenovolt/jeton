import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { findBank, judge, readPayout, readTransfer, sameName, startOutcome, stopsAll, toKey, usualCharge, whereTo } from '../src/lib/payroll/send-rules.js';
import { verifyWebhookSignature } from '../src/lib/marzpay.js';

const banks = [{ name: 'Stanbic Bank', code: 'STANBIC', aliases: ['Stanbic'] }, { name: 'Stanchart Bank', code: 'STAN', aliases: ['Standard Chartered'] }];
const id = '123e4567-e89b-42d3-a456-426614174000';

test('banks: only an exact name, code or alias', () => { assert.equal(findBank('stanbic', banks), 'Stanbic Bank'); assert.equal(findBank('STAN', banks), 'Stanchart Bank'); assert.equal(findBank('Stan bank', banks), null); assert.equal(findBank('', banks), null); });
test('where the money goes', () => {
  assert.equal(toKey(whereTo({ payWay: 'mobile', payNumber: '0770 000 000' }, 5000, [])), 'mobile|MTN|+256770000000'); assert.equal(whereTo({ payWay: 'mobile', payNumber: '0750000000' }, 5000, []).place, 'Airtel');
  assert.equal(toKey(whereTo({ payWay: 'bank', payName: 'Stanbic', payNumber: '903 000-1234567' }, 5000, banks)), 'bank|Stanbic Bank|9030001234567');
  for (const [p, n] of [[{}, 5000], [{ payWay: 'cash' }, 5000], [{ payWay: 'mobile', payNumber: '0414000000' }, 5000], [{ payWay: 'mobile', payNumber: '0770000000' }, 499], [{ payWay: 'mobile', payNumber: '0770000000' }, 10_000_001], [{ payWay: 'bank', payName: 'Nowhere', payNumber: '12345678' }, 5000], [{ payWay: 'bank', payName: 'Stanbic', payNumber: '1' }, 5000], [{ payWay: 'bank', payName: 'Stanbic', payNumber: '12345678' }, 2000]]) assert.ok(whereTo(p, n, banks).problem, JSON.stringify(p));
});
test('only a clear refusal means nothing was sent', () => {
  const o = (ok, status, json = {}, uuid = null) => startOutcome({ ok, status, json, uuid });
  assert.equal(o(true, 201, {}, id), 'started'); assert.equal(o(true, 200), 'unknown'); assert.equal(o(false, 0), 'unknown'); assert.equal(o(false, 500), 'unknown'); assert.equal(o(false, 408), 'unknown');
  assert.equal(o(false, 422, { error_code: 'DUPLICATE_REFERENCE' }), 'unknown'); assert.equal(o(false, 422), 'refused'); assert.equal(o(true, 200, { status: 'error' }), 'refused'); assert.equal(o(false, 429), 'later'); assert.equal(o(false, 422, { error_code: 'PROCESSING_TRANSFER_EXISTS' }), 'later');
  assert.ok(stopsAll({ status: 403 })); assert.ok(stopsAll({ status: 422, json: { error_code: 'INSUFFICIENT_BALANCE' } })); assert.ok(!stopsAll({ status: 422, json: {} }));
});
test('paid only when MarzPay says completed, in full and for real', () => {
  const p = { status: 'completed', mode: 'live', amount: 5000, currency: 'UGX' };
  assert.equal(judge(p, 5000).kind, 'done'); assert.equal(judge({ ...p, amount: 4000 }, 5000).kind, 'review'); assert.equal(judge({ ...p, currency: 'KES' }, 5000).kind, 'review'); assert.equal(judge({ ...p, mode: 'sandbox' }, 5000).kind, 'failed'); assert.equal(judge({ ...p, status: 'sandbox' }, 5000).kind, 'failed');
  for (const s of ['pending', 'processing', '', null, 'whatever']) assert.equal(judge({ ...p, status: s }, 5000).kind, 'wait'); assert.equal(judge({ ...p, status: 'failed' }, 5000).kind, 'failed');
});
test('the answers in MarzPay’s documentation are read right', () => {
  const a = readPayout({ status: 'success', data: { transaction: { uuid: 'u', reference: id, status: 'processing', provider_reference: 'MTN' }, disbursement: { amount: { raw: 1000, currency: 'UGX' }, mode: 'live' } } });
  assert.deepEqual([a.uuid, a.refs.includes(id), a.status, a.amount, a.currency, a.charge], ['u', true, 'processing', 1000, 'UGX', null]);
  assert.ok(readPayout({ transaction: { uuid: 'u', reference: 'theirs', provider_reference: id, status: 'completed', amount: { raw: 1000, currency: 'UGX' } } }).refs.includes(id));
  const b = readTransfer({ data: { bank_transfer: { reference: 'b', amount: { raw: 100000, currency: 'UGX' }, charge_amount: { raw: 5000 }, description: `Salary January 2027 ${id}`, status: 'processing' } } });
  assert.deepEqual([b.uuid, b.refs[0], b.amount, b.charge], ['b', id, 100000, 5000]);
});
test('charges and names', () => { assert.deepEqual([[50000, 'mobile'], [50001, 'mobile'], [800000, 'mobile'], [250000, 'bank'], [6000000, 'bank']].map(([n, w]) => usualCharge(w, n)), [1000, 1500, 5000, 5000, 15000]); assert.ok(sameName('OKELLO PETER JAMES', 'Peter Okello')); assert.ok(!sameName('MARY NAKAMYA', 'Peter Okello')); });
test('callbacks: the signature as MarzPay documents it now, and as it was', () => {
  const now = Date.now(); const t = String(Math.floor(now / 1000)); const sign = (x) => createHmac('sha256', 's').update(`${x}.{}`).digest('hex');
  assert.equal(verifyWebhookSignature('{}', `v1=${sign(t)}`, 's', now, t), 'valid'); assert.equal(verifyWebhookSignature('{}', `t=${t},v1=${sign(t)}`, 's', now), 'valid');
  assert.equal(verifyWebhookSignature('{}', `v1=${sign(t)}`, 's', now), 'invalid'); assert.equal(verifyWebhookSignature('{"a":1}', `v1=${sign(t)}`, 's', now, t), 'invalid'); const old = String(Number(t) - 900); assert.equal(verifyWebhookSignature('{}', `v1=${sign(old)}`, 's', now, old), 'invalid'); assert.equal(verifyWebhookSignature('{}', null, 's'), 'unsigned');
});
