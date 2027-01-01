/** What a contract is made of: reading what was typed, and turning it into the paper. Used by the server and the screen. */
import { escapeHtml, markdownToHtml, render } from '../document-template-engine.js';

export const PAPERS = { contract: 'Work contract', nda: 'Non-disclosure agreement (NDA)' };
const ALL = ['contract', 'nda']; const WORK = ['contract'];
/** name: [label, type, papers, hint] */
export const FIELDS = {
  contract_date: ['Date of the agreement', 'date', ALL],
  worker_id: ['National ID or passport number', 'text', ALL],
  worker_address: ['Worker’s address', 'text', ALL],
  worker_phone: ['Worker’s phone', 'text', ALL],
  worker_email: ['Worker’s email', 'text', ALL],
  job_title: ['Job title', 'text', ALL],
  nda_years: ['Years it lasts after the work ends', 'text', ['nda']],
  reports_to: ['Reports to', 'text', WORK],
  start_date: ['First day', 'date', WORK],
  end_date: ['Last day', 'date', WORK],
  work_place: ['Place of work', 'text', WORK],
  hours: ['Working hours', 'text', WORK, 'For example: Monday to Friday, 8:00 to 17:00'],
  pay_amount: ['Pay', 'number', WORK],
  pay_currency: ['Currency', 'text', WORK],
  pay_every: ['Paid', 'every', WORK],
  pay_method: ['Paid by', 'text', WORK, 'For example: bank transfer'],
  commission: ['Commission', 'text', WORK, 'For example: 10% of the first year’s payment'],
  trial: ['Trial period', 'text', WORK, 'For example: 3 months. The Employment Act allows at most 6.'],
  leave_days: ['Paid leave, days a year', 'text', WORK, 'The Employment Act gives at least 21.'],
  notice: ['Notice', 'text', WORK, 'For example: one month'],
  duties: ['Duties', 'long', WORK, 'Start a line with "- " to make a list'],
};
export const EVERY = { month: 'every month', week: 'every week', day: 'for every day worked', hour: 'for every hour worked', once: 'for the whole work' };
export const DEFAULTS = { nda_years: '2', leave_days: '21', pay_currency: 'UGX', pay_every: 'month' };
/** What a clause can use, with the words the screen shows for it. */
export const TOKENS = { company_name: 'Company', company_address: 'Company’s address', worker_name: 'Worker’s name', pay: 'Pay', ...Object.fromEntries(Object.entries(FIELDS).filter(([k]) => !k.startsWith('pay_') || k === 'pay_method').map(([k, [l]]) => [k, l])) };
export const fieldsOf = (paper) => Object.keys(FIELDS).filter((k) => FIELDS[k][2].includes(paper));

export const ROLES = ['CEO, for the Company', 'Worker', 'Witness for the Company', 'Witness for the Worker', 'Human resources', 'Director', 'Parent or guardian', 'Supervisor'];
/** blank: a line to sign by hand. saved: a signature kept in Jeton. image: signed on the screen, or a picture of a signature. */
export const HOW = ['blank', 'saved', 'image'];
export const MAX_IMAGE = 300_000;
export const isPicture = (v) => typeof v === 'string' && v.length <= MAX_IMAGE && /^data:image\/(png|jpeg);base64,(iVBORw0KGgo|\/9j\/)[A-Za-z0-9+/]+={0,2}$/.test(v);

const line = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const text = (v, max) => String(v ?? '').replace(/\r\n?/g, '\n').replace(/[\uE000-\uF8FF\u0000-\u0008\u000B-\u001F]/g, '').trim().slice(0, max);
const isDay = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
const list = (v, max) => (Array.isArray(v) ? v.slice(0, max).filter((x) => x && typeof x === 'object') : []);

/** Clauses as they are kept. An empty one is left out. */
export const readClauses = (v) => list(v, 80).map((x) => ({ title: line(x.title, 150), text: text(x.text, 8000) })).filter((x) => x.title || x.text);
export const readWords = (b) => ({ title: line(b.title, 150), intro: text(b.intro, 4000), clauses: readClauses(b.clauses) });
export function readDetails(v) {
  const o = {};
  for (const [k, [, type]] of Object.entries(FIELDS)) {
    const s = type === 'long' ? text(v?.[k], 4000) : line(v?.[k], 300);
    if (!s || (type === 'date' && !isDay(s)) || (type === 'every' && !EVERY[s]) || (type === 'number' && !(Number(s) >= 0))) continue;
    o[k] = s;
  }
  const more = list(v?.more, 20).map((x) => ({ label: line(x.label, 80), value: line(x.value, 300) })).filter((x) => x.label || x.value);
  return more.length ? { ...o, more } : o;
}
export const readSigners = (v) => list(v, 12).map((x) => {
  const how = HOW.includes(x.how) ? x.how : 'blank';
  return {
    role: line(x.role, 80), name: line(x.name, 120), title: line(x.title, 120), how, date: isDay(String(x.date)) ? x.date : '',
    ...(how === 'saved' ? { saved: /^[0-9a-f-]{36}$/i.test(String(x.saved)) ? String(x.saved) : null } : {}), ...(how === 'image' ? { image: isPicture(x.image) ? x.image : null } : {}),
  };
});

