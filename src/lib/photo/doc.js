/**
 * The picture that is being edited: layers on top of each other. A state is never changed, only replaced, and a canvas is never painted on
 * once it is part of a state. So going back is simply taking an older state. Turning, moving and cropping keep every dot of the original.
 * A layer: canvas, cx cy (its middle in the picture), sx sy (size), rot, opacity, blend, visible, mask (canvas as big as the picture), text, fx, or adjust (changes what is below).
 */
import { look, gray, sepia, invert, within, auto } from './pixels.js';

export const MAX_SIDE = 3200; let count = 0; const id = () => `l${(count += 1)}`;
export const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
export const copy = (c) => { const o = canvas(c.width, c.height); o.getContext('2d').drawImage(c, 0, 0); return o; };
export const read = (c) => c.getContext('2d').getImageData(0, 0, c.width, c.height);
export const write = (p) => { const c = canvas(p.width, p.height); c.getContext('2d').putImageData(p instanceof ImageData ? p : new ImageData(p.data, p.width, p.height), 0, 0); return c; };
export const maskCanvas = (m, w, h) => { const d = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < m.length; i += 1) d[i * 4 + 3] = m[i]; return write({ data: d, width: w, height: h }); };
export const maskOf = (c) => { const d = read(c).data; const m = new Uint8Array(c.width * c.height); for (let i = 0; i < m.length; i += 1) m[i] = d[i * 4 + 3]; return m; };

const NEW = { opacity: 1, blend: 'source-over', visible: true, sx: 1, sy: 1, rot: 0, mask: null };
export const layer = (c, more) => ({ ...NEW, id: id(), canvas: c, cx: c.width / 2, cy: c.height / 2, name: 'Layer', ...more });
export const open = (c, name = 'Photo') => { const l = layer(c, { name }); return { w: c.width, h: c.height, layers: [l], active: l.id, sel: null }; };
export const at = (s) => s.layers.find((l) => l.id === s.active) ?? s.layers[s.layers.length - 1];
export const put = (s, lid, change) => ({ ...s, layers: s.layers.map((l) => (l.id === lid ? { ...l, ...change } : l)) });
/** Above the active layer, and made active. */
export const add = (s, l) => { const i = s.layers.findIndex((x) => x.id === s.active); const ls = [...s.layers]; ls.splice(i < 0 ? ls.length : i + 1, 0, l); return { ...s, layers: ls, active: l.id }; };
export const remove = (s, lid) => { const i = s.layers.findIndex((l) => l.id === lid); const ls = s.layers.filter((l) => l.id !== lid); return ls.length ? { ...s, layers: ls, active: s.active === lid ? ls[Math.max(0, i - 1)].id : s.active } : s; };
export const again = (s, l) => add(s, { ...l, id: id(), name: `${l.name} copy` });
export const moveTo = (s, lid, by) => { const i = s.layers.findIndex((l) => l.id === lid); const j = i + by; if (j < 0 || j >= s.layers.length) return s; const ls = [...s.layers]; ls.splice(j, 0, ls.splice(i, 1)[0]); return { ...s, layers: ls }; };
export const isPlain = (s, l) => !l.adjust && !l.text && !l.fx && l.canvas.width === s.w && l.canvas.height === s.h && l.cx === s.w / 2 && l.cy === s.h / 2 && l.sx === 1 && l.sy === 1 && !l.rot;

