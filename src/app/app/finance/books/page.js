'use client';

/** The company's double-entry books: reports, journal, things to check, accounts. */
import { useEffect, useState } from 'react';
import { Download, Loader2, Plus, Trash2 } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import { Button } from '@/components/ui/button';
import { usePermissions } from '@/components/providers/PermissionProvider';
import { useToast } from '@/components/ui/Toast';
import Bank from '@/components/books/Bank';
import { History, Months } from '@/components/books/Statements';
import { Ask, Head, Loaded, Pages, Panel, Pill, Rows, day, field, num, sendJson, useLoad } from '@/components/drais-control/kit';

const send = (path, body) => sendJson(`/api/books/${path}`, body);
const KINDS = { asset: 'Owned', liability: 'Owed', equity: "Owners' share", income: 'Income', expense: 'Expense' };
const TYPES = Object.entries({ asset: 'Something the company owns', liability: 'Something the company owes', equity: "The owners' share", income: 'Income', expense: 'Expense' });
const MONTHS = Array.from({ length: 12 }, (_, i) => [String(i + 1), new Date(2000, i, 1).toLocaleDateString(undefined, { month: 'long' })]);
const TABS = [['reports', 'Reports'], ['entries', 'Journal'], ['check', 'To check'], ['bank', 'Bank check'], ['accounts', 'Accounts'], ['settings', 'Settings']];

function saveCsv(name, rows) {
  // A leading = + - @ would be run as a formula by a spreadsheet, unless it is a number.
  const cell = (v) => { const t = String(v ?? ''); return `"${(/^[=+\-@]/.test(t) && Number.isNaN(Number(t)) ? `'${t}` : t).replace(/"/g, '""')}"`; };
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\uFEFF' + rows.map((r) => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv' }));
  a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

const Line = ({ label, value, strong, onClick }) => (
  <div className={`flex items-baseline justify-between gap-4 py-2 text-sm ${strong ? 'border-t border-border font-semibold' : ''}`}>
    {onClick ? <button type="button" onClick={onClick} className="min-w-0 text-left text-foreground underline-offset-4 hover:underline focus-visible:underline">{label}</button> : <span className="min-w-0 text-foreground">{label}</span>}
    <span className={`whitespace-nowrap tabular-nums ${value < 0 ? 'text-red-600 dark:text-red-400' : 'text-foreground'}`}>{num(value)}</span>
  </div>
);
const Part = ({ title, rows, total, label, open }) => (
  <div><h3 className="text-sm font-medium text-muted-foreground">{title}</h3>
    {rows.length ? rows.map((r) => <Line key={r.code ?? r.name} label={r.name} value={r.amount} onClick={r.id ? () => open(r) : undefined} />) : <p className="py-2 text-sm text-muted-foreground">Nothing yet.</p>}
    <Line strong label={label} value={total} />
  </div>
);

