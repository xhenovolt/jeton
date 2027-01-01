import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CONTRACTS_SCHEMA } from '../src/lib/contracts/schema.js';
import { READY, STARTERS } from '../src/lib/contracts/starters.js';
import { isPicture, paperHtml, payText, readClauses, readDetails, readSigners, TOKENS, wrongTokens } from '../src/lib/contracts/rules.js';

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const co = { name: 'Test <Co>', address: 'Town' };
const paper = (over = {}) => ({ paper: 'contract', title: 'Contract', worker_name: 'Ann <b>', intro: 'Between {{company_name}} and {{worker_name}}.', details: {}, clauses: [], signers: [], ...over });

test('the migration is the schema the program makes', () => assert.ok(readFileSync(new URL('../migrations/999_worker_contracts.sql', import.meta.url), 'utf8').endsWith(CONTRACTS_SCHEMA.trimStart())));
test('every kind of worker has a contract and an NDA, and every detail in them is known', () => {
  const kinds = new Set(STARTERS.map((s) => s.kind)); assert.ok(kinds.size >= 8);
  for (const k of kinds) assert.deepEqual(STARTERS.filter((s) => s.kind === k).map((s) => s.paper).sort(), ['contract', 'nda'], k);
  for (const s of [...STARTERS, { intro: '', clauses: READY, kind: 'ready' }]) { assert.deepEqual(wrongTokens(s), [], s.kind); assert.ok(s.clauses.every((c) => c.title && c.text), s.kind); assert.equal(new Set(s.clauses.map((c) => c.title)).size, s.clauses.length, s.kind); }
});
test('an empty detail becomes a line and is named; a filled one is written out', () => {
  const c = paper({ details: { start_date: '2027-02-01', pay_amount: '1500000', pay_every: 'month' }, clauses: [{ title: 'Pay', text: 'From {{start_date}}: {{pay}}, by {{pay_method}} and {{notice}}.' }] });
  const r = paperHtml(c, co, [], '2027-01-01');
  assert.match(r.html, /From 1 February 2027: UGX 1,500,000 every month, by <span class="gap"><\/span> and <span class="keep"><span class="gap"><\/span>\.<\/span>/); assert.deepEqual(r.missing, ['Paid by', 'Notice']);
});
test('nothing typed can become part of the page', () => {
  const x = '<img src=x onerror=alert(1)>';
  const r = paperHtml(paper({ title: x, intro: x, details: { more: [{ label: x, value: x }], duties: x }, clauses: [{ title: x, text: `${x} {{duties}}` }], signers: [{ role: x, name: x, title: x, how: 'blank' }] }), { name: x, address: x }, [null], '2027-01-01');
  assert.ok(!r.html.includes('<img src=x')); assert.ok(r.html.includes('&lt;img src=x'));
});
test('lists and paragraphs in a clause', () => assert.match(paperHtml(paper({ clauses: [{ title: 'D', text: 'The duties:\n\n{{duties}}\n\nMore.' }], details: { duties: '- one\n- two' } }), co, [], '2027-01-01').html, /<p>The duties:<\/p>\n<ul>\n<li>one<\/li>\n<li>two<\/li>\n<\/ul>\n<p>More\.<\/p>/));
test('signatures: a picture gets a date, a blank place keeps its lines', () => {
  const { html } = paperHtml(paper({ signers: [{ role: 'CEO', name: 'C', how: 'image' }, { role: 'Witness', name: '', how: 'blank' }] }), co, [PNG, null], '2027-01-05');
  assert.equal(html.split('<img ').length, 2); assert.match(html, /5 January 2027/); assert.equal(html.split('class="gap"').length - 1, 2);
});
test('only real pictures', () => { assert.ok(isPicture(PNG)); for (const v of ['data:image/svg+xml;base64,PHN2Zz4=', 'https://x/y.png', 'data:image/png;base64,PHNj', `${PNG}"onload="x`, null]) assert.equal(isPicture(v), false); });
test('what was typed is cleaned', () => {
  assert.deepEqual(readClauses([{ title: ' A  b ', text: 'x\r\ny' }, { title: '', text: ' ' }, null]), [{ title: 'A b', text: 'x\ny' }]);
  assert.deepEqual(readDetails({ start_date: '2027-13-01', pay_amount: '-5', pay_every: 'never', hours: ' 8 ', other: 'x', more: [{ label: '', value: '' }] }), { hours: '8' });
  assert.deepEqual(readSigners([{ role: 'CEO', how: 'saved', saved: 'x' }, { role: 'W', how: 'hack', image: PNG }]), [{ role: 'CEO', name: '', title: '', how: 'saved', date: '', saved: null }, { role: 'W', name: '', title: '', how: 'blank', date: '' }]);
  assert.deepEqual(wrongTokens({ intro: '{{worker_nam}}', clauses: [{ text: '{{#if pay}}{{ pay }}' }] }), ['worker_nam', '#if pay']); assert.ok(TOKENS.pay); assert.equal(payText({ pay_amount: '0' }), 'UGX 0');
});
test('a document gets a real QR code', async () => { const { qrCodeSvg } = await import('../src/lib/document-generation.js'); const q = await qrCodeSvg('https://example.com/verify/X?token=a&b=<c>', 150); assert.match(q, /^<svg width="150" height="150" /); assert.ok(q.length > 1000 && !q.includes('<c>')); });
