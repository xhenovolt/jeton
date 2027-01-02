'use client';
/** Payments above the approval limit. People who may approve decide here; everybody else follows and finishes their own. */
import { useState } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Ask, Head, Loaded, Panel, Pill, Rows, day, num, sendJson, ugx, useLoad, when } from '@/components/drais-control/kit';

const URL = '/api/payment-approvals';
const STATE = {
  waiting: ['Waiting', 'warn'], approved: ['Approved', 'good'], rejected: ['Not approved', 'bad'], withdrawn: ['Closed', 'plain'], expired: ['Too old', 'plain'],
  using: ['Being carried out', 'warn'], used: ['Done', 'good'], unclear: ['Check this', 'bad'],
};
const price = (r) => (!r.amount ? 'no amount' : r.currency === 'UGX' ? ugx(r.amount) : `${r.currency} ${num(r.amount)}`);
const What = ({ r, open }) => (
  <div className="min-w-0 max-w-xl"><p className="break-words font-medium text-foreground">{r.what}</p>
    <dl className="mt-0.5 text-xs font-normal text-muted-foreground">{r.details.map(([k, v], i) => <div key={i} className="break-words"><dt className="inline">{k}: </dt><dd className="inline">{v}</dd></div>)}</dl>
    {open && r.link && <Link href={r.link} className="text-xs font-medium text-primary underline-offset-2 hover:underline">Look at it</Link>}
  </div>
);
const Money = ({ r }) => <div className="whitespace-nowrap font-medium tabular-nums">{price(r)}{r.currency !== 'UGX' && <p className="text-xs font-normal text-muted-foreground">{r.ugx == null ? 'no exchange rate known' : `about ${ugx(r.ugx)}`}</p>}</div>;
const Result = ({ r }) => <div className="max-w-56 space-y-1 md:max-w-64"><Pill label={STATE[r.state][0]} tone={STATE[r.state][1]} />
  {(r.reason || r.decided_by) && <p className="text-xs font-normal text-muted-foreground">{[r.decided_by && `${r.decided_by}, ${when(r.decided_at)}`, r.reason].filter(Boolean).join('. ')}</p>}</div>;

export default function PaymentApprovals() {
  const load = useLoad(URL); const [ask, setAsk] = useState(null);
  const send = (_, body) => sendJson(URL, body);
  const yes = (r) => setAsk({ title: 'Approve this payment', text: `${r.what}, ${price(r)}, asked by ${r.asked_by}. They can then carry it out once, within 7 days.`, button: 'Approve', send, body: () => ({ action: 'approve', id: r.id }), done: 'Approved' });
  const nope = (r) => setAsk({ title: 'Do not approve', text: `${r.what}, ${price(r)}, asked by ${r.asked_by}.`, fields: [{ name: 'reason', label: 'Why', required: true, maxLength: 300, help: `${r.asked_by} will read this.` }], button: 'Do not approve', danger: true, send, body: (v) => ({ action: 'reject', id: r.id, reason: v.reason }), done: 'Not approved' });
  const back = (r) => setAsk({ title: 'Take this request back', text: `${r.what}, ${price(r)}. Nothing will be paid.`, button: 'Take back', danger: true, send, body: () => ({ action: 'withdraw', id: r.id }), done: 'Request taken back' });
  const checked = (r) => setAsk({ title: 'I have checked this', text: `${r.what}, ${price(r)}. Only takes it off this list. It pays nothing and undoes nothing.`, button: 'I have checked', send, body: () => ({ action: 'withdraw', id: r.id }), done: 'Taken off the list' });
  const finish = (r) => setAsk({ title: 'Finish this payment', text: `${r.what}, ${price(r)}. It is recorded now, exactly as it was approved.`, button: 'Finish', send: () => sendJson(r.path, r.body, r.method), done: 'Recorded' });
  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
      <Head title="Payment Approvals" note="Large payments wait here until a second person agrees." load={load}><Link href="/app/approvals" className="text-sm font-medium text-primary underline-offset-2 hover:underline">All approvals</Link></Head>
      <Loaded load={load}>{(d) => {
        const turn = d.mayApprove ? d.list.filter((r) => !r.mine && r.state === 'waiting') : []; const mine = d.list.filter((r) => r.mine && ['waiting', 'approved', 'using', 'unclear'].includes(r.state)); const shown = new Set([...turn, ...mine].map((r) => r.id));
        return (<>
          <p className="text-sm text-muted-foreground">{d.settings.on ? `Payments above ${ugx(d.settings.amount)} need a second person.` : 'The approval limit is switched off, so every payment goes through at once.'} {d.superadmin && <Link href="/app/settings/approvals" className="font-medium text-primary underline-offset-2 hover:underline">Change this</Link>}</p>
          {d.mayApprove && <Panel flush title="For you to decide"><Rows rows={turn} id={(r) => r.id} empty="Nothing is waiting for you." cols={[
            { label: 'Payment', cell: (r) => <What r={r} open /> }, { label: 'Asked by', cell: (r) => <div>{r.asked_by}<p className="text-xs text-muted-foreground">{when(r.created_at)}</p></div> }, { label: 'Amount', right: true, cell: (r) => <Money r={r} /> },
            { label: '', right: true, cell: (r) => <div className="flex flex-wrap justify-end gap-2"><Button size="sm" onClick={() => yes(r)}>Approve</Button><Button size="sm" variant="outline" onClick={() => nope(r)}>Do not approve</Button></div> }]} /></Panel>}
          <Panel flush title="Your own requests"><Rows rows={mine} id={(r) => r.id} empty="You have no open requests." cols={[
            { label: 'Payment', cell: (r) => <What r={r} /> }, { label: 'Amount', right: true, cell: (r) => <Money r={r} /> }, { label: 'Status', cell: (r) => <Result r={r} /> },
            { label: '', right: true, cell: (r) => <div className="ml-auto max-w-72 space-y-2 whitespace-normal text-right text-xs text-muted-foreground">
              {r.state === 'approved' && (r.body ? null : <p>Do the same again with your password before {day(r.until)}. It goes through once.</p>)}
              {r.state === 'unclear' && <p>The answer got lost. Look whether it was paid. If it was not, do it again and it will ask for a new approval.</p>}
              <div className="flex flex-wrap justify-end gap-2">{r.state === 'approved' && (r.body ? <Button size="sm" onClick={() => finish(r)}>Finish</Button> : r.link && <Link href={r.link} className="inline-flex h-8 items-center rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground hover:bg-primary/90">Open</Link>)}
                {['waiting', 'approved'].includes(r.state) && <Button size="sm" variant="outline" onClick={() => back(r)}>Take back</Button>}{r.state === 'unclear' && <Button size="sm" variant="outline" onClick={() => checked(r)}>I have checked</Button>}</div></div> }]} /></Panel>
          <Panel flush title="Earlier"><Rows rows={d.list.filter((r) => !shown.has(r.id))} id={(r) => r.id} empty="Nothing yet." cols={[
            { label: 'Payment', cell: (r) => <What r={r} /> }, { label: 'Asked by', cell: (r) => <div>{r.asked_by}<p className="text-xs text-muted-foreground">{when(r.created_at)}</p></div> }, { label: 'Amount', right: true, cell: (r) => <Money r={r} /> }, { label: 'Result', cell: (r) => <Result r={r} /> }]} /></Panel>
        </>);
      }}</Loaded>
      <Ask ask={ask} onClose={() => setAsk(null)} onDone={load.reload} />
    </div>
  );
}
