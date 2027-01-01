/** How the Jeton login page is dressed. Pure. The form and the sign-in itself are the same with any design. */
import { cleanGreetings, DEFAULT_GREETINGS } from './greetings.js';
import { contrast, isHex, mix } from './looks.js';

export const DEFAULT_LOGIN = { layout: 'card', background: 'classic', from: '#23705f', to: '#0f172a', headline: 'Welcome Back', subtext: 'Sign in to your Jeton account', footer: 'Protected by enterprise-grade security', greetings: DEFAULT_GREETINGS };
export const LOGIN_CHOICES = { layout: { card: 'Centred', split: 'Split screen' }, background: { classic: 'Moving light', plain: 'Plain', colours: 'Two colours' } };

const text = (v, max, or) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max) : or);
export function cleanLogin(raw) {
  const r = raw && typeof raw === 'object' ? raw : {}; const d = DEFAULT_LOGIN;
  const one = (k) => (typeof r[k] === 'string' && Object.hasOwn(LOGIN_CHOICES[k], r[k]) ? r[k] : d[k]);
  return {
    layout: one('layout'), background: one('background'), from: isHex(r.from) ? r.from.toLowerCase() : d.from, to: isHex(r.to) ? r.to.toLowerCase() : d.to,
    headline: text(r.headline, 80, d.headline) || d.headline, subtext: text(r.subtext, 200, d.subtext), footer: text(r.footer, 200, d.footer), greetings: cleanGreetings(r.greetings),
  };
}

/** The two colours as a background, darkened until white text can be read on both. */
export function backdrop({ from, to }) {
  const dark = (c) => { let x = c; for (let i = 1; i <= 20 && contrast(x, '#ffffff') < 4.5; i++) x = mix(c, '#000000', i / 20); return x; };
  return `linear-gradient(150deg, ${dark(from)}, ${dark(to)})`;
}