function Reports({ open, chart }) {
  const [which, setWhich] = useState('income'); const [range, setRange] = useState({ from: '', to: '' }); const [account, setAccount] = useState(null); const other = ['months', 'history'].includes(which);
  const load = useLoad(other ? null : `/api/books/report?from=${range.from}&to=${range.to}`);
  const r = load.data; const ownersSum = (k) => r.owners.reduce((n, x) => n + Math.round(x[k] * 100), 0) / 100; const between = ['income', 'owners'].includes(which);
  const download = () => {
    const rows = which === 'income'
      ? [['Income statement', `${r.from} to ${r.to}`], ...r.income.income.map((x) => [x.name, x.amount]), ['Total income', r.income.totalIncome], ...r.income.expense.map((x) => [x.name, x.amount]), ['Total expenses', r.income.totalExpense], ['Profit', r.income.profit]]
      : which === 'balance'
        ? [['Balance sheet', r.to], ...r.balance.assets.map((x) => [x.name, x.amount]), ['Total owned', r.balance.totalAssets], ...r.balance.liabilities.map((x) => [x.name, x.amount]), ['Total owed', r.balance.totalLiabilities], ...r.balance.equity.map((x) => [x.name, x.amount]), ["Total owners' share", r.balance.totalEquity]]
        : which === 'owners'
          ? [["Owners' share", `${r.from} to ${r.to}`], ['', 'At the start', 'Change', 'At the end'], ...r.owners.map((x) => [x.name, x.start, x.change, x.end]), ['Total', ownersSum('start'), ownersSum('change'), ownersSum('end')]]
        : [['Trial balance', r.to, ''], ['Account', 'Debit', 'Credit'], ...r.trial.rows.map((x) => [`${x.code} ${x.name}`, x.debit, x.credit]), ['Total', r.trial.debit, r.trial.credit]];
    saveCsv(`${which}-${r.to}.csv`, rows);
  };
  const picker = (
        <label className="w-full text-sm text-muted-foreground sm:w-72">Report
          <select value={which} onChange={(e) => setWhich(e.target.value)} className={`${field} mt-1`}>
            <option value="income">Income statement</option><option value="balance">Balance sheet</option><option value="trial">Trial balance</option>
            <option value="months">Income and expenses by month</option><option value="history">One account, every line</option><option value="owners">Owners&apos; share</option>
          </select></label>);
  if (which === 'months') return <Months {...{ picker, range, setRange }} />;
  if (which === 'history') return <History {...{ picker, range, setRange, chart, account }} onAccount={setAccount} />;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        {picker}
        {between && <label className="flex-1 text-sm text-muted-foreground sm:flex-none">From<input type="date" value={range.from || r?.from || ''} onChange={(e) => setRange({ ...range, from: e.target.value })} className={`${field} mt-1`} /></label>}
        <label className="flex-1 text-sm text-muted-foreground sm:flex-none">{between ? 'To' : 'On'}<input type="date" value={range.to || r?.to || ''} onChange={(e) => setRange({ ...range, to: e.target.value })} className={`${field} mt-1`} /></label>
        <Button variant="outline" onClick={download} disabled={!r}><Download className="mr-2 h-4 w-4" />Download</Button>
      </div>
      <Loaded load={load}>{() => (
        <Panel title={{ income: 'Income statement', balance: 'Balance sheet', trial: 'Trial balance', owners: "Owners' share" }[which]} note={`${between ? `${day(r.from)} to ${day(r.to)}` : day(r.to)}. Amounts in UGX.`} flush={['trial', 'owners'].includes(which)}>
          {which === 'income' && <div className="max-w-2xl space-y-6">
            <Part title="Income" rows={r.income.income} total={r.income.totalIncome} label="Total income" open={open} />
            <Part title="Expenses" rows={r.income.expense} total={r.income.totalExpense} label="Total expenses" open={open} />
            <Line strong label={r.income.profit < 0 ? 'Loss' : 'Profit'} value={r.income.profit} /></div>}
          {which === 'balance' && <div className="grid gap-x-12 gap-y-6 lg:grid-cols-2">
            <Part title="What the company owns" rows={r.balance.assets} total={r.balance.totalAssets} label="Total owned" open={open} />
            <div className="space-y-6"><Part title="What it owes" rows={r.balance.liabilities} total={r.balance.totalLiabilities} label="Total owed" open={open} />
              <Part title="What belongs to the owners" rows={r.balance.equity} total={r.balance.totalEquity} label="Total owners' share" open={open} />
              <Line strong label="Owed and owners' share together" value={r.balance.totalLiabilities + r.balance.totalEquity} /></div></div>}
          {which === 'owners' && <Rows id={(x) => x.name} empty="Nothing in Accounting yet." rows={r.owners.length ? [...r.owners, { name: 'Total', start: ownersSum('start'), change: ownersSum('change'), end: ownersSum('end') }] : []} cols={[
            { label: 'What', cell: (x) => <span className={x.name === 'Total' ? 'font-semibold' : ''}>{x.name}</span> }, { label: 'At the start', right: true, cell: (x) => num(x.start) }, { label: 'Change', right: true, cell: (x) => num(x.change) }, { label: 'At the end', right: true, cell: (x) => num(x.end) }]} />}
          {which === 'trial' && <Rows id={(x) => x.code} empty="Nothing in Accounting yet." rows={r.trial.rows.length ? [...r.trial.rows, { code: '', name: 'Total', debit: r.trial.debit, credit: r.trial.credit }] : []} cols={[
            { label: 'Account', cell: (x) => <span className={x.code ? '' : 'font-semibold'}>{x.code} {x.name}</span> },
            { label: 'Debit', right: true, cell: (x) => (x.debit ? num(x.debit) : '–') }, { label: 'Credit', right: true, cell: (x) => (x.credit ? num(x.credit) : '–') }]} />}
        </Panel>)}</Loaded>
    </div>
  );
}

