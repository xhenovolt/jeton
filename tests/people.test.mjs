import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PEOPLE_SCHEMA } from '../src/lib/people/schema.js';
import { cleanFile, missing, proofOf } from '../src/lib/people/rules.js';

const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2]); const PDF = Buffer.from('%PDF-1.7 x');
test('the table is the same in the migration and in the code', () => assert.equal(readFileSync(new URL('../migrations/1009_person_files.sql', import.meta.url), 'utf8').trim(), PEOPLE_SCHEMA.trim()));
test('a file is what its bytes say, never what it is called', () => {
  assert.deepEqual(cleanFile({ kind: 'id_front', number: ' CM1  2 ', expires: '2030-02-28' }, JPG), { kind: 'id_front', type: 'image/jpeg', name: 'National ID, front', number: 'CM1 2', expires: '2030-02-28' });
  assert.equal(cleanFile({ kind: 'cv', number: '5', expires: 'x' }, PDF).number, null);
  for (const [info, b] of [[{ kind: 'photo' }, PDF], [{ kind: 'cv' }, Buffer.from('<svg onload=x>')], [{ kind: 'cv' }, Buffer.alloc(0)], [{ kind: 'toString' }, JPG], [{}, JPG], [{ kind: 'passport', expires: '2030-02-30' }, JPG], [{ kind: 'cv' }, Buffer.concat([PDF, Buffer.alloc(4_000_001)])]]) assert.throws(() => cleanFile(info, b), JSON.stringify(info));
});
test('somebody is known with a passport, a permit, or both sides of the national ID', () => {
  const p = (files, company) => proofOf(files.map((f) => (typeof f === 'string' ? { kind: f } : f)), { company, today: '2027-01-02' });
  assert.equal(p([]), 'none'); assert.equal(p(['cv', 'tin']), 'none'); assert.equal(p(['id_front']), 'half'); assert.equal(p(['id_front', 'id_back']), 'ok'); assert.equal(p(['passport']), 'ok'); assert.equal(p(['registration']), 'none'); assert.equal(p(['registration'], true), 'ok'); assert.equal(p(['passport'], true), 'none');
  assert.equal(p([{ kind: 'passport', expires: '2027-01-01' }]), 'expired'); assert.equal(p([{ kind: 'passport', expires: '2027-01-02' }]), 'ok'); assert.equal(p([{ kind: 'passport', expires: '2020-01-01' }, 'licence']), 'ok');
  assert.deepEqual(missing({ photo: null, proof: 'none' }), ['No photo', 'No ID']); assert.deepEqual(missing({ photo: null, proof: 'none', company: true }), ['No registration']); assert.deepEqual(missing({ photo: 1, proof: null }), []);
});
