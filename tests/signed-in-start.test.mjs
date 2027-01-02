import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('the menus learn who signed in without a reload', () => {
  const s = read('src/components/providers/PermissionProvider.js');
  assert.match(s, /outer\.adopt\?\.\(state\.user\)/);
  assert.equal(s.match(/if \(outdated\(\)\) return;/g).length, 3, 'a late answer must never undo a sign-in');
});

test('the splash looks again when the app is entered, not only when the page loads', () => {
  assert.match(read('src/app/layout-client.js'), /\[inApp\]\)/);
});

test('a temporary password is judged by the database, not by a cookie that outlives the person', () => {
  assert.doesNotMatch(read('middleware.ts'), /jeton_must_reset/);
  for (const f of ['src/app/app/layout.js', 'src/app/setup-password/layout.js']) assert.match(read(f), /mustSetPassword/, f);
});

test('the splash waits for Jeton, not for a clock, and can never stay', () => {
  assert.match(read('src/app/layout-client.js'), /\[inApp, loading\]/); assert.match(read('src/app/globals.css'), /splash-gives-up/);
});

test('every icon is the official one', () => {
  const made = read('scripts/make-icons.py'); const m = JSON.parse(read('public/manifest.json'));
  assert.ok(made.includes('public/Jeton.png')); for (const i of m.icons) assert.ok(existsSync(new URL(`../public${i.src}`, import.meta.url)), i.src);
  assert.ok(m.icons.some((i) => i.purpose === 'maskable'));
});

test('signing in forgets what the router learnt while nobody was signed in', () => {
  const s = read('src/components/auth/LoginForm.js'); assert.match(s, /router\.refresh\(\); router\.push\(to\)/); assert.equal(s.match(/router\.(push|replace)\(/g).length, 1);
});

test('changing money records needs a permission, not just a sign-in', () => {
  for (const r of ['expenses', 'budgets', 'liabilities', 'items', 'operations', 'obligations', 'capital-allocation', 'system-costs', 'transfers', 'ledger', 'payments', 'payouts', 'accounts']) {
    // A route behind the approval limit is `export const POST = withApproval(record, ...)`: then `record` is what has to ask.
    const text = read(`src/app/api/${r}/route.js`); const wrapped = [...text.matchAll(/^export const (?:POST|PUT|PATCH|DELETE) = withApproval\((\w+),/gm)].map((m) => m[1]);
    assert.equal([...text.matchAll(/^export const (POST|PUT|PATCH|DELETE)\b/gm)].length, wrapped.length, r);
    const handlers = text.split(/(?=^(?:export )?async function )/m).filter((h) => /^export async function (POST|PUT|PATCH|DELETE)/.test(h) || wrapped.includes(h.match(/^async function (\w+)/)?.[1]));
    for (const name of wrapped) assert.ok(handlers.some((h) => h.startsWith(`async function ${name}(`)), `${r}: ${name}`);
    for (const h of handlers) assert.match(h, /require(Any)?Permission\(/, `${r}: ${h.slice(0, 40)}`);
  }
});

test('the version file and package.json agree', () => {
  assert.equal(read('VERSION').trim(), JSON.parse(read('package.json')).version);
});
