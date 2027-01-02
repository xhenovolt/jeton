/** Photos and papers of employees and shareholders: which kinds there are, and when somebody is known. No database here. */
export class PeopleError extends Error { constructor(message, status = 400) { super(message); this.status = status; } }
export const no = (message, status) => { throw new PeopleError(message, status); };

/** one: a new one takes the place of the old one. proof: shows who the person is, and may have a number and a last day. */
export const FILE_KINDS = {
  photo: { name: 'Photo', one: true },
  id_front: { name: 'National ID, front', one: true, proof: true },
  id_back: { name: 'National ID, back', one: true, proof: true },
  passport: { name: 'Passport', one: true, proof: true },
  licence: { name: 'Driving permit', one: true, proof: true },
  registration: { name: 'Certificate of registration', one: true, proof: true },
  tin: { name: 'TIN certificate', one: true },
  letter: { name: 'Letter of recommendation' },
  cv: { name: 'CV' },
  certificate: { name: 'Certificate of study' },
  other: { name: 'Other paper' },
};
export const MAX_FILE = 4_000_000;
const TYPES = [[/^\xff\xd8\xff/, 'image/jpeg'], [/^\x89PNG\r\n\x1a\n/, 'image/png'], [/^%PDF-/, 'application/pdf']];
/** What the file really is, by its first bytes. Its name and what the browser says do not count. */
export const typeOf = (bytes) => TYPES.find(([re]) => re.test(Buffer.from(bytes.subarray(0, 8)).toString('latin1')))?.[1] ?? null;

const text = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n) || null;
export function cleanFile(info, bytes) {
  const kind = Object.hasOwn(FILE_KINDS, info.kind ?? '') ? info.kind : no('Choose what it is');
  if (!bytes.length) no('The file is empty'); if (bytes.length > MAX_FILE) no('The file is too big. At most 4 MB.', 413);
  const type = typeOf(bytes); if (!type || (kind === 'photo' && type === 'application/pdf')) no(kind === 'photo' ? 'A photo must be a JPG or a PNG' : 'Choose a JPG, a PNG or a PDF');
  const proof = !!FILE_KINDS[kind].proof; const expires = proof ? text(info.expires, 10) : null;
  if (expires && (!/^\d{4}-\d{2}-\d{2}$/.test(expires) || new Date(`${expires}T00:00:00Z`).toJSON()?.slice(0, 10) !== expires)) no('The last day is not a date');
  return { kind, type, name: text(info.name, 150) ?? FILE_KINDS[kind].name, number: proof ? text(info.number, 60) : null, expires };
}

/** files: [{ kind, expires }]. ok: known. half: one side of the national ID. expired: only papers that ran out. none: nothing. */
export function proofOf(files, { company = false, today }) {
  const good = (k) => files.some((f) => f.kind === k && !(f.expires && f.expires < today)); const has = (k) => files.some((f) => f.kind === k);
  const sets = company ? [['registration']] : [['id_front', 'id_back'], ['passport'], ['licence']];
  if (sets.some((s) => s.every(good))) return 'ok'; if (sets.some((s) => s.every(has))) return 'expired';
  return !company && (has('id_front') || has('id_back')) ? 'half' : 'none';
}
export const PROOF = { none: 'No ID', half: 'ID: one side', expired: 'ID expired' };
/** What is missing, in words. photo is not asked of a company. */
export const missing = ({ photo, proof, company }) => [!photo && !company && 'No photo', proof && proof !== 'ok' && (company ? 'No registration' : PROOF[proof])].filter(Boolean);
