'use client';

/** What each product the company sells brings in, and the money DRAIS reports by itself. */
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Loader2, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { usePermissions } from '@/components/providers/PermissionProvider';
import { useToast } from '@/components/ui/Toast';
import { Ask, Head, Loaded, Pages, Panel, Pill, Problem, Rows, Stat, Stats, day, field, num, sendJson, ugx, useLoad, when } from '@/components/drais-control/kit';

const send = (action, body) => sendJson('/api/drais/money', { ...body, action });
const TABS = [['all', 'All products'], ['drais', 'DRAIS payments']];
const KINDS = { online: 'Paid online', recorded: 'Recorded by hand in DRAIS', out: 'Money out' };
const PURPOSE = { withdrawal: 'Withdrawal', salary: 'Staff pay', bill: 'Bill', airtime: 'Airtime or data' };
const what = (r) => [r.data.text, r.kind === 'out' ? [PURPOSE[r.data.purpose], r.data.payee, r.data.place].filter(Boolean).join(', ') : r.data.school].filter(Boolean).join(' · ');
const month = (m) => new Date(`${m}-15`).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });

function Products({ turn }) {
  const [range, setRange] = useState({ from: '', to: '' });
  const load = useLoad(`/api/books/products?from=${range.from}&to=${range.to}&turn=${turn}`); const r = load.data;
  if (load.error?.status === 409) return <Panel><p className="text-sm text-foreground">Income by product comes from Accounting, which has not started yet. <Link href="/app/finance/books" className="text-primary underline underline-offset-4">Start accounting</Link></p></Panel>;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex-1 text-sm text-muted-foreground sm:flex-none">From<input type="date" value={range.from || r?.from || ''} onChange={(e) => setRange({ ...range, from: e.target.value })} className={`${field} mt-1`} /></label>
        <label className="flex-1 text-sm text-muted-foreground sm:flex-none">To<input type="date" value={range.to || r?.to || ''} onChange={(e) => setRange({ ...range, to: e.target.value })} className={`${field} mt-1`} /></label>
      </div>
      <Loaded load={load}>{() => (
        <Panel flush title="All income" note={`${day(r.from)} to ${day(r.to)}. Income paid in advance counts month by month.`}>
          <Rows id={(p) => p.name ?? 'none'} empty="No products yet. Add them under Systems." rows={r.products} cols={[
            { label: 'Product', cell: (p) => <span className={p.name ? '' : 'text-muted-foreground'}>{p.name ?? 'No product chosen'}</span> },
            { label: 'From', cell: (p) => (p.parts.length ? p.parts.map((x) => <div key={x.name}>{x.name}: {num(x.amount)}</div>) : <span className="text-muted-foreground">Nothing in these days</span>) },
            { label: 'Income', right: true, cell: (p) => ugx(p.amount) }]} />
          <p className="flex justify-between border-t border-border px-5 py-3 text-sm font-semibold text-foreground"><span>Total</span><span className="tabular-nums">{ugx(r.total)}</span></p>
        </Panel>)}</Loaded>
      <p className="text-sm text-muted-foreground">A payment belongs to the system chosen on its deal. Money paid in DRAIS comes in by itself. <Link href="/app/reports?tab=profit" className="text-primary underline underline-offset-4">See the profit of each product</Link></p>
    </div>
  );
}