function Journal({ account, setAccount, chart, mayChange, setAsk, turn, move }) {
  const [page, setPage] = useState(1); useEffect(() => setPage(1), [account?.id]);
  const load = useLoad(`/api/books/entries?page=${page}&account=${account?.id ?? ''}&turn=${turn}`);
  const spread = (e) => setAsk(e.spread ? {
    title: 'Stop spreading this income?', text: 'The whole amount counts as income on the day it was paid, as before.', button: 'Stop spreading', danger: true, path: 'spread', body: () => ({ id: e.id, stop: true }), done: 'Income is no longer spread',
  } : {
    title: 'Spread income over its months', text: `${e.description}. Each month gets its share when the month ends. Until then the rest shows as paid in advance.`, button: 'Spread', path: 'spread',
    fields: [{ name: 'from', label: 'First day it covers', type: 'date', value: e.date, required: true }, { name: 'to', label: 'Last day it covers', type: 'date', required: true }], body: (v) => ({ id: e.id, ...v }), done: 'Income spread over its months',
  });
  return (
    <Loaded load={load}>{(d) => (
      <Panel flush title="Journal" note="Every entry has two equal sides. Entries are reversed, never deleted."
        actions={<select aria-label="Account" value={account?.id ?? ''} onChange={(e) => setAccount(chart.find((a) => a.id === e.target.value) ?? null)} className={`${field} sm:w-64`}><option value="">All accounts</option>{chart.map((a) => <option key={a.id} value={a.id}>{a.code} {a.name}</option>)}</select>}>
        {d.rows.length ? <ul className="divide-y divide-border border-t border-border">{d.rows.map((e) => {
          const single = e.lines.filter((l) => !l.money).length === 1; const live = !e.reversed && e.kind !== 'reversal'; const sold = e.lines.some((l) => l.type === 'income' && Number(l.credit) > 0);
          return (
            <li key={e.id} className="px-5 py-4 text-sm">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1"><span className="text-muted-foreground">{day(e.date)}</span><span className="text-muted-foreground">No. {e.number}</span>
                {e.kind === 'reversal' && <Pill value="plain" tone="plain" label="Reversal" />}{e.reversed && <Pill value="plain" tone="warn" label="Reversed" />}{e.spread && <Pill value="plain" tone="good" label={`Spread: ${num(e.spread.earned)} of ${num(e.spread.amount)} counted`} />}</div>
              <p className="mt-1 break-words font-medium text-foreground">{e.description}</p>
              <div className="mt-2 max-w-2xl">{e.lines.map((l, i) => (
                <div key={i} className="grid grid-cols-[1fr_auto_auto] gap-x-2 py-0.5 sm:gap-x-4"><span className={`min-w-0 ${Number(l.credit) ? 'pl-6' : ''} text-foreground`}>{l.name}</span>
                  <span className="w-20 text-right sm:w-28 tabular-nums text-foreground">{Number(l.debit) ? num(l.debit) : ''}</span><span className="w-20 text-right sm:w-28 tabular-nums text-foreground">{Number(l.credit) ? num(l.credit) : ''}</span></div>))}</div>
              {mayChange && live && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {e.kind === 'money' && single && !e.spread && <Button size="sm" variant="outline" onClick={() => move(e)}>Move</Button>}
                  {['money', 'manual'].includes(e.kind) && (e.spread || sold) && <Button size="sm" variant="outline" onClick={() => spread(e)}>{e.spread ? 'Stop spreading' : 'Spread over months'}</Button>}
                  {e.kind === 'manual' && <Button size="sm" variant="outline" onClick={() => setAsk({ title: 'Reverse this entry?', text: `${e.description}. An equal and opposite entry is added, so its effect is zero.`, button: 'Reverse', danger: true, path: 'undo', body: () => ({ id: e.id }), done: 'Entry reversed' })}>Reverse</Button>}
                </div>)}
            </li>);
        })}</ul> : <p className="px-5 pb-6 text-sm text-muted-foreground">No entries yet. They appear by themselves when money is recorded under Finance.</p>}
        <Pages page={d.page} pages={d.pages} total={d.total} onPage={setPage} />
      </Panel>)}</Loaded>
  );
}

