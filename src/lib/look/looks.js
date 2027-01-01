/**
 * Jeton's looks: a colour and a style, turned into the CSS variables the screens already use. Pure.
 *
 * The first colour and the first style change nothing, so Jeton looks as it always did until somebody
 * chooses. Text on a button and a link on the page are always kept readable (4.5:1), whatever colour is chosen.
 */

/** [group, id, name, main colour, second colour] */
export const COLOURS = [
  ['Blue', 'blue', 'Jeton Blue', '#3b82f6', '#6366f1'],
  ['Green', 'jeton', 'Jeton Green', '#23705f', '#7fb069'],
  ['Blue', 'sky', 'Sky Blue', '#2563eb', '#7c3aed'],
  ['Blue', 'royal', 'Royal', '#1e40af', '#b45309'],
  ['Blue', 'navy_gold', 'Navy and Gold', '#1e3a5f', '#92650a'],
  ['Blue', 'ocean', 'Ocean', '#0369a1', '#0f766e'],
  ['Blue', 'lake', 'Lake', '#0e7490', '#1d4ed8'],
  ['Blue', 'steel', 'Steel', '#3b5b7a', '#5b6472'],
  ['Green', 'forest', 'Forest', '#166534', '#854d0e'],
  ['Green', 'emerald', 'Emerald', '#047857', '#0e7490'],
  ['Green', 'mint', 'Mint', '#0f766e', '#4338ca'],
  ['Green', 'olive', 'Olive', '#6b5d0f', '#4d5b3a'],
  ['Green', 'madrasa', 'Green and Gold', '#14532d', '#8a6508'],
  ['Green', 'savanna', 'Savanna', '#4d7c0f', '#b45309'],
  ['Red', 'maroon', 'Maroon', '#7f1d1d', '#92650a'],
  ['Red', 'crimson', 'Crimson', '#be123c', '#334155'],
  ['Red', 'brick', 'Brick', '#9a3412', '#3f6212'],
  ['Red', 'wine', 'Wine', '#831843', '#6b4f1d'],
  ['Red', 'rose', 'Rose', '#c01c60', '#7e22ce'],
  ['Warm', 'sunset', 'Sunset', '#c2410c', '#a21caf'],
  ['Warm', 'amber', 'Amber', '#a34d06', '#1e40af'],
  ['Warm', 'cocoa', 'Cocoa', '#6f4528', '#3d6b57'],
  ['Warm', 'clay', 'Clay', '#a1452b', '#285e61'],
  ['Purple', 'violet', 'Violet', '#6d28d9', '#be185d'],
  ['Purple', 'plum', 'Plum', '#701a75', '#0f766e'],
  ['Purple', 'indigo', 'Indigo', '#4338ca', '#0369a1'],
  ['Purple', 'grape', 'Grape and Green', '#581c87', '#166534'],
  ['Neutral', 'slate', 'Slate', '#334155', '#0369a1'],
  ['Neutral', 'charcoal', 'Charcoal', '#1f2937', '#b91c1c'],
  ['Neutral', 'graphite', 'Graphite and Teal', '#374151', '#0f766e'],
  ['Classic', 'purple', 'Purple', '#8b5cf6', '#a78bfa'],
  ['Classic', 'emerald_bright', 'Emerald', '#10b981', '#34d399'],
  ['Classic', 'red', 'Red', '#ef4444', '#f97316'],
  ['Classic', 'orange', 'Orange', '#f97316', '#fb923c'],
  ['Classic', 'teal', 'Teal', '#14b8a6', '#2dd4bf'],
  ['Classic', 'pink', 'Pink', '#ec4899', '#f472b6'],
  ['Classic', 'gray', 'Gray', '#6b7280', '#9ca3af'],
].map(([group, id, name, primary, accent]) => ({ group, id, name, primary, accent }));

/** radius in rem. side: how the sidebar is coloured. tint: how much of the colour is in the page background, in percent. */
export const STYLES = [
  { id: 'classic', name: 'Classic', note: 'Jeton as it always was' },
  { id: 'dashboard', name: 'Dashboard', note: 'White cards that float on a tinted page', radius: 0.9, tint: 5, shadow: 'soft' },
  { id: 'colour', name: 'Colour sidebar', note: 'The menu in your main colour', radius: 0.75, tint: 3, side: 'colour', shadow: 'soft' },
  { id: 'dark_side', name: 'Dark sidebar', note: 'A dark menu beside a light page', radius: 0.5, tint: 2, side: 'dark', shadow: 'line' },
  { id: 'soft', name: 'Soft', note: 'Very round, gentle colours', radius: 1.4, tint: 9, shadow: 'soft' },
  { id: 'flat', name: 'Flat', note: 'No shadows, thin lines', radius: 0.3, tint: 0, shadow: 'none' },
  { id: 'sharp', name: 'Sharp', note: 'Square corners and firm lines', radius: 0, tint: 0, shadow: 'none', line: 'firm' },
  { id: 'paper', name: 'Paper', note: 'Warm, like a ledger book', radius: 0.4, paper: true, shadow: 'line' },
  { id: 'contrast', name: 'High contrast', note: 'The easiest to read', radius: 0.5, tint: 0, shadow: 'none', line: 'strong' },
];
export const colourOf = (id) => COLOURS.find((c) => c.id === id) ?? COLOURS[0];
export const styleOf = (id) => STYLES.find((s) => s.id === id) ?? STYLES[0];

