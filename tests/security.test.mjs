/** Doors that must stay closed. Reads the code; needs no database. */
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { limits, isBlocked } from '@/lib/login-limit.js';
import { isLapsed } from '@/lib/drais-subscription.js';
import { readOldCredential } from '@/lib/old-credentials.js';

const files = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8' })
  .split('\0').filter(Boolean);
const read = (f) => { try { return readFileSync(f, 'utf8'); } catch { return ''; } };
const routes = files.filter((f) => /^src\/app\/api\/.*route\.(js|ts)$/.test(f));

// Open on purpose. Say why when adding one.
const OPEN = {
  'auth/login': 'signing in',
  'auth/logout': 'signing out',
  'auth/register': 'switched off',
  'auth/passkeys/authenticate-options': 'signing in',
  'auth/passkeys/authenticate': 'signing in',
  'finance/marzpay/webhook': 'MarzPay calls it; checks with MarzPay before acting',
  'drais/webhook': 'DRAIS calls it; signature checked',
  'sms/egosms/[token]': 'EgoSMS calls it with delivery reports; secret address checked',
  'pricing/system/[system]': 'public price list',
  'documents/verify': 'public document check, by secret token',
  'profile/avatars': 'fixed list of pictures',
  'assets': 'answers "moved" only',
  'resources': 'answers "moved" only',
  'version': 'version number',
  'health': 'is the server up',
};
const CHECK = /\b(requireAnyPermission|requirePermission\w*|requireAuth|requireAdmin|requireSuperAdmin|verifyAuth|getSession|getCurrentUser\w*|validateSession|withRight|signedIn|withLogin|requireSuperadmin)\s*\(/; // withRight, signedIn, withLogin and requireSuperadmin check by themselves

test('every API route checks who is asking, or is on the open list', () => {
  const missing = routes
    .map((f) => [f.replace(/^src\/app\/api\/|\/route\.\w+$/g, ''), read(f)])
    .filter(([name, src]) => !OPEN[name] && !CHECK.test(src))
    .map(([name]) => name);
  assert.deepEqual(missing, []);
});

test('route files wait for params (Next 16)', () => {
  assert.deepEqual(routes.filter((f) => /const \{[^}]+\} = params;/.test(read(f))), []);
});

test('no live-looking secret is written in a file', () => {
  const secret = [
    /postgres(?:ql)?:\/\/neondb_owner:[^@\s<]+@/,
    /\bnpg_[A-Za-z0-9]{8,}/,
    /CONTROL_API_(KEY|SECRET): [a-f0-9]{32,}/,
    /api_secret:.*['"][A-Za-z0-9_-]{20,}['"]/,
  ];
  const bad = files.filter((f) => /\.(js|mjs|cjs|ts|tsx|json|md|sh|ya?ml)$/.test(f) && f !== 'package-lock.json')
    .filter((f) => secret.some((r) => r.test(read(f))));
  assert.deepEqual(bad, []);
});

test('nothing suspends a school without a person asking', () => {
  const callers = routes.filter((f) => /\bsuspendSchool\s*\(/.test(read(f)));
  assert.deepEqual(callers, ['src/app/api/drais/schools/[id]/suspend/route.js']);
});

test('sign-in limit', () => {
  const max = limits('8');
  assert.equal(isBlocked({ pair: 8, email: 8, ip: 8 }, max), false);
  assert.equal(isBlocked({ pair: 9, email: 9, ip: 9 }, max), true);
  assert.equal(isBlocked({ pair: 1, email: 33, ip: 1 }, max), true);
  assert.equal(isBlocked({ pair: 1, email: 1, ip: 65 }, max), true);
  assert.equal(isBlocked({ pair: 999, email: 999, ip: 999 }, limits('0')), false);
  assert.equal(limits('nonsense').pair, 8);
  assert.equal(limits('').pair, 8);
});

test('ended subscriptions are recognised', () => {
  const now = Date.parse('2027-01-01T00:00:00Z');
  assert.equal(isLapsed(null, now), false);
  assert.equal(isLapsed({ subscription_status: 'active', subscription_end_date: '2027-02-01' }, now), false);
  assert.equal(isLapsed({ subscription_status: 'active', subscription_end_date: '2026-12-01' }, now), true);
  assert.equal(isLapsed({ subscription_status: 'trial', trial_end_date: '2026-12-01' }, now), true);
  assert.equal(isLapsed({ subscription_status: 'Expired' }, now), true);
});

test('old saved credentials can still be read, others are left alone', () => {
  const lock = (key) => {
    const iv = crypto.randomBytes(16);
    const c = crypto.createCipheriv('aes-256-cbc', Buffer.from(key), iv);
    return `${iv.toString('hex')}:${c.update('héllo', 'utf8', 'hex')}${c.final('hex')}`;
  };
  assert.equal(readOldCredential(lock('0'.repeat(32))), 'héllo');
  assert.equal(readOldCredential('not:valid'), null);
});
