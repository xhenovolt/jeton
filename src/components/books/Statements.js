'use client';
/** Two more reports of Accounting: every month next to each other, and every line of one account. */
import { useState } from 'react';
import { Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Loaded, Pages, Panel, Rows, day, field, getJson, num, useLoad } from '@/components/drais-control/kit';
import { saveCsv } from '@/components/payroll/parts';
import { MonthTable } from '@/components/reports/parts';
import { useToast } from '@/components/ui/Toast';

const Days = ({ range, setRange, shown }) => [['from', 'From'], ['to', 'To']].map(([k, l]) => <label key={k} className="min-w-0 flex-1 text-sm text-muted-foreground sm:flex-none">{l}<input type="date" value={range[k] || shown?.[k] || ''} onChange={(e) => setRange({ ...range, [k]: e.target.value })} className={`${field} mt-1`} /></label>);
const Save = ({ onClick, disabled }) => <Button variant="outline" onClick={onClick} disabled={disabled}><Download className="mr-2 h-4 w-4" />Download</Button>;

export function Months({ picker, range, setRange }) {
  const load = useLoad(`/api/books/months?from=${range.from}&to=${range.to}`); const d = load.data; const sum = (k) => d.months.reduce((n, m) => n + Math.round(m[k] * 100), 0) / 100;
  const line = (name, k) => ({ name, months: d.months.map((m) => m[k]), total: sum(k), strong: true });
  const rows = d ? [{ name: 'Income', head: true }, ...d.income, line('Total income', 'income'), { name: 'Expenses', head: true }, ...d.costs, line('Total expenses', 'costs'), line('Profit', 'profit')] : [];
  const save = () => saveCsv(`months-${d.from}-${d.to}.csv`, [['Income and expenses by month', `${d.from} to ${d.to}`, 'UGX'], ['', ...d.months.map((m) => m.month), 'Total'], ...rows.map((r) => (r.head ? [r.name] : [r.name, ...r.months, r.total]))]);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">{picker}<Days {...{ range, setRange }} shown={d} /><Save onClick={save} disabled={!d} /></div>
      <Loaded load={load}>{() => <Panel flush title="Income and expenses by month" note={`${day(d.from)} to ${day(d.to)}. Amounts in UGX.`}><MonthTable months={d.months} rows={rows} /></Panel>}</Loaded>
    </div>
  );
}

const side = (type) => (['asset', 'expense'].includes(type) ? 'debit' : 'credit');
export function History({ picker, range, setRange, chart, account, onAccount }) {
  const [page, setPage] = useState(1); const [busy, setBusy] = useState(false); const { showToast } = useToast(); const id = account ?? chart[0]?.id; const at = (more) => `/api/books/history?account=${id}&from=${range.from}&to=${range.to}${more}`;
  const load = useLoad(id ? at(`&page=${page}`) : null); const d = load.data;
  const save = async () => {
    setBusy(true);
    try {
      const all = await getJson(at('&all=1'));
      saveCsv(`account-${all.account.code}-${all.to}.csv`, [[`${all.account.code} ${all.account.name}`, `${all.from} to ${all.to}`, 'UGX'], ['Date', 'No.', 'What', 'Debit', 'Credit', 'Balance'], [all.from, '', 'Balance at the start', '', '', all.start], ...all.rows.map((r) => [r.date, r.number, r.description, r.debit || '', r.credit || '', r.balance]), [all.to, '', 'Together', all.debit, all.credit, all.end]]);
      if (all.pages > 1) showToast('Only the first 20,000 lines are in the file. Choose fewer days for the rest.', 'warning');
    } catch (e) { showToast(e.message, 'error'); }
    setBusy(false);
  };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">{picker}<label className="w-full text-sm text-muted-foreground sm:w-64">Account<select value={id ?? ''} onChange={(e) => { onAccount(e.target.value); setPage(1); }} className={`${field} mt-1`}>{chart.map((a) => <option key={a.id} value={a.id}>{a.code} {a.name}</option>)}</select></label>
        <Days range={range} setRange={(r) => { setRange(r); setPage(1); }} shown={d} /><Save onClick={save} disabled={!d || busy} /></div>
      <Loaded load={load}>{() => (
        <Panel flush title={`${d.account.code} ${d.account.name}`} note={`${day(d.from)} to ${day(d.to)}. Amounts in UGX. A ${side(d.account.type)} makes the balance higher.`}>
          <dl className="grid grid-cols-2 gap-3 border-t border-border px-5 py-4 text-sm sm:grid-cols-4">{[['At the start', d.start], ['Debit', d.debit], ['Credit', d.credit], ['At the end', d.end]].map(([k, v]) => <div key={k}><dt className="text-muted-foreground">{k}</dt><dd className="font-semibold tabular-nums text-foreground">{num(v)}</dd></div>)}</dl>
          <Rows id={(r) => r.id} empty="Nothing in these days." rows={d.rows} cols={[{ label: 'What', cell: (r) => <span>{r.description}<span className="block text-xs font-normal text-muted-foreground">{day(r.date)}, No. {r.number}</span></span> },
            { label: 'Debit', right: true, cell: (r) => (r.debit ? num(r.debit) : '–') }, { label: 'Credit', right: true, cell: (r) => (r.credit ? num(r.credit) : '–') }, { label: 'Balance', right: true, cell: (r) => num(r.balance) }]} />
          <Pages page={d.page} pages={d.pages} total={d.total} onPage={setPage} />
        </Panel>)}</Loaded>
    </div>
  );
}
