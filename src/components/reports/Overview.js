'use client';
/** The company at a glance, money owed, and customers kept and lost. */
import Link from 'next/link';
import { Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { usePermissions } from '@/components/providers/PermissionProvider';
import { Loaded, Panel, Pill, Rows, Stat, Stats, day, num, ugx, useLoad, when, words } from '@/components/drais-control/kit';
import { link, saveCsv } from '@/components/payroll/parts';
import { keptOf, owedOf, schoolCustomer, WAIT } from '@/lib/reports/rules';
import Columns, { shortMonth } from './Columns';
import { Amount, NoRate, NotStarted, Range, at } from './parts';

const Line = ({ name, n, strong, note }) => (
  <div className={`flex items-baseline justify-between gap-4 py-2 text-sm text-foreground ${strong ? 'border-t border-border font-semibold' : ''}`}><span className="min-w-0 break-words">{name}{note && <span className="block text-xs font-normal text-muted-foreground">{note}</span>}</span><Amount n={n} /></div>
);

/* ---- the company at a glance ---- */

export function Position({ range, onRange }) {
  const load = useLoad(at('position', range)); const d = load.data;
  if (load.error?.status === 409) return <NotStarted />;
  const save = () => saveCsv(`company-position-${d.to}.csv`, [['Company position', `${d.from} to ${d.to}`, 'UGX'], ['Income', d.income], ["Products' own costs", d.own], ['Left after them', d.income - d.own], ['Shared costs', d.shared], ['Profit', d.profit], [],
    ...d.money.map((m) => [m.name, m.amount]), ['Money in all accounts', d.held], [], ...d.debts.map((m) => [m.name, m.amount]), ['All the company owes', d.owes], [], ['All the company owns', d.owned], ["Owners' share", d.owners], [], ['Month', 'Income', 'Costs', 'Profit'], ...d.months.map((m) => [m.month, m.income, m.costs, m.profit])]);
  return (
    <div className="space-y-4">
      <Range range={range} onRange={onRange} shown={d} onSave={save} />
      <Loaded load={load}>{() => (<>
        <Stats><Stat label="Income" value={ugx(d.income)} /><Stat label="Costs" value={ugx(d.costs)} /><Stat label={d.profit < 0 ? 'Loss' : 'Profit'} value={ugx(Math.abs(d.profit))} note={`${day(d.from)} to ${day(d.to)}`} /><Stat label="Money in our accounts" value={ugx(d.held)} note={`On ${day(d.to)}`} />
          <Stat label="Customers owe us" value={ugx(d.customers)} note="Written in Accounting. Deals are under Money owed" /><Stat label="We owe" value={ugx(d.owes)} note={d.staff ? `Of it salaries and NSSF: ${ugx(d.staff)}` : undefined} /><Stat label="We own" value={ugx(d.owned)} note="Money, and what others owe us" /><Stat label="Owners' share" value={ugx(d.owners)} note="What we own, less what we owe" /></Stats>
        <NoRate n={d.noRate} />
        <Panel title="Income and costs each month" note="UGX, from Accounting."><Columns label="Income and costs each month" rows={d.months} series={[{ key: 'income', name: 'Income' }, { key: 'costs', name: 'Costs' }]} /></Panel>
        <div className="grid gap-4 lg:grid-cols-3">
          <Panel title="From income to profit"><Line name="Income" n={d.income} /><Line name="Products' own costs" n={-d.own} /><Line strong name="Left after them" n={Math.round((d.income - d.own) * 100) / 100} /><Line name="Shared costs" n={-d.shared} note="Costs not chosen for one product" /><Line strong name={d.profit < 0 ? 'Loss' : 'Profit'} n={d.profit} /></Panel>
          <Panel title="Money in our accounts" note={day(d.to)}>{d.money.map((m) => <Line key={m.id} name={m.name} n={m.amount} />)}<Line strong name="Together" n={d.held} /></Panel>
          <Panel title="What we owe" note={day(d.to)}>{d.debts.length ? d.debts.map((m) => <Line key={m.id} name={m.name} n={m.amount} />) : <p className="py-2 text-sm text-muted-foreground">Nothing.</p>}<Line strong name="Together" n={d.owes} /></Panel>
        </div>
        <p className="text-sm text-muted-foreground">All numbers come from <Link href="/app/finance/books" className={link}>Accounting</Link>. They are as complete as what is recorded there.</p>
      </>)}</Loaded>
    </div>
  );
}

/** The DRAIS list next to a Jeton report: waits for both, and says what is missing. */
function useSchools(path) {
  const { hasPermission, user } = usePermissions(); const sees = !!user?.is_superadmin || user?.role === 'superadmin' || hasPermission('drais.view');
  const own = useLoad(at(path, {})); const drais = useLoad(sees ? '/api/subscriptions/drais' : null); const s = drais.data;
  const schools = s && (s.live || s.at) ? s.schools : null; const old = !!schools?.length && schools.every((x) => x.periods === undefined);
  return {
    load: { data: own.data && (!sees || drais.data || drais.error) ? own.data : null, error: own.error, loading: own.loading || drais.loading, reload: () => { own.reload(); drais.reload(); } }, schools: old ? null : schools,
    notes: <>
      {drais.error && <p className="text-sm text-amber-700 dark:text-amber-300">DRAIS schools are missing from this report: {drais.error.message}</p>}
      {s && !s.live && <p className="text-sm text-amber-700 dark:text-amber-300">{s.why} {s.at ? `DRAIS schools are from the list of ${when(s.at)}.` : 'DRAIS schools are not in this report.'}</p>}
      {!sees && <p className="text-sm text-muted-foreground">Your role does not see DRAIS, so its schools are not in this report.</p>}
      {old && <p className="text-sm text-amber-700 dark:text-amber-300">{s.live ? 'DRAIS schools are not in this report yet. It needs DRAIS version 2.54.31 or later.' : 'The saved list of DRAIS schools is too old for this report. They come with the next list from DRAIS.'}</p>}
    </>,
  };
}

/* ---- money owed ---- */

export function Owed() {
  const { load, schools, notes } = useSchools('owed'); const d = load.data; const o = d ? owedOf(d.deals, schools, d.day) : null;
  const debts = d ? d.debts.reduce((n, a) => n + a.total, 0) : 0; const late = (r) => (['none', 'later'].includes(r.late) ? null : Math.round((Date.parse(d.day) - Date.parse(r.due)) / 86_400_000));
  const save = () => saveCsv(`money-owed-${d.day}.csv`, [['Money owed', d.day, 'UGX'], [], ['Customers owe us'], ['Who', 'For', 'Due', 'Days late', 'Amount'], ...o.rows.map((r) => [r.who, r.what, r.due ?? '', late(r) ?? '', r.left]), ['Total', '', '', '', o.total], [], ['We owe'], ['What', 'Since', 'Older than 30 days', 'Older than 90 days', 'Amount'], ...d.debts.map((a) => [a.name, a.oldest ?? '', a.over30, a.over90, a.total]), ['Total', '', '', '', debts]]);
  return (
    <div className="space-y-4">
      <Loaded load={load}>{() => (<>
        {notes}
        {!d.sees && <p className="text-sm text-muted-foreground">Your role does not see deals, so they are not in this report.</p>}
        {d.noRate.length > 0 && <p className="text-sm text-amber-700 dark:text-amber-300">Left out because there is no exchange rate: {d.noRate.map((r) => `${r.who}, ${r.what} (${r.currency})`).join('; ')}.</p>}
        <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-muted-foreground">As it is today, {day(d.day)}.</p><Button variant="outline" onClick={save}><Download className="mr-2 h-4 w-4" />Download</Button></div>
        <Stats><Stat label="Customers owe us" value={ugx(o.total)} note="Open deals and DRAIS invoices" /><Stat label="Of it late" value={ugx(o.late)} /><Stat label="We owe" value={d.started ? ugx(debts) : '–'} note={d.started ? 'From Accounting' : 'Accounting has not started'} /><Stat label="Paid to us in advance" value={d.started ? ugx(d.ahead) : '–'} note="Service we still have to give" /></Stats>
        {o.groups.length > 0 && <Panel flush title="How late"><Rows id={(g) => g.id} rows={o.groups} cols={[{ label: 'When', cell: (g) => g.name }, { label: 'Number', right: true, cell: (g) => num(g.count) }, { label: 'UGX', right: true, cell: (g) => num(g.total) }]} /></Panel>}
        <Panel flush title="Customers owe us" note="What is left to pay on deals that were accepted, and on DRAIS invoices. It becomes income in Accounting when it is paid."><Rows id={(r) => r.id} empty="Nobody owes the company anything." rows={o.rows} cols={[
          { label: 'Who', cell: (r) => <span>{r.deal ? <Link href={`/app/deals/${r.deal}`} className={link}>{r.who}</Link> : r.who}<span className="block text-xs font-normal text-muted-foreground">{r.what}</span></span> },
          { label: 'Due', cell: (r) => <span>{r.due ? day(r.due) : 'No day agreed'}{r.status === 'disputed' && <> <Pill value="disputed" tone="bad" label="Disputed" /></>}</span> }, { label: 'Late', cell: (r) => (late(r) ? <Pill value="late" tone={late(r) > 60 ? 'bad' : 'warn'} label={`${num(late(r))} ${late(r) === 1 ? 'day' : 'days'}`} /> : '–') }, { label: 'UGX', right: true, cell: (r) => num(r.left) }]} /></Panel>
        {d.written && <p className="text-sm text-muted-foreground">Accounting also has {ugx(d.written.total)} under &ldquo;{d.written.name}&rdquo;. Somebody wrote it in by hand. It is not added here, because it may be for the same deals.</p>}
        {!d.started ? <NotStarted /> : <Panel flush title="We owe" note="From Accounting. Payments settle the oldest amount first."><Rows id={(a) => a.id} empty="Nothing owed is recorded in Accounting." rows={d.debts} cols={[{ label: 'What', cell: (a) => a.name }, { label: 'Oldest from', cell: (a) => day(a.oldest) }, { label: 'Older than 30 days', right: true, cell: (a) => num(a.over30) }, { label: 'Older than 90 days', right: true, cell: (a) => num(a.over90) }, { label: 'UGX', right: true, cell: (a) => <Amount n={a.total} strong /> }]} /></Panel>}
        {d.unexplained !== 0 && <p className="text-sm text-amber-700 dark:text-amber-300">{ugx(Math.abs(d.unexplained))} is not explained yet, so nobody can say whether it is owed. <Link href="/app/finance/books" className={link}>Explain it in Accounting, under To check</Link></p>}
        {d.typed.length > 0 && <Panel flush title="Typed under Liabilities" note="A list kept by hand. It is not in Accounting, so it is not added above."><Rows id={(t) => t.id} rows={d.typed} cols={[{ label: 'What', cell: (t) => t.name }, { label: 'Amount', right: true, cell: (t) => (t.amount == null ? '–' : `${t.currency ?? 'UGX'} ${num(t.amount)}`) }]} /></Panel>}
      </>)}</Loaded>
    </div>
  );
}

/* ---- customers kept and lost ---- */

const SOON = 30;
export function Renewals() {
  const { load, schools, notes } = useSchools('renewals'); const d = load.data;
  const own = d ? d.own.filter((s) => !(schools && s.product === 'drais')) : []; const all = d ? [...own, ...(schools ?? []).map(schoolCustomer)] : [];
  const k = d ? keptOf(all, { day: d.day }) : null; const name = (p) => d.names[p] ?? (p === 'drais' ? 'DRAIS' : words(p)); const share = (m) => (m.start ? `${Math.round((m.lost / m.start) * 1000) / 10}%` : '–');
  const until = (e) => Math.round((Date.parse(e) - Date.parse(d.day)) / 86_400_000);
  const due = d ? [...own.filter((s) => s.status === 'active'), ...(schools ?? []).filter((s) => !s.trial && s.endDate && !s.longExpired).map((s) => ({ id: `drais:${s.id}`, who: s.name, product: 'drais', ends: s.endDate }))].map((s) => ({ ...s, left: until(s.ends) })).filter((s) => s.left <= SOON && s.left >= -90).sort((a, b) => a.left - b.left) : [];
  const payers = (schools ?? []).filter((s) => s.paid > 0); const paid = payers.reduce((n, s) => n + s.paid, 0); const now = k?.months.at(-1); const lost = k?.months.reduce((n, m) => n + m.lost, 0);
  const cols = [['start', 'At the start'], ['fresh', 'New'], ['back', 'Came back'], ['renewed', 'Renewed'], ['lost', 'Lost'], ['end', 'At the end']];
  const save = () => saveCsv(`customers-${d.day}.csv`, [['Customers kept and lost', d.day], ['Month', ...cols.map(([, l]) => l), 'Share lost'], ...k.months.map((m) => [m.month, ...cols.map(([c]) => m[c]), share(m)]), [], ['Lost'], ['Customer', 'Product', 'Since', 'Paid so far, UGX'], ...k.gone.map((g) => [g.who, name(g.product), g.since, g.paid ?? ''])]);
  return (
    <div className="space-y-4">
      <Loaded load={load}>{() => (<>
        {notes}
        <div className="flex flex-wrap items-center justify-between gap-3"><p className="max-w-3xl text-sm text-muted-foreground">From the periods each subscription was paid or renewed for. Free trials are left out. A customer counts as lost {WAIT} days after the paid time ended without a renewal.</p><Button variant="outline" onClick={save} disabled={!all.length}><Download className="mr-2 h-4 w-4" />Download</Button></div>
        <Stats><Stat label="Customers now" value={num(now.end)} note={k.waiting ? `${num(k.waiting)} of them late, not lost yet` : undefined} /><Stat label="New in 12 months" value={num(k.months.reduce((n, m) => n + m.fresh, 0))} /><Stat label="Lost in 12 months" value={num(lost)} /><Stat label="A school has paid so far" value={payers.length ? ugx(Math.round(paid / payers.length)) : '–'} note={payers.length ? `On average, ${num(payers.length)} ${payers.length === 1 ? 'school' : 'schools'} in DRAIS` : 'No payments in DRAIS yet'} /></Stats>
        <Panel flush title="Renew soon, or late" note={`Paid time that ends within ${SOON} days, or ended in the last 90.`}><Rows id={(s) => s.id} empty="No renewal is due." rows={due} cols={[{ label: 'Customer', cell: (s) => s.who }, { label: 'Product', cell: (s) => name(s.product) }, { label: 'Paid until', cell: (s) => day(s.ends) }, { label: 'When', right: true, cell: (s) => <Pill value="due" tone={s.left < 0 ? 'bad' : 'warn'} label={s.left < 0 ? `${num(-s.left)} ${s.left === -1 ? 'day' : 'days'} late` : s.left === 0 ? 'Ends today' : `${num(s.left)} ${s.left === 1 ? 'day' : 'days'} left`} /> }]} /></Panel>
        <Panel flush title="Month by month" note={k.never ? `${num(k.never)} ${k.never === 1 ? 'customer is' : 'customers are'} not counted, because no paid period is recorded.` : undefined}><Rows id={(m) => m.month} rows={[...k.months].reverse()} cols={[{ label: 'Month', cell: (m) => shortMonth(m.month) }, ...cols.map(([c, l]) => ({ label: l, right: true, cell: (m) => num(m[c]) })), { label: 'Share lost', right: true, cell: share }]} /></Panel>
        {k.gone.length > 0 && <Panel flush title="Lost customers"><Rows id={(g) => g.id} rows={k.gone} cols={[{ label: 'Customer', cell: (g) => g.who }, { label: 'Product', cell: (g) => name(g.product) }, { label: 'Since', cell: (g) => day(g.since) }, { label: 'Paid so far', right: true, cell: (g) => (g.paid == null ? '–' : ugx(g.paid)) }]} /></Panel>}
      </>)}</Loaded>
    </div>
  );
}
