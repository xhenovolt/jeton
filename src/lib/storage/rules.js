/** What goes for uploaded files. No database here. */
export class StorageError extends Error { constructor(message, status = 400) { super(message); this.status = status; } }
export const no = (message, status) => { throw new StorageError(message, status); };
/** The hosting does not let more than about 4.5 MB through in one go. */
export const MAX_NEON = 4_000_000;
export const PURPOSES = { media: 'jeton/media', chat: 'jeton/chat', profile: 'jeton/people', cover: 'jeton/people', design: 'jeton/designs' };

/** From the form: either the one line Cloudinary shows (cloudinary://key:secret@name) or the three parts. An empty secret keeps the old one. */
export function readCloudinary(v, old = {}) {
  const line = String(v.url ?? '').trim().replace(/^CLOUDINARY_URL=/, '').replace(/^["']|["']$/g, '');
  if (line) {
    const m = /^cloudinary:\/\/(\d+):([\w-]+)@([\w-]+)\/?(?:\?.*)?$/.exec(line); if (!m) no('This is not a Cloudinary address. It looks like cloudinary://key:secret@name');
    return { key: m[1], secret: m[2], name: m[3] };
  }
  const t = (x) => String(x ?? '').trim(); const c = { name: t(v.name) || old.name, key: t(v.key) || old.key, secret: t(v.secret) || (t(v.name) && t(v.name) !== old.name ? '' : old.secret) };
  if (!/^[\w-]{1,80}$/.test(c.name ?? '')) no('Type the cloud name'); if (!/^\d{5,30}$/.test(c.key ?? '')) no('Type the API key. It has only digits.'); if (!/^[\w-]{8,80}$/.test(c.secret ?? '')) no('Type the API secret');
  return c;
}
/** Only these are shown inside the browser. Anything else, such as a web page or an SVG, is only ever downloaded. */
const SHOWN = /^(image\/(jpeg|png|gif|webp|avif|bmp)|video\/[\w.-]+|audio\/[\w.-]+|application\/pdf)$/;
export const shown = (type) => SHOWN.test(type);
export const cleanType = (type) => { const t = String(type ?? '').split(';')[0].trim().toLowerCase(); return /^[a-z]+\/[\w.+-]{1,90}$/.test(t) ? t : 'application/octet-stream'; };
export const resourceOf = (type) => (type.startsWith('image/') ? 'image' : /^(video|audio)\//.test(type) ? 'video' : 'raw');
/** What Cloudinary signs: the fields in order of the alphabet. */
export const toSign = (fields) => Object.keys(fields).sort().filter((k) => fields[k] !== '' && fields[k] != null).map((k) => `${k}=${fields[k]}`).join('&');
/** The list under Settings, Communication holds kinds such as image/* or endings such as pdf. doc also means docx. */
export function typeAllowed(list, type, name = '') {
  const end = /\.([a-z0-9]{1,8})$/i.exec(name)?.[1].toLowerCase().replace('jpeg', 'jpg') ?? '';
  return list.some((p) => { const x = String(p).trim().toLowerCase().replace(/^\./, '').replace('jpeg', 'jpg'); if (!x.includes('/')) return !!x && (end === x || (/^(doc|xls|ppt)$/.test(x) && end === `${x}x`)); return x.endsWith('*') ? type.startsWith(x.slice(0, -1)) : type.replace('jpeg', 'jpg') === x; });
}
