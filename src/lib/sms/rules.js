/** PURE: what the SMS page and the server both need to know. No database, no secrets. */
import { toE164Ug } from '../phone-ug.js';

export const MAX_TEXT = 612; // four parts
export const MAX_PEOPLE = 500;

/** What each provider asks for. `secret` is never shown again once saved. */
const KEY = { key: 'apiKey', label: 'API key', secret: true };
const SENDER = { key: 'senderId', label: 'Sender ID', max: 11, help: 'The name people see. Must be approved by the provider. Empty: the provider’s own.' };
const RATE = { key: 'perMinute', label: 'Most messages per minute', number: true };
const BASE = { key: 'baseUrl', label: 'Address', url: true, help: 'Empty: the provider’s usual address.' };
export const PROVIDERS = {
  egosms: { name: 'EgoSMS', rate: 120, need: [['username', 'password']], fields: [{ key: 'username', label: 'API username' }, { key: 'password', label: 'API password', secret: true }, { key: 'environment', label: 'Mode', options: [['live', 'Live'], ['sandbox', 'Sandbox (messages do not reach phones)']] }, SENDER, RATE] },
  africas_talking: { name: "Africa's Talking", rate: 120, need: [['username', 'apiKey']], fields: [{ key: 'username', label: 'Username' }, KEY, SENDER, RATE] },
  ugatext: { name: 'UgaText', rate: 50, need: [['apiKey'], ['clientId', 'clientSecret']], fields: [KEY, { key: 'clientId', label: 'Client ID' }, { key: 'clientSecret', label: 'Client secret', secret: true, help: 'The API key alone is enough, or the client ID with its secret.' }, SENDER, BASE, RATE] },
  yoola: { name: 'Yoola SMS', rate: 120, need: [['apiKey']], fields: [KEY, BASE, RATE] },
};

/** Reads the settings somebody typed, over what was saved. An empty secret keeps the saved one; an empty other field clears it. */
export function readConfig(type, given, saved = {}) {
  const p = PROVIDERS[type];
  if (!p) return { error: 'Jeton does not know this provider' };
  const config = {};
  for (const f of p.fields) {
    const typed = given?.[f.key]; const v = typed === undefined || (f.secret && !String(typed).trim()) ? saved[f.key] : String(typed).trim();
    if (!v) continue;
    if (f.max && v.length > f.max) return { error: `${f.label}: at most ${f.max} characters` };
    if (v.length > 500) return { error: `${f.label} is too long` };
    if (f.options && !f.options.some(([o]) => o === v)) return { error: `${f.label} is not valid` };
    if (f.number && !(Number.isInteger(Number(v)) && Number(v) >= 1 && Number(v) <= 1000)) return { error: `${f.label}: a whole number from 1 to 1000` };
    if (f.url && !/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}(\/[\w./-]*)?$/i.test(v)) return { error: `${f.label}: must start with https://` };
    config[f.key] = v;
  }
  // A saved secret must not be sent to a new address by somebody who does not know it.
  if ((config.baseUrl ?? '') !== (saved.baseUrl ?? '') && Object.keys(saved).length && p.fields.some((f) => f.secret && saved[f.key] && !String(given?.[f.key] ?? '').trim())) return { error: 'Type the key again to change the address' };
  if (!p.need.some((set) => set.every((k) => config[k]))) return { error: `Fill in: ${p.need[0].map((k) => p.fields.find((f) => f.key === k).label).join(', ')}` };
  return { config };
}

/** What the browser may see: secrets only say that they are saved. */
export const showConfig = (type, config) => Object.fromEntries((PROVIDERS[type]?.fields ?? []).filter((f) => config[f.key]).map((f) => [f.key, f.secret ? true : config[f.key]]));

const GSM = new Set('@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà');
const GSM2 = new Set('^{}\\[~]|€');
/** How many SMS a text is billed as. */
export function parts(text) {
  let n = 0;
  for (const c of text) { if (GSM.has(c)) n += 1; else if (GSM2.has(c)) n += 2; else { n = -1; break; } }
  const [one, more, size] = n < 0 ? [70, 67, text.length] : [160, 153, n];
  return size === 0 ? 0 : size <= one ? 1 : Math.ceil(size / more);
}

/** Typed numbers and chosen people become one list: each number once, and what could not be read. */
export function readPeople(people) {
  const good = new Map(); const bad = [];
  for (const p of people) { const phone = toE164Ug(p.phone); if (!phone) bad.push(String(p.phone).slice(0, 30)); else if (!good.has(phone)) good.set(phone, p.name ? String(p.name).slice(0, 120) : null); }
  return { good: [...good].map(([phone, name]) => ({ phone, name })), bad };
}
/** Numbers apart by commas or lines, or by spaces when each piece is a whole number ("0741 000 001" is one). */
export const typedNumbers = (text) => String(text ?? '').split(/[,;\n]+/).map((s) => s.trim()).filter(Boolean).flatMap((s) => {
  const pieces = s.split(/\s+/);
  return !toE164Ug(s) && pieces.length > 1 && pieces.every(toE164Ug) ? pieces : [s];
}).map((phone) => ({ phone }));