const Found = ({ title, note, rows, extra }) => rows.length > 0 && (
  <Panel flush title={title} note={note}>
    <Rows id={(r) => `${r.what ?? ''}${r.id}`} rows={rows} cols={[{ label: 'What', cell: (r) => <>{r.what && `${r.what}: `}{r.description ?? 'No description'}</>, wide: true }, { label: 'Date', cell: (r) => day(r.date) },
      { label: 'Amount', right: true, cell: (r) => `${r.currency ?? 'UGX'} ${num(r.amount)}` }, ...(extra ? [{ label: '', right: true, cell: extra }] : [])]} />
  </Panel>
);
function Check({ load, mayChange, move }) {
  return <Loaded load={load}>{(d) => {
    const clear = !['unexplained', 'noRate', 'late', 'notEntered', 'differences'].some((k) => d[k].length);
    return (
      <div className="space-y-4">
        {clear && <Panel><p className="text-sm text-foreground">Nothing to check. Every money record is in Accounting, and each account agrees with them.</p></Panel>}
        <Found title="Money not yet explained" note="Typed in by hand, so Jeton cannot tell what it was. Until you choose, it counts as neither income nor expense." rows={d.unexplained} extra={mayChange ? (r) => <Button size="sm" onClick={() => move(r)}>Choose</Button> : null} />
        <Found title="No exchange rate" note="Left out of Accounting until a rate for that day is added." rows={d.noRate} />
        <Found title="Marked as done, but no money moved in any account" note="Record the money on the right account, or correct the status." rows={d.notEntered} />
        <Found title="Dated before accounting starts" note="Recorded after accounting started. If the opening balance did not include it, correct that under Settings." rows={d.late} />
        {d.differences.length > 0 && <Panel flush title="Accounts that differ from Accounting" note="Usually the opening balance you typed, or a record listed above. Nothing is corrected by itself.">
          <Rows id={(r) => r.id} rows={d.differences} cols={[{ label: 'Account', cell: (r) => r.name }, { label: 'Under Accounts', right: true, cell: (r) => `${r.currency} ${num(r.jeton)}` }, { label: 'In Accounting', right: true, cell: (r) => `${r.currency} ${num(r.books)}` }, { label: 'Difference', right: true, cell: (r) => `${r.currency} ${num(Math.round((r.jeton - r.books) * 100) / 100)}` }]} /></Panel>}
      </div>);
  }}</Loaded>;
}

function Accounts({ load, mayChange, setAsk, open }) {
  return <Loaded load={load}>{(d) => {
    const pick = d.accounts.filter((a) => !a.money && a.is_active).map((a) => [a.id, `${a.code} ${a.name}`]);
    return (
      <div className="space-y-4">
        <Panel flush title="Chart of accounts" actions={mayChange && <Button onClick={() => setAsk({ title: 'Add an account', button: 'Add', path: 'account', done: 'Account added', body: (v) => v, fields: [
          { name: 'type', label: 'Kind', type: 'select', options: TYPES, value: 'expense', required: true }, { name: 'code', label: 'Number', required: true, maxLength: 4, help: 'Four digits. Expenses usually start with 5, income with 4.' }, { name: 'name', label: 'Name', required: true, maxLength: 80 }] })}><Plus className="mr-2 h-4 w-4" />Add account</Button>}>
          <Rows id={(a) => a.id} rows={d.accounts} cols={[{ label: 'Account', cell: (a) => <button type="button" className="text-left underline-offset-4 hover:underline" onClick={() => open(a)}>{a.code} {a.name}</button> }, { label: 'Kind', cell: (a) => KINDS[a.type] },
            { label: '', right: true, cell: (a) => <span className="inline-flex items-center gap-2">{!a.is_active && <Pill value="off" tone="plain" label="Off" />}{mayChange && <Button size="sm" variant="outline" onClick={() => setAsk({ title: `Change ${a.name}`, button: 'Save', path: 'account', done: 'Account saved', body: (v) => ({ id: a.id, name: v.name, active: v.active !== 'no' }),
              fields: [{ name: 'name', label: 'Name', value: a.name, required: true, maxLength: 80 }, ...(a.role || a.money ? [] : [{ name: 'active', label: 'In use', type: 'select', value: a.is_active ? 'yes' : 'no', options: [['yes', 'Yes'], ['no', 'No']] }])] })}>Change</Button>}</span> }]} />
        </Panel>
        <Panel flush title="Spending categories" note="Which account each category goes to. A change counts for records added from now on.">
          <Rows id={(c) => c.category} rows={d.categories} empty="No spending has been recorded yet." cols={[{ label: 'Category', cell: (c) => <span className="capitalize">{c.category.replace(/_/g, ' ')}</span> }, { label: 'Used', right: true, cell: (c) => num(c.used) },
            { label: 'Goes to', cell: (c) => d.accounts.find((a) => a.id === c.account_id)?.name }, { label: '', right: true, cell: (c) => mayChange && <Button size="sm" variant="outline" onClick={() => setAsk({ title: `Where does “${c.category.replace(/_/g, ' ')}” go?`, button: 'Save', path: 'category', done: 'Saved', body: (v) => ({ category: c.category, accountId: v.accountId }), fields: [{ name: 'accountId', label: 'Account', type: 'select', options: pick, value: c.account_id, required: true }] })}>Change</Button> }]} />
        </Panel>
      </div>);
  }}</Loaded>;
}

