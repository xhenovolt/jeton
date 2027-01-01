/**
 * What the Jeton login page wishes people today. Pure: works from a date, nothing else.
 * Order: a message of your own, then a public holiday or season below, then the normal heading.
 * Dates are Uganda's. Easter is calculated; the Eids and Ramadan follow the moon, so their dates
 * here can be a day out.
 */
const FIXED = [
  ['01-01', 'newYear', "New Year's Day"], ['01-26', 'liberation', 'NRM Liberation Day'],
  ['02-16', 'luwum', 'Archbishop Janani Luwum Day'], ['03-08', 'women', "International Women's Day"],
  ['05-01', 'labour', 'Labour Day'], ['06-03', 'martyrs', "Uganda Martyrs' Day"], ['06-09', 'heroes', "National Heroes' Day"],
  ['10-09', 'independence', 'Independence Day'], ['12-25', 'christmas', 'Christmas Day'], ['12-26', 'boxing', 'Boxing Day'],
];
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
const DAY = 86_400_000;

/** Easter Sunday, Gregorian calendar (Meeus/Jones/Butcher). */
function easterMs(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return Date.UTC(y, Math.floor(n / 31) - 1, (n % 31) + 1);
}

/** 1 Shawwal and 10 Dhu al-Hijja by the Umm al-Qura calendar. A year can hold two of the same Eid. */
function eids(y) {
  const f = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', { day: 'numeric', month: 'numeric', timeZone: 'UTC' });
  if (!f.resolvedOptions().calendar.startsWith('islamic')) return []; // runtime without that calendar: show none, not wrong ones
  const out = [];
  for (let ms = Date.UTC(y, 0, 1); ms < Date.UTC(y + 1, 0, 1); ms += DAY) {
    const parts = f.formatToParts(ms);
    const d = Number(parts.find((p) => p.type === 'day')?.value), m = Number(parts.find((p) => p.type === 'month')?.value);
    if (m === 10 && d === 1) out.push({ date: iso(ms), key: 'eidFitr', name: 'Eid al-Fitr', expected: true });
    if (m === 12 && d === 10) out.push({ date: iso(ms), key: 'eidAdha', name: 'Eid al-Adha', expected: true });
  }
  return out;
}

const cache = new Map();
export function publicHolidays(year) {
  const hit = cache.get(year);
  if (hit) return hit;
  const easter = easterMs(year);
  const list = [
    ...FIXED.map(([md, key, name]) => ({ date: `${year}-${md}`, key, name, expected: false })),
    { date: iso(easter - 2 * DAY), key: 'goodFriday', name: 'Good Friday', expected: false },
    { date: iso(easter + DAY), key: 'easterMonday', name: 'Easter Monday', expected: false },
    ...eids(year),
  ].sort((a, b) => a.date.localeCompare(b.date));
  cache.set(year, list);
  return list;
}


export const DEFAULT_GREETINGS = { on: true, animate: true, off: [], custom: [] };

const add = (date, days) => iso(Date.parse(date) + days * DAY);
export const kampalaToday = (now = Date.now()) => iso(now + 3 * 3_600_000);

