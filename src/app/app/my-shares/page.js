'use client';
/** What a shareholder sees: their own shares, dividends and papers, and what they can ask for. */
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Ask, Head, Loaded, Panel, Pill, Rows, sendJson, Stat, Stats, useLoad } from '@/components/drais-control/kit';
import { date } from '@/components/payroll/parts';
import { MoveState, Papers, pct, Print, ugx, who } from '@/components/shareholders/parts';
import { count, KINDS, MONEY_KINDS, VALUE_KINDS } from '@/lib/shareholders/rules';

const URL = '/api/shareholders/mine';
export default function MySharesPage() {
  const load = useLoad(URL); const [ask, setAsk] = useState(null); const d = load.data;
  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4 sm:p-6">
      <Head title="My Shares" note="Your own part of the company." load={load}>{d?.me && <Print url="/api/shareholders/print">Statement</Print>}</Head>
      <Loaded load={load}>{() => (!d.me ? <Panel><p className="text-sm text-muted-foreground">Your login is not linked to a shareholder. Ask whoever keeps the share register to link it.</p></Panel> : <Mine d={d} setAsk={setAsk} />)}</Loaded>
      <Ask ask={ask} onClose={() => setAsk(null)} onDone={load.reload} />
    </div>
  );
}

function Mine({ d, setAsk }) {
  const { me } = d; const send = (v) => setAsk({ path: URL, send: sendJson, done: 'Sent', ...v }); const pickClass = { name: 'class', label: 'Kind of share', type: 'select', required: true, value: d.classes.length === 1 ? d.classes[0].id : '', options: [['', 'Choose'], ...d.classes.map((c) => [c.id, c.name])] };
  const shares = { name: 'shares', label: 'Number of shares', type: 'number', min: 1, required: true }; const note = { name: 'note', label: 'Note (optional)', maxLength: 500 }; const price = { name: 'price', label: 'Price of one share, UGX', type: 'number', min: 0, step: 'any', required: true, help: 'The two of you settle the payment yourselves. Type 0 for a gift.' };
  const others = (list) => ({ name: 'other', label: 'Shareholder', type: 'select', required: true, options: [['', 'Choose'], ...list.map((o) => [o.id, o.name])] }); const sellers = d.others.filter((o) => o.parts.length);
  const fresh = () => send({ title: 'Ask for new shares', button: 'Send', text: 'The company decides, and tells you the price.', fields: [pickClass, shares, note], body: (v) => ({ do: 'new', ...v }) });
  const offer = () => send({ title: 'Offer your shares', button: 'Send', text: 'The other shareholder has to agree, and then the company has to approve it. Until then the shares are yours.', fields: [others(d.others), pickClass, shares, price, note], body: (v) => ({ do: 'offer', ...v }) });
  const want = () => send({ title: 'Ask to buy shares', button: 'Send', text: 'The other shareholder has to agree, and then the company has to approve it.', fields: [others(sellers), pickClass, shares, price, note], body: (v) => ({ do: 'ask', ...v }) });
  const reply = (m, yes) => send({ title: yes ? 'Agree to this?' : 'Say no to this?', text: `${who(m)}: ${count(m.shares)} ${m.class} shares at ${ugx(m.price)} each.${yes ? ' The company still has to approve it.' : ''}`, button: yes ? 'Agree' : 'Say no', danger: !yes, body: () => ({ do: 'answer', id: m.id, yes }), done: 'Saved' });
  const act = (m) => (m.state === 'asked' && m.waits_for === me.id ? <span className="inline-flex gap-2"><Button size="sm" onClick={() => reply(m, true)}>Agree</Button><Button size="sm" variant="outline" onClick={() => reply(m, false)}>Say no</Button></span> : m.asked_by === me.id && ['asked', 'waiting'].includes(m.state) ? <Button size="sm" variant="ghost" onClick={() => send({ title: 'Take this back?', button: 'Take back', danger: true, body: () => ({ do: 'withdraw', id: m.id }), done: 'Taken back' })}>Take back</Button> : null);
  return (
    <>
      <Stats><Stat label="Your shares" value={count(me.shares)} note={me.parts.length > 1 ? me.parts.map((p) => `${count(p.shares)} ${p.name}`).join(', ') : null} /><Stat label="Your part of the company" value={pct(me.percent)} note={`${pct(me.votes)} of the votes`} /><Stat label="You paid for shares" value={ugx(d.totals.contributed - d.totals.back)} /><Stat label="Dividends received" value={ugx(d.totals.dividends)} note={d.totals.coming ? `${ugx(d.totals.coming)} declared, not paid yet` : 'None declared and open'} /></Stats>
      <Panel flush title="Share changes" note="Shares change hands only when a change is completed." actions={d.settings.requests && d.classes.length > 0 && <>{d.classes.some((c) => c.left > 0) && <Button variant="outline" onClick={fresh}>Ask for new shares</Button>}{d.others.length > 0 && me.shares > 0 && <Button variant="outline" onClick={offer}>Offer shares</Button>}{sellers.length > 0 && <Button variant="outline" onClick={want}>Ask to buy</Button>}</>}>
        <Rows rows={d.moves} id={(m) => m.id} empty="No share changes yet." cols={[{ label: 'Change', cell: (m) => `${KINDS[m.kind]}, number ${m.number}` }, { label: 'Who', cell: (m) => who(m) }, { label: 'Shares', right: true, cell: (m) => `${m.to_id === me.id ? '+' : '-'}${count(m.shares)}` }, { label: 'Date', cell: (m) => (m.done_on ? date(m.done_on) : '–') }, { label: 'Status', cell: (m) => <div><MoveState m={m} />{m.close_reason && <p className="mt-1 text-xs text-muted-foreground">{m.close_reason}</p>}</div> }, ...(d.moves.some(act) ? [{ label: '', right: true, cell: act }] : [])]} /></Panel>
      {d.dividends.length > 0 && <Panel flush title="Dividends"><Rows rows={d.dividends} id={(x) => x.id} cols={[{ label: 'Declared', cell: (x) => <div>{date(x.declared_on)}{x.note && <span className="block text-xs text-muted-foreground">{x.note}</span>}</div> }, { label: 'Shares', right: true, cell: (x) => count(x.shares) }, { label: 'Before tax', right: true, cell: (x) => ugx(x.gross) }, { label: 'Tax', right: true, cell: (x) => ugx(x.tax) }, { label: 'To you', right: true, cell: (x) => ugx(x.net) }, { label: 'Status', cell: (x) => <Pill label={x.payment_id ? `Paid ${date(x.paid_on)}` : 'Not paid yet'} tone={x.payment_id ? 'good' : 'warn'} /> }]} /></Panel>}
      {d.money.some((x) => x.kind !== 'dividend') && <Panel flush title="Money for your shares"><Rows rows={d.money.filter((x) => x.kind !== 'dividend')} id={(x) => x.id} cols={[{ label: 'What', cell: (x) => MONEY_KINDS[x.kind] }, { label: 'Amount', right: true, cell: (x) => ugx(x.amount) }, { label: 'Date', cell: (x) => date(x.paid_on) }]} /></Panel>}
      {d.others.length > 0 && <Panel flush title="Other shareholders"><Rows rows={d.others} id={(o) => o.id} cols={[{ label: 'Name', cell: (o) => o.name }, { label: 'Shares', right: true, cell: (o) => o.parts.map((p) => `${count(p.shares)}${d.classes.length > 1 ? ` ${p.name}` : ''}`).join(', ') || '0' }]} /></Panel>}
      {d.accounting && <Panel title="How the company is doing" note={`${date(d.accounting.from)} to ${date(d.accounting.to)}. This is the company’s money, not yours: you receive a part only when a dividend is declared.`}><Stats><Stat label="Income" value={ugx(d.accounting.income)} /><Stat label="Costs" value={ugx(d.accounting.expense)} /><Stat label={d.accounting.profit < 0 ? 'Loss' : 'Profit'} value={ugx(Math.abs(d.accounting.profit))} /><Stat label="Money in the accounts" value={ugx(d.accounting.cash)} /></Stats></Panel>}
      {d.values.length > 0 && <Panel flush title="Worth of a share" note="A note of earlier prices and estimates. It does not promise what somebody will pay."><Rows rows={d.values} id={(v) => v.id} cols={[{ label: 'One share', cell: (v) => `${ugx(v.each)}${d.classes.length > 1 ? `, ${v.class}` : ''}` }, { label: 'From', cell: (v) => VALUE_KINDS[v.kind] }, { label: 'How', cell: (v) => v.basis }, { label: 'Date', cell: (v) => date(v.valued_on) }]} /></Panel>}
      {d.papers.length > 0 && <Panel title="Papers"><Papers papers={d.papers} may={false} /></Panel>}
    </>
  );
}