/** The real balance of each account on the first day. Used to open the books and to correct them. */
function Opening({ balances, start, yearStart = 1, first, onSaved }) {
  const [form, setForm] = useState({ start, month: String(yearStart), amounts: Object.fromEntries(balances.map((b) => [b.id, String(b.amount)])) });
  const [busy, setBusy] = useState(false); const [error, setError] = useState(null); const { showToast } = useToast();
  const save = async (e) => {
    e.preventDefault(); setBusy(true); setError(null);
    try { await send('open', { startDate: form.start, yearStartMonth: Number(form.month), balances: balances.map((b) => ({ id: b.id, amount: Number(form.amounts[b.id] || 0) })) }); showToast(first ? 'Accounting has started' : 'Saved', 'success'); onSaved(); } catch (x) { setError(x); }
    setBusy(false);
  };
  return (
    <form onSubmit={save} className="max-w-2xl space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        {first && <label className="text-sm font-medium text-foreground">Accounting starts on<input type="date" required value={form.start} onChange={(e) => setForm({ ...form, start: e.target.value })} className={`${field} mt-1`} /><span className="mt-1 block text-xs font-normal text-muted-foreground">The first day of a month. This cannot be changed later.</span></label>}
        <label className="text-sm font-medium text-foreground">Financial year starts in<select value={form.month} onChange={(e) => setForm({ ...form, month: e.target.value })} className={`${field} mt-1`}>{MONTHS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
      </div>
      <div><h3 className="font-medium text-foreground">Real balance at the start of that day</h3>
        <p className="mb-2 text-sm text-muted-foreground">{first ? 'Filled in from Jeton’s own records. Compare each one with the bank statement or the phone, and correct it.' : 'Changing one adds a correcting entry. Nothing is rewritten.'}</p>
        {balances.length ? balances.map((b) => <label key={b.id} className="flex items-center justify-between gap-4 py-1.5 text-sm text-foreground"><span className="min-w-0">{b.name} ({b.currency})</span><input type="number" step="0.01" required value={form.amounts[b.id] ?? ''} onChange={(e) => setForm({ ...form, amounts: { ...form.amounts, [b.id]: e.target.value } })} className={`${field} max-w-44 text-right`} /></label>) : <p className="text-sm text-muted-foreground">No money accounts yet. You can start accounting now and add accounts later.</p>}
      </div>
      {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error.message}</p>}
      <Button type="submit" disabled={busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : first ? 'Start accounting' : 'Save'}</Button>
    </form>
  );
}

function Settings({ settings, mayChange, superAdmin, setAsk, onSaved, turn }) {
  const load = useLoad(`/api/books/opening?turn=${turn}`); const closed = settings.closed_through;
  const next = new Date(`${closed ?? settings.start_date}T12:00:00`); if (closed) next.setDate(next.getDate() + 1);
  const name = (d) => d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }); const over = new Date(next.getFullYear(), next.getMonth() + 1, 1) <= new Date();
  return (
    <div className="space-y-4">
      <Panel title="Closing months" note={closed ? `Closed up to ${day(closed)}. Anything recorded later for those days counts on the first open day.` : 'No month is closed yet.'}>
        {mayChange && <div className="flex flex-wrap gap-2">
          <Button disabled={!over} onClick={() => setAsk({ title: `Close ${name(next)}?`, text: 'Check the list under To check first. After closing, nothing can be added to that month.', button: 'Close month', path: 'close', done: 'Month closed' })}>{over ? `Close ${name(next)}` : `${name(next)} is not over yet`}</Button>
          {closed && superAdmin && <Button variant="outline" onClick={() => setAsk({ title: `Open ${name(new Date(`${closed}T12:00:00`))} again?`, text: 'Reports you have already given out for that month may change.', button: 'Open again', danger: true, path: 'close', body: () => ({ again: true }), done: 'Month opened again' })}>Open last closed month again</Button>}</div>}
      </Panel>
      {mayChange && <Panel title="Opening balances" note={`Accounting started on ${day(settings.start_date)}.`}>{closed ? <p className="text-sm text-muted-foreground">Open the closed months again to correct these.</p> : <Loaded load={load}>{(d) => <Opening key={turn} balances={d.balances} start={settings.start_date} yearStart={settings.year_start_month} onSaved={onSaved} />}</Loaded>}</Panel>}
    </div>
  );
}

