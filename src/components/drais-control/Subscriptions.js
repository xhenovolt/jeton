'use client';

/** DRAIS subscriptions inside Jeton. They live in DRAIS: this shows them from there and changes them there. */
import { useState } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Ask, changeDrais, Loaded, MeProvider, Panel, Pick, Pill, Rows, Search, day, num, ugx, useDrais, useLoad, useMe, when, words } from './kit';

const CYCLE = { monthly: 'a month', termly: 'a term', annual: 'a year', one_time: 'once' };
const PAID_BY = [['cash', 'Cash'], ['mobile money', 'Mobile money'], ['bank', 'Bank']];

function List({ load }) {
  const me = useMe(); const [q, setQ] = useState(''); const [show, setShow] = useState('all'); const [ask, setAsk] = useState(null);
  const d = load.data; const may = !!d?.live && me.can('billing.edit') && me.can('schools.edit'); const plans = useDrais(may && me.has('plans.view') ? 'plans' : null);
  const offered = (plans.data?.plans ?? []).filter((p) => p.is_active);
  const subscribe = (s) => setAsk({
    title: s ? `New subscription for ${s.name}` : 'New DRAIS subscription', button: 'Save in DRAIS', text: 'DRAIS makes one invoice for one period of the plan. When the money is already here, the school also gets its time and its plan at once.',
    fields: [
      ...(s ? [] : [{ name: 'school', label: 'School', type: 'select', required: true, options: [['', 'Choose a school'], ...d.schools.map((x) => [String(x.id), x.name])], help: 'Not in the list? Add the school first, under DRAIS Control, Schools.' }]),
      { name: 'plan', label: 'Plan', type: 'select', required: true, options: [['', 'Choose a plan'], ...offered.map((p) => [p.code, `${p.name}, ${ugx(p.price)} ${CYCLE[p.billing_cycle] ?? ''}`])] },
      { name: 'paid', label: 'Payment', type: 'select', value: 'no', options: [['no', 'Not paid yet: only make the invoice'], ...PAID_BY.map(([v, l]) => [v, `Already paid: ${l.toLowerCase()}`])] },
      { name: 'amount', label: 'Amount received (UGX)', type: 'number', min: 1, help: 'Leave empty when the whole invoice was paid. Part of it gives part of the time.' },
      { name: 'reference', label: 'Receipt or transaction number', maxLength: 120 },
    ],
    path: 'schools', body: (v) => v,
    send: (_, v) => changeDrais(`schools/${s?.id ?? v.school}/billing`, { action: 'subscribe', plan_code: v.plan, payment: v.paid === 'no' ? null : { method: v.paid, amount: Number(v.amount) || null, reference: v.reference } }),
    done: (a) => <p className="text-foreground">{`Invoice no. ${a.invoice_id} for ${ugx(a.amount)} was made in DRAIS. `}{a.warning ? `The payment was not recorded: ${a.warning}. Record it on the school's page.` : a.new_end ? `The payment is recorded${a.paid_in_full ? '' : ', but part of the invoice is still unpaid'}. The school can use DRAIS until ${day(a.new_end)}.${a.plan_from ? ` It finishes the time it already paid for first, so the new plan starts on ${day(a.plan_from)}.` : ''}` : 'The plan starts when it is paid.'}</p>,
  });
  const rows = (d?.schools ?? []).filter((s) => (!q || s.name.toLowerCase().includes(q.toLowerCase())) && (show === 'all' || (show === 'soon' ? s.state === 'active' && s.daysLeft != null && s.daysLeft <= 14 : s.state === show)));
  return (
    <>
      <Loaded load={load}>{() => (
        <div className="space-y-4">
          {!d.live && <div role="status" className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
            {d.why} {d.at ? `This is the list from ${when(d.at)}. It may be out of date, and nothing can be changed until DRAIS answers.` : ''} {d.connected === false && <Link className="underline" href="/app/dashboard/drais/connection">Connect Jeton to DRAIS</Link>}</div>}
          {(d.live || d.at) && <>
            <div className="flex flex-wrap items-center gap-2"><Search placeholder="Search schools" onSearch={setQ} />
              <Pick label="Which subscriptions" value={show} onChange={setShow} options={[['all', 'All schools'], ['active', 'Active'], ['soon', 'Ending in 14 days'], ['grace', 'In grace period'], ['expired', 'Expired']]} />
              {may && <Button className="sm:ml-auto" disabled={!offered.length} onClick={() => subscribe(null)}>New DRAIS subscription</Button>}</div>
            <Panel flush title="DRAIS schools" note={d.live ? 'Straight from DRAIS.' : 'A saved copy.'}><Rows rows={rows} id={(s) => s.id} empty="None." cols={[
              { label: 'School', cell: (s) => (d.live ? <Link className="font-medium text-primary hover:underline" href={`/app/dashboard/drais/control/schools/${s.id}`}>{s.name}</Link> : s.name) },
              { label: 'Plan', cell: (s) => <span>{words(s.plan)}{s.nextPlan && <span className="block text-xs text-muted-foreground">next: {words(s.nextPlan)}</span>}</span> },
              { label: 'State', cell: (s) => <Pill value={s.trial && s.state === 'active' ? 'trial' : s.state} /> }, { label: 'Ends', cell: (s) => day(s.endDate) },
              { label: 'Days left', right: true, cell: (s) => (s.daysLeft == null ? '–' : s.daysLeft < 0 ? `${num(-s.daysLeft)} ago` : num(s.daysLeft)) },
              ...(may ? [{ label: '', right: true, cell: (s) => <Button size="sm" variant="outline" disabled={!offered.length} onClick={() => subscribe(s)}>New period</Button> }] : [])]} /></Panel></>}
        </div>)}</Loaded>
      <Ask ask={ask} onClose={() => setAsk(null)} onDone={load.reload} />
    </>
  );
}

export default function DraisSubscriptions() {
  const load = useLoad('/api/subscriptions/drais'); const link = useLoad('/api/drais/link');
  return <MeProvider value={link.data?.me?.link === 'active' ? link.data.me : null}><List load={load} /></MeProvider>;
}
