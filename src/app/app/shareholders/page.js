'use client';
/** Who owns the company, every change in that, dividends and what a share is worth. */
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Loader2, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Ask, field, Head, Loaded, Panel, Pill, Problem, Rows, sendJson, Stat, Stats, useLoad } from '@/components/drais-control/kit';
import { date, link, Tabs, Tick } from '@/components/payroll/parts';
import { decisionFields, holderAsk, Move, MoveState, NewMove, pct, Print, ugx, undoAsk, who } from '@/components/shareholders/parts';
import { useToast } from '@/components/ui/Toast';
import { Face, Missing } from '@/components/people/PersonFiles';
import { BODIES, count, KINDS, OPEN, today, VALUE_KINDS } from '@/lib/shareholders/rules';

export default function ShareholdersPage() {
  const [on, setOn] = useState(today()); const load = useLoad(`/api/shareholders?on=${on}`); const [tab, setTab] = useState('people'); const [ask, setAsk] = useState(null); const [making, setMaking] = useState(null); const [open, setOpen] = useState(null);
  // From Approvals: straight to the change, or to the list, that waits.
  useEffect(() => { const q = new URLSearchParams(window.location.search); if (q.get('change')) { setTab('moves'); setOpen(q.get('change')); } else if (q.get('tab')) setTab(q.get('tab')); }, []);
  const d = load.data; const waiting = d?.moves.filter((m) => OPEN.includes(m.state)).length ?? 0; const shown = open && d?.moves.find((m) => m.id === open);
  const all = { d, setAsk, setMaking, setOpen, reload: load.reload, on, setOn, setTab };
  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6">
      <Head title="Shareholders" note="Who owns the company, and how that changed." load={load}>{d?.may.manage && d.classes.length > 0 && d.holders.length > 0 && <Button onClick={() => setMaking({})}><Plus className="mr-1.5 h-4 w-4" /> Share change</Button>}</Head>
      <Loaded load={load}>{() => <>
        {d.older.length > 0 && <Older rows={d.older} />}
        <Tabs tab={tab} onTab={setTab} tabs={[['people', 'Shareholders'], ['moves', waiting ? `Share changes (${waiting} open)` : 'Share changes'], ['dividends', 'Dividends'], ['worth', 'Worth of a share'], ...(d.may.approve ? [['settings', 'Settings']] : [])]} />
        {tab === 'people' && <People {...all} />}{tab === 'moves' && <Moves {...all} />}{tab === 'dividends' && <Dividends {...all} />}{tab === 'worth' && <Worth {...all} />}{tab === 'settings' && <Settings {...all} />}
      </>}</Loaded>
      {making && <NewMove d={d} start={making} onClose={() => setMaking(null)} onDone={load.reload} />}
      {shown && <Move m={shown} money={d.money} accounts={d.accounts} may={d.may} onClose={() => setOpen(null)} onDone={load.reload} />}
      <Ask ask={ask} onClose={() => setAsk(null)} onDone={load.reload} />
    </div>
  );
}

const classAsk = (c) => ({
  title: c ? `Change ${c.name}` : 'Add a kind of share', text: 'Take these from the company’s registration papers.', path: '/api/shareholders/classes', send: sendJson, button: 'Save', done: 'Saved', body: (v) => ({ ...v, id: c?.id }),
  fields: [{ name: 'name', label: 'Name', required: true, maxLength: 80, value: c?.name, help: 'As written in the papers, for example Ordinary.' }, { name: 'authorised', label: 'How many the company may issue', type: 'number', min: 1, required: true, value: c?.authorised }, { name: 'par', label: 'Nominal value of one share, UGX (optional)', type: 'number', min: 0.01, step: 'any', value: c?.par ?? '' }, { name: 'votes', label: 'Votes of one share', type: 'number', min: 0, step: 'any', required: true, value: c?.votes ?? 1 }, { name: 'note', label: 'Special rights (optional)', maxLength: 500, value: c?.note }],
});

