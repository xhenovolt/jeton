import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../src/lib/photo/pixels.js';

const pic = (w, h, fn) => { const data = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < w * h; i += 1) data.set(fn(i % w, Math.floor(i / w)), i * 4); return { data, width: w, height: h }; };
const at = (p, x, y) => [...p.data.slice((y * p.width + x) * 4, (y * p.width + x) * 4 + 4)]; const close = (a, b, d = 2) => a.every((v, i) => Math.abs(v - b[i]) <= d);
const ramp = pic(64, 48, (x, y) => [x * 4, y * 5, 120, 255]);

test('nothing moved changes nothing', () => {
  for (const o of [P.look(ramp, {}), P.levels(ramp, {}), P.curves(ramp, {}), P.blur(ramp, { radius: 0 }), P.sharpen(ramp, { amount: 0 }), P.smooth(ramp, { amount: 0 })]) assert.ok(o.data.every((v, i) => Math.abs(v - ramp.data[i]) <= 1));
  assert.ok(P.look(ramp, { hue: 0.0001 }).data.every((v, i) => Math.abs(v - ramp.data[i]) <= 2)); assert.deepEqual(P.invert(P.invert(ramp)).data, ramp.data);
});
test('each control goes the way its name says, and leaves see-through alone', () => {
  const g = pic(4, 4, () => [100, 120, 140, 90]); const L = (p) => at(p, 1, 1).slice(0, 3).reduce((a, b) => a + b); const spread = (p) => { const [r, , b] = at(p, 1, 1); return Math.abs(b - r); };
  for (const k of ['exposure', 'brightness', 'shadows']) { assert.ok(L(P.look(g, { [k]: 40 })) > L(g), k); assert.ok(L(P.look(g, { [k]: -40 })) < L(g), k); }
  assert.ok(spread(P.look(g, { saturation: 60 })) > 40); assert.equal(spread(P.look(g, { saturation: -100 })), 0); const w = at(P.look(g, { warmth: 50 }), 0, 0); assert.ok(w[0] > 100 && w[2] < 140); assert.equal(w[3], 90);
  const v = pic(41, 41, () => [200, 200, 200, 255]); const o = P.look(v, { vignette: 80 }); assert.equal(at(o, 20, 20)[0], 200); assert.ok(at(o, 0, 0)[0] < 100); const turned = at(P.look(pic(2, 2, () => [200, 40, 40, 255]), { hue: 66 }), 0, 0); assert.ok(turned[0] < Math.max(turned[1], turned[2]), String(turned));
  const dull = P.auto(pic(64, 4, (x) => [90 + x, 90 + x, 90 + x, 255])); assert.ok(at(dull, 63, 0)[0] - at(dull, 0, 0)[0] > 80); assert.ok(close(at(P.curves(ramp, { middle: 50 }), 32, 10), [158, 50, 150, 255], 6));
});
test('a blur keeps the average and does not colour the edge of a cut-out', () => {
  const s = pic(40, 40, (x) => (x < 20 ? [255, 0, 0, 255] : [0, 0, 0, 0])); const b = P.blur(s, { radius: 3 }); const e = at(b, 20, 20); assert.ok(e[3] > 60 && e[3] < 200); assert.ok(close(e.slice(0, 3), [255, 0, 0], 3), String(e));
  const sum = (p) => p.data.reduce((a, v) => a + v, 0); const d = pic(60, 60, (x, y) => (Math.hypot(x - 30, y - 30) < 8 ? [200, 200, 200, 255] : [10, 10, 10, 255])); assert.ok(Math.abs(sum(P.blur(d, { radius: 4 })) / sum(d) - 1) < 0.01);
});
test('choosing: the wand stops at an edge, and the background is found around a person', () => {
  const p = pic(80, 80, (x, y) => (Math.hypot(x - 40, y - 30) < 14 || (Math.abs(x - 40) < 22 && y > 46) ? [120, 70, 50, 255] : [205 + (x % 7), 215 + (y % 6), 225, 255])); const n = (m) => m.reduce((a, v) => a + (v > 127), 0);
  const w = P.wand(p, 40, 30, { tolerance: 20 }); assert.ok(w[30 * 80 + 40] && !w[5 * 80 + 5]); assert.ok(n(P.wand(p, 2, 2, { tolerance: 20, joined: false })) > 3000); assert.equal(n(P.wand(p, -1, 2)), 0);
  const b = P.background(p); assert.ok(b[2 * 80 + 2] && b[70 * 80 + 3] && !b[30 * 80 + 40] && !b[78 * 80 + 40]); const person = P.flip(b); assert.equal(n(person) + n(b), 6400);
  assert.ok(n(P.feather(b, 80, 80, 0, 2)) > n(b)); assert.ok(n(P.feather(b, 80, 80, 0, -2)) < n(b)); const soft = P.feather(b, 80, 80, 3); assert.ok(soft.some((v) => v > 20 && v < 235)); assert.equal(n(P.bothMasks(w, b, 'both')), 0); assert.equal(n(P.bothMasks(b, w, 'less')), n(b));
});
test('only the chosen part changes', () => { const m = new Uint8Array(64 * 48); m[0] = 255; const o = P.within(ramp, P.invert(ramp), m); assert.deepEqual(at(o, 0, 0), [255, 255, 135, 255]); assert.deepEqual(at(o, 1, 0), at(ramp, 1, 0)); });
test('a spot goes away, and the light of that place stays', () => {
  const face = (x) => [170 + x * 0.5, 120 + x * 0.3, 100, 255]; const p = pic(100, 100, (x, y) => (Math.hypot(x - 50, y - 50) < 4 ? [60, 20, 20, 255] : face(x))); assert.equal(P.spot(p, 50, 50, 7), true); assert.ok(close(at(p, 50, 50), face(50), 8), String(at(p, 50, 50))); assert.ok(close(at(p, 70, 50), face(70), 1)); assert.equal(P.spot(pic(10, 10, () => [1, 1, 1, 255]), 5, 5, 6), false);
});
test('brushes work under the brush and nowhere else', () => {
  for (const k of ['dodge', 'burn', 'blur', 'sharpen', 'colour', 'pale', 'redeye', 'smudge']) { const p = pic(60, 60, (x, y) => (k === 'redeye' ? [220, 40, 40, 255] : [(x * 37 + y * 91) % 200, (x * 13) % 200, 90, 255])); const q = new Uint8ClampedArray(p.data); for (let i = 0; i < 6; i += 1) P.touch(p, k, 30, 30, 8, { strength: 1, from: { x: 27, y: 30 } }); assert.notDeepEqual(at(p, 30, 30), [...q.slice((30 * 60 + 30) * 4, (30 * 60 + 30) * 4 + 4)], k); assert.deepEqual(at(p, 5, 5), [...q.slice((5 * 60 + 5) * 4, (5 * 60 + 5) * 4 + 4)], k); }
});
