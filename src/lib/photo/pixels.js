/** The mathematics of the photo editor. A picture is { data, width, height } with four numbers a dot, as the browser gives it. No browser needed here. */
const clamp = (v) => (v < 0 ? 0 : v > 255 ? 255 : v); const same = (p) => ({ data: new Uint8ClampedArray(p.data), width: p.width, height: p.height });
const light = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
/** Through a table for each colour: fast for everything that looks at one number alone. */
const through = (p, r, g = r, b = r) => { const o = same(p); const d = o.data; for (let i = 0; i < d.length; i += 4) { d[i] = r[d[i]]; d[i + 1] = g[d[i + 1]]; d[i + 2] = b[d[i + 2]]; } return o; };
const table = (fn) => Uint8ClampedArray.from({ length: 256 }, (_, i) => fn(i));
const each = (p, fn) => { const o = same(p); const d = o.data; const out = [0, 0, 0]; for (let i = 0, n = 0; i < d.length; i += 4, n += 1) { fn(d[i], d[i + 1], d[i + 2], out, n); d[i] = out[0]; d[i + 1] = out[1]; d[i + 2] = out[2]; } return o; };

/** Everything from -100 to 100, 0 changes nothing. */
export const LOOK = { exposure: 0, brightness: 0, contrast: 0, highlights: 0, shadows: 0, warmth: 0, tint: 0, saturation: 0, vibrance: 0, hue: 0, fade: 0, vignette: 0 };
export function look(p, given) {
  const v = { ...LOOK, ...given }; const k = v.contrast >= 0 ? 1 + v.contrast / 60 : 1 + v.contrast / 110; const ex = 2 ** (v.exposure / 50); const f = Math.max(0, v.fade) / 100;
  const base = table((i) => { let x = i * ex + v.brightness * 0.9; x = (x - 128) * k + 128; x = clamp(x); return x * (1 - f * 0.35) + 62 * f; });
  const warm = v.warmth * 0.45; const tint = v.tint * 0.35; const o = through(p, table((i) => base[i] + warm), table((i) => base[i] - tint), table((i) => base[i] - warm));
  const sat = 1 + v.saturation / 100; const vib = v.vibrance / 100; const hi = v.highlights * 0.9; const sh = v.shadows * 0.9; const turn = (v.hue / 100) * Math.PI; const cos = Math.cos(turn); const sin = Math.sin(turn); const vg = v.vignette / 100; const cx = (p.width - 1) / 2 || 1; const cy = (p.height - 1) / 2 || 1;
  if (sat === 1 && !vib && !hi && !sh && !turn && !vg) return o;
  return each(o, (r, g, b, q, n) => {
    let L = light(r, g, b);
    if (hi || sh) { const x = L / 255; const add = hi * x * x + sh * (1 - x) * (1 - x); r += add; g += add; b += add; L += add; }
    if (turn) { const R = r * (0.213 + cos * 0.787 - sin * 0.213) + g * (0.715 - cos * 0.715 - sin * 0.715) + b * (0.072 - cos * 0.072 + sin * 0.928); const G = r * (0.213 - cos * 0.213 + sin * 0.143) + g * (0.715 + cos * 0.285 + sin * 0.14) + b * (0.072 - cos * 0.072 - sin * 0.283); b = r * (0.213 - cos * 0.213 - sin * 0.787) + g * (0.715 - cos * 0.715 + sin * 0.715) + b * (0.072 + cos * 0.928 + sin * 0.072); r = R; g = G; L = light(r, g, b); }
    let s = sat; if (vib) { const most = Math.max(r, g, b); const least = Math.min(r, g, b); s *= 1 + vib * (1 - clamp(most - least) / 255); }
    if (s !== 1) { r = L + (r - L) * s; g = L + (g - L) * s; b = L + (b - L) * s; }
    if (vg) { const dx = ((n % p.width) - cx) / cx; const dy = (Math.floor(n / p.width) - cy) / cy; const far = Math.max(0, (dx * dx + dy * dy) / 2 - 0.15) / 0.85; const m = vg > 0 ? 1 - far * vg * 0.9 : 1; r *= m; g *= m; b *= m; if (vg < 0) { const a = far * -vg * 200; r += a; g += a; b += a; } }
    q[0] = r; q[1] = g; q[2] = b;
  });
}
export const levels = (p, { black = 0, white = 255, middle = 1 }) => through(p, table((i) => 255 * clamp((i - black) / Math.max(1, white - black) * 255) ** (1 / middle) / 255 ** (1 / middle)));
/** Three points a person can move: dark, middle and light, each from -100 to 100. A smooth line goes through them. */
export function curves(p, { dark = 0, middle = 0, bright = 0, channel = 'all' }) {
  const at = [[0, 0], [64, 64 + dark * 0.6], [128, 128 + middle * 0.6], [192, 192 + bright * 0.6], [255, 255]];
  const t = table((x) => { let s = 0; while (s < 3 && x > at[s + 1][0]) s += 1; const [x0, y0] = at[s]; const [x1, y1] = at[s + 1]; const sl = (a, b) => (at[b][1] - at[a][1]) / (at[b][0] - at[a][0]); const m0 = s ? sl(s - 1, s + 1) : sl(0, 1); const m1 = s < 3 ? sl(s, s + 2) : sl(3, 4); const h = x1 - x0; const u = (x - x0) / h; return (2 * u ** 3 - 3 * u * u + 1) * y0 + (u ** 3 - 2 * u * u + u) * h * m0 + (-2 * u ** 3 + 3 * u * u) * y1 + (u ** 3 - u * u) * h * m1; });
  const id = table((x) => x); const on = (c) => (channel === 'all' || channel === c ? t : id); return through(p, on('red'), on('green'), on('blue'));
}
/** Stretches the light so that the darkest and lightest hundredth reach the ends, and takes half of a colour cast away. */
export function auto(p) {
  const h = [new Uint32Array(256), new Uint32Array(256), new Uint32Array(256)]; let n = 0; const d = p.data; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 127) { h[0][d[i]] += 1; h[1][d[i + 1]] += 1; h[2][d[i + 2]] += 1; n += 1; } if (!n) return same(p);
  const ends = h.map((c) => { let a = 0; let b = 255; let s = 0; while (a < 255 && (s += c[a]) < n * 0.006) a += 1; s = 0; while (b > 0 && (s += c[b]) < n * 0.006) b -= 1; return [a, b]; }); const A = Math.min(...ends.map((e) => e[0])); const B = Math.max(...ends.map((e) => e[1]));
  return through(p, ...ends.map(([a, b]) => { const lo = Math.min(60, (a + A) / 2); const hi = Math.max(195, (b + B) / 2); return table((i) => ((i - lo) / Math.max(1, hi - lo)) * 255); }));
}
export const invert = (p) => through(p, table((i) => 255 - i)); export const posterize = (p, { steps = 5 }) => through(p, table((i) => Math.round(Math.round((i / 255) * (steps - 1)) * (255 / (steps - 1)))));
export const gray = (p) => each(p, (r, g, b, q) => { q[0] = q[1] = q[2] = light(r, g, b); });
export const sepia = (p) => each(p, (r, g, b, q) => { q[0] = 0.393 * r + 0.769 * g + 0.189 * b; q[1] = 0.349 * r + 0.686 * g + 0.168 * b; q[2] = 0.272 * r + 0.534 * g + 0.131 * b; });
export const threshold = (p, { at = 128 }) => each(p, (r, g, b, q) => { q[0] = q[1] = q[2] = light(r, g, b) >= at ? 255 : 0; });
export const noise = (p, { amount = 20, seed = 7 }) => { let s = seed; return each(p, (r, g, b, q) => { s = (s * 1664525 + 1013904223) >>> 0; const x = (s / 4294967296 - 0.5) * amount * 2; q[0] = r + x; q[1] = g + x; q[2] = b + x; }); };
/** Three passes of an average look like a true soft blur. See-through dots do not bleed their colour. */
export function blur(p, { radius = 4 }) {
  const { width: w, height: h } = p; const r = Math.round(radius); if (r < 1) return same(p); let a = new Float32Array(p.data.length); let b = new Float32Array(p.data.length); for (let i = 0; i < a.length; i += 4) { const k = p.data[i + 3] / 255; a[i] = p.data[i] * k; a[i + 1] = p.data[i + 1] * k; a[i + 2] = p.data[i + 2] * k; a[i + 3] = p.data[i + 3]; }
  const line = (from, to, n, len, step, jump) => { for (let l = 0; l < n; l += 1) for (let c = 0; c < 4; c += 1) { const o = l * jump + c; let s = 0; for (let i = -r; i <= r; i += 1) s += from[o + Math.min(len - 1, Math.max(0, i)) * step]; for (let i = 0; i < len; i += 1) { to[o + i * step] = s / (2 * r + 1); s += from[o + Math.min(len - 1, i + r + 1) * step] - from[o + Math.max(0, i - r) * step]; } } };
  for (let k = 0; k < 3; k += 1) { line(a, b, h, w, 4, w * 4); line(b, a, w, h, w * 4, 4); } const o = same(p); for (let i = 0; i < a.length; i += 4) { const k = a[i + 3] ? 255 / a[i + 3] : 0; o.data[i] = a[i] * k; o.data[i + 1] = a[i + 1] * k; o.data[i + 2] = a[i + 2] * k; o.data[i + 3] = a[i + 3]; } return o;
}
export function sharpen(p, { amount = 60, radius = 2 }) { const s = blur(p, { radius }); const o = same(p); const k = amount / 60; for (let i = 0; i < o.data.length; i += 1) if (i % 4 < 3) o.data[i] = p.data[i] + (p.data[i] - s.data[i]) * k; return o; }
/** Softens skin and keeps edges: the blur only where the picture is nearly even. */
export function smooth(p, { amount = 50 }) { const s = blur(p, { radius: Math.max(2, Math.round(Math.min(p.width, p.height) / 180)) }); const o = same(p); const reach = 10 + amount * 0.35; for (let i = 0; i < o.data.length; i += 4) { const d = Math.abs(light(p.data[i] - s.data[i], p.data[i + 1] - s.data[i + 1], p.data[i + 2] - s.data[i + 2])); const k = (amount / 100) * Math.max(0, 1 - d / reach); for (let c = 0; c < 3; c += 1) o.data[i + c] = p.data[i + c] + (s.data[i + c] - p.data[i + c]) * k; } return o; }
const grid = (p, m, plus = 0) => { const o = same(p); const { width: w, height: h, data: d } = p; for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) for (let c = 0; c < 3; c += 1) { let s = plus; for (let j = 0; j < 9; j += 1) if (m[j]) s += m[j] * d[(Math.min(h - 1, Math.max(0, y + Math.floor(j / 3) - 1)) * w + Math.min(w - 1, Math.max(0, x + (j % 3) - 1))) * 4 + c]; o.data[(y * w + x) * 4 + c] = s; } return o; };
export const emboss = (p) => grid(p, [-2, -1, 0, -1, 1, 1, 0, 1, 2]); export const outline = (p) => invert(gray(grid(p, [-1, -1, -1, -1, 8, -1, -1, -1, -1])));
export function pixelate(p, { size = 12 }) { const o = same(p); const { width: w, height: h } = p; for (let y = 0; y < h; y += size) for (let x = 0; x < w; x += size) { const s = [0, 0, 0, 0]; let n = 0; for (let b = y; b < Math.min(h, y + size); b += 1) for (let a = x; a < Math.min(w, x + size); a += 1) { for (let c = 0; c < 4; c += 1) s[c] += p.data[(b * w + a) * 4 + c]; n += 1; } for (let b = y; b < Math.min(h, y + size); b += 1) for (let a = x; a < Math.min(w, x + size); a += 1) for (let c = 0; c < 4; c += 1) o.data[(b * w + a) * 4 + c] = s[c] / n; } return o; }

