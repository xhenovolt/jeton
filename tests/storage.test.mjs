import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { STORAGE_SCHEMA } from '../src/lib/storage/schema.js';
import { cleanType, readCloudinary, resourceOf, shown, toSign, typeAllowed } from '../src/lib/storage/rules.js';

test('the tables are the same in the migration and in the code', () => assert.equal(readFileSync(new URL('../migrations/1010_file_storage.sql', import.meta.url), 'utf8').trim(), STORAGE_SCHEMA.trim()));
test('a Cloudinary login is read from one line or from three parts', () => {
  const want = { key: '123456789012345', secret: 'aB-c_9defgh', name: 'my-cloud' };
  for (const url of ['cloudinary://123456789012345:aB-c_9defgh@my-cloud', ' CLOUDINARY_URL=cloudinary://123456789012345:aB-c_9defgh@my-cloud ', '"cloudinary://123456789012345:aB-c_9defgh@my-cloud?secure=true"']) assert.deepEqual(readCloudinary({ url }), want);
  assert.deepEqual(readCloudinary({ name: 'my-cloud', key: want.key, secret: want.secret }), want); assert.deepEqual(readCloudinary({ secret: 'newsecret1' }, want), { ...want, secret: 'newsecret1' });
  assert.throws(() => readCloudinary({ name: 'another' }, want), /secret/, 'the old secret is never sent to another account');
  for (const url of ['https://example.com', 'cloudinary://key:secret@name', 'cloudinary://1:abc@evil.com/x', 'cloudinary://1:abc@a@b']) assert.throws(() => readCloudinary({ url }), url);
  for (const v of [{ name: '../x', key: want.key, secret: want.secret }, { name: 'a', key: 'abc', secret: want.secret }, { name: 'a', key: want.key }]) assert.throws(() => readCloudinary(v));
});
test('only harmless files are shown inside the browser', () => { for (const t of ['image/png', 'application/pdf', 'video/mp4', 'audio/webm']) assert.ok(shown(t), t); for (const t of ['image/svg+xml', 'text/html', 'application/xhtml+xml', 'text/javascript', 'application/octet-stream']) assert.ok(!shown(t), t); assert.equal(cleanType('Text/HTML; charset=x'), 'text/html'); assert.equal(cleanType('x\r\ny: z'), 'application/octet-stream'); });
test('what is signed stands in order of the alphabet', () => { assert.equal(toSign({ timestamp: 1315060510, public_id: 'sample_image', eager: 'w_400,h_300,c_pad|w_260,h_200,c_crop', x: '' }), 'eager=w_400,h_300,c_pad|w_260,h_200,c_crop&public_id=sample_image&timestamp=1315060510'); assert.deepEqual(['image/png', 'audio/mp3', 'application/pdf'].map(resourceOf), ['image', 'video', 'raw']); });
test('both ways of writing the allowed kinds work', () => {
  const ends = ['pdf', 'jpg', 'doc']; assert.ok(typeAllowed(ends, 'image/jpeg', 'A.JPEG')); assert.ok(typeAllowed(ends, 'x/y', 'a.docx')); assert.ok(!typeAllowed(ends, 'text/html', 'a.html')); assert.ok(!typeAllowed(ends, 'image/jpeg', 'nothing')); assert.ok(!typeAllowed([''], 'a/b', 'x'));
  const kinds = ['image/*', 'application/vnd.openxmlformats-officedocument.*', 'application/pdf']; assert.ok(typeAllowed(kinds, 'image/png')); assert.ok(typeAllowed(kinds, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')); assert.ok(!typeAllowed(kinds, 'application/zip'));
});
