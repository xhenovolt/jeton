import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, createPublicKey, verify } from 'node:crypto';
import { fingerprint, newKeyPair, signRequest } from '../src/lib/drais-control-sign.js';
import { draisOrigin } from '../src/lib/drais-control.js';

test('a request is signed the way DRAIS checks it', () => {
  const k = newKeyPair(); const body = '{"action":"renew"}';
  const [part, sig] = signRequest(k.privateKey, { method: 'POST', path: '/api/control-center/schools/5', body, userId: 7, name: 'a@b.c', ip: '1.1.1.1', id: 'x'.repeat(20), now: 1_000_000 }).split('.');
  const pub = createPublicKey({ key: Buffer.from(k.publicKey, 'base64'), format: 'der', type: 'spki' });
  assert.ok(verify(null, Buffer.from(part), pub, Buffer.from(sig, 'base64url')));
  assert.deepEqual(JSON.parse(Buffer.from(part, 'base64url')), { v: 1, sub: '7', name: 'a@b.c', ip: '1.1.1.1', iat: 1000, jti: 'x'.repeat(20), m: 'POST', p: '/api/control-center/schools/5', h: createHash('sha256').update(body).digest('hex') });
  assert.match(fingerprint(k.publicKey), /^[0-9a-f]{4}( [0-9a-f]{4}){3}$/);
});

test('the address of DRAIS comes from its own setting, else from the platform address', () => {
  assert.equal(draisOrigin({ DRAIS_PLATFORM_BASE_URL: 'https://d.example/api/platform/v1' }), 'https://d.example');
  assert.equal(draisOrigin({ DRAIS_CONTROL_URL: 'https://c.example/', DRAIS_PLATFORM_BASE_URL: 'https://d.example/x' }), 'https://c.example');
  assert.equal(draisOrigin({}), null); assert.equal(draisOrigin({ DRAIS_CONTROL_URL: 'nonsense' }), null);
});

test('the money routes wait longer, and a password is never written to a log', async () => {
  const { MONEY_ROUTES } = await import('../src/lib/drais-control.js');
  assert.deepEqual(MONEY_ROUTES, ['wallet', 'bills', 'pay']);
  const { readFileSync } = await import('node:fs');
  const logs = readFileSync('src/app/api/drais/control/[...path]/route.js', 'utf8').match(/logAuthEvent\([^;]+;/g);
  assert.ok(logs.length >= 2); for (const l of logs) assert.doesNotMatch(l, /password|\bbody\b(?!\?\.action)/);
});