/* ---- choosing a part of the picture: one number a dot, 0 not chosen, 255 chosen ---- */
const near = (d, i, j, t) => { const a = d[i] - d[j]; const b = d[i + 1] - d[j + 1]; const c = d[i + 2] - d[j + 2]; const e = d[i + 3] - d[j + 3]; return a * a + b * b + c * c + e * e <= t; };
const flood = (w, h, mask, stack, ok) => { while (stack.length) { const n = stack.pop(); const x = n % w; if (x > 0 && !mask[n - 1] && ok(n - 1, n)) { mask[n - 1] = 255; stack.push(n - 1); } if (x < w - 1 && !mask[n + 1] && ok(n + 1, n)) { mask[n + 1] = 255; stack.push(n + 1); } if (n >= w && !mask[n - w] && ok(n - w, n)) { mask[n - w] = 255; stack.push(n - w); } if (n < w * (h - 1) && !mask[n + w] && ok(n + w, n)) { mask[n + w] = 255; stack.push(n + w); } } return mask; };
export function wand(p, x, y, { tolerance = 32, joined = true } = {}) {
  const { width: w, height: h, data: d } = p; const mask = new Uint8Array(w * h); const s = Math.floor(y) * w + Math.floor(x); if (x < 0 || y < 0 || x >= w || y >= h) return mask; const t = tolerance * tolerance * 3;
  if (!joined) { for (let n = 0; n < mask.length; n += 1) if (near(d, n * 4, s * 4, t)) mask[n] = 255; return mask; } mask[s] = 255; return flood(w, h, mask, [s], (n) => near(d, n * 4, s * 4, t));
}
/** The background: what hangs together with the top and the sides and looks like them. The bottom is left out, because people stand there. */
export function background(p, { tolerance = 30 } = {}) {
  const { width: w, height: h, data: d } = p; const mask = new Uint8Array(w * h); const stack = []; const edge = []; for (let x = 0; x < w; x += 1) edge.push(x); for (let y = 1; y < h * 0.6; y += 1) edge.push(y * w, y * w + w - 1);
  // The few colours that the edge is mostly made of.
  const bins = new Map(); for (const n of edge) { const k = ((d[n * 4] >> 5) << 6) | ((d[n * 4 + 1] >> 5) << 3) | (d[n * 4 + 2] >> 5); const b = bins.get(k) ?? [0, 0, 0, 0]; b[0] += d[n * 4]; b[1] += d[n * 4 + 1]; b[2] += d[n * 4 + 2]; b[3] += 1; bins.set(k, b); }
  const colours = [...bins.values()].filter((b) => b[3] > edge.length * 0.04).sort((a, b) => b[3] - a[3]).slice(0, 8).map((b) => [b[0] / b[3], b[1] / b[3], b[2] / b[3]]); const t = tolerance * tolerance * 3; const step = (tolerance * 0.6) ** 2 * 3;
  const like = (n) => d[n * 4 + 3] < 20 || colours.some((c) => { const a = d[n * 4] - c[0]; const b = d[n * 4 + 1] - c[1]; const e = d[n * 4 + 2] - c[2]; return a * a + b * b + e * e <= t; });
  for (const n of edge) if (!mask[n] && like(n)) { mask[n] = 255; stack.push(n); } return flood(w, h, mask, stack, (n, from) => like(n) && near(d, n * 4, from * 4, step));
}
export const flip = (m) => m.map((v) => 255 - v); export const bothMasks = (a, b, how) => (!a ? b : a.map((v, i) => (how === 'add' ? Math.max(v, b[i]) : how === 'less' ? Math.min(v, 255 - b[i]) : Math.min(v, b[i]))));
/** Softens the edge of a choice; grow above 0 makes it wider, below 0 narrower. */
export function feather(mask, w, h, soft, grow = 0) { let m = Float32Array.from(mask); const r0 = Math.max(Math.round(soft), Math.abs(Math.round(grow))); if (!r0) return mask; const pass = (r) => { const t = new Float32Array(m.length); for (let y = 0; y < h; y += 1) { let s = 0; for (let i = -r; i <= r; i += 1) s += m[y * w + Math.min(w - 1, Math.max(0, i))]; for (let x = 0; x < w; x += 1) { t[y * w + x] = s / (2 * r + 1); s += m[y * w + Math.min(w - 1, x + r + 1)] - m[y * w + Math.max(0, x - r)]; } } for (let x = 0; x < w; x += 1) { let s = 0; for (let i = -r; i <= r; i += 1) s += t[Math.min(h - 1, Math.max(0, i)) * w + x]; for (let y = 0; y < h; y += 1) { m[y * w + x] = s / (2 * r + 1); s += t[Math.min(h - 1, y + r + 1) * w + x] - t[Math.max(0, y - r) * w + x]; } } };
  if (grow) { pass(Math.abs(Math.round(grow))); m = m.map((v) => (grow > 0 ? (v > 12 ? 255 : 0) : v > 243 ? 255 : 0)); } if (soft) { pass(Math.round(soft)); pass(Math.max(1, Math.round(soft / 2))); } return Uint8Array.from(m); }
