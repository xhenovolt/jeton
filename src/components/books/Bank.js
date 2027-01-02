'use client';
/** Bank check: tick what is on the statement until the account agrees with it. */
import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Loaded, Panel, Pill, Rows, Stat, Stats, day, field, num, sendJson, useLoad } from '@/components/drais-control/kit';
import { link, saveCsv } from '@/components/payroll/parts';
import { useToast } from '@/components/ui/Toast';

const cents = (n) => Math.round(Number(n) * 100);
const money = (c, n) => `${c} ${num(n)}`;
const SHOWN = 200;

function One({ id, account, mayChange, setAsk, turn, onBack }) {
  const load = useLoad(`/api/books/bank-check?id=${id}&turn=${turn}`); const d = load.data; const { showToast } = useToast();
  const [on, setOn] = useState(new Set()); const [text, setText] = useState(''); const [only, setOnly] = useState('all'); const [more, setMore] = useState(false); const [waits, setWaits] = useState(0);
  useEffect(() => { if (d) setOn(new Set(d.open.filter((l) => l.on).map((l) => l.id))); }, [d]);
  const rows = useMemo(() => { const t = text.trim().toLowerCase(); const plain = t.replace(/[,\s]/g, ''); return (d?.open ?? []).filter((l) => (only === 'all' || (only === 'on') === on.has(l.id)) && (!t || l.description.toLowerCase().includes(t) || l.date.includes(t) || (plain && String(Math.abs(l.amount)).startsWith(plain)))); }, [d, text, only, on]);
  const c = account.currency; const done = !!d?.done_at; const may = mayChange && !done;
  const ticked = (d?.open ?? []).reduce((n, l) => n + (on.has(l.id) ? cents(l.amount) : 0), 0) / 100; const left = d ? (cents(d.statement) - cents(d.before) - cents(ticked)) / 100 : 0; const rest = (d?.open ?? []).filter((l) => !on.has(l.id));
  const tick = async (lines, yes) => {
    setOn((o) => { const n = new Set(o); for (const l of lines) if (yes) n.add(l); else n.delete(l); return n; }); setWaits((n) => n + 1);
    try { await sendJson('/api/books/bank-tick', { id, lines, on: yes }); } catch (e) { showToast(e.message, 'error'); load.reload(); }
    setWaits((n) => n - 1);
  };
  const save = () => saveCsv(`bank-check-${account.name}-${d.until}.csv`, [['Bank check', account.name, d.until, c], ['Balance on the statement', d.statement], ['Records on the statement', (cents(d.before) + cents(ticked)) / 100], ['Difference', left], [], ['Date', 'What', 'Amount', 'On the statement'], ...d.open.map((l) => [l.date, l.description, l.amount, on.has(l.id) ? 'Yes' : 'No'])]);
  const shown = more ? rows : rows.slice(0, SHOWN); const every = rows.length > 0 && rows.every((l) => on.has(l.id));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3"><button type="button" onClick={onBack} className={`inline-flex items-center gap-1 text-sm ${link}`}><ArrowLeft className="h-4 w-4" />All accounts</button><Button variant="outline" onClick={save} disabled={!d}><Download className="mr-2 h-4 w-4" />Download</Button></div>
      <Loaded load={load}>{() => (<>
        <Stats><Stat label={`Statement on ${day(d.until)}`} value={money(c, d.statement)} /><Stat label="Ticked up to now" value={money(c, (cents(d.before) + cents(ticked)) / 100)} note={d.before ? `${money(c, d.before)} from before this check` : undefined} /><Stat label="Difference" value={money(c, left)} note={left ? (left > 0 ? 'The statement has more' : 'The statement has less') : 'It agrees'} /><Stat label="Not on the statement" value={num(rest.length)} note={rest.length ? `Together ${money(c, rest.reduce((n, l) => n + cents(l.amount), 0) / 100)}` : undefined} /></Stats>
        {done && <p className="text-sm text-foreground">Finished{d.by ? ` by ${d.by}` : ''} on {day(d.done_at)}.{d.left ? ` It was different by ${money(c, d.left)}: ${d.note}` : d.note ? ` ${d.note}` : ''}</p>}
        {!done && left !== 0 && <p className="text-sm text-muted-foreground">Tick what is on the statement. If a payment on the statement is missing here, such as a bank charge, record it under Finance and come back. {left !== 0 && rest.some((l) => cents(l.amount) === cents(left)) && 'One record that is not ticked is exactly the difference.'}</p>}
        <Panel flush title="Records" note={`${account.name}, up to ${day(d.until)}. In ${c}.`} actions={<>
          <input type="search" aria-label="Search" placeholder="Search text or amount" value={text} onChange={(e) => setText(e.target.value)} className={`${field} sm:w-52`} />
          <select aria-label="Which records" value={only} onChange={(e) => setOnly(e.target.value)} className={`${field} sm:w-44`}><option value="all">All</option><option value="off">Not ticked</option><option value="on">Ticked</option></select></>}>
          {may && rows.length > 0 && <label className="flex items-center gap-3 border-t border-border px-5 py-2.5 text-sm text-muted-foreground"><input type="checkbox" className="h-4 w-4" checked={every} onChange={() => tick(rows.map((l) => l.id), !every)} />{text || only !== 'all' ? `All ${num(rows.length)} found` : `All ${num(rows.length)}`}</label>}
          {rows.length ? <ul className="divide-y divide-border border-t border-border">{shown.map((l) => (
            <li key={l.id}><label className={`flex items-center gap-3 px-5 py-3 text-sm text-foreground ${may ? 'cursor-pointer hover:bg-muted/40' : ''}`}>
              <input type="checkbox" className="h-4 w-4 shrink-0" checked={on.has(l.id)} disabled={!may} onChange={(e) => tick([l.id], e.target.checked)} /><span className="min-w-0 flex-1 break-words">{l.description}<span className="block text-xs text-muted-foreground">{day(l.date)}</span></span>
              <span className={`whitespace-nowrap tabular-nums ${l.amount < 0 ? 'text-red-600 dark:text-red-400' : ''}`}>{num(l.amount)}</span></label></li>))}</ul> : <p className="px-5 pb-6 pt-2 text-sm text-muted-foreground">{d.open.length ? 'Nothing found.' : 'No money records here since the last check.'}</p>}
          {rows.length > shown.length && <div className="border-t border-border px-5 py-3"><Button variant="outline" size="sm" onClick={() => setMore(true)}>Show all {num(rows.length)}</Button></div>}
        </Panel>
        {may && <div className="flex flex-wrap gap-2">
          <Button disabled={waits > 0} onClick={() => setAsk({ title: 'Finish this check?', text: left ? `The statement and Jeton are still different by ${money(c, left)}. You can finish, but write down why. The difference stays visible in the next check.` : `Jeton agrees with the statement of ${day(d.until)}.`, button: 'Finish', path: 'bank-finish', body: (v) => ({ id, note: v.note }), done: 'Check finished', fields: [{ name: 'note', label: left ? 'Why is it different?' : 'Note (optional)', required: !!left, maxLength: 1000 }] })}>Finish</Button>
          <Button variant="outline" disabled={waits > 0} onClick={() => setAsk(starting(account, d))}>Change day or balance</Button>
          <Button variant="outline" disabled={waits > 0} onClick={() => setAsk({ title: 'Stop this check?', text: 'The ticks are taken away. No money record changes.', button: 'Stop', danger: true, path: 'bank-drop', body: () => ({ id }), done: () => { onBack(); return 'Stopped'; } })}>Stop</Button></div>}
      </>)}</Loaded>
    </div>
  );
}

