'use client';
/** Shared pieces of the company reports. */
import Link from 'next/link';
import { Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Panel, field, num } from '@/components/drais-control/kit';
import { link } from '@/components/payroll/parts';
import { shortMonth } from './Columns';

export const at = (path, q) => `/api/reports/company/${path}?${new URLSearchParams(Object.entries(q).filter(([, v]) => v))}`;
export const Amount = ({ n, strong }) => <span className={`tabular-nums ${strong ? 'font-semibold' : ''} ${n < 0 ? 'text-red-600 dark:text-red-400' : ''}`}>{num(n)}</span>;
export const NotStarted = () => <Panel><p className="text-sm text-foreground">This report comes from Accounting, which has not started yet. <Link href="/app/finance/books" className={link}>Start accounting</Link></p></Panel>;
export const NoRate = ({ n }) => n > 0 && <p className="text-sm text-amber-700 dark:text-amber-300">{num(n)} money {n === 1 ? 'record is' : 'records are'} left out because there is no exchange rate for {n === 1 ? 'it' : 'them'}. <Link href="/app/finance/books" className={link}>See which, under To check</Link></p>;

/** The days or months of a report, and the download. */
export function Range({ type = 'date', range, onRange, shown, onSave, children }) {
  return (
    <div className="flex flex-wrap items-end gap-3">
      {[['from', 'From'], ['to', 'To']].map(([k, l]) => <label key={k} className="min-w-0 flex-1 text-sm text-muted-foreground sm:flex-none">{l}<input type={type} value={range[k] || shown?.[k] || ''} onChange={(e) => onRange({ ...range, [k]: e.target.value })} className={`${field} mt-1`} /></label>)}
      {children}
      <Button variant="outline" className="w-full sm:w-auto" onClick={onSave} disabled={!shown}><Download className="mr-2 h-4 w-4" />Download</Button>
    </div>
  );
}

/** rows: [{ name, months: [numbers], total, strong }], or { name, head: true } for a heading. */
export const MonthTable = ({ months, rows }) => (
  <div className="overflow-x-auto"><table className="w-full text-sm">
    <thead><tr className="border-y border-border bg-muted text-muted-foreground"><th scope="col" className="sticky left-0 bg-muted px-5 py-2.5 text-left font-medium"><span className="sr-only">What</span></th>{months.map((m) => <th key={m.month} scope="col" className="whitespace-nowrap px-3 py-2.5 text-right font-medium">{shortMonth(m.month)}</th>)}<th scope="col" className="px-5 py-2.5 text-right font-medium">Total</th></tr></thead>
    <tbody>{rows.map((r, i) => (r.head ? <tr key={i}><th scope="colgroup" colSpan={months.length + 2} className="px-5 pb-1 pt-4 text-left font-medium text-muted-foreground"><span className="sticky left-5">{r.name}</span></th></tr>
      : <tr key={i} className={`border-b border-border last:border-0 ${r.strong ? 'font-semibold' : ''}`}><th scope="row" className={`sticky left-0 min-w-36 max-w-44 bg-card px-5 py-2.5 text-left text-foreground ${r.strong ? '' : 'font-normal'}`}>{r.name}</th>{r.months.map((n, k) => <td key={k} className="whitespace-nowrap px-3 py-2.5 text-right text-foreground">{n ? <Amount n={n} /> : <span className="text-muted-foreground">0</span>}</td>)}<td className="whitespace-nowrap px-5 py-2.5 text-right text-foreground"><Amount n={r.total} /></td></tr>))}</tbody>
  </table></div>
);