/** From how many days before the holiday until how many after, and the words. The first match in the list wins. */
const HOLIDAYS = {
  newYear: ['New Year', 0, 6, 'Happy New Year {year}!', 'Wishing you a year of good health, good work and great results.', 'party'],
  liberation: ['Liberation Day', 0, 0, 'Happy Liberation Day!', 'Wishing you a peaceful day.', 'flag'],
  luwum: ['Archbishop Janani Luwum Day', 0, 0, 'Remembering Archbishop Janani Luwum', 'A day to remember his courage and faith.', null],
  women: ["Women's Day", 0, 0, "Happy Women's Day!", 'Thank you to every woman whose work makes this company better.', 'party'],
  goodFriday: ['Good Friday', 0, 0, 'A blessed Good Friday', 'Wishing you a day of peace and reflection.', null],
  easterMonday: ['Easter', 2, 0, 'Happy Easter!', 'Wishing you joy, hope and time with the people you love.', 'lights'],
  labour: ['Labour Day', 0, 0, 'Happy Labour Day!', 'Thank you for the work you do. Today, rest if you can.', 'party'],
  martyrs: ['Uganda Martyrs\' Day', 0, 0, "Happy Uganda Martyrs' Day", 'Remembering their faith and courage.', null],
  heroes: ["National Heroes' Day", 0, 0, "Happy National Heroes' Day!", 'Everyone who does honest work is a hero to somebody.', 'flag'],
  independence: ['Independence Day', 0, 0, 'Happy Independence Day, Uganda!', 'For God and my country.', 'flag'],
  christmas: ['Christmas', 5, 0, 'Merry Christmas!', 'Wishing you a joyful Christmas with family and friends.', 'snow'],
  boxing: ['Boxing Day', 0, 0, 'Happy Boxing Day!', 'We hope your Christmas was a joyful one.', 'snow'],
  eidFitr: ['Eid al-Fitr', 0, 2, 'Eid Mubarak!', 'Wishing you and your family a blessed Eid al-Fitr.', 'lights'],
  eidAdha: ['Eid al-Adha', 0, 2, 'Eid Mubarak!', 'Wishing you and your family a blessed Eid al-Adha.', 'lights'],
};

/** Every occasion of a year, in date order. */
export function occasions(year) {
  const out = [];
  for (const h of publicHolidays(year)) {
    const [name, before, after, title, text, decor] = HOLIDAYS[h.key];
    out.push({ id: h.key, name, from: add(h.date, -before), to: add(h.date, after), title: title.replace('{year}', String(year)), text, decor });
    // Ramadan is the month before; greet its first three days.
    if (h.key === 'eidFitr') out.push({ id: 'ramadan', name: 'Start of Ramadan', from: add(h.date, -30), to: add(h.date, -28), title: 'Ramadan Kareem', text: 'Wishing you a blessed and peaceful month.', decor: 'lights' });
  }
  out.push({ id: 'yearEnd', name: 'End of the year', from: `${year}-12-27`, to: `${year}-12-30`, title: 'Compliments of the season!', text: 'Thank you for a wonderful year together.', decor: 'party' });
  out.push({ id: 'newYearEve', name: "New Year's Eve", from: `${year}-12-31`, to: `${year}-12-31`, title: "Happy New Year's Eve!", text: `Thank you for ${year}. We look forward to ${year + 1} with you.`, decor: 'party' });
  return out.sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to));
}

/** The greeting for a date, or null for an ordinary day. */
export function greetingFor(date, s = DEFAULT_GREETINGS) {
  const own = s.custom.find((c) => c.from <= date && date <= c.to);
  const decorate = (g) => ({ title: g.title, text: g.text, decor: s.animate ? g.decor : null });
  if (own) return decorate({ ...own, decor: 'party' });
  if (!s.on) return null;
  const today = occasions(Number(date.slice(0, 4))).filter((o) => o.from <= date && date <= o.to && !s.off.includes(o.id));
  // Two on one day: the shorter one is the special one (an Eid inside New Year week).
  const length = (o) => Date.parse(o.to) - Date.parse(o.from);
  today.sort((a, b) => length(a) - length(b));
  return today[0] ? decorate(today[0]) : null;
}

const isDate = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && iso(Date.parse(v)) === v;
const text = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max) : '');

export function cleanGreetings(raw) {
  const r = (raw && typeof raw === 'object' ? raw : {});
  const known = new Set([...Object.keys(HOLIDAYS), 'ramadan', 'yearEnd', 'newYearEve']);
  return {
    on: r.on !== false, animate: r.animate !== false,
    off: Array.isArray(r.off) ? [...new Set(r.off.filter((x) => typeof x === 'string' && known.has(x)))] : [],
    custom: (Array.isArray(r.custom) ? r.custom : []).slice(0, 20)
      .map((c) => ({ title: text(c?.title, 80), text: text(c?.text, 200), from: c?.from, to: c?.to }))
      .filter((c) => c.title && isDate(c.from) && isDate(c.to) && c.from <= c.to),
  };
}
