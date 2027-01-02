/**
 * Contracts and NDAs for workers.
 *
 * While it is being written, a paper lives in worker_contracts and can be changed freely. When it is finished it becomes
 * a normal Jeton document (generated_documents): numbered, frozen, with a QR code that leads to the public check page.
 * After that nothing in it changes; a new version is a new paper that replaces the old one.
 */
import { tellDeciders } from '../waiting/service.js';
import { query, withTransaction } from '../db.js';
import { getActiveBranding, getDefaultBranding } from '../company-branding.js';
import { formatDocumentWithBranding, verificationUrl, hasVerificationSecret } from '../document-generation.js';
import { generateDocument, DocumentValidationError } from '../document-service.js';
import { CONTRACTS_PERMISSIONS, CONTRACTS_SCHEMA } from './schema.js';
import { STARTERS } from './starters.js';
import { DEFAULTS, isPicture, manifestOf, PAPERS, paperHtml, readDetails, readSigners, readWords, valuesOf, wrongTokens } from './rules.js';

export class ContractError extends Error { constructor(message, status = 400) { super(message); this.status = status; } }
const no = (message, status) => { throw new ContractError(message, status); };
export const isId = (v) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(String(v));
export const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Kampala' });

let ready;
export const ensureContracts = () => (ready ??= (async () => {
  await withTransaction(async (tx) => {
    await tx('SELECT pg_advisory_xact_lock(999)'); await tx(CONTRACTS_SCHEMA);
    if ((await tx('SELECT 1 FROM worker_contract_texts LIMIT 1')).rows.length) return;
    for (const s of STARTERS) await tx('INSERT INTO worker_contract_texts (paper, kind, title, intro, clauses) VALUES ($1, $2, $3, $4, $5)', [s.paper, s.kind, s.title, s.intro, JSON.stringify(s.clauses)]);
  });
  for (const [action, text] of CONTRACTS_PERMISSIONS) {
    await query(`INSERT INTO permissions (module, action, description, name) SELECT 'contracts', $1::text, $2::text, 'contracts.' || $1::text WHERE NOT EXISTS (SELECT 1 FROM permissions WHERE module = 'contracts' AND action = $1::text)`, [action, text])
      .catch((e) => console.error('[contracts] permission', action, e.message));
  }
})().catch((e) => {
  ready = null;
  if (e.code === '42P01') throw new ContractError('The document tables are missing. Run migrations 970 and 989 under Control and Security, Database, then open this page again.', 503);
  throw e;
}));

export async function company() {
  const b = await getActiveBranding(true);
  return { name: b.organization_name, address: [b.address_line1, b.city].filter(Boolean).join(', '), named: b.organization_name !== getDefaultBranding().organization_name, branding: b };
}
/** The company's own letterhead, without the signature that other documents get at the end: here each signer has a place. */
const letterhead = (b) => ({ ...b, signature_url: null, signature_name: null, header_text: b.header_text === getDefaultBranding().header_text ? null : b.header_text });