/** Where DRAIS money is kept and what it counts as. Used to switch it on and to change it. */
function Setup({ data, onDone, onCancel }) {
  const s = data.setup; const list = data.accounts.filter((a) => a.currency === 'UGX'); const marz = list.find((a) => /marz/i.test(a.name));
  const [form, setForm] = useState({
    account: s?.account_id ?? marz?.id ?? 'new', name: 'MarzPay (DRAIS)', opening: '', start: s?.start_date ?? data.booksStart ?? '2027-01-01',
    system: s ? s.system_id ?? '' : data.systems.find((y) => /^drais/i.test(y.name))?.id ?? '', sms: s?.sms_from ? 'yes' : 'no',
  });
  const [busy, setBusy] = useState(false); const [error, setError] = useState(null); const { showToast } = useToast();
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value }); const fresh = form.account === 'new'; const label = 'block text-sm font-medium text-foreground'; const help = 'mt-1 block text-xs font-normal text-muted-foreground';
  const save = async (e) => {
    e.preventDefault(); setBusy(true); setError(null);
    try {
      const r = await send('setup', { accountId: fresh ? form.name : form.account, newAccount: fresh, opening: form.opening, startDate: form.start, systemId: form.system, smsCost: form.sms === 'yes' });
      showToast(s ? 'Saved' : `DRAIS payments are on. ${num(r.changed)} recorded.`, 'success'); onDone();
    } catch (x) { setError(x); }
    setBusy(false);
  };
  return (
    <form onSubmit={save} className="max-w-xl space-y-5">
      <label className={label}>Account that holds the MarzPay money
        <select value={form.account} onChange={set('account')} className={`${field} mt-1`}>{list.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}{!s && <option value="new">A new account</option>}</select>
        <span className={help}>{fresh ? 'Use a new one if this MarzPay account is not in Jeton yet.' : 'It must stand for the same MarzPay account that schools pay into.'}</span></label>
      {fresh && <div className="grid gap-4 sm:grid-cols-2"><label className={label}>Name<input required maxLength={80} value={form.name} onChange={set('name')} className={`${field} mt-1`} /></label>
        <label className={label}>Money in it at the start (UGX)<input type="number" min="0" step="1" value={form.opening} onChange={set('opening')} className={`${field} mt-1`} /></label></div>}
      <label className={label}>Record from<input type="date" required value={form.start} onChange={set('start')} className={`${field} mt-1`} /><span className={help}>Earlier payments are left out. They are part of the money you already had.</span></label>
      <label className={label}>Product<select value={form.system} onChange={set('system')} className={`${field} mt-1`}><option value="">DRAIS (not in the list of systems)</option>{data.systems.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}</select></label>
      <label className={label}>Cost of SMS<select value={form.sms} onChange={set('sms')} className={`${field} mt-1`}><option value="no">Count it when the company buys SMS</option><option value="yes">Count it each month, as SMS are sent</option></select>
        <span className={help}>{form.sms === 'yes' ? 'Uses the cost per SMS entered in DRAIS. SMS you buy then count as paid ahead, so they are not counted twice.' : 'Nothing is added by DRAIS. Record SMS purchases under Expenses, as now.'}</span></label>
      {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error.message}</p>}
      <div className="flex gap-2"><Button type="submit" disabled={busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : s?.is_on ? 'Save' : 'Switch on'}</Button>{onCancel && <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>Cancel</Button>}</div>
    </form>
  );
}