function People({ d, setAsk, setMaking, on, setOn }) {
  const known = useLoad('/api/people/overview?of=holder').data?.people;
  const started = d.classes.length > 0 && d.holders.length > 0 && d.moves.length > 0; const steps = [['The kinds of share', d.classes.length > 0, d.may.approve && ['Add', () => setAsk(classAsk())]], ['The shareholders', d.holders.length > 0, d.may.manage && ['Add', () => setAsk(holderAsk(null, d))]], ['Who got how many shares, and when', d.moves.length > 0, d.may.manage && d.classes.length > 0 && d.holders.length > 0 && ['Enter', () => setMaking({ past: d.may.approve && !d.settings.second })]]];
  const capital = d.money.filter((m) => !m.undone_at && m.kind !== 'dividend' && m.kind !== 'tax').reduce((n, m) => n + (m.kind === 'back' ? -m.amount : m.amount), 0);
  return (
    <>
      {!started && <Panel title="Enter your register" note="Have the company’s papers at hand: the registration, the register of members and the minutes."><ol className="divide-y divide-border">{steps.map(([t, done, go], i) => <li key={t} className="flex items-center justify-between gap-3 py-3 text-sm text-foreground"><span>{i + 1}. {t}</span>{done ? <Pill label="Done" tone="good" /> : go ? <Button size="sm" variant={i === steps.findIndex((s) => !s[1]) ? 'default' : 'outline'} onClick={go[1]}>{go[0]}</Button> : <Pill label="Not yet" />}</li>)}</ol></Panel>}
      {started && <Stats><Stat label="Shareholders" value={count(d.holders.filter((h) => h.shares > 0).length)} /><Stat label="Issued shares" value={count(d.issued)} /><Stat label="Not issued yet" value={count(d.classes.reduce((n, c) => n + c.left, 0))} /><Stat label="Paid in by shareholders" value={ugx(capital)} /></Stats>}
      {(d.holders.length > 0 || started) && <Panel flush title="Shareholders" actions={<>
        <label className="flex items-center gap-2 text-sm text-muted-foreground">On<input type="date" value={on} max={today()} onChange={(e) => e.target.value && setOn(e.target.value)} className={`${field} w-40`} /></label>
        {started && <Print url={`/api/shareholders/print?on=${on}`}>Register</Print>}{d.may.manage && <Button variant="outline" onClick={() => setAsk(holderAsk(null, d))}><Plus className="mr-1.5 h-4 w-4" /> Shareholder</Button>}</>}>
        <Rows rows={d.holders} id={(h) => h.id} empty="No shareholders yet." cols={[
          { label: 'Name', cell: (h) => <span className="flex flex-wrap items-center gap-2"><Face photo={known?.[h.id]?.photo} name={h.name} className="h-8 w-8 text-xs" /><Link href={`/app/shareholders/${h.id}`} className={link}>{h.name}</Link><Missing of={known?.[h.id]} /></span> },
          { label: 'Shares', right: true, cell: (h) => (h.parts.length ? <div>{h.parts.map((p) => <div key={p.class_id}>{count(p.shares)}{d.classes.length > 1 ? ` ${p.name}` : ''}</div>)}</div> : '0') },
          { label: 'Part of the company', right: true, cell: (h) => <Share value={h.percent} /> },
          { label: 'Votes', right: true, cell: (h) => pct(h.votes) },
        ]} /></Panel>}
      {d.classes.length > 0 && <Panel flush title="Kinds of share" actions={d.may.approve && <Button variant="outline" onClick={() => setAsk(classAsk())}><Plus className="mr-1.5 h-4 w-4" /> Kind of share</Button>}>
        <Rows rows={d.classes} id={(c) => c.id} cols={[{ label: 'Name', cell: (c) => <div>{c.name}{c.note && <span className="block text-xs text-muted-foreground">{c.note}</span>}</div> }, { label: 'May be issued', right: true, cell: (c) => count(c.authorised) }, { label: 'Issued', right: true, cell: (c) => count(c.issued) }, { label: 'Approved, not issued yet', right: true, cell: (c) => count(c.promised) }, { label: 'Left', right: true, cell: (c) => count(c.left - c.promised) }, { label: '', right: true, cell: (c) => d.may.approve && <Button size="sm" variant="ghost" onClick={() => setAsk(classAsk(c))}>Change</Button> }]} /></Panel>}
      {started && d.accounting && <Capital d={d} />}
    </>
  );
}
const Share = ({ value }) => <span className="inline-flex items-center justify-end gap-2"><span aria-hidden="true" className="hidden h-1.5 w-20 overflow-hidden rounded-full bg-muted sm:block"><span className="block h-full rounded-full bg-blue-600 dark:bg-blue-400" style={{ width: `${Math.min(100, value)}%` }} /></span>{pct(value)}</span>;
/** The register and Accounting must tell the same story about money that reached an account. */
function Capital({ d }) {
  const here = d.money.filter((m) => !m.undone_at && ['in', 'back'].includes(m.kind) && m.paid_on >= d.accounting.start).reduce((n, m) => n + (m.kind === 'back' ? -m.amount : m.amount), 0); const diff = Math.round((d.accounting.capital - here) * 100) / 100;
  return <p className="text-sm text-muted-foreground">{diff ? `Since accounting began, Accounting shows ${ugx(d.accounting.capital)} of share capital and the register shows ${ugx(here)}. The difference of ${ugx(Math.abs(diff))} was written in Accounting by hand, or is missing here.` : 'Share capital paid in since accounting began is the same here and in Accounting.'}</p>;
}
const Older = ({ rows }) => <details className="rounded-xl border border-border bg-card"><summary className="cursor-pointer px-5 py-4 text-sm font-medium text-foreground">{rows.length} older {rows.length === 1 ? 'record' : 'records'} from an earlier version of Jeton</summary><div className="space-y-3 pb-4"><p className="px-5 text-sm text-muted-foreground">They are not used anywhere on this page. Compare them with the company’s papers, and enter what is right.</p><Rows rows={rows.map((r, i) => ({ ...r, i }))} id={(r) => r.i} cols={[{ label: 'Name', cell: (r) => r.name }, { label: 'Shares', right: true, cell: (r) => (r.shares ? count(r.shares) : '–') }, { label: 'Part', right: true, cell: (r) => (r.percent ? pct(r.percent) : '–') }, { label: 'Since', cell: (r) => r.since ?? '–' }]} /></div></details>;