function place(ctx, l) { ctx.translate(l.cx, l.cy); ctx.rotate(l.rot); ctx.scale(l.sx, l.sy); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(l.canvas, -l.canvas.width / 2, -l.canvas.height / 2); }
/** One layer alone, as big as the picture, with its outline and shadow but without its mask. */
function alone(s, l) {
  if (isPlain(s, l)) return l.canvas; const c = canvas(s.w, s.h); const ctx = c.getContext('2d'); ctx.save(); place(ctx, l); ctx.restore(); const { stroke, shadow } = l.fx ?? {}; if (!stroke && !shadow) return c; let top = c;
  if (stroke?.size) { const o = canvas(s.w, s.h); const q = o.getContext('2d'); for (let i = 0; i < 32; i += 1) q.drawImage(c, Math.cos((i / 32) * 2 * Math.PI) * stroke.size, Math.sin((i / 32) * 2 * Math.PI) * stroke.size); q.globalCompositeOperation = 'source-in'; q.fillStyle = stroke.colour; q.fillRect(0, 0, s.w, s.h); q.globalCompositeOperation = 'source-over'; q.drawImage(c, 0, 0); top = o; }
  if (!shadow?.size) return top; const o = canvas(s.w, s.h); const q = o.getContext('2d'); q.shadowColor = 'rgba(0,0,0,.6)'; q.shadowBlur = shadow.size; q.shadowOffsetX = q.shadowOffsetY = shadow.size / 2; q.drawImage(top, 0, 0); return o;
}
const TONES = { gray, sepia, invert, auto };
function adjusted(below, l) {
  const p = read(below); let o = look(p, l.adjust.look ?? {}); if (l.adjust.tone) o = TONES[l.adjust.tone](o); let m = null; if (l.mask) m = maskOf(l.mask); if (l.opacity < 1) m = (m ?? new Uint8Array(p.width * p.height).fill(255)).map((v) => v * l.opacity); return write(within(p, o, m));
}
/** Every layer that is to be seen, from the bottom up. */
export function compose(s, { only = null } = {}) {
  let c = canvas(s.w, s.h); let ctx = c.getContext('2d');
  for (const l of s.layers) {
    if (!l.visible || (only && !only(l))) continue; if (l.adjust) { c = adjusted(c, l); ctx = c.getContext('2d'); continue; } let d = alone(s, l);
    if (l.mask) { if (d === l.canvas) d = copy(d); const q = d.getContext('2d'); q.globalCompositeOperation = 'destination-in'; q.drawImage(l.mask, 0, 0); q.globalCompositeOperation = 'source-over'; } ctx.globalAlpha = l.opacity; ctx.globalCompositeOperation = l.blend; ctx.drawImage(d, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  } return c;
}
/** Makes a moved, turned or written layer into plain dots as big as the picture, which brushes need. */
export const bake = (s, lid) => { const l = s.layers.find((x) => x.id === lid); return l.adjust || isPlain(s, l) ? s : put(s, lid, { canvas: alone(s, l), cx: s.w / 2, cy: s.h / 2, sx: 1, sy: 1, rot: 0, text: null, fx: null }); };
export const merge = (s, lid) => { const i = s.layers.findIndex((l) => l.id === lid); if (i < 1) return s; const two = new Set([s.layers[i - 1].id, lid]); const c = compose({ ...s, layers: s.layers.map((l) => (l.id === s.layers[i - 1].id ? { ...l, blend: 'source-over' } : l)) }, { only: (l) => two.has(l.id) }); const n = layer(c, { name: s.layers[i - 1].name, blend: s.layers[i - 1].blend }); return { ...s, active: n.id, layers: [...s.layers.slice(0, i - 1), n, ...s.layers.slice(i + 1)] }; };
export const flatten = (s) => ({ ...open(compose(s)), sel: s.sel });

/* ---- the whole picture ---- */
/** Moves everything through the same turn: about the middle of the old picture, to the middle of the new one. */
function turnAll(s, w, h, angle, fx, fy, dx = 0, dy = 0, k = 1) {
  const cos = Math.cos(angle); const sin = Math.sin(angle); const go = (x, y) => { const a = (x - s.w / 2) * fx * k; const b = (y - s.h / 2) * fy * k; return [a * cos - b * sin + w / 2 + dx, a * sin + b * cos + h / 2 + dy]; };
  const mask = (m) => { const c = canvas(w, h); const q = c.getContext('2d'); q.translate(w / 2 + dx, h / 2 + dy); q.rotate(angle); q.scale(fx * k, fy * k); q.drawImage(m, -s.w / 2, -s.h / 2); return c; }; const mirror = fx * fy < 0;
  return { w, h, active: s.active, sel: null, layers: s.layers.map((l) => { const [cx, cy] = l.canvas ? go(l.cx, l.cy) : [0, 0]; return { ...l, mask: l.mask && mask(l.mask), ...(l.canvas ? { cx, cy, sx: l.sx * fx * k, sy: l.sy * fy * k, rot: (mirror ? -l.rot : l.rot) + angle } : {}) }; }) };
}
export const quarter = (s, way) => turnAll(s, s.h, s.w, (way * Math.PI) / 2, 1, 1); export const mirror = (s, upright) => turnAll(s, s.w, s.h, 0, upright ? 1 : -1, upright ? -1 : 1);
export const resize = (s, w) => { const k = w / s.w; return turnAll(s, Math.round(w), Math.max(1, Math.round(s.h * k)), 0, 1, 1, 0, 0, k); };
/** box in dots of the picture, after it was turned by angle about its middle. */
export const crop = (s, { x, y, w, h }, angle = 0) => turnAll(s, Math.max(1, Math.round(w)), Math.max(1, Math.round(h)), angle, 1, 1, s.w / 2 - x - w / 2, s.h / 2 - y - h / 2);
export const paper = (s, w, h) => turnAll(s, Math.round(w), Math.round(h), 0, 1, 1);

/* ---- writing ---- */
export const FONTS = ['Arial', 'Georgia', 'Times New Roman', 'Courier New', 'Verdana', 'Trebuchet MS', 'Impact', 'Brush Script MT'];
export function written(t) {
  const font = `${t.italic ? 'italic ' : ''}${t.bold ? '700 ' : ''}${t.size}px "${t.font}", sans-serif`; const lines = (t.text || ' ').split('\n'); const m = canvas(1, 1).getContext('2d'); m.font = font; const wide = Math.max(...lines.map((l) => m.measureText(l).width), 4); const high = t.size * 1.25; const edge = t.size * 0.3; const c = canvas(wide + edge * 2, high * lines.length + edge); const q = c.getContext('2d');
  q.font = font; q.fillStyle = t.colour; q.textBaseline = 'middle'; q.textAlign = t.align; const x = { left: edge, center: c.width / 2, right: c.width - edge }[t.align]; lines.forEach((l, i) => q.fillText(l, x, edge / 2 + high * (i + 0.5))); return c;
}

/* ---- keeping it ---- */
export async function load(blob, most = MAX_SIDE) { const url = URL.createObjectURL(blob); try { const i = await new Promise((ok, bad) => { const p = new Image(); p.onload = () => ok(p); p.onerror = () => bad(new Error('This picture cannot be opened. Choose a JPG, PNG, WebP or GIF.')); p.src = url; }); const k = Math.min(1, most / Math.max(i.naturalWidth || 800, i.naturalHeight || 800)); const c = canvas((i.naturalWidth || 800) * k, (i.naturalHeight || 800) * k); const q = c.getContext('2d'); q.imageSmoothingQuality = 'high'; q.drawImage(i, 0, 0, c.width, c.height); return c; } finally { URL.revokeObjectURL(url); } }
export const toBlob = (c, type = 'image/png', q = 0.92) => new Promise((ok, bad) => { c.toBlob((b) => (b ? ok(b) : bad(new Error('The picture could not be made.'))), type, q); });
/** As a picture file. max makes it smaller; most is the largest number of bytes, reached by giving up fineness. */
export async function picture(s, { type = 'image/png', quality = 0.92, max = 0, most = 0 } = {}) {
  let c = compose(s); const k = max ? Math.min(1, max / Math.max(c.width, c.height)) : 1; if (k < 1 || type === 'image/jpeg') { const o = canvas(c.width * k, c.height * k); const q = o.getContext('2d'); if (type === 'image/jpeg') { q.fillStyle = '#fff'; q.fillRect(0, 0, o.width, o.height); } q.imageSmoothingQuality = 'high'; q.drawImage(c, 0, 0, o.width, o.height); c = o; }
  let b = await toBlob(c, type, quality); if (most && b.size > most) { if (type === 'image/png') return picture(s, { type: 'image/jpeg', quality, max, most }); for (let q = quality - 0.1; b.size > most && q > 0.3; q -= 0.1) b = await toBlob(c, type, q); } return b;
}
/** With its layers, to go on later. */
export async function pack(s) { const all = new Map(); const ref = (c) => { if (!c) return null; if (!all.has(c)) all.set(c, all.size); return all.get(c); }; const layers = s.layers.map((l) => ({ ...l, canvas: ref(l.canvas), mask: ref(l.mask) })); return new Blob([JSON.stringify({ jetonPhoto: 1, w: s.w, h: s.h, active: s.active, layers, pictures: [...all.keys()].map((c) => c.toDataURL('image/png')) })], { type: 'application/json' }); }
export async function unpack(text) {
  let j; try { j = JSON.parse(text); } catch { /* said below */ } const bad = () => { throw new Error('This is not a photo saved with its layers'); }; if (j?.jetonPhoto !== 1 || !Array.isArray(j.layers) || !j.layers.length || !Array.isArray(j.pictures) || !(j.w > 0 && j.w <= MAX_SIDE * 2 && j.h > 0 && j.h <= MAX_SIDE * 2)) bad();
  const pics = await Promise.all(j.pictures.map(async (u) => { if (!String(u).startsWith('data:image/png;base64,')) bad(); return load(await (await fetch(u)).blob(), 20000); })); const ids = new Map(); const layers = j.layers.map((l) => { const n = { ...NEW, ...l, id: id(), canvas: pics[l.canvas] ?? null, mask: pics[l.mask] ?? null }; if (!n.canvas && !n.adjust) bad(); ids.set(l.id, n.id); return n; }); return { w: j.w, h: j.h, layers, active: ids.get(j.active) ?? layers[0].id, sel: null };
}