function WriteEntry({ chart, onClose, onDone }) {
  const [form, setForm] = useState({ date: new Intl.DateTimeFormat('en-CA').format(new Date()), description: '', lines: [{ account: '', debit: '', credit: '' }, { account: '', debit: '', credit: '' }] });
  const [busy, setBusy] = useState(false); const [error, setError] = useState(null); const { showToast } = useToast();
  const set = (i, part) => setForm({ ...form, lines: form.lines.map((l, n) => (n === i ? { ...l, ...part } : l)) });
  const sum = (k) => form.lines.reduce((n, l) => n + Number(l[k] || 0), 0); const equal = sum('debit') > 0 && Math.round(sum('debit') * 100) === Math.round(sum('credit') * 100);
  const save = async (e) => { e.preventDefault(); setBusy(true); setError(null); try { await send('entry', form); showToast('Entry saved', 'success'); onDone(); onClose(); } catch (x) { setError(x); } setBusy(false); };
  return (
    <Modal isOpen onClose={busy ? () => {} : onClose} title="Write an entry" size="lg">
      <form onSubmit={save} className="space-y-4">
        <p className="text-sm text-muted-foreground">For things that move no money, such as a bill you have not paid yet. Money in and out is recorded under Finance and comes here by itself.</p>
        <div className="grid gap-4 sm:grid-cols-[11rem_1fr]"><label className="text-sm font-medium text-foreground">Date<input type="date" required value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className={`${field} mt-1`} /></label>
          <label className="text-sm font-medium text-foreground">What is it for?<input required maxLength={300} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className={`${field} mt-1`} /></label></div>
        <div className="space-y-3">{form.lines.map((l, i) => (
          <div key={i} className="grid grid-cols-2 gap-2 sm:grid-cols-[1fr_8rem_8rem_2.5rem]">
            <select aria-label={`Account, line ${i + 1}`} required value={l.account} onChange={(e) => set(i, { account: e.target.value })} className={`${field} col-span-2 sm:col-span-1`}><option value="">Choose an account</option>{chart.filter((a) => !a.money && a.is_active).map((a) => <option key={a.id} value={a.id}>{a.code} {a.name}</option>)}</select>
            <input aria-label={`Debit, line ${i + 1}`} placeholder="Debit" type="number" min="0" step="0.01" value={l.debit} onChange={(e) => set(i, { debit: e.target.value, credit: '' })} className={`${field} text-right`} />
            <input aria-label={`Credit, line ${i + 1}`} placeholder="Credit" type="number" min="0" step="0.01" value={l.credit} onChange={(e) => set(i, { credit: e.target.value, debit: '' })} className={`${field} text-right`} />
            {form.lines.length > 2 && <Button type="button" variant="ghost" aria-label={`Remove line ${i + 1}`} onClick={() => setForm({ ...form, lines: form.lines.filter((_, n) => n !== i) })}><Trash2 className="h-4 w-4" /></Button>}
          </div>))}
          <Button type="button" size="sm" variant="outline" onClick={() => setForm({ ...form, lines: [...form.lines, { account: '', debit: '', credit: '' }] })}>Add a line</Button></div>
        <p className="text-sm text-muted-foreground tabular-nums">Debit {num(sum('debit'))}, credit {num(sum('credit'))}. {equal ? 'The two sides are equal.' : 'The two sides must be equal.'}</p>
        {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error.message}</p>}
        <div className="flex gap-2"><Button type="button" variant="outline" className="flex-1" onClick={onClose} disabled={busy}>Cancel</Button><Button type="submit" className="flex-1" disabled={busy || !equal}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Save entry'}</Button></div>
      </form>
    </Modal>
  );
}

