import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CLIENT_SCHOOLS_SCHEMA } from '../src/lib/client-schools.js';

test('the migration is the schema the program makes', () => {
  assert.ok(readFileSync(new URL('../migrations/996_client_schools.sql', import.meta.url), 'utf8').endsWith(CLIENT_SCHOOLS_SCHEMA.trimStart()));
});
test('every clients route takes the signed-in person from the permission check', () => {
  const s = readFileSync(new URL('../src/app/api/clients/route.js', import.meta.url), 'utf8');
  for (const part of s.split(/export async function /).slice(1)) if (/\bauth\./.test(part)) assert.match(part, /const \{ auth \} = perm/);
});
