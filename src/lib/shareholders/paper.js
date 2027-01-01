/** The share register and the statement of one shareholder, as a page with the company's letterhead. */
import { escapeHtml as e } from '../document-template-engine.js';
import { formatDocumentWithBranding } from '../document-generation.js';
import { getActiveBranding } from '../company-branding.js';
import { KINDS, MONEY_KINDS } from './rules.js';

const n = (v) => Number(v).toLocaleString('en-US', { maximumFractionDigits: 2 }); const pc = (v) => `${Number(v).toLocaleString('en-US', { maximumFractionDigits: 2 })}%`;
const date = (d) => new Date(`${String(d).slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const STYLE = `<style>.doc-header{padding:16px 32px}.doc-body{padding-top:16px}.doc-body h1{margin:0 0 8px}.doc-body h2{margin:16px 0 4px;font-size:12pt}.doc-footer{margin-top:14px;padding:10px 32px}.reg{width:100%;border-collapse:collapse;margin:0 0 8px;font-size:10pt}.reg th,.reg td{padding:4px 8px 4px 0;text-align:left;vertical-align:top;border:0;border-bottom:1px solid #E5E7EB;background:none;color:inherit}.reg .r{text-align:right;white-space:nowrap}.reg tr{break-inside:avoid}.small{font-size:9pt;color:#6B7280}.sign{margin-top:44px;width:45%;border-top:1px solid #374151;padding-top:4px;font-size:9pt}</style>`;
/** cols: [label, right?]. Every cell is escaped here. */
const table = (cols, rows) => `<table class="reg"><thead><tr>${cols.map(([l, r]) => `<th${r ? ' class="r"' : ''}>${e(l)}</th>`).join('')}</tr></thead><tbody>${rows.map((row) => `<tr>${row.map((c, i) => `<td${cols[i][1] ? ' class="r"' : ''}>${e(c ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table>`;

export function registerBody(d) {
  const held = d.holders.filter((h) => h.shares > 0);
  return `${STYLE}<h1>Register of shareholders</h1><p>As it stood on ${e(date(d.on))}</p>
<h2>Shares of the company</h2>${table([['Kind of share'], ['Allowed', 1], ['Issued', 1], ['Not issued', 1], ['Nominal value, UGX', 1], ['Votes each', 1]], d.classes.map((c) => [c.name, n(c.authorised), n(c.issued), n(c.left), c.par ? n(c.par) : '', n(c.votes)]))}
<h2>Shareholders</h2>${held.length ? table([['Name'], ['Kind of share'], ['Shares', 1], ['Part of that kind', 1], ['Part of all votes', 1]], held.flatMap((h) => h.parts.map((p, i) => [i ? '' : h.name, p.name, n(p.shares), pc(p.percent), i ? '' : pc(h.votes)]))) : '<p>Nobody held shares on this day.</p>'}
<p class="small">Made from the completed share changes in the company’s records.</p><p class="sign">Signed for the company, with name and date</p>`;
}
const side = (m, id) => (m.to_id === id ? `+${n(m.shares)}` : `-${n(m.shares)}`);
export function statementBody(d, on) {
  const h = d.holder; const moves = d.moves.filter((m) => m.state === 'done').reverse(); const money = d.money.filter((m) => !m.undone_at && m.kind !== 'dividend').reverse();
  return `${STYLE}<h1>Statement of shares</h1><p><strong>${e(h.name)}</strong><br>As it stands on ${e(date(on))}</p>
<h2>Shares held</h2>${h.parts.length ? table([['Kind of share'], ['Shares', 1], ['Part of that kind', 1]], h.parts.map((p) => [p.name, n(p.shares), pc(p.percent)])) : '<p>No shares are held.</p>'}
${h.parts.length ? `<p>That is ${e(pc(h.percent))} of all issued shares and ${e(pc(h.votes))} of the votes.</p>` : ''}
${moves.length ? `<h2>How the shares changed</h2>${table([['Date'], ['Change'], ['Kind of share'], ['Shares', 1]], moves.map((m) => [date(m.done_on), `${KINDS[m.kind]}, number ${m.number}`, m.class, side(m, h.id)]))}` : ''}
${money.length ? `<h2>Money for shares (UGX)</h2>${table([['Date'], ['What'], ['Amount', 1]], money.map((m) => [date(m.paid_on), MONEY_KINDS[m.kind], n(m.amount)]))}` : ''}
${d.dividends.length ? `<h2>Dividends (UGX)</h2>${table([['Declared'], ['Shares', 1], ['Before tax', 1], ['Tax', 1], ['To you', 1], ['Paid']], d.dividends.map((x) => [date(x.declared_on), n(x.shares), n(x.gross), n(x.tax), n(x.net), x.payment_id ? date(x.paid_on) : 'Not yet']))}` : ''}
<p class="small">This statement shows what the company’s records say. It is not a share certificate.</p><p class="sign">Signed for the company, with name and date</p>`;
}
export const pageOf = async (body, title) => formatDocumentWithBranding(body, { ...(await getActiveBranding(true)), signature_url: null, signature_name: null }, { includeQr: false, documentTitle: title });