function Moves({ d, setOpen }) {
  return <Panel flush title="Share changes" note="Each one is prepared, approved and completed. Only completed changes count."><Rows rows={d.moves} id={(m) => m.id} empty="No share changes yet." cols={[
    { label: 'Change', cell: (m) => <button type="button" className={`${link} text-left`} onClick={() => setOpen(m.id)}>{KINDS[m.kind]}, number {m.number}</button> }, { label: 'Who', cell: (m) => who(m) }, { label: 'Shares', right: true, cell: (m) => `${count(m.shares)}${d.classes.length > 1 ? ` ${m.class}` : ''}` }, { label: 'Date', cell: (m) => <span className="whitespace-nowrap">{m.done_on ? date(m.done_on) : '–'}</span> }, { label: 'Status', cell: (m) => <MoveState m={m} /> }]} /></Panel>;
}

function Dividends({ d, setAsk, reload }) {
  const add = () => setAsk({
    title: 'Prepare a dividend', path: '/api/shareholders/dividends', send: sendJson, button: 'Prepare', done: 'It now waits to be declared', body: (v) => v, text: 'Nothing is owed to anybody until it is declared.',
    fields: [{ name: 'class', label: 'Kind of share', type: 'select', required: true, value: d.classes.length === 1 ? d.classes[0].id : '', options: [['', 'Choose'], ...d.classes.map((c) => [c.id, c.name])] }, { name: 'each', label: 'For one share, UGX', type: 'number', min: 0.01, step: 'any', required: true }, { name: 'tax', label: 'Tax to keep back, percent', type: 'number', min: 0, max: 100, step: 'any', required: true, help: 'Ask your accountant which rate applies. Type 0 when there is none.' }, { name: 'heldOn', label: 'For whoever held shares on', type: 'date', required: true, value: today(), max: today() }, { name: 'payOn', label: 'To be paid on (optional)', type: 'date' }, { name: 'note', label: 'What for (optional)', maxLength: 300, help: 'For example: profit of 2026' }],
  });
  return (
    <>
      <Panel title="Dividends" note="A dividend is a part of the profit that the company decides to give to its shareholders. It is not a cost." actions={d.may.manage && d.issued > 0 && <Button onClick={add}><Plus className="mr-1.5 h-4 w-4" /> Dividend</Button>}>
        <p className="text-sm text-foreground">{d.accounting && d.accounting.left < 0 ? <>There is no profit to give out. Since accounting began on {date(d.accounting.start)}, more was spent or given out than earned: <strong>{ugx(-d.accounting.left)}</strong>. Your accountant knows whether earlier profits can be used.</> : d.accounting ? <>Profit not given out yet, since accounting began on {date(d.accounting.start)}: <strong>{ugx(d.accounting.left)}</strong>. Your accountant knows whether earlier profits can be added.</> : 'Accounting is not started yet, so Jeton cannot say how much profit there is.'}</p>
        {!d.dividends.length && <p className="mt-3 text-sm text-muted-foreground">No dividends yet.</p>}
      </Panel>
      {d.dividends.map((x) => <Dividend key={x.id} x={x} d={d} setAsk={setAsk} reload={reload} />)}
    </>
  );
}
function Dividend({ x, d, setAsk, reload }) {
  const look = useLoad(x.state === 'waiting' ? `/api/shareholders/dividends/${x.id}` : null); const [ticked, setTicked] = useState([]); const name = (id) => d.holders.find((h) => h.id === id)?.name; const path = `/api/shareholders/dividends/${x.id}`;
  const lines = x.state === 'waiting' ? (look.data?.lines ?? []).map((l) => ({ ...l, id: l.holder_id, name: name(l.holder_id) })) : x.lines; const gross = lines.reduce((n, l) => n + l.gross, 0); const tax = lines.reduce((n, l) => n + l.tax, 0);
  const unpaid = x.state === 'declared' ? lines.filter((l) => !l.payment_id && l.net > 0) : []; const chosen = ticked.filter((id) => unpaid.some((l) => l.id === id)); const sum = unpaid.filter((l) => chosen.includes(l.id)).reduce((n, l) => n + l.net, 0); const over = d.accounting && gross > d.accounting.left;
  const taxPayment = d.money.find((m) => m.dividend_id === x.id && m.kind === 'tax' && !m.undone_at);
  const pay = (body, title, amount) => setAsk({ title, text: `${ugx(amount)}. Only record what was really paid.`, path: '/api/shareholders/money', send: sendJson, button: 'It was paid', done: 'Recorded', fields: [{ name: 'account', label: 'Paid from', type: 'select', required: true, value: d.accounts.length === 1 ? d.accounts[0].id : '', options: [['', 'Choose an account'], ...d.accounts.map((a) => [a.id, a.name])] }, { name: 'on', label: 'Day it was paid', type: 'date', required: true, value: today(), max: today() }, { name: 'reference', label: 'Reference (optional)', maxLength: 120 }], body: (v) => ({ ...v, ...body, dividend: x.id }) });
  const stop = () => setAsk({ title: 'Cancel this dividend?', path, send: sendJson, button: 'Cancel the dividend', danger: true, fields: [{ name: 'reason', label: 'Why', required: true, maxLength: 200 }], body: (v) => ({ do: 'cancel', ...v }), done: 'Cancelled' });
  const state = { waiting: ['Waits to be declared', 'warn'], declared: unpaid.length ? ['Declared', 'warn'] : ['Paid', 'good'], cancelled: ['Cancelled', 'plain'] }[x.state];
  return (
    <Panel flush title={<span className="flex flex-wrap items-center gap-2">{ugx(x.each)} for each {x.class} share <Pill label={state[0]} tone={state[1]} /></span>} note={[x.note, `Held on ${date(x.held_on)}`, x.pay_on && `To be paid on ${date(x.pay_on)}`, x.declared_on && `Declared on ${date(x.declared_on)}: ${BODIES[x.body]}, ${x.reference}`, x.close_reason].filter(Boolean).join('. ')} actions={<>
      {x.state === 'waiting' && d.may.approve && <Button disabled={!lines.length} onClick={() => setAsk({ title: 'Declare this dividend', text: `The company will owe ${ugx(gross - tax)} to ${lines.length} ${lines.length === 1 ? 'shareholder' : 'shareholders'}${tax ? ` and ${ugx(tax)} tax` : ''}.`, warning: over ? 'This is more than the profit that Accounting shows. Ask your accountant whether the company may pay it.' : null, path, send: sendJson, button: 'Declare', fields: decisionFields(), body: (v) => ({ do: 'declare', seen: gross, ...v }), done: 'Declared' })}>Declare</Button>}
      {chosen.length > 0 && d.may.pay && <Button onClick={() => pay({ kind: 'dividend', lines: chosen }, `Record ${chosen.length} ${chosen.length === 1 ? 'payment' : 'payments'}`, sum)}>Record as paid</Button>}
      {x.state === 'declared' && tax > 0 && d.may.pay && !x.tax_paid && <Button variant="outline" onClick={() => pay({ kind: 'tax' }, 'Record the tax as paid', tax)}>Tax paid</Button>}
      {x.state !== 'cancelled' && d.may.approve && !taxPayment && lines.every((l) => !l.payment_id) && <Button variant="ghost" onClick={stop}>Cancel</Button>}</>}>
      {look.error && <div className="px-5 pb-4"><Problem error={look.error} retry={look.reload} /></div>}
      {x.state !== 'cancelled' && <Rows rows={lines} id={(l) => l.id} empty={look.loading ? 'Loading' : 'Nobody held these shares on that day.'} cols={[
        { label: 'Shareholder', cell: (l) => (unpaid.some((u) => u.id === l.id) && d.may.pay ? <Tick checked={chosen.includes(l.id)} onChange={(on) => setTicked(on ? [...chosen, l.id] : chosen.filter((i) => i !== l.id))}>{l.name}</Tick> : l.name) }, { label: 'Shares', right: true, cell: (l) => count(l.shares) }, { label: 'Before tax', right: true, cell: (l) => ugx(l.gross) }, { label: 'Tax', right: true, cell: (l) => ugx(l.tax) }, { label: 'To pay', right: true, cell: (l) => ugx(l.net) },
        ...(x.state === 'declared' ? [{ label: 'Status', cell: (l) => <span className="inline-flex flex-wrap items-center gap-2"><Pill label={l.payment_id ? `Paid ${date(l.paid_on)}` : 'Not paid yet'} tone={l.payment_id ? 'good' : 'warn'} />{l.payment_id && d.may.pay && <Button size="sm" variant="ghost" onClick={() => setAsk(undoAsk({ id: l.payment_id, account: l.account }))}>Undo</Button>}</span> }] : [])]} />}
      {taxPayment && <div className="flex flex-wrap items-center gap-2 border-t border-border px-5 py-3 text-sm text-muted-foreground">Tax of {ugx(taxPayment.amount)} paid on {date(taxPayment.paid_on)}.{d.may.pay && <Button size="sm" variant="ghost" onClick={() => setAsk(undoAsk(taxPayment))}>Undo</Button>}</div>}
    </Panel>
  );
}

