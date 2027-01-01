/** The payslip as a page with the company's letterhead. */
import { escapeHtml as e } from '../document-template-engine.js';
import { formatDocumentWithBranding } from '../document-generation.js';
import { getActiveBranding } from '../company-branding.js';
import { monthName, PAY_WAYS } from './rules.js';

const n = (v) => Number(v).toLocaleString('en-US');
const date = (d) => new Date(`${String(d).slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const last4 = (v) => (String(v).length > 4 ? `ending in ${String(v).slice(-4)}` : v);

export function slipBody(l) {
  const p = l.person; const s = (label, amount, strong) => `<tr${strong ? ' class="sum"' : ''}><td>${e(label)}</td><td>${n(amount)}</td></tr>`;
  const plus = [['Basic pay', l.basic], ...l.extras.filter((x) => !x.take).map((x) => [x.name, x.amount])].filter((x) => x[1]);
  const minus = [['PAYE', l.paye], ['NSSF', l.nssf_worker], ['Local service tax', l.lst], ...l.extras.filter((x) => x.take).map((x) => [x.name, x.amount]), ['Advance taken back', l.advance]].filter((x) => x[1]);
  const facts = [['Name', l.name], ['Position', p.position], ['Month', monthName(l.month)], ['TIN', p.tin], ['NSSF number', p.nssfNumber], ['Paid to', p.payWay && [PAY_WAYS[p.payWay], p.payName, p.payNumber && last4(p.payNumber)].filter(Boolean).join(', ')], ['Status', l.pay_state === 'paid' ? (l.paid_on ? `Paid on ${date(l.paid_on)}` : 'Nothing to pay') : 'Not paid yet']].filter((x) => x[1]);
  return `<style>.doc-header{padding:16px 32px}.doc-body{padding-top:16px}.doc-body h1{margin:0 0 8px}.doc-body h2{margin:10px 0 4px;font-size:12pt}.doc-footer{margin-top:14px;padding:10px 32px}.slip td{padding:2.5px 0;vertical-align:top;border:0}.slip{width:100%;border-collapse:collapse;margin:0 0 8px}.slip td:last-child{text-align:right;white-space:nowrap}.facts td:first-child{width:32%;color:#6B7280}.facts td:last-child{text-align:left;white-space:normal}.slip .sum td{border-top:1px solid #9CA3AF;font-weight:600}.net{display:flex;justify-content:space-between;border:1.5px solid #374151;border-radius:6px;padding:8px 14px;margin:12px 0;font-weight:700;font-size:13pt}.slip-note{font-size:9pt;color:#6B7280}</style>
<h1>Payslip</h1>
<table class="slip facts">${facts.map(([a, b]) => `<tr><td>${e(a)}</td><td>${e(b)}</td></tr>`).join('')}</table>
<h2>Earned (UGX)</h2><table class="slip">${plus.map(([a, b]) => s(a, b)).join('')}${s('Total earned', l.gross, true)}</table>
${minus.length ? `<h2>Taken off (UGX)</h2><table class="slip">${minus.map(([a, b]) => s(a, b)).join('')}${s('Total taken off', l.gross - l.net, true)}</table>` : ''}
<p class="net"><span>Take-home pay</span><span>UGX ${n(l.net)}</span></p>
${l.nssf_company ? `<p class="slip-note">The company also pays UGX ${n(l.nssf_company)} into your NSSF account. It is not taken from your pay.</p>` : ''}${l.note ? `<p class="slip-note">${e(l.note)}</p>` : ''}`;
}
export async function slipHtml(l) {
  const b = await getActiveBranding(true);
  return formatDocumentWithBranding(slipBody(l), { ...b, signature_url: null, signature_name: null }, { includeQr: false, documentTitle: `Payslip ${monthName(l.month)}` });
}