function Open({ settings, reload }) {
  const [tab, setTab] = useState('reports'); const [turn, setTurn] = useState(0); const [ask, setAsk] = useState(null); const [writing, setWriting] = useState(false); const [account, setAccount] = useState(null);
  const { user, hasPermission } = usePermissions(); const superAdmin = !!user?.is_superadmin || user?.role === 'superadmin'; const mayChange = superAdmin || hasPermission('finance.manage');
  const check = useLoad(`/api/books/check?turn=${turn}`); const accounts = useLoad(`/api/books/accounts?turn=${turn}`); const chart = accounts.data?.accounts ?? [];
  const count = check.data ? ['unexplained', 'noRate', 'late', 'notEntered', 'differences'].reduce((n, k) => n + check.data[k].length, 0) : 0;
  const changed = () => { setTurn((n) => n + 1); reload(); };
  const show = (a) => { setAccount(chart.find((x) => x.id === a.id) ?? a); setTab('entries'); };
  const move = (e) => setAsk({ title: 'Where does this belong?', text: `${e.description}${e.amount ? `. UGX ${num(Math.abs(e.amount))} ${e.amount > 0 ? 'came in' : 'went out'}.` : ''}`, button: 'Save', path: 'move', done: 'Moved', body: (v) => ({ id: e.id, accountId: v.accountId }),
    fields: [{ name: 'accountId', label: 'Account', type: 'select', required: true, options: [['', 'Choose an account'], ...chart.filter((a) => !a.money && a.is_active && a.role !== 'unexplained').map((a) => [a.id, `${a.code} ${a.name}`])], help: 'Money put in by an owner belongs under Share capital or Loans to repay, not income.' }] });
  return (
    <>
      <Head title="Accounting" note={`Double-entry accounting since ${day(settings.start_date)}, made from what is recorded under Finance.`}>{mayChange && <Button onClick={() => setWriting(true)} disabled={!chart.length}><Plus className="mr-2 h-4 w-4" />Write an entry</Button>}</Head>
      <div role="tablist" aria-label="Accounting" className="flex gap-1 overflow-x-auto border-b border-border">{TABS.map(([id, label]) => (
        <button key={id} role="tab" type="button" aria-selected={tab === id} onClick={() => setTab(id)} className={`whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-medium ${tab === id ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'}`}>{label}{id === 'check' && count > 0 && <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-900 dark:bg-amber-900/40 dark:text-amber-100">{count}</span>}</button>))}</div>
      {tab === 'reports' && <Reports key={turn} open={show} chart={chart} />}
      {tab === 'entries' && <Journal {...{ account, setAccount, chart, mayChange, setAsk, turn, move }} />}
      {tab === 'check' && <Check load={check} mayChange={mayChange} move={move} />}
      {tab === 'bank' && <Bank {...{ mayChange, setAsk, turn }} />}
      {tab === 'accounts' && <Accounts load={accounts} mayChange={mayChange} setAsk={setAsk} open={show} />}
      {tab === 'settings' && <Settings {...{ settings, mayChange, superAdmin, setAsk, turn }} onSaved={changed} />}
      <Ask ask={ask && { send, ...ask }} onClose={() => setAsk(null)} onDone={changed} />
      {writing && <WriteEntry chart={chart} onClose={() => setWriting(false)} onDone={changed} />}
    </>
  );
}

export default function BooksPage() {
  const [turn, setTurn] = useState(0); const load = useLoad(`/api/books/state?turn=${turn}`);
  // New payments from DRAIS first, when that is switched on. Without it, or without a link to DRAIS, nothing happens.
  useEffect(() => { sendJson('/api/drais/money', { action: 'pull', auto: true }).then((r) => { if (r.changed) setTurn((n) => n + 1); }, () => {}); }, []); const { user, hasPermission } = usePermissions();
  const mayOpen = user?.is_superadmin || user?.role === 'superadmin' || hasPermission('finance.manage');
  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
      <Loaded load={load}>{(d) => (d.settings ? <Open key={turn} settings={d.settings} reload={load.reload} /> : (
        <><Head title="Start accounting" note="Proper double-entry accounting, kept beside your records. Everything you have recorded stays as it is, and new money records go into Accounting by themselves." />
          <Panel>{mayOpen ? <Opening first balances={d.balances} start="2027-01-01" onSaved={load.reload} /> : <p className="text-sm text-foreground">Accounting has not started yet. Somebody who manages finance has to start it.</p>}</Panel></>))}</Loaded>
    </div>
  );
}