const starting = (a, old) => ({
  title: `Check ${a.name}`, text: 'Take the statement of the bank, or the balance that mobile money shows.', button: old ? 'Save' : 'Start', path: 'bank-start', done: old ? 'Saved' : 'Started', body: (v) => ({ account: a.id, ...v }),
  fields: [{ name: 'until', label: 'Last day on the statement', type: 'date', required: true, value: old?.until ?? '', max: new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Kampala' }).format(new Date()) }, { name: 'statement', label: `Balance on that day, ${a.currency}`, type: 'number', step: 'any', required: true, value: old?.statement ?? '', help: 'With a minus if the account is overdrawn.' }],
});

export default function Bank({ mayChange, setAsk, turn }) {
  const load = useLoad(`/api/books/bank?turn=${turn}`); const [open, setOpen] = useState(null); const d = load.data; const account = d && open ? d.accounts.find((a) => a.id === open.account) : null;
  if (open && account) return <One id={open.id} {...{ account, mayChange, setAsk, turn }} onBack={() => setOpen(null)} />;
  const start = (a) => { const ask = starting(a); setAsk({ ...ask, done: (r) => { setOpen({ id: r.id, account: a.id }); return 'Started'; } }); };
  return (
    <Loaded load={load}>{() => (
      <div className="space-y-4">
        <Panel flush title="Bank check" note="Put each account next to its statement, so that no money record is missing or wrong. Nothing you record is changed here.">
          <Rows id={(a) => a.id} empty="No money accounts in Accounting yet." rows={d.accounts.filter((a) => a.active || a.held || a.done.length || a.open)} cols={[
            { label: 'Account', cell: (a) => a.name }, { label: 'In Accounting', right: true, cell: (a) => money(a.currency, a.held) },
            { label: 'Checked up to', cell: (a) => (a.done[0] ? <span>{day(a.done[0].until)}{a.done[0].left ? <> <Pill value="diff" tone="warn" label={`Different by ${num(a.done[0].left)}`} /></> : <> <Pill value="ok" tone="good" label="Agrees" /></>}</span> : 'Never') },
            { label: '', right: true, cell: (a) => (a.open ? <Button size="sm" onClick={() => setOpen({ id: a.open.id, account: a.id })}>Continue</Button> : mayChange ? <Button size="sm" variant="outline" onClick={() => start(a)}>Check</Button> : null) }]} />
        </Panel>
        {d.accounts.some((a) => a.done.length) && <Panel flush title="Finished checks"><Rows id={(c) => c.id} rows={d.accounts.flatMap((a) => a.done.map((c, i) => ({ ...c, name: a.name, currency: a.currency, last: i === 0 && !a.open }))).sort((a, b) => b.until.localeCompare(a.until))} cols={[
          { label: 'Account', cell: (c) => c.name }, { label: 'Up to', cell: (c) => day(c.until) }, { label: 'Statement', right: true, cell: (c) => money(c.currency, c.statement) }, { label: 'Difference', right: true, cell: (c) => num(c.left) },
          { label: '', right: true, cell: (c) => <span className="inline-flex gap-2"><Button size="sm" variant="outline" onClick={() => setOpen({ id: c.id, account: c.account })}>Look</Button>{mayChange && c.last && <Button size="sm" variant="outline" onClick={() => setAsk({ title: 'Open this check again?', text: 'You can then change its ticks and finish it once more.', button: 'Open again', path: 'bank-reopen', body: () => ({ id: c.id }), done: 'Opened again' })}>Open again</Button>}</span> }]} /></Panel>}
      </div>)}</Loaded>
  );
}
