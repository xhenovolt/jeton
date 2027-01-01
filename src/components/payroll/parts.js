'use client';
/** Shared pieces of the payroll screens. */
import { useState } from 'react';
import { Loader2, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { field } from '@/components/drais-control/kit';
import { useToast } from '@/components/ui/Toast';

export const link = 'font-medium text-blue-600 underline-offset-2 hover:underline dark:text-blue-400';
export const label = 'block text-sm font-medium text-foreground';
export const money = (n) => Number(n ?? 0).toLocaleString('en-US');
/** A day written as 2027-01-31, without moving it to another time zone. */
export const date = (d) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '–');
export const PAY = { unpaid: ['Not paid', 'plain'], sent: ['Sent, not confirmed', 'warn'], failed: ['Failed', 'bad'], paid: ['Paid', 'good'] };

export const Tabs = ({ tabs, tab, onTab }) => <div role="tablist" className="flex gap-1 overflow-x-auto border-b border-border">{tabs.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => onTab(k)} className={`-mb-px whitespace-nowrap border-b-2 px-4 py-2 text-sm ${tab === k ? 'border-blue-600 font-medium text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'}`}>{l}</button>)}</div>;
export const Tick = ({ checked, onChange, disabled, children, help }) => <label className="flex items-start gap-2 text-sm text-foreground"><input type="checkbox" checked={!!checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0" /><span>{children}{help && <span className="block text-xs text-muted-foreground">{help}</span>}</span></label>;

/** Allowances, bonuses, money paid back, and deductions. */
export function Extras({ list, onChange }) {
  const set = (i, v) => onChange(list.map((x, j) => (j === i ? { ...x, ...v } : x)));
  const kind = (x) => (x.take ? 'take' : x.taxed === false ? 'back' : 'add');
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium text-foreground">Added or taken off</legend>
      {list.map((x, i) => (
        <div key={i} className="grid grid-cols-[1fr_1fr_2.5rem] gap-2 rounded-lg border border-border p-2 sm:grid-cols-[1fr_9rem_8rem_2.5rem] sm:border-0 sm:p-0">
          <input value={x.name} onChange={(e) => set(i, { name: e.target.value })} maxLength={80} placeholder="Such as Transport" aria-label="What it is" className={`${field} col-span-2 sm:col-span-1`} />
          <Button type="button" variant="ghost" size="icon" aria-label={`Remove ${x.name || 'this'}`} onClick={() => onChange(list.filter((_, j) => j !== i))} className="p-0 sm:order-last"><Trash2 className="h-4 w-4 shrink-0" /></Button>
          <select value={kind(x)} onChange={(e) => set(i, { take: e.target.value === 'take', taxed: e.target.value === 'add' })} aria-label="Kind" className={field}><option value="add">Earned</option><option value="back">Paid back</option><option value="take">Taken off</option></select>
          <input type="number" min="0" step="1" inputMode="numeric" value={x.amount} onChange={(e) => set(i, { amount: e.target.value })} aria-label="Amount in UGX" placeholder="UGX" className={`${field} col-span-2 sm:col-span-1`} />
        </div>
      ))}
      <Button type="button" size="sm" variant="outline" onClick={() => onChange([...list, { name: '', amount: '', take: false, taxed: true }])}><Plus className="mr-1.5 h-4 w-4" /> Add a line</Button>
      <p className="text-xs text-muted-foreground">Earned: allowance, bonus or commission, counted for PAYE and NSSF. Paid back: money the worker spent for the company, not taxed.</p>
    </fieldset>
  );
}

/** The payslip as a PDF, or as a page to print where the server cannot make one. */
export function SlipButton({ id, name }) {
  const [busy, setBusy] = useState(false); const { showToast } = useToast();
  const go = async () => {
    setBusy(true);
    try {
      const res = await fetch(`/api/payroll/slips/${id}`, { cache: 'no-store' });
      if (res.headers.get('content-type')?.startsWith('application/pdf')) {
        const a = document.createElement('a'); a.href = URL.createObjectURL(await res.blob()); a.download = res.headers.get('content-disposition')?.match(/filename="(.+?)"/)?.[1] ?? 'payslip.pdf'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 30_000);
      } else {
        const d = await res.json().catch(() => ({})); if (!d.html) throw new Error(d.error || 'The payslip could not be made. Try again.');
        const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;width:0;height:0;border:0'; f.srcdoc = d.html; f.onload = () => { f.contentWindow.print(); setTimeout(() => f.remove(), 60_000); }; document.body.append(f);
      }
    } catch (e) { showToast(e.message, 'error'); }
    setBusy(false);
  };
  return <Button size="sm" variant="outline" disabled={busy} onClick={go} aria-label={name ? `Payslip of ${name}` : 'Payslip'}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Payslip'}</Button>;
}

/** A list for a spreadsheet. A cell that starts like a formula is kept as text. */
export function saveCsv(name, rows) {
  const cell = (v) => { const t = String(v ?? ''); return `"${(/^[=+\-@\t\r]/.test(t) && typeof v !== 'number' ? `'${t}` : t).replace(/"/g, '""')}"`; };
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([`\ufeff${rows.map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`], { type: 'text/csv;charset=utf-8' })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 30_000);
}
export const paidFields = (accounts, today) => [
  { name: 'account', label: 'Paid from', type: 'select', required: true, value: accounts.length === 1 ? accounts[0].id : '', options: [['', 'Choose an account'], ...accounts.map((a) => [a.id, a.name])] },
  { name: 'date', label: 'Day it was paid', type: 'date', required: true, value: today, max: today },
  { name: 'reference', label: 'Reference (optional)', maxLength: 120, help: 'The number on the bank or mobile money message.' },
];
