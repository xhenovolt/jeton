import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('the menus learn who signed in without a reload', () => {
  const s = read('src/components/providers/PermissionProvider.js');
  assert.match(s, /outer\.adopt\?\.\(state\.user\)/);
  assert.equal(s.match(/if \(outdated\(\)\) return;/g).length, 3, 'a late answer must never undo a sign-in');
});

test('the splash looks again when the app is entered, not only when the page loads', () => {
  assert.match(read('src/app/layout-client.js'), /\[inApp\]\)/);
});

test('changing money records needs a permission, not just a sign-in', () => {
  for (const r of ['expenses', 'budgets', 'liabilities', 'items', 'operations', 'obligations', 'capital-allocation', 'system-costs', 'transfers', 'ledger', 'payments', 'payouts', 'accounts']) {
    const handlers = read(`src/app/api/${r}/route.js`).split(/(?=export async function )/).filter((h) => /^export async function (POST|PUT|PATCH|DELETE)/.test(h));
    assert.ok(handlers.length, r);
    for (const h of handlers) assert.match(h, /require(Any)?Permission\(/, `${r}: ${h.slice(22, 40)}`);
  }
});

test('the version file and package.json agree', () => {
  assert.equal(read('VERSION').trim(), JSON.parse(read('package.json')).version);
});