function Worth({ d, setAsk }) {
  const add = () => setAsk({
    title: 'Note what a share is worth', path: '/api/shareholders/values', send: sendJson, button: 'Save', done: 'Saved', body: (v) => v,
    fields: [{ name: 'class', label: 'Kind of share', type: 'select', required: true, value: d.classes.length === 1 ? d.classes[0].id : '', options: [['', 'Choose'], ...d.classes.map((c) => [c.id, c.name])] }, { name: 'each', label: 'One share, UGX', type: 'number', min: 0.01, step: 'any', required: true }, { name: 'kind', label: 'Where this comes from', type: 'select', required: true, options: [['', 'Choose'], ...Object.entries(VALUE_KINDS)] }, { name: 'on', label: 'On which day', type: 'date', required: true, value: today(), max: today() }, { name: 'basis', label: 'How it was worked out', required: true, maxLength: 500 }],
  });
  return <Panel flush title="Worth of a share" note="Jeton never works out a price by itself. Money in the bank is not what the company is worth." actions={d.may.manage && d.classes.length > 0 && <Button onClick={add}><Plus className="mr-1.5 h-4 w-4" /> Price</Button>}>
    <Rows rows={d.values} id={(v) => v.id} empty="No prices noted yet." cols={[{ label: 'One share', cell: (v) => `${ugx(v.each)}${d.classes.length > 1 ? `, ${v.class}` : ''}` }, { label: 'From', cell: (v) => VALUE_KINDS[v.kind] }, { label: 'How', cell: (v) => v.basis }, { label: 'Date', cell: (v) => <span className="whitespace-nowrap">{date(v.valued_on)}</span> }, { label: '', right: true, cell: (v) => d.may.manage && <Button size="sm" variant="ghost" onClick={() => setAsk({ title: 'Take this price off the list?', button: 'Take off', danger: true, send: () => sendJson(`/api/shareholders/values?id=${v.id}`, null, 'DELETE'), done: 'Done' })}>Take off</Button> }]} /></Panel>;
}