/* ---- colour arithmetic ---- */
export const isHex = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const hex = (c) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
/** `part` of b in a, from 0 to 1. */
export const mix = (a, b, part) => { const x = rgb(a); const y = rgb(b); return hex(x.map((v, i) => v + (y[i] - v) * part)); };
const light = (h) => rgb(h).map((v) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }).reduce((n, v, i) => n + v * [0.2126, 0.7152, 0.0722][i], 0);
export const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
/** The colour itself, or the nearest shade of it that can be read on `on`. */
export function readableOn(colour, on, min = 4.5) {
  const to = light(on) > 0.18 ? '#000000' : '#ffffff';
  let c = colour; for (let i = 1; i <= 40 && contrast(c, on) < min; i++) c = mix(colour, to, i / 40);
  return c;
}
const channels = (h) => rgb(h).join(' ');
const SHADES = [[50, '#ffffff', 0.94], [100, '#ffffff', 0.87], [200, '#ffffff', 0.72], [300, '#ffffff', 0.5], [400, '#ffffff', 0.25], [500, '#ffffff', 0.1], [600, '#000000', 0], [700, '#000000', 0.18], [800, '#000000', 0.34], [900, '#000000', 0.5], [950, '#000000', 0.7]];
const ramp = (name, c) => Object.fromEntries(SHADES.map(([n, to, part]) => [`--color-${name}-${n}`, mix(c, to, part)]));

/** Everything a look changes, as { '--name': value }. An empty object means: as it always was. */
export function lookVars({ colour, custom, style }, dark) {
  const c = isHex(custom) ? { id: 'custom', primary: custom, accent: custom } : colourOf(colour); const s = styleOf(style);
  const plainColour = c.id === 'blue'; const out = {};
  if (plainColour && s.id === 'classic') return out;
  const page = s.paper ? (dark ? '#17140f' : '#faf5ea') : dark ? mix('#0a0a0a', c.primary, (s.tint ?? 0) / 130) : mix(s.tint ? '#f9fafb' : '#ffffff', c.primary, (s.tint ?? 0) / 100);
  const card = s.paper ? (dark ? '#211c15' : '#fffdf7') : dark ? mix('#18181b', c.primary, (s.tint ?? 0) / 100) : '#ffffff';
  const darkest = light(page) < light(card) ? page : card; const lightest = darkest === page ? card : page;
  const main = readableOn(c.primary, dark ? lightest : darkest);
  if (!plainColour) {
    const strong = readableOn(c.primary, '#ffffff'); // for buttons with white text
    Object.assign(out, ramp('blue', strong), ramp('indigo', readableOn(c.accent, '#ffffff')), {
      '--primary': channels(main), '--primary-foreground': contrast(main, '#ffffff') >= 4.5 ? '255 255 255' : '10 10 10', '--ring': channels(main),
      '--accent': channels(mix(dark ? '#18181b' : '#ffffff', c.primary, dark ? 0.28 : 0.1)),
      '--accent-foreground': channels(readableOn(c.primary, mix(dark ? '#18181b' : '#ffffff', c.primary, dark ? 0.28 : 0.1))),
    });
  }
  if (s.id !== 'classic') {
    const ink = s.paper ? (dark ? '#f0e9dc' : '#2b2418') : s.line === 'strong' ? (dark ? '#ffffff' : '#000000') : dark ? '#e5e7eb' : '#111827';
    const line = s.line === 'strong' ? 0.6 : s.line === 'firm' ? 0.3 : 0.12; const quiet = mix(card, ink, 0.06);
    Object.assign(out, {
      '--radius': `${s.radius}rem`, '--background': channels(page), '--card': channels(card), '--popover': channels(card),
      '--foreground': channels(ink), '--card-foreground': channels(ink), '--popover-foreground': channels(ink), '--secondary-foreground': channels(ink),
      '--muted': channels(quiet), '--secondary': channels(quiet), '--muted-foreground': channels(readableOn(mix(page, ink, 0.6), quiet, s.line === 'strong' ? 7 : 4.5)),
      '--border': channels(mix(card, ink, line)), '--input': channels(mix(card, ink, line + 0.08)),
    });
  }
  return out;
}

/** The menu's colours: { bg, text, muted, hover, active, activeText, border, icon }. Null keeps the normal menu. */
export function sideColours({ colour, custom, style }, dark) {
  const s = styleOf(style); if (!s.side) return null;
  const c = isHex(custom) ? custom : colourOf(colour).primary;
  const bg = s.side === 'colour' ? readableOn(mix(c, '#000000', dark ? 0.45 : 0.15), '#ffffff', 7) : mix('#111827', c, 0.08);
  return { bg, text: '#ffffff', muted: mix(bg, '#ffffff', 0.78), hover: 'rgba(255,255,255,0.10)', active: 'rgba(255,255,255,0.18)', activeText: '#ffffff', border: 'rgba(255,255,255,0.14)', icon: '#ffffff' };
}

/** Only known values, whatever was sent. */
export function cleanLook(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  return {
    colorMode: ['system', 'light', 'dark'].includes(r.colorMode) ? r.colorMode : 'system',
    accent: COLOURS.some((c) => c.id === r.accent) ? r.accent : 'blue',
    customAccent: isHex(r.customAccent?.primary) ? { primary: r.customAccent.primary, accent: r.customAccent.primary } : null,
    style: STYLES.some((s) => s.id === r.style) ? r.style : 'classic',
    gradient: ['none', 'blue-purple', 'green-teal', 'red-orange', 'neutral'].includes(r.gradient) ? r.gradient : 'none',
    glassMode: r.glassMode === true,
  };
}
