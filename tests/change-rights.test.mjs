import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { GRANTABLE, RIGHTS } from '../src/lib/change-rights.js';

const root = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const routes = readdirSync(new URL('src/app/api/', root), { recursive: true }).map((f) => f.replaceAll('\\', '/')).filter((f) => f.endsWith('route.js')).map((f) => f.slice(0, -9));

/** Each POST, PUT, PATCH and DELETE of a route, with its own text and that of the functions in the file it calls. */
function changes(route) {
  const parts = read(`src/app/api/${route}/route.js`).split(/^(?=(?:export )?(?:async )?function |(?:export )?const \w+ = )/m);
  const named = new Map(parts.map((t) => [t.match(/^(?:export )?(?:async )?(?:function|const) (\w+)/)?.[1], t]).filter(([n]) => n));
  const whole = (name, seen = new Set()) => {
    if (seen.has(name)) return ''; seen.add(name);
    const text = named.get(name);
    return text + [...named.keys()].filter((n) => !/^(GET|POST|PUT|PATCH|DELETE)$/.test(n) && n !== name && new RegExp(`\\b${n}\\b`).test(text)).map((n) => whole(n, seen)).join('');
  };
  return ['POST', 'PUT', 'PATCH', 'DELETE'].filter((m) => named.has(m)).map((m) => [`${m} ${route}`, whole(m)]);
}
const ASKS = /require(Any)?Permission(AndAuthority|WithHierarchy)?\(|requireRole\(|requireSuperadmin\(|withRight\(|hasPermission\(|role !== 'superadmin'|\.includes\((auth|user)\??\.role\)|is_superadmin|status: 410/;

/** What anybody signed in, or the caller named here, may do on purpose. */
const OPEN = new Map(Object.entries({
  'their own account': ['DELETE auth/passkeys', 'PATCH auth/passkeys', 'POST auth/passkeys/register', 'DELETE profile/devices', 'DELETE profile/sessions', 'PATCH profile', 'POST profile/upload-config', 'POST auth/me/presence', 'POST presence/ping', 'PATCH notifications'],
  'signing in and out': ['POST auth/login', 'POST auth/logout', 'POST auth/passkeys/authenticate', 'POST auth/setup-password'],
  'only looks something up': ['POST auth/username-suggestions'],
  'reporting a fault or asking for a feature is for everybody': ['POST bug-reports', 'POST feature-requests', 'POST issues/auto-log'],
  'the record of which pages they opened': ['POST activity'],
  'their own words and files in a conversation': ['POST comments', 'POST communication/calls/signal', 'POST communication/upload'],
  'lib/storage/may.js asks for the right of each use; a chat file or their own picture is for everybody': ['POST files', 'POST files/ticket'],
  'called by another system, which proves itself another way': ['POST drais/webhook', 'POST finance/marzpay/webhook', 'POST sms/egosms/[token]'],
}).flatMap(([why, names]) => names.map((name) => [name, why])));

test('whatever changes something asks for a right, or is open on purpose', () => {
  const open = routes.flatMap(changes).filter(([, text]) => !ASKS.test(text)).map(([name]) => name);
  assert.deepEqual(open.filter((n) => !OPEN.has(n)), [], 'changes something and asks for no right');
  assert.deepEqual([...OPEN.keys()].filter((n) => !open.includes(n)), [], 'no longer open, take it off the list');
});

/** Routes where being allowed to look is enough, on purpose. */
const LOOKING_IS_ENOUGH = [
  'POST backups/[id]/verify', // reads the file again and compares
  'POST designs/[id]/exports', // notes that this person downloaded it
  'POST documents/[id]/comments', 'PATCH documents/[id]/comments',
  'DELETE drais/link', // their own link
  'POST finance/account-mutations', // superadmin is checked further down
  'POST integrations/verify-password', // their own password
  'POST prospects/intelligence/alerts', // reminders to whoever owns the prospect
];

test('a right to look is not a right to change', () => {
  const weak = routes.flatMap(changes).filter(([, text]) => {
    const asked = [...text.matchAll(/Permission\(\w+, *(?:'([\w.]+)'(?:, *'(\w+)')?|(\[|RIGHTS|\w))/g)];
    return asked.length > 0 && asked.every(([, a, b]) => a && (b ?? a.split('.')[1]) === 'view');
  }).map(([name]) => name);
  assert.deepEqual(weak.sort(), [...LOOKING_IS_ENOUGH].sort());
});

test('no right listed for a change is a right to look', () => {
  for (const [what, rights] of Object.entries(RIGHTS)) for (const [act, names] of Object.entries(rights)) {
    assert.ok(names.length);
    if (act !== 'view') for (const n of names) assert.doesNotMatch(n, /\.view$/, `${what}.${act}`);
  }
});

test('every change can be given to somebody, and migration 1004 knows the same names', () => {
  const known = new Set(GRANTABLE.map(([m, a]) => `${m}.${a}`)); assert.equal(known.size, GRANTABLE.length);
  for (const r of Object.values(RIGHTS)) for (const [act, names] of Object.entries(r)) if (act !== 'view' && r !== RIGHTS.integrations) assert.ok(names.some((n) => known.has(n)), names.join());
  const up = read('migrations/1004_change_rights.sql'), down = read('migrations/1004_change_rights_down.sql');
  for (const [m, a, text] of GRANTABLE) { assert.ok(up.includes(`('${m}', '${a}', '${text}')`), `${m}.${a}`); assert.ok(down.includes(`('${m}', '${a}')`)); }
  assert.equal(up.match(/^ {2}\('/gm).length, GRANTABLE.length);
});

test('the pages ask the same list as the server', () => {
  for (const p of ['products', 'pipeline', 'knowledge', 'systems', 'systems/[id]', 'decision-log', 'proposals/[id]', 'settings/company']) assert.match(read(`src/app/app/${p}/page.js`), /hasAnyPermission\(RIGHTS\./, p);
});
