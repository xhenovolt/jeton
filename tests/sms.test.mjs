import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parts, readConfig, readPeople, showConfig, typedNumbers, PROVIDERS } from '../src/lib/sms/rules.js';
import { SMS_SCHEMA } from '../src/lib/sms/schema.js';
import { ADAPTERS } from '../src/lib/sms/providers.js';

test('the migration is the schema the program makes', () => assert.ok(readFileSync(new URL('../migrations/998_sms.sql', import.meta.url), 'utf8').endsWith(SMS_SCHEMA.trimStart())));
test('the same providers in both lists', () => assert.deepEqual(Object.keys(PROVIDERS).sort(), Object.keys(ADAPTERS).sort()));
test('how many SMS a text is', () => { assert.deepEqual([parts(''), parts('a'.repeat(160)), parts('a'.repeat(161)), parts('a'.repeat(307)), parts('€'.repeat(80)), parts('€'.repeat(81)), parts('ش'.repeat(70)), parts('ش'.repeat(71))], [0, 1, 2, 3, 1, 2, 1, 2]); });
test('each number once, and what cannot be read', () => {
  const r = readPeople([{ phone: '0741 000 001', name: 'Ann' }, ...typedNumbers('+256741000001, 0752-000-002\n0752000003; 12345')]);
  assert.deepEqual(r, { good: [{ phone: '+256741000001', name: 'Ann' }, { phone: '+256752000002', name: null }, { phone: '+256752000003', name: null }], bad: ['12345'] });
  assert.equal(typedNumbers('0741000001 0741000002').length, 2); assert.equal(typedNumbers('0741 000 001').length, 1);
});
test('settings: secrets stay when left empty, others can be cleared', () => {
  const saved = { username: 'u', password: 'p', senderId: 'XHEN' };
  assert.deepEqual(readConfig('egosms', { username: 'u2', password: '', senderId: '' }, saved).config, { username: 'u2', password: 'p' });
  assert.match(readConfig('egosms', { username: 'u' }).error, /API password/); assert.match(readConfig('egosms', { username: 'u', password: 'p', senderId: 'TWELVE CHARS' }).error, /11/);
  assert.ok(readConfig('ugatext', { clientId: 'a', clientSecret: 'b' }).config); assert.ok(readConfig('nobody', {}).error);
  assert.deepEqual(showConfig('egosms', saved), { username: 'u', password: true, senderId: 'XHEN' });
});
test('a saved key is not sent to a new address by somebody who does not know it', () => {
  assert.match(readConfig('yoola', { baseUrl: 'https://evil.example/x', apiKey: '' }, { apiKey: 'k' }).error, /again/);
  assert.ok(readConfig('yoola', { baseUrl: 'https://ok.example/x', apiKey: 'k2' }, { apiKey: 'k' }).config);
  for (const u of ['http://a.com', 'https://127.0.0.1/x', 'https://localhost/x', 'https://a.com@b.com/']) assert.ok(readConfig('yoola', { apiKey: 'k', baseUrl: u }).error, u);
});
test('what a provider answers', async () => {
  const was = globalThis.fetch; const say = (status, body) => { globalThis.fetch = async () => new Response(JSON.stringify(body), { status }); };
  const broke = (code) => { globalThis.fetch = async () => { throw Object.assign(new TypeError('x'), { cause: { code } }); }; };
  const S = (t, c = { username: 'u', password: 'p', apiKey: 'k' }) => ADAPTERS[t].send('+256741000001', 'hi', c);
  try {
    say(200, { Status: 'Failed', Message: 'Insufficient balance' }); assert.equal((await S('egosms')).refused, true);
    say(200, { Status: 'OK', Cost: 35, MsgFollowUpUniqueCode: 'abc12345' }); assert.deepEqual(await S('egosms'), { ok: true, id: 'abc12345', cost: '35 credits' });
    say(201, { SMSMessageData: { Recipients: [{ status: 'UserInBlacklist' }] } }); assert.equal((await S('africas_talking')).refused, false);
    say(201, { SMSMessageData: { Recipients: [{ status: 'Success', messageId: 'm', cost: 'UGX 35' }] } }); assert.equal((await S('africas_talking')).ok, true);
    say(429, {}); assert.ok((await S('ugatext')).wait); say(200, { status: 'queued', message_id: 7 }); assert.equal((await S('ugatext')).id, '7');
    say(200, { status: 'success', per_recipient: [{ status: 'Success' }], message_id: 1 }); assert.equal((await S('yoola')).ok, true);
    for (const t of Object.keys(ADAPTERS)) {
      say(502, {}); assert.equal((await S(t)).unclear, true, t); broke('ECONNRESET'); assert.equal((await S(t)).unclear, true, t); broke('ECONNREFUSED'); assert.equal((await S(t)).refused, true, t);
    }
  } finally { globalThis.fetch = was; }
});