function Settings({ d, reload }) {
  const [v, setV] = useState(d.settings); const [busy, setBusy] = useState(false); const [error, setError] = useState(null); const { showToast } = useToast(); const tick = (k) => ({ checked: v[k], onChange: (on) => setV({ ...v, [k]: on }) });
  const save = async () => { setBusy(true); setError(null); try { await sendJson('/api/shareholders/settings', v, 'PUT'); showToast('Saved', 'success'); reload(); } catch (e) { setError(e); } setBusy(false); };
  return <Panel title="Settings"><div className="max-w-xl space-y-5">
    <Tick {...tick('second')} help="Whoever enters a share change or a dividend cannot approve it, and nobody approves a change of their own shares. Somebody else needs the right to approve.">A second person has to approve</Tick>
    <p className="text-sm font-medium text-foreground">Shareholders with a login</p>
    <Tick {...tick('requests')} help="A request changes nothing by itself. It waits for the company.">May ask for new shares and propose transfers</Tick>
    <Tick {...tick('others')} help="Needed to propose a transfer to another shareholder.">May see who the other shareholders are and how many shares they hold</Tick>
    <Tick {...tick('accounts')} help="Income, costs, profit and money in the accounts, as totals. Salaries and customers are never shown.">May see the company’s results</Tick>
    {error && <Problem error={error} />}<Button onClick={save} disabled={busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Save'}</Button></div></Panel>;
}