function Drais({ load, page, setPage, show, setShow, mayChange, pull, pulling, changed }) {
  const [ask, setAsk] = useState(null); const [editing, setEditing] = useState(false);
  const d = load.data;
  if (!d) return <Loaded load={load}>{() => null}</Loaded>;
  const s = d.setup;
  if (!s || editing || (!s.is_on && !d.rows?.length)) {
    return <Panel title={s ? 'Settings' : 'Bring in DRAIS payments'} note={s ? undefined : 'School payments, MarzPay fees, withdrawals, staff pay and bills are recorded here once, by themselves. Jeton only reads from DRAIS.'}>
      {mayChange ? <Setup data={d} onDone={() => { setEditing(false); changed(); }} onCancel={editing ? () => setEditing(false) : null} /> : <p className="text-sm text-foreground">This is not on yet. Somebody who manages finance has to switch it on.</p>}</Panel>;
  }
  const name = (id) => d.accounts.find((a) => a.id === id)?.name ?? 'an account';
  const told = (c) => (c.kind === 'account' ? name(c.account) : c.kind === 'spent' ? d.spent.find(([r]) => r === c.role)?.[1] : 'Already in Jeton');
  const choose = (r) => {
    const out = r.kind === 'out'; const same = r.place ?? [r.data.payee, r.data.place].filter(Boolean).join(', ') ?? r.data.method; const method = r.data.method;
    setAsk({
      title: out ? 'Where did this money go?' : 'Where is this money?', button: 'Save', path: 'choose', done: 'Saved', text: `${what(r)}, ${day(r.day)}: ${r.data.currency ?? 'UGX'} ${num(r.data.amount)}.`,
      fields: [
        { name: 'to', label: out ? 'It went to' : 'It was paid into', type: 'select', required: true, options: [['', 'Choose'], ...(r.fits ?? []).map((f) => [`matched:${f.id}`, `Already typed in: ${f.account}, ${day(f.date)}, ${f.description}`]),
          ...d.accounts.filter((a) => a.currency === (r.data.currency ?? 'UGX') && (!out || a.id !== s.account_id)).map((a) => [`account:${a.id}`, `${a.name} (our account)`]),
          ...(out ? d.spent.map(([v, l]) => [`spent:${v}`, `Spent: ${l}`]) : [['recorded:', 'Already in Jeton, do not add it']])] },
        { name: 'remember', label: out ? `Next time for ${same || 'this destination'}` : `Other payments by ${method}`, type: 'select', value: 'no', options: [['no', 'Ask me again'], ['yes', 'Do the same by itself']] }],
      body: (v) => { const [kind, id] = v.to.split(':'); return { key: r.key, kind, remember: v.remember === 'yes' && kind !== 'matched', ...(kind === 'account' ? { account: id } : kind === 'spent' ? { role: id } : { ledger: id }) }; },
    });
  };
  const b = d.balance; const t = d.totals;
  return (
    <div className="space-y-4">
      {load.error && <Problem error={load.error} retry={load.reload} />}
      {s.last_error && <Problem error={{ message: `Last try failed ${when(s.last_error_at)}: ${s.last_error} Nothing is lost. The next try asks for everything again.` }} retry={pull} />}
      {!s.is_on && <Problem error={{ message: 'This is switched off. What was recorded stays, and nothing new comes in.' }} />}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">Last brought in: {when(s.pulled_at)}</p>
        <div className="flex flex-wrap gap-2">{s.is_on && <Button variant="outline" onClick={pull} disabled={pulling}><RefreshCw className={`mr-2 h-4 w-4 ${pulling ? 'animate-spin' : ''}`} />Check DRAIS now</Button>}
          {mayChange && <Button variant="outline" onClick={() => setEditing(true)}>{s.is_on ? 'Settings' : 'Switch on'}</Button>}
          {mayChange && s.is_on && <Button variant="outline" onClick={() => setAsk({ title: 'Stop bringing in DRAIS payments?', text: 'What is already recorded stays. You can switch it on again at any time, and nothing will be recorded twice.', button: 'Switch off', danger: true, path: 'off', done: 'Switched off' })}>Switch off</Button>}</div>
      </div>
      <Stats>
        <Stat label="Paid online" value={ugx(t.online)} note={`${num(t.online_n)} payments`} /><Stat label="Recorded by hand in DRAIS" value={ugx(t.recorded)} note={`${num(t.recorded_n)} payments`} />
        <Stat label="Money out" value={ugx(t.out)} note={`${num(t.out_n)} withdrawals, bills and staff pay`} /><Stat label="MarzPay fees" value={ugx(t.fees)} note={t.no_fee ? `Not yet known for ${num(t.no_fee)} payments` : 'Known for every payment'} />
      </Stats>
      {d.waiting.length > 0 && <Panel flush title="Waiting for you" note="DRAIS does not say where this money is, so it is not recorded until you choose.">
        <Rows id={(r) => r.key} rows={d.waiting} cols={[{ label: 'What', cell: what }, { label: 'Day', cell: (r) => day(r.day) }, { label: 'Paid by', cell: (r) => (r.kind === 'out' ? 'From MarzPay' : r.data.method) }, { label: 'Amount', right: true, cell: (r) => `${r.data.currency ?? 'UGX'} ${num(r.data.amount)}` },
          { label: '', right: true, cell: (r) => mayChange && <Button size="sm" onClick={() => choose(r)}>Choose</Button> }]} /></Panel>}
      <Panel title="MarzPay and Jeton compared" note={b.difference === 0 ? 'They agree.' : 'Nothing is corrected by itself.'}>
        <dl className="max-w-xl divide-y divide-border text-sm">{[
          [`In ${name(s.account_id)}, by Jeton’s records`, ugx(b.jeton)], ...(b.waitingOut ? [['Withdrawals waiting for you, above', `– ${ugx(b.waitingOut)}`], ['So MarzPay should hold', ugx(b.should)]] : []),
          ['MarzPay says it holds', b.marz == null ? b.error ?? 'Not known' : ugx(b.marz)], ...(b.difference == null ? [] : [['Difference', ugx(b.difference), b.difference !== 0]]),
        ].map(([k, v, bad]) => <div key={k} className="flex flex-wrap justify-between gap-x-4 py-2"><dt className="text-foreground">{k}</dt><dd className={`tabular-nums ${bad ? 'font-semibold text-amber-700 dark:text-amber-300' : 'text-foreground'}`}>{v}</dd></div>)}</dl>
        {b.difference ? <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
          <li>The money in the account on the first day may be different from what Jeton started with.</li>
          {t.no_fee > 0 && <li>Payments whose MarzPay fee is not known yet: {num(t.no_fee)}.</li>}
          {b.goingOut > 0 && <li>Withdrawals still on their way: {num(b.goingOut)}, worth {ugx(b.goingOutUgx)}. They are recorded when they arrive.</li>}
          {b.review > 0 && <li>Payments in DRAIS that need a check before they count: {num(b.review)}.</li>}
          <li>Money may have moved in the MarzPay app itself, outside DRAIS.</li></ul> : null}
      </Panel>
      {d.missing.length > 0 && <Panel flush title="No longer in DRAIS" note="These were recorded from DRAIS, and DRAIS does not list them any more. They stay in Jeton until somebody looks.">
        <Rows id={(r) => r.key} rows={d.missing} cols={[{ label: 'What', cell: what }, { label: 'Day', cell: (r) => day(r.day) }, { label: 'Amount', right: true, cell: (r) => `${r.data.currency ?? 'UGX'} ${num(r.data.amount)}` }]} /></Panel>}
      {s.sms_from && <Panel flush title="SMS sent" note="The cost of a month is counted when the month is over."><Rows id={(m) => m.month} rows={d.sms} empty="No SMS sent yet." cols={[{ label: 'Month', cell: (m) => month(m.month) }, { label: 'SMS', right: true, cell: (m) => num(m.units) }, { label: 'Cost of one', right: true, cell: (m) => (m.cost_each ? ugx(m.cost_each) : 'Not entered in DRAIS') }, { label: 'Cost', right: true, cell: (m) => (m.cost_each ? ugx(m.units * m.cost_each) : '–') }, { label: '', right: true, cell: (m) => <Pill value="x" tone={m.complete ? 'good' : 'plain'} label={m.complete ? 'Counted' : 'Month not over'} /> }]} /></Panel>}
      <Panel flush title="Every movement" actions={<select aria-label="Kind" value={show} onChange={(e) => { setShow(e.target.value); setPage(1); }} className={`${field} sm:w-56`}><option value="">All</option>{Object.entries(KINDS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>}>
        <Rows id={(r) => r.key} rows={d.rows} empty="DRAIS has no payments since the first day." cols={[{ label: 'What', cell: what }, { label: 'Day', cell: (r) => day(r.day) },
          { label: 'Recorded in', cell: (r) => (r.waiting ? <Pill value="waiting" tone="warn" label="Waiting for you" /> : r.already || !r.recorded_in.length ? 'Already in Jeton' : r.recorded_in.join(', ')) },
          { label: 'Fee', right: true, cell: (r) => (r.charge == null ? '–' : num(r.charge)) }, { label: 'Amount', right: true, cell: (r) => `${r.kind === 'out' ? '–' : ''}${r.data.currency ?? 'UGX'} ${num(r.data.amount)}` },
          { label: '', right: true, cell: (r) => mayChange && s.is_on && !r.waiting && (r.kind === 'recorded' || r.data.purpose === 'withdrawal') && <Button size="sm" variant="outline" onClick={() => choose(r)}>Change</Button> }]} />
        <Pages page={d.page} pages={d.pages} total={d.total} onPage={setPage} />
      </Panel>
      {d.places.length > 0 && <Panel flush title="Remembered choices" note="Jeton does these without asking."><Rows id={(p) => p.place} rows={d.places} cols={[{ label: 'For', cell: (p) => p.label }, { label: 'Goes to', cell: (p) => told(p.choice) },
        { label: '', right: true, cell: (p) => mayChange && <Button size="sm" variant="outline" onClick={() => setAsk({ title: `Ask again for ${p.label}?`, text: 'Earlier ones keep what was chosen. New ones wait for you.', button: 'Ask again', path: 'forget', body: () => ({ place: p.place }), done: 'Jeton will ask next time' })}>Ask again</Button> }]} /></Panel>}
      <Ask ask={ask && { send, ...ask }} onClose={() => setAsk(null)} onDone={changed} />
    </div>
  );
}

export default function ProductsPage() {
  const [tab, setTab] = useState('all'); const [turn, setTurn] = useState(0); const [page, setPage] = useState(1); const [show, setShow] = useState(''); const [pulling, setPulling] = useState(false);
  const { user, hasPermission } = usePermissions(); const mayChange = !!user?.is_superadmin || user?.role === 'superadmin' || hasPermission('finance.manage');
  const load = useLoad(`/api/drais/money?page=${page}&show=${show}&turn=${turn}`); const { showToast } = useToast();
  const changed = useCallback(() => setTurn((n) => n + 1), []);
  const pull = async () => {
    setPulling(true);
    try { const r = await send('pull'); showToast(r.changed ? `${num(r.changed)} new or changed` : 'Nothing new', 'success'); } catch (e) { showToast(e.message, 'error'); }
    setPulling(false); changed();
  };
  // Opening the page brings in what is new. Somebody without a DRAIS link simply sees what is already here.
  useEffect(() => { send('pull', { auto: true }).then((r) => { if (!r.skipped) changed(); }, () => {}); }, [changed]);
  const count = load.data?.waiting?.length ?? 0;
  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
      <Head title="Income by product" note="What each product the company sells brings in." />
      <div role="tablist" aria-label="Income by product" className="flex gap-1 overflow-x-auto border-b border-border">{TABS.map(([id, label]) => (
        <button key={id} role="tab" type="button" aria-selected={tab === id} onClick={() => setTab(id)} className={`whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-medium ${tab === id ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'}`}>{label}{id === 'drais' && count > 0 && <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-900 dark:bg-amber-900/40 dark:text-amber-100">{count}</span>}</button>))}</div>
      {tab === 'all' ? <Products turn={turn} /> : <Drais {...{ load, page, setPage, show, setShow, mayChange, pull, pulling, changed }} />}
    </div>
  );
}
