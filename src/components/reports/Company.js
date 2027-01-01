'use client';
/** Company reports on the Reports page: profit for each product, cash flow, recurring income and the cost of payroll. */
import { useState } from 'react';
import Link from 'next/link';
import { Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { usePermissions } from '@/components/providers/PermissionProvider';
import { useToast } from '@/components/ui/Toast';
import { Loaded, Pages, Panel, Pick, Pill, Rows, Stat, Stats, day, field, num, sendJson, ugx, useLoad, when, words } from '@/components/drais-control/kit';
import { link, saveCsv } from '@/components/payroll/parts';
import { divide, recurringOf } from '@/lib/reports/rules';
import Columns, { shortMonth } from './Columns';

const at = (path, q) => `/api/reports/company/${path}?${new URLSearchParams(Object.entries(q).filter(([, v]) => v))}`;
const Amount = ({ n, strong }) => <span className={`tabular-nums ${strong ? 'font-semibold' : ''} ${n < 0 ? 'text-red-600 dark:text-red-400' : ''}`}>{num(n)}</span>;
const NotStarted = () => <Panel><p className="text-sm text-foreground">This report comes from Accounting, which has not started yet. <Link href="/app/finance/books" className={link}>Start accounting</Link></p></Panel>;
const NoRate = ({ n }) => n > 0 && <p className="text-sm text-amber-700 dark:text-amber-300">{num(n)} money {n === 1 ? 'record is' : 'records are'} left out because there is no exchange rate for {n === 1 ? 'it' : 'them'}. <Link href="/app/finance/books" className={link}>See which, under To check</Link></p>;

/** The days or months of a report, and the download. */
function Range({ type = 'date', range, onRange, shown, onSave, children }) {
  return (
    <div className="flex flex-wrap items-end gap-3">
      {[['from', 'From'], ['to', 'To']].map(([k, l]) => <label key={k} className="min-w-0 flex-1 text-sm text-muted-foreground sm:flex-none">{l}<input type={type} value={range[k] || shown?.[k] || ''} onChange={(e) => onRange({ ...range, [k]: e.target.value })} className={`${field} mt-1`} /></label>)}
      {children}
      <Button variant="outline" className="w-full sm:w-auto" onClick={onSave} disabled={!shown}><Download className="mr-2 h-4 w-4" />Download</Button>
    </div>
  );
}

/* ---- profit for each product ---- */

const HOW = { drais: 'From DRAIS', kind: 'By its kind' };
function Profit({ range, onRange }) {
  const [view, setView] = useState('line'); const [show, setShow] = useState('shared'); const [page, setPage] = useState(1); const [busy, setBusy] = useState(null);
  const load = useLoad(at('profit', { ...range, show, page })); const d = load.data; const { hasPermission, user } = usePermissions(); const { showToast } = useToast();
  const may = !!user?.is_superadmin || user?.role === 'superadmin' || hasPermission('finance.manage');
  if (load.error?.status === 409) return <NotStarted />;
  const parts = d && view === 'divided' ? divide(d.shared, d.products) : null;
  const rows = (d?.products ?? []).map((p) => { const share = parts?.get(p.id) ?? 0; return { ...p, share, left: p.profit - share }; });
  const extra = d ? [...(d.loose ? [{ id: 'loose', name: 'Income with no product chosen', income: d.loose, costs: 0, left: d.loose, note: true }] : []), ...(d.shared && !parts ? [{ id: 'shared', name: 'Shared costs', income: 0, costs: d.shared, left: -d.shared, note: true }] : [])] : [];
  const choose = async (what, product) => {
    setBusy(what);
    try { await sendJson('/api/reports/company/profit', { what, product }); showToast('Saved', 'success'); load.reload(); } catch (e) { showToast(e.message, 'error'); }
    setBusy(null);
  };
  const save = () => saveCsv(`profit-${d.from}-${d.to}.csv`, [['Profit by product', `${d.from} to ${d.to}`, 'UGX'], ['Product', 'Income', 'Own costs', ...(parts ? ['Part of shared costs'] : []), 'Profit'], ...[...rows, ...extra].map((p) => [p.name, p.income, p.costs, ...(parts ? [p.share ?? 0] : []), p.left]), ['Total', d.income, parts ? d.costs - d.shared : d.costs, ...(parts ? [d.shared] : []), d.profit]]);
  const options = d ? [['shared', 'Shared'], ...d.offered.map((p) => [p.id, p.name])] : [];
  return (
    <div className="space-y-4">
      <Range range={range} onRange={(r) => { onRange(r); setPage(1); }} shown={d} onSave={save}><label className="w-full text-sm text-muted-foreground sm:w-64">Shared costs<select value={view} onChange={(e) => setView(e.target.value)} className={`${field} mt-1`}><option value="line">On their own line</option><option value="divided">Divided by what each brought in</option></select></label></Range>
      <Loaded load={load}>{() => (<>
        <Stats><Stat label="Income" value={ugx(d.income)} /><Stat label="Costs" value={ugx(d.costs)} /><Stat label={d.profit < 0 ? 'Loss' : 'Profit'} value={ugx(Math.abs(d.profit))} note="The same as in Accounting" /><Stat label="Shared costs" value={ugx(d.shared)} note="Not for one product" /></Stats>
        <NoRate n={d.noRate} />
        {view === 'divided' && !parts && d.shared !== 0 && <p className="text-sm text-muted-foreground">No product has income in these days, so the shared costs cannot be divided.</p>}
        <Panel flush title="Each product" note={`${day(d.from)} to ${day(d.to)}, in UGX. Income paid in advance counts month by month.`}>
          <Rows id={(p) => p.id} empty="No products yet. Add them under Systems." rows={[...rows, ...extra]} cols={[
            { label: 'Product', cell: (p) => <span className={p.note ? 'text-muted-foreground' : 'font-medium'}>{p.name}</span> }, { label: 'Income', right: true, cell: (p) => num(p.income) }, { label: 'Own costs', right: true, cell: (p) => num(p.costs) },
            ...(parts ? [{ label: 'Part of shared costs', right: true, cell: (p) => num(p.share ?? 0) }] : []), { label: 'Profit', right: true, cell: (p) => <Amount n={p.left} strong /> }]} />
          <p className="flex justify-between border-t border-border px-5 py-3 text-sm text-foreground"><span className="font-semibold">Total</span><Amount n={d.profit} strong /></p>
        </Panel>
        <Panel flush title="Which product each cost is for" note="Costs that came with DRAIS payments are already on DRAIS. Accounting does not change." actions={<Pick label="Which costs" value={show} onChange={(v) => { setShow(v); setPage(1); }} options={[['shared', 'Shared costs'], ...d.products.map((p) => [p.id, p.name]), ['all', 'All costs']]} />}>
          <Rows id={(c) => `${c.key}:${c.account}`} empty="No costs here in these days." rows={d.list.rows} cols={[
            { label: 'Cost', cell: (c) => <span>{c.text}<span className="block text-xs font-normal text-muted-foreground">{day(c.date)}, {c.kind}</span></span> }, { label: 'UGX', right: true, cell: (c) => num(c.amount) },
            { label: 'For', cell: (c) => <span className="inline-flex flex-wrap items-center justify-end gap-2">{may ? <span className="w-48"><select aria-label={`Product for ${c.text}`} disabled={busy === c.key} value={options.some(([v]) => v === c.product) ? c.product : c.product ? 'own' : 'shared'} onChange={(e) => choose(c.key, e.target.value)} className={field}>
              {c.product && !options.some(([v]) => v === c.product) && <option value="own">{d.products.find((p) => p.id === c.product)?.name}</option>}{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}{c.by === 'hand' && <option value="forget">As it was by itself</option>}</select></span> : d.products.find((p) => p.id === c.product)?.name ?? 'Shared'}
              {HOW[c.by] && <span className="text-xs text-muted-foreground">{HOW[c.by]}</span>}</span> }]} />
          <Pages page={d.list.page} pages={d.list.pages} total={d.list.total} onPage={setPage} />
        </Panel>
        {may && d.kinds.length > 0 && <details className="rounded-xl border border-border bg-card"><summary className="cursor-pointer px-5 py-4 text-sm font-medium text-foreground">Choose for a whole kind of cost</summary>
          <p className="px-5 pb-3 text-sm text-muted-foreground">Used for every cost of that kind, also later ones, unless you chose something else for a single cost.</p>
          <div className="grid gap-3 px-5 pb-5 sm:grid-cols-2 lg:grid-cols-3">{d.kinds.map((k) => <label key={k.id} className="text-sm text-muted-foreground">{k.name}<select disabled={busy === `kind:${k.id}`} value={k.product ?? 'forget'} onChange={(e) => choose(`kind:${k.id}`, e.target.value)} className={`${field} mt-1`}><option value="forget">Shared</option>{d.offered.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>)}</div></details>}
      </>)}</Loaded>
    </div>
  );
}

/* ---- cash flow ---- */

function Cash({ range, onRange }) {
  const load = useLoad(at('cash', range)); const d = load.data;
  if (load.error?.status === 409) return <NotStarted />;
  const sum = (k) => d.months.reduce((n, m) => n + m[k], 0);
  const body = d ? [...d.groups.flatMap((g) => [{ name: g.name, head: true }, ...g.lines.map((l) => ({ name: l.name, months: l.months, total: l.total }))]),
    { name: 'Money in', months: d.months.map((m) => m.in), total: sum('in'), strong: true }, { name: 'Money out', months: d.months.map((m) => -m.out), total: -sum('out'), strong: true }, { name: 'Money we had at the end', months: d.months.map((m) => m.end), total: d.closing, strong: true }] : [];
  const save = () => saveCsv(`cash-flow-${d.from}-${d.to}.csv`, [['Cash flow', `${d.from} to ${d.to}`, 'UGX'], ['', ...d.months.map((m) => m.month), 'Total'], ['Money we had at the start', d.opening], ...body.map((r) => (r.head ? [r.name] : [r.name, ...r.months, r.total]))]);
  return (
    <div className="space-y-4">
      <Range range={range} onRange={onRange} shown={d} onSave={save} />
      <Loaded load={load}>{() => (<>
        <Stats><Stat label="At the start" value={ugx(d.opening)} note={day(d.from)} /><Stat label="Money in" value={ugx(sum('in'))} /><Stat label="Money out" value={ugx(sum('out'))} /><Stat label="At the end" value={ugx(d.closing)} note={day(d.to)} /></Stats>
        <NoRate n={d.noRate} />
        {!d.groups.length ? <Panel><p className="text-sm text-muted-foreground">No money came in or went out in these days.</p></Panel> : <>
          <Panel title="Money in and out each month" note="UGX. Moving money between our own accounts is left out."><Columns label="Money in and out each month" rows={d.months} series={[{ key: 'in', name: 'In' }, { key: 'out', name: 'Out' }]} /></Panel>
          <Panel flush title="Where it came from and went" note="UGX. Money that went out has a minus.">
            <div className="overflow-x-auto"><table className="w-full text-sm">
              <thead><tr className="border-y border-border bg-muted text-muted-foreground"><th scope="col" className="sticky left-0 bg-muted px-5 py-2.5 text-left font-medium"><span className="sr-only">What</span></th>{d.months.map((m) => <th key={m.month} scope="col" className="whitespace-nowrap px-3 py-2.5 text-right font-medium">{shortMonth(m.month)}</th>)}<th scope="col" className="px-5 py-2.5 text-right font-medium">Total</th></tr></thead>
              <tbody>{body.map((r, i) => (r.head ? <tr key={i}><th scope="colgroup" colSpan={d.months.length + 2} className="px-5 pb-1 pt-4 text-left font-medium text-muted-foreground"><span className="sticky left-5">{r.name}</span></th></tr>
                : <tr key={i} className={`border-b border-border last:border-0 ${r.strong ? 'font-semibold' : ''}`}><th scope="row" className={`sticky left-0 min-w-36 max-w-44 bg-card px-5 py-2.5 text-left text-foreground ${r.strong ? '' : 'font-normal'}`}>{r.name}</th>{r.months.map((n, k) => <td key={k} className="whitespace-nowrap px-3 py-2.5 text-right text-foreground">{n ? <Amount n={n} /> : <span className="text-muted-foreground">0</span>}</td>)}<td className="whitespace-nowrap px-5 py-2.5 text-right text-foreground"><Amount n={r.total} /></td></tr>))}</tbody>
            </table></div>
          </Panel></>}
      </>)}</Loaded>
    </div>
  );
}

/* ---- recurring income ---- */

function Recurring() {
  const { hasPermission, user } = usePermissions(); const sees = !!user?.is_superadmin || user?.role === 'superadmin' || hasPermission('drais.view');
  const own = useLoad(at('recurring', {})); const drais = useLoad(sees ? '/api/subscriptions/drais' : null);
  const load = { data: own.data && (!sees || drais.data || drais.error) ? own.data : null, error: own.error, loading: own.loading || drais.loading, reload: () => { own.reload(); drais.reload(); } };
  const s = drais.data; const schools = s && (s.live || s.at) ? s.schools : null; const d = load.data ? recurringOf(own.data.own, schools, own.data.rates) : null; const name = (p) => own.data.names[p] ?? (p === 'drais' ? 'DRAIS' : words(p));
  const oldList = !!schools?.length && schools.every((x) => x.perMonth === undefined);
  const save = () => saveCsv(`recurring-income-${own.data.day}.csv`, [['Recurring income', own.data.day, 'UGX'], ['Customer', 'Product', 'Plan', 'Paid until', 'Each month'], ...d.rows.map((r) => [r.who, name(r.product), r.plan ?? '', r.ends ?? '', r.month]), ['Total', '', '', '', d.month]]);
  const left = d ? [d.trial && `${num(d.trial)} on a free trial`, d.stopped && `${num(d.stopped)} expired`, d.noPrice.length && `${num(d.noPrice.length)} without a known price or paid only once`, d.noRate.length && `${num(d.noRate.length)} in a currency without an exchange rate`, d.twice && `${num(d.twice)} DRAIS ${d.twice === 1 ? 'subscription' : 'subscriptions'} typed into Jeton, because DRAIS has the real list`].filter(Boolean) : [];
  return (
    <div className="space-y-4">
      <Loaded load={load}>{() => (<>
        {drais.error && <p className="text-sm text-amber-700 dark:text-amber-300">DRAIS schools are missing from this report: {drais.error.message}</p>}
        {s && !s.live && <p className="text-sm text-amber-700 dark:text-amber-300">{s.why} {s.at ? `DRAIS schools are from the list of ${when(s.at)}.` : 'DRAIS schools are not in this report.'}</p>}
        {!sees && <p className="text-sm text-muted-foreground">Your role does not see DRAIS, so its schools are not in this report.</p>}
        {oldList && <p className="text-sm text-amber-700 dark:text-amber-300">{s.live ? 'This DRAIS does not send prices yet. Update DRAIS to version 2.54.30 or later.' : 'The saved list has no prices. They come with the next list from DRAIS.'}</p>}
        <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-muted-foreground">Subscriptions running today, at the price of their latest invoice or plan. This is what should come in, not what was paid.</p><Button variant="outline" onClick={save} disabled={!d.rows.length}><Download className="mr-2 h-4 w-4" />Download</Button></div>
        <Stats><Stat label="Each month" value={ugx(d.month)} /><Stat label="In a year" value={ugx(d.year)} note="If everybody renews" /><Stat label="Paying customers" value={num(d.rows.length)} /><Stat label="Late, in grace period" value={ugx(d.rows.filter((r) => r.grace).reduce((n, r) => n + r.month, 0))} note={`Each month, ${num(d.rows.filter((r) => r.grace).length)} of the customers`} /></Stats>
        {d.products.length > 1 && <Panel flush title="By product"><Rows id={(p) => p.product} rows={d.products} cols={[{ label: 'Product', cell: (p) => name(p.product) }, { label: 'Customers', right: true, cell: (p) => num(p.count) }, { label: 'Each month', right: true, cell: (p) => ugx(p.month) }]} /></Panel>}
        <Panel flush title="Subscriptions" note={left.length ? `Not counted: ${left.join(', ')}.` : undefined}><Rows id={(r) => r.id} empty="No paid subscription is running today." rows={d.rows} cols={[
          { label: 'Customer', cell: (r) => <span>{r.who}{r.grace && <> <Pill value="grace" label="Late" /></>}</span> }, { label: 'Product', cell: (r) => `${name(r.product)}${r.plan ? `, ${words(r.plan)}` : ''}` }, { label: 'Paid until', cell: (r) => day(r.ends) }, { label: 'Each month', right: true, cell: (r) => ugx(r.month) }]} /></Panel>
      </>)}</Loaded>
    </div>
  );
}

/* ---- payroll ---- */

function PayrollCost({ range, onRange }) {
  const load = useLoad(at('payroll', range)); const d = load.data; const sum = (k) => d.months.reduce((n, m) => n + m[k], 0);
  const cols = [['people', 'People'], ['earned', 'Earned'], ['nssf_company', 'NSSF by the company'], ['cost', 'Cost'], ['paye', 'PAYE'], ['lst', 'Local service tax'], ['nssf_worker', 'NSSF by workers'], ['advance', 'Advances taken back'], ['net', 'To hand over'], ['open', 'Still to pay']];
  const save = () => saveCsv(`payroll-${d.from}-${d.to}.csv`, [['Payroll cost', `${d.from} to ${d.to}`, 'UGX'], ['Month', ...cols.map(([, l]) => l)], ...d.months.map((m) => [m.month, ...cols.map(([k]) => m[k])]), ['Total', '', ...cols.slice(1).map(([k]) => sum(k))]]);
  return (
    <div className="space-y-4">
      <Range type="month" range={range} onRange={onRange} shown={d} onSave={save} />
      <Loaded load={load}>{() => (!d.months.length ? <Panel><p className="text-sm text-foreground">No approved pay runs in these months. <Link href="/app/payroll" className={link}>Open Payroll</Link></p></Panel> : <>
        <Stats><Stat label="Cost of staff" value={ugx(sum('cost'))} note="What they earned, and NSSF by the company" /><Stat label="A month on average" value={ugx(Math.round(sum('cost') / d.months.length))} note={`${num(d.months.length)} ${d.months.length === 1 ? 'month' : 'months'} with a pay run`} /><Stat label="PAYE and NSSF" value={ugx(sum('paye') + sum('nssf_worker') + sum('nssf_company'))} note="Goes to URA and NSSF" /><Stat label="Salaries still to pay" value={ugx(sum('open'))} /></Stats>
        <Panel title="Cost each month" note="UGX, from approved pay runs."><Columns label="Cost of staff each month" rows={d.months} series={[{ key: 'cost', name: 'Cost' }]} /></Panel>
        <Panel flush title="Month by month" note="UGX. Sums only. What each person is paid is under Payroll."><Rows id={(m) => m.month} rows={d.months} cols={[{ label: 'Month', cell: (m) => shortMonth(m.month) }, ...cols.map(([k, l]) => ({ label: l, right: true, cell: (m) => num(m[k]) }))]} /></Panel>
      </>)}</Loaded>
    </div>
  );
}

export const COMPANY = [['profit', 'Profit by product', 'finance.view', Profit], ['cash', 'Cash flow', 'finance.view', Cash], ['recurring', 'Recurring income', 'finance.view', Recurring], ['payroll', 'Payroll cost', 'payroll.view', PayrollCost]];
/** Kept here, so the days stay the same when changing between profit and cash flow. */
export default function Company({ which }) {
  const [days, setDays] = useState({ from: '', to: '' }); const [months, setMonths] = useState({ from: '', to: '' }); const Report = COMPANY.find(([k]) => k === which)[3];
  return <Report key={which} range={which === 'payroll' ? months : days} onRange={which === 'payroll' ? setMonths : setDays} />;
}