export const longDay = (v) => (isDay(String(v ?? '')) ? new Date(`${v}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : '');
export const payText = (d) => (d.pay_amount ? `${d.pay_currency || 'UGX'} ${Number(d.pay_amount).toLocaleString('en-US')} ${EVERY[d.pay_every] ?? ''}`.trim() : '');

/** Every value a clause can use, as it is written on the paper. */
export const valuesOf = (c, company) => ({
  ...Object.fromEntries(Object.entries(FIELDS).map(([k, [, type]]) => [k, type === 'date' ? longDay(c.details[k]) : c.details[k] ?? ''])),
  company_name: company.name, company_address: company.address ?? '', worker_name: c.worker_name ?? '', pay: payText(c.details),
});

// A mark no keyboard makes. It stands for an empty place until the text has been laid out.
const GAP = '\uE000';
const LINE = '<span class="gap"></span>';
/** One text with its values. Whatever has no value becomes a line to fill in by hand, and is named in `missing`. */
function write(source, values, missing) {
  const filled = new Proxy(values, { get: (o, k) => (typeof k !== 'string' || o[k] ? o[k] : (missing.add(k), GAP)), has: () => true });
  const r = render(escapeHtml(source), filled);
  // A comma or full stop stays on the line of the gap before it.
  return markdownToHtml(r.html).replace(/\uE000([.,;:)])/g, `<span class="keep">${LINE}$1</span>`).replaceAll(GAP, LINE);
}

/** A bracket that was never closed, or a word in {{ }} that Jeton does not know. */
export const wrongTokens = (words) => [...new Set([words.intro, ...words.clauses.map((x) => x.text)].flatMap((t) => [...t.matchAll(/\{\{([^{}]*)\}\}/g)].map((m) => m[1].trim())).filter((k) => !TOKENS[k]))];

/**
 * The paper itself, without the letterhead. `pictures` gives the image of each signer, by place in the list.
 * Nothing typed by a person reaches the page unescaped.
 */
export function paperHtml(c, company, pictures, today) {
  const missing = new Set(); const values = valuesOf(c, company); const e = (v) => escapeHtml(v ?? '');
  const intro = write(c.intro, values, missing);
  const body = c.clauses.map((x, i) => `<section class="doc-clause"><h3 class="doc-clause-title">${i + 1}. ${e(x.title)}</h3>\n${write(x.text, values, missing)}</section>`).join('\n');
  const shown = [['Worker', c.worker_name], ...fieldsOf(c.paper).filter((k) => !['contract_date', 'duties', 'pay_amount', 'pay_currency', 'pay_every'].includes(k)).map((k) => [FIELDS[k][0], values[k]]), ...(c.paper === 'contract' ? [['Pay', values.pay]] : []), ...(c.details.more ?? []).map((m) => [m.label, m.value])].filter(([, v]) => v);
  const signer = (s, i) => {
    const pic = pictures[i];
    return `<div class="sign"><p class="role">${e(s.role)}</p><div class="ink">${pic ? `<img src="${pic}" alt="" />` : ''}</div><p class="row"><span>Signature</span></p>
<p class="row"><span>Name</span>${s.name ? e(s.name) : LINE}</p>${s.title ? `<p class="row"><span>Title</span>${e(s.title)}</p>` : ''}<p class="row"><span>Date</span>${s.date || pic ? e(longDay(s.date || today)) : LINE}</p></div>`;
  };
  const html = `<style>
.paper-title{text-align:center;font-size:17pt;margin:0 0 1em}
.gap{display:inline-block;min-width:150px;border-bottom:1px solid #1F2937;height:1em}
.keep{white-space:nowrap}
.doc-header{padding:16px 24px}.doc-body{padding:20px 24px 4px;font-size:10.5pt;line-height:1.5}.doc-clause{margin-bottom:.8em}.doc-clause-title{margin-top:.8em}
.facts{margin-bottom:1.2em}.facts th{width:38%}.doc-body .facts th,.doc-body .facts td{padding:4px 9px;font-size:10pt}
.doc-qr{margin-top:16px;padding-top:12px;display:grid;grid-template-columns:auto 1fr;column-gap:14px;text-align:left}.doc-qr svg{width:92px;height:92px;grid-row:1/3;grid-column:1}.doc-qr-caption{grid-column:2;grid-row:1;margin:0;align-self:end}.doc-qr-id{grid-column:2;grid-row:2;margin:0}
.doc-footer{margin-top:8px;padding:8px 24px;break-inside:avoid}
.signs{display:grid;grid-template-columns:1fr 1fr;gap:18px 40px;margin-top:14px}
.sign{break-inside:avoid;page-break-inside:avoid}.sign p{margin:0 0 5px}.sign .role{font-weight:600}
.ink{height:58px;border-bottom:1px solid #1F2937;display:flex;align-items:flex-end;justify-content:center}.ink img{max-height:56px;max-width:100%;object-fit:contain}
.row{font-size:10pt;display:flex;gap:8px;align-items:baseline}.row span:first-child{color:#6B7280;min-width:62px}.row .gap{flex:1;min-width:60px}
@media (max-width:520px){.signs{grid-template-columns:1fr}}
</style>
<h1 class="paper-title">${e(c.title)}</h1>
${intro}
${shown.length > 1 ? `<table class="facts"><tbody>${shown.map(([k, v]) => `<tr><th>${e(k)}</th><td>${e(v)}</td></tr>`).join('')}</tbody></table>` : ''}
${body}
${c.signers.length ? `<h3>Signatures</h3><p>By signing, each person confirms that they have read and understood this agreement.</p><div class="signs">${c.signers.map(signer).join('\n')}</div>` : ''}`;
  return { html, missing: [...missing].map((k) => TOKENS[k] ?? k) };
}

/** The clauses for the record that is kept with the finished paper. */
export const manifestOf = (c) => c.clauses.map((x, i) => ({ name: x.title, sort_order: i, inclusion: 'required', text: x.text }));