// ── starting texts ─────────────────────────────────────────────────────────
export async function listTexts() { await ensureContracts(); return (await query('SELECT id, paper, kind, title, intro, clauses, updated_at FROM worker_contract_texts ORDER BY kind, paper')).rows; }
export async function saveText(b, userId) {
  await ensureContracts();
  const w = readWords(b); const kind = String(b.kind ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (!PAPERS[b.paper]) no('Choose a contract or an NDA');
  if (!kind) no('Type the kind of worker'); if (!w.title) no('Type a title'); if (!w.clauses.length) no('Keep at least one clause');
  const wrong = wrongTokens(w); if (wrong.length) no(`Jeton does not know {{${wrong[0]}}}. Use the buttons under the text to put in a detail.`);
  try {
    const r = b.id ? await query('UPDATE worker_contract_texts SET kind = $2, title = $3, intro = $4, clauses = $5, updated_by = $6, updated_at = NOW() WHERE id = $1 AND paper = $7 RETURNING id', [b.id, kind, w.title, w.intro, JSON.stringify(w.clauses), userId, b.paper])
      : await query('INSERT INTO worker_contract_texts (paper, kind, title, intro, clauses, updated_by) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id', [b.paper, kind, w.title, w.intro, JSON.stringify(w.clauses), userId]);
    return r.rows[0]?.id ?? no('This text is gone', 404);
  } catch (e) { if (e.code === '23505') no('There is already a text for this kind of worker'); throw e; }
}
export async function removeText(id) {
  await ensureContracts();
  return (await query('DELETE FROM worker_contract_texts WHERE id = $1 RETURNING paper, kind', [id])).rows[0] ?? no('This text is gone', 404);
}

// ── saved signatures ───────────────────────────────────────────────────────
export async function listSignatures() { await ensureContracts(); return (await query('SELECT id, name, title, image, created_at FROM worker_contract_signatures ORDER BY name')).rows; }
export async function addSignature(b, userId) {
  await ensureContracts();
  const name = String(b.name ?? '').trim().slice(0, 120); const title = String(b.title ?? '').trim().slice(0, 120);
  if (!name) no('Type the name'); if (!isPicture(b.image)) no('Draw the signature or choose a picture of it');
  return (await query('INSERT INTO worker_contract_signatures (name, title, image, created_by) VALUES ($1, $2, $3, $4) RETURNING id', [name, title, b.image, userId])).rows[0].id;
}
export async function removeSignature(id) { await ensureContracts(); return (await query('DELETE FROM worker_contract_signatures WHERE id = $1 RETURNING name', [id])).rows[0] ?? no('This signature is gone', 404); }

// ── contracts ──────────────────────────────────────────────────────────────
const SELECT = `SELECT c.*, d.unique_id, d.lifecycle_status, d.signature_status, d.is_revoked, d.issued_at, d.generated_at, d.cancellation_reason, s.name AS staff_name
  FROM worker_contracts c LEFT JOIN generated_documents d ON d.id = c.document_id LEFT JOIN staff s ON s.id = c.staff_id`;
const stateOf = (r) => (!r.document_id ? 'writing' : r.is_revoked || r.lifecycle_status === 'cancelled' ? 'cancelled' : r.lifecycle_status === 'superseded' ? 'replaced' : r.lifecycle_status === 'rejected' ? 'rejected'
  : r.lifecycle_status === 'pending_approval' ? 'approval' : r.lifecycle_status === 'approved' ? 'approved' : ['pending', 'partially_signed'].includes(r.signature_status) ? 'signing' : r.signature_status === 'executed' ? 'signed' : 'finished');

export async function listContracts() {
  await ensureContracts();
  return (await query(`${SELECT} ORDER BY c.updated_at DESC LIMIT 500`)).rows.map((r) => ({ id: r.id, paper: r.paper, kind: r.kind, title: r.title, worker: r.worker_name, number: r.unique_id, state: stateOf(r), at: r.generated_at ?? r.updated_at }));
}
export async function listStaff() {
  return (await query(`SELECT id, name, position, employment_type FROM staff WHERE COALESCE(status, 'active') <> 'terminated' AND name IS NOT NULL ORDER BY name LIMIT 1000`)).rows;
}

const row = async (id) => (isId(id) && (await query(`${SELECT} WHERE c.id = $1`, [id])).rows[0]) || no('This contract is gone', 404);

export async function makeContract({ paper, textId, staffId, name }, user) {
  await ensureContracts();
  const t = (isId(textId) && (await query('SELECT * FROM worker_contract_texts WHERE id = $1', [textId])).rows[0]) || no('Choose the kind of worker');
  if (t.paper !== paper) no('Choose the kind of worker again');
  let s = null;
  if (staffId) s = (isId(staffId) && (await query('SELECT id, name, email, phone, position, hire_date, join_date, salary, salary_currency FROM staff WHERE id = $1', [staffId])).rows[0]) || no('This person is no longer in Staff');
  const worker = (s?.name ?? String(name ?? '')).trim().slice(0, 200); if (!worker) no('Choose the worker or type a name');
  const from = s?.hire_date ?? s?.join_date;
  // A usual value is only filled in where the text speaks of it: a sales agent has no paid leave.
  const words = JSON.stringify([t.intro, t.clauses]); const usual = Object.fromEntries(Object.entries(DEFAULTS).filter(([k]) => k.startsWith('pay_') || words.includes(`{{${k}}}`)));
  const details = readDetails({
    ...usual, contract_date: today(), worker_phone: s?.phone, worker_email: s?.email, job_title: s?.position,
    start_date: from ? new Date(from).toLocaleDateString('en-CA') : '', pay_amount: paper === 'contract' && Number(s?.salary) > 0 ? Number(s.salary) : '', pay_currency: s?.salary_currency || DEFAULTS.pay_currency,
  });
  const signers = readSigners([{ role: 'CEO, for the Company' }, { role: 'Worker', name: worker }, { role: 'Witness for the Company' }]);
  return (await query(
    `INSERT INTO worker_contracts (paper, kind, title, staff_id, worker_name, intro, details, clauses, signers, created_by, created_by_email) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
    [paper, t.kind, t.title, s?.id ?? null, worker, t.intro, JSON.stringify(details), JSON.stringify(t.clauses), JSON.stringify(signers), user.userId, user.email ?? null])).rows[0].id;
}

/** The picture of each signer, by place in the list. */
async function picturesOf(signers) {
  const ids = signers.map((s) => s.saved).filter(Boolean);
  const saved = ids.length ? new Map((await query('SELECT id, image FROM worker_contract_signatures WHERE id = ANY($1::uuid[])', [ids])).rows.map((r) => [r.id, r.image])) : new Map();
  return signers.map((s) => (s.how === 'saved' ? saved.get(s.saved) ?? null : s.how === 'image' ? s.image : null));
}
async function draw(c) {
  const co = await company(); const p = paperHtml(c, co, await picturesOf(c.signers), today());
  return { missing: p.missing, html: await formatDocumentWithBranding(p.html, letterhead(co.branding), { includeQr: false, documentTitle: c.title, watermark: 'DRAFT' }) };
}

export async function getContract(id) {
  await ensureContracts();
  const r = await row(id); const state = stateOf(r);
  const base = { id: r.id, paper: r.paper, kind: r.kind, title: r.title, worker_name: r.worker_name, staff: r.staff_id, intro: r.intro, details: r.details, clauses: r.clauses, signers: r.signers, version: r.version, state, number: r.unique_id, replaces: r.replaces, at: r.generated_at, reason: r.cancellation_reason, documentId: r.document_id };
  if (!r.document_id) return { ...base, ...(await draw(r)) };
  const [doc, signatures, scans, next] = await Promise.all([
    query('SELECT html_content, verification_token FROM generated_documents WHERE id = $1', [r.document_id]),
    query('SELECT party_role, party_name, status, signed_at FROM document_signatures WHERE generated_document_id = $1 ORDER BY sort_order', [r.document_id]),
    query('SELECT id, name, uploaded_at FROM worker_contract_scans WHERE contract_id = $1 ORDER BY uploaded_at DESC', [id]),
    query('SELECT id FROM worker_contracts WHERE replaces = $1 ORDER BY created_at DESC LIMIT 1', [id]),
  ]);
  return { ...base, signers: undefined, html: doc.rows[0].html_content, check: verificationUrl(r.unique_id, doc.rows[0].verification_token), signatures: signatures.rows, scans: scans.rows, next: next.rows[0]?.id ?? null };
}

/** Saves what was typed and gives the paper back as it now looks. */
export async function saveContract(id, b, maySign) {
  await ensureContracts();
  const old = await row(id); if (old.document_id) no('This paper is finished. Make a new version to change it.', 409);
  const w = readWords(b); const signers = readSigners(b.signers);
  const had = new Set(old.signers.map((s) => s.saved).filter(Boolean));
  if (!maySign && signers.some((s) => s.saved && !had.has(s.saved))) no('You may not use a saved signature', 403);
  const r = (await query(
    `UPDATE worker_contracts SET title = $3, worker_name = $4, intro = $5, details = $6, clauses = $7, signers = $8, version = version + 1, updated_at = NOW() WHERE id = $1 AND version = $2 AND document_id IS NULL RETURNING *`,
    [id, Number(b.version) || 0, w.title, String(b.worker_name ?? '').replace(/\s+/g, ' ').trim().slice(0, 200), w.intro, JSON.stringify(readDetails(b.details)), JSON.stringify(w.clauses), JSON.stringify(signers)])).rows[0];
  if (!r) no('Somebody else changed this paper at the same time. Load the page again to see it.', 409);
  return { version: r.version, ...(await draw(r)) };
}

export async function removeContract(id) {
  await ensureContracts();
  const r = await row(id); if (r.document_id) no('A finished paper cannot be deleted. Cancel it, so that it stays on record.', 409);
  await query('DELETE FROM worker_contracts WHERE id = $1 AND document_id IS NULL', [id]);
  return r;
}

const NAMES = { contract: 'Worker contract', nda: 'Worker NDA' };
/** Every finished document needs a template. These two only name where the text came from. */
async function templateFor(paper, userId) {
  const found = await query(`SELECT id FROM document_templates WHERE name = $1 AND category = $2::text AND status NOT IN ('archived', 'deprecated') ORDER BY created_at LIMIT 1`, [NAMES[paper], paper]);
  return found.rows[0]?.id ?? (await query(
    `INSERT INTO document_templates (name, description, category, document_type, body, body_format, status, is_active, created_by) VALUES ($1, 'Used by Company, Contracts. The text itself is written there.', $2::text, $2::text, '{{clauses}}', 'html', 'published', TRUE, $3) RETURNING id`,
    [NAMES[paper], paper, userId])).rows[0].id;
}

/** From here on the paper cannot change. Numbering, freezing, signers and the link back happen together or not at all. */
export async function finishContract(id, version, user, maySign) {
  await ensureContracts();
  if (!hasVerificationSecret()) no('Jeton needs VERIFICATION_SECRET (at least 16 characters) in its settings on Vercel before it can finish a paper with a QR code.', 503);
  const c = await row(id);
  if (c.document_id) no('This paper is already finished', 409);
  if (c.version !== Number(version)) no('This paper was changed in the meantime. Look at it again first.', 409);
  if (!c.worker_name) no('Type the worker’s name'); if (!c.title) no('Type a title'); if (!c.clauses.length) no('Keep at least one clause');
  const wrong = wrongTokens(c); if (wrong.length) no(`Jeton does not know {{${wrong[0]}}}. Use the buttons under the text to put in a detail.`);
  if (c.signers.some((s) => s.how === 'saved') && !maySign) no('You may not finish a paper with a saved signature. Ask somebody who may sign.', 403);
  const pictures = await picturesOf(c.signers);
  const empty = c.signers.find((s, i) => s.how !== 'blank' && !pictures[i]);
  if (empty) no(`The signature of “${empty.name || empty.role}” is missing. Add it, or leave the place blank to sign by hand.`);
  const co = await company(); const p = paperHtml(c, co, pictures, today());
  const before = c.replaces ? (await query('SELECT document_id FROM worker_contracts WHERE id = $1', [c.replaces])).rows[0]?.document_id : null;
  const values = valuesOf(c, co);
  try {
    const { document } = await generateDocument({
      templateId: await templateFor(c.paper, user.userId), documentType: c.paper, recipientName: c.worker_name, recipientEmail: c.details.worker_email?.slice(0, 255) ?? null, recipientPhone: c.details.worker_phone?.slice(0, 20) ?? null,
      subjectStaffId: c.staff_id, subjectType: 'worker_contract', subjectId: c.id, expiresInDays: null, amendsDocumentId: before, userId: user.userId, isSuperadmin: user.role === 'superadmin',
      prepared: { title: c.title, html: p.html, manifest: manifestOf(c), data: { ...values, kind: c.kind, more: c.details.more }, branding: letterhead(co.branding) },
      afterCreate: async (tx, doc) => {
        const mine = await tx('UPDATE worker_contracts SET document_id = $2, updated_at = NOW() WHERE id = $1 AND document_id IS NULL AND version = $3 RETURNING id', [id, doc.id, c.version]);
        if (!mine.rows.length) no('This paper was changed or finished in the meantime', 409);
        for (const [i, s] of c.signers.entries()) {
          await tx(`INSERT INTO document_signatures (generated_document_id, party_role, party_name, staff_id, is_required, sort_order, status, signed_at, recorded_by, recorded_at) VALUES ($1, $2, $3, $4, TRUE, $5, $6, $7, $8, $9)`,
            [doc.id, s.role || 'Signer', s.name || s.role || 'Signer', s.role === 'Worker' ? c.staff_id : null, i, pictures[i] ? 'signed' : 'pending', pictures[i] ? new Date() : null, pictures[i] ? user.userId : null, pictures[i] ? new Date() : null]);
        }
        const signed = pictures.filter(Boolean).length; const all = c.signers.length;
        const state = !all ? 'not_required' : signed === all ? 'executed' : signed ? 'partially_signed' : 'pending';
        // Where the company asks for an approval first, the document waits for it.
        await tx(`UPDATE generated_documents SET signature_status = $2, lifecycle_status = CASE WHEN lifecycle_status = 'approved' THEN $3::text ELSE lifecycle_status END,
            issued_at = CASE WHEN lifecycle_status = 'approved' THEN NOW() END, issued_by = CASE WHEN lifecycle_status = 'approved' THEN $4::uuid END, executed_at = CASE WHEN lifecycle_status = 'approved' AND $3::text = 'executed' THEN NOW() END WHERE id = $1`,
          [doc.id, state, state === 'executed' ? 'executed' : 'issued', user.userId]);
      },
    });
    if (document.lifecycle_status === 'pending_approval') await tellDeciders('documents', 'approve', user.userId, 'A contract waits for approval', document.title);
    return { number: document.unique_id, saved: c.signers.filter((s) => s.saved).map((s) => s.name || s.role), missing: p.missing };
  } catch (e) { if (e instanceof DocumentValidationError) no(e.message, 422); throw e; }
}

/** A copy to change. When it is finished, it replaces this one. Signatures are not copied: they were given for the old text. */
export async function newVersion(id, user) {
  await ensureContracts();
  const c = await row(id); if (!c.document_id) no('This paper is not finished yet, so it can be changed directly', 409);
  if (stateOf(c) === 'replaced') no('This paper was already replaced', 409);
  const open = (await query('SELECT id FROM worker_contracts WHERE replaces = $1 AND document_id IS NULL LIMIT 1', [id])).rows[0]; if (open) return open.id;
  return (await query(
    `INSERT INTO worker_contracts (paper, kind, title, staff_id, worker_name, intro, details, clauses, signers, replaces, created_by, created_by_email) SELECT paper, kind, title, staff_id, worker_name, intro, details, clauses, $2, id, $3, $4 FROM worker_contracts WHERE id = $1 RETURNING id`,
    [id, JSON.stringify(c.signers.map((s) => ({ role: s.role, name: s.name, title: s.title, how: 'blank', date: '' }))), user.userId, user.email ?? null])).rows[0].id;
}

export async function cancelContract(id, reason, userId) {
  await ensureContracts();
  const c = await row(id); const why = String(reason ?? '').trim().slice(0, 1000);
  if (!c.document_id) no('This paper is not finished yet', 409); if (!why) no('Type the reason');
  return withTransaction(async (tx) => {
    const r = await tx(`UPDATE generated_documents SET is_revoked = TRUE, lifecycle_status = 'cancelled', cancelled_at = NOW(), cancellation_reason = $2, status = 'revoked', updated_at = NOW() WHERE id = $1 AND is_revoked = FALSE RETURNING unique_id`, [c.document_id, why]);
    if (!r.rows[0]) no('This paper is already cancelled', 409);
    await tx(`INSERT INTO document_audit_logs (document_id, action, actor_id, details) VALUES ($1, 'revoked', $2, $3)`, [c.document_id, userId, JSON.stringify({ reason: why })]);
    return r.rows[0].unique_id;
  });
}

// ── the signed paper, scanned ──────────────────────────────────────────────
export const MAX_SCAN = 4_000_000;
const KIND = [[/^%PDF-/, 'application/pdf'], [/^\x89PNG/, 'image/png'], [/^\xff\xd8\xff/, 'image/jpeg']];
export async function addScan(id, name, bytes, userId) {
  await ensureContracts();
  const c = await row(id); const state = stateOf(c);
  if (!['signing', 'signed', 'finished'].includes(state)) no('A signed copy can only be added to a finished paper that is still valid', 409);
  const type = KIND.find(([re]) => re.test(bytes.subarray(0, 8).toString('latin1')))?.[1]; if (!type) no('Choose a PDF, a JPG or a PNG');
  return withTransaction(async (tx) => {
    const scan = (await tx('INSERT INTO worker_contract_scans (contract_id, name, type, content, uploaded_by) VALUES ($1, $2, $3, $4, $5) RETURNING id', [id, String(name || 'Signed copy').slice(0, 150), type, bytes, userId])).rows[0].id;
    await tx(`UPDATE document_signatures SET status = 'signed', signed_copy_url = $2, signed_copy_name = $3, signed_at = NOW(), recorded_by = $4, recorded_at = NOW(), updated_at = NOW() WHERE generated_document_id = $1 AND status = 'pending'`, [c.document_id, `/api/contracts/${id}/scan?file=${scan}`, String(name || 'Signed copy').slice(0, 150), userId]);
    await tx(`UPDATE generated_documents SET signature_status = 'executed', lifecycle_status = 'executed', executed_at = COALESCE(executed_at, NOW()), updated_at = NOW() WHERE id = $1`, [c.document_id]);
    await tx(`INSERT INTO document_audit_logs (document_id, action, actor_id, details) VALUES ($1, 'signature_recorded', $2, $3)`, [c.document_id, userId, JSON.stringify({ scan })]);
    return scan;
  });
}
export async function getScan(id, file) {
  await ensureContracts();
  return (isId(id) && isId(file) && (await query('SELECT name, type, content FROM worker_contract_scans WHERE id = $1 AND contract_id = $2', [file, id])).rows[0]) || no('This file is gone', 404);
}
