import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanLook, COLOURS, contrast, lookVars, sideColours, STYLES } from '../src/lib/look/looks.js';
import { DEFAULT_GREETINGS, greetingFor, occasions } from '../src/lib/look/greetings.js';

const back = (v) => `#${v.split(' ').map((n) => Number(n).toString(16).padStart(2, '0')).join('')}`;

test('the first look changes nothing', () => {
  for (const dark of [true, false]) { assert.deepEqual(lookVars({ colour: 'blue', style: 'classic' }, dark), {}); assert.equal(sideColours({ colour: 'blue', style: 'classic' }, dark), null); }
});

test('every colour in every style can be read, light and dark', () => {
  const looks = [...COLOURS.map((c) => ({ colour: c.id })), { custom: '#ffff00' }, { custom: '#000000' }, { custom: '#ffffff' }];
  for (const l of looks) for (const s of STYLES) for (const dark of [true, false]) {
    const look = { ...l, style: s.id }; const v = lookVars(look, dark); const say = JSON.stringify([look, dark]);
    const ok = (a, b, min = 4.45) => assert.ok(contrast(a, b) >= min, `${say} ${a} on ${b}: ${contrast(a, b)}`);
    if (v['--color-blue-600']) ok(v['--color-blue-600'], '#ffffff');
    if (v['--primary']) ok(back(v['--primary']), back(v['--primary-foreground']));
    if (v['--primary'] && v['--card']) { ok(back(v['--primary']), back(v['--card'])); ok(back(v['--primary']), back(v['--background'])); }
    if (v['--foreground']) for (const on of ['--card', '--background', '--muted']) { ok(back(v['--foreground']), back(v[on]), 7); ok(back(v['--muted-foreground']), back(v[on]), 4.2); }
    const side = sideColours(look, dark); if (side) { ok(side.text, side.bg); ok(side.muted, side.bg); }
  }
});

test('ids are unique and unknown values are refused', () => {
  for (const list of [COLOURS, STYLES]) assert.equal(new Set(list.map((x) => x.id)).size, list.length);
  assert.deepEqual(cleanLook({ accent: 'x', style: '__proto__', customAccent: { primary: 'red;}' }, glassMode: 'yes' }), cleanLook(null));
});

test('the login greets on the right days', () => {
  const on = (d, s) => greetingFor(d, s)?.title ?? null;
  assert.equal(on('2027-01-01'), 'Happy New Year 2027!'); assert.equal(on('2027-01-07'), 'Happy New Year 2027!'); assert.equal(on('2027-01-08'), null);
  assert.equal(on('2027-12-20'), 'Merry Christmas!'); assert.equal(on('2027-12-26'), 'Happy Boxing Day!'); assert.equal(on('2027-03-28'), 'Happy Easter!'); assert.equal(on('2027-10-09'), 'Happy Independence Day, Uganda!');
  assert.equal(on('2027-12-25', { ...DEFAULT_GREETINGS, off: ['christmas'] }), null); assert.equal(on('2027-12-25', { ...DEFAULT_GREETINGS, on: false }), null);
  assert.equal(on('2027-12-25', { ...DEFAULT_GREETINGS, custom: [{ title: 'We are five!', text: '', from: '2027-12-25', to: '2027-12-25' }] }), 'We are five!');
  assert.ok(occasions(2027).length >= 16); assert.ok(!JSON.stringify(occasions(2027)).toLowerCase().includes('school'));
});