/** Only the chosen part takes the change. */
export function within(before, after, mask) { if (!mask) return after; const o = same(before); for (let n = 0, i = 0; n < mask.length; n += 1, i += 4) { const k = mask[n] / 255; if (k) for (let c = 0; c < 4; c += 1) o.data[i + c] = before.data[i + c] + (after.data[i + c] - before.data[i + c]) * k; } return o; }

/* ---- brushes that change what is under them. They work on p itself; only inside mask when there is one. ---- */
const under = (p, x, y, r, hard, mask, fn) => { const { width: w, height: h } = p; for (let b = Math.max(0, Math.floor(y - r)); b <= Math.min(h - 1, Math.ceil(y + r)); b += 1) for (let a = Math.max(0, Math.floor(x - r)); a <= Math.min(w - 1, Math.ceil(x + r)); a += 1) { const d = Math.hypot(a - x, b - y) / r; if (d >= 1) continue; let k = d <= hard ? 1 : (1 - d) / (1 - hard || 1); if (mask) k *= mask[b * w + a] / 255; if (k > 0) fn((b * w + a) * 4, k, a, b); } };
const part = (p, x, y, r) => { const X = Math.max(0, Math.floor(x - r)); const Y = Math.max(0, Math.floor(y - r)); const w = Math.min(p.width, Math.ceil(x + r) + 1) - X; const h = Math.min(p.height, Math.ceil(y + r) + 1) - Y; if (w < 1 || h < 1) return null; const o = { data: new Uint8ClampedArray(w * h * 4), width: w, height: h, X, Y }; for (let j = 0; j < h; j += 1) o.data.set(p.data.subarray(((Y + j) * p.width + X) * 4, ((Y + j) * p.width + X + w) * 4), j * w * 4); return o; };
export function touch(p, kind, x, y, r, { strength = 0.5, hard = 0.3, mask = null, from = null } = {}) {
  const d = p.data;
  if (kind === 'blur' || kind === 'sharpen') { const q = part(p, x, y, r + 4); if (!q) return; const s = kind === 'blur' ? blur(q, { radius: 2 }) : sharpen(q, { amount: 30, radius: 1 }); under(p, x, y, r, hard, mask, (i, k, a, b) => { const j = ((b - q.Y) * q.width + a - q.X) * 4; for (let c = 0; c < 4; c += 1) d[i + c] += (s.data[j + c] - d[i + c]) * k * strength; }); } else if (kind === 'dodge' || kind === 'burn') under(p, x, y, r, hard, mask, (i, k) => { const m = kind === 'dodge' ? 1 + 0.18 * k * strength : 1 - 0.14 * k * strength; const add = kind === 'dodge' ? 3 * k * strength : 0; for (let c = 0; c < 3; c += 1) d[i + c] = d[i + c] * m + add; });
  else if (kind === 'colour' || kind === 'pale') under(p, x, y, r, hard, mask, (i, k) => { const L = light(d[i], d[i + 1], d[i + 2]); const m = 1 + (kind === 'colour' ? 0.16 : -0.2) * k * strength; for (let c = 0; c < 3; c += 1) d[i + c] = L + (d[i + c] - L) * m; });
  else if (kind === 'redeye') under(p, x, y, r, 0.8, mask, (i, k) => { const m = Math.max(d[i + 1], d[i + 2]); if (d[i] > m * 1.45 && d[i] > 60) d[i] += ((d[i + 1] + d[i + 2]) / 2 - d[i]) * k; });
  else if (kind === 'smudge' && from) { const q = part(p, from.x, from.y, r); if (!q) return; const dx = Math.round(x - from.x); const dy = Math.round(y - from.y); under(p, x, y, r, hard, mask, (i, k, a, b) => { const X = a - dx - q.X; const Y = b - dy - q.Y; if (X < 0 || Y < 0 || X >= q.width || Y >= q.height) return; const j = (Y * q.width + X) * 4; for (let c = 0; c < 4; c += 1) d[i + c] += (q.data[j + c] - d[i + c]) * k * strength; }); }
}
/** Takes a spot away: finds a piece nearby whose edge fits best, and puts it there in the colour of this place. */
export function spot(p, x, y, r, mask = null) {
  const { width: w, height: h, data: d } = p; const at = (X, Y) => (Math.min(h - 1, Math.max(0, Math.round(Y))) * w + Math.min(w - 1, Math.max(0, Math.round(X)))) * 4; const R = r * 1.25; const ring = Array.from({ length: 28 }, (_, i) => [Math.cos((i / 28) * 2 * Math.PI) * R, Math.sin((i / 28) * 2 * Math.PI) * R]);
  let best = null; for (let t = 0; t < 32; t += 1) { const far = r * (t % 2 ? 2.5 : 3.6); const dx = Math.round(Math.cos((t / 32) * 2 * Math.PI) * far); const dy = Math.round(Math.sin((t / 32) * 2 * Math.PI) * far); if (x + dx - R < 0 || y + dy - R < 0 || x + dx + R > w - 1 || y + dy + R > h - 1) continue; let cost = 0; for (const [a, b] of ring) { const i = at(x + a, y + b); const j = at(x + dx + a, y + dy + b); cost += (d[i] - d[j]) ** 2 + (d[i + 1] - d[j + 1]) ** 2 + (d[i + 2] - d[j + 2]) ** 2; } if (!best || cost < best.cost) best = { cost, dx, dy }; }
  if (!best) return false; const src = new Uint8ClampedArray(d); const diff = ring.map(([a, b]) => { const i = at(x + a, y + b); const j = at(x + best.dx + a, y + best.dy + b); return [a, b, src[i] - src[j], src[i + 1] - src[j + 1], src[i + 2] - src[j + 2]]; });
  under(p, x, y, r * 1.15, 0.75, mask, (i, k, a, b) => { const j = at(a + best.dx, b + best.dy); let W = 0; const s = [0, 0, 0]; for (const g of diff) { const q = 1 / (1 + (a - x - g[0]) ** 2 + (b - y - g[1]) ** 2); W += q; s[0] += g[2] * q; s[1] += g[3] * q; s[2] += g[4] * q; } for (let c = 0; c < 3; c += 1) d[i + c] += (src[j + c] + s[c] / W - d[i + c]) * k; }); return true;
}
export const hex = (r, g, b) => `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
