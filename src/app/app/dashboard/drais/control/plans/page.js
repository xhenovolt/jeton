'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Ask, Head, Loaded, Panel, Pick, Pill, Rows, day, num, ugx, useDrais, useMe, words } from '@/components/drais-control/kit';
import { Button } from '@/components/ui/button';

const SWITCHES = { subscription_sms_reminders: ['Remind schools by SMS before their subscription ends', 'Reminders by SMS'], subscription_stop_expired_sms: ['Stop SMS for schools whose subscription has ended', 'Stop SMS when expired'],
  subscription_sms_confirmation: ['Confirm by SMS when you start or renew a subscription', 'Confirmation by SMS'] };
const CYCLES = [['monthly', 'Monthly'], ['termly', 'Termly'], ['annual', 'Yearly'], ['one_time', 'Once']];

export default function Plans() {
  const me = useMe(); const plans = useDrais('plans'); const subs = useDrais('subscriptions'); const [show, setShow] = useState('all'); const [ask, setAsk] = useState(null);
  const online = [['price_month_ugx', 'Online price for a month'], ['price_term_ugx', 'Online price for a term'], ['price_year_ugx', 'Online price for a year']];
  // DRAIS replaces the whole plan, so everything not shown here is sent back as it was.
  const edit = (p) => setAsk({
    title: p ? `Edit ${p.name}` : 'New plan', text: p ? 'Limits, features and restrictions stay as they are.' : 'Limits and features are set in the DRAIS Control Center.', button: 'Save plan', path: 'plans', done: 'Plan saved',
    fields: [
      ...(p ? [] : [{ name: 'code', label: 'Code', required: true, maxLength: 40, help: 'Short, small letters, for example school_plus.' }]),
      { name: 'name', label: 'Name', required: true, value: p?.name }, { name: 'price', label: 'Price (UGX)', type: 'number', min: 0, value: p?.price ?? 0 },
      { name: 'billing_cycle', label: 'Paid', type: 'select', value: p?.billing_cycle ?? 'termly', options: CYCLES }, { name: 'installation_fee', label: 'Installation fee (UGX)', type: 'number', min: 0, value: p?.installation_fee ?? 0 },
      ...online.map(([name, label]) => ({ name, label: `${label} (UGX)`, type: 'number', min: 0, value: p?.[name] ?? '', help: 'Empty: not sold online.' })),
      { name: 'is_active', label: 'Offered to schools', type: 'select', value: p?.is_active === false ? 'no' : 'yes', options: [['yes', 'Yes'], ['no', 'No']] },
    ],
    body: (v) => ({ ...(p ?? {}), ...v, price: Number(v.price) || 0, installation_fee: Number(v.installation_fee) || 0, ...Object.fromEntries(online.map(([n]) => [n, Number(v[n]) || null])), is_active: v.is_active === 'yes' }),
  });
  return (
    <div className="space-y-6">
      <Head title="Plans and subscriptions" load={{ loading: plans.loading || subs.loading, reload: () => { plans.reload(); subs.reload(); } }}>{me.can('plans.create') && <Button onClick={() => edit(null)}>New plan</Button>}</Head>
      <Loaded load={plans}>{(d) => (
        <Panel title="Plans" flush><Rows rows={d.plans} id={(p) => p.code} empty="No plans yet." cols={[
          { label: 'Plan', cell: (p) => <span className="font-medium">{p.name}{!p.is_active && <span className="ml-2"><Pill value="not offered" /></span>}</span> },
          { label: 'Price', cell: (p) => `${ugx(p.price)} ${(CYCLES.find(([c]) => c === p.billing_cycle)?.[1] ?? '').toLowerCase()}` },
          { label: 'Online: month, term, year', cell: (p) => [p.price_month_ugx, p.price_term_ugx, p.price_year_ugx].map((n) => (n ? num(n) : '–')).join(' / ') },
          { label: 'Schools', right: true, cell: (p) => num(p.schools) },
          { label: '', right: true, cell: (p) => (me.can('plans.edit') || me.can('plans.delete')) && <div className="flex justify-end gap-2">
            {me.can('plans.edit') && <Button size="sm" variant="outline" onClick={() => edit(p)}>Edit</Button>}
            {me.can('plans.delete') && !p.schools && <Button size="sm" variant="ghost" onClick={() => setAsk({ title: `Delete ${p.name}`, text: 'Only a plan no school uses can be deleted.', button: 'Delete', danger: true, method: 'DELETE', path: `plans?code=${encodeURIComponent(p.code)}`, done: 'Plan deleted' })}>Delete</Button>}</div> },
        ]} /></Panel>
      )}</Loaded>
      <Loaded load={subs}>{(d) => {
        const rows = d.schools.filter((s) => show === 'all' || (show === 'soon' ? s.state === 'active' && s.daysLeft != null && s.daysLeft <= 14 : s.state === show));
        return (
          <>
            <Panel title="Subscriptions" flush actions={<Pick label="Which subscriptions" value={show} onChange={setShow} options={[['all', 'All schools'], ['soon', 'Ending in 14 days'], ['grace', 'In grace period'], ['expired', 'Expired']]} />}>
              <Rows rows={rows} id={(s) => s.id} empty="None." cols={[
                { label: 'School', cell: (s) => <Link className="font-medium text-primary hover:underline" href={`/app/dashboard/drais/control/schools/${s.id}`}>{s.name}</Link> },
                { label: 'Plan', cell: (s) => <span>{words(s.plan)}{s.nextPlan && <span className="block text-xs text-muted-foreground">next: {words(s.nextPlan)}</span>}</span> },
                { label: 'State', cell: (s) => <Pill value={s.trial && s.state === 'active' ? 'trial' : s.state} /> }, { label: 'Ends', cell: (s) => day(s.endDate) },
                { label: 'Days left', right: true, cell: (s) => (s.daysLeft == null ? '–' : s.daysLeft < 0 ? `${num(-s.daysLeft)} ago` : num(s.daysLeft)) }, { label: 'Last online payment', cell: (s) => day(s.lastPaid) }]} />
            </Panel>
            <Panel title="Rules for all schools"><ul className="divide-y divide-border">{Object.entries(d.switches).map(([k, on]) => (
              <li key={k} className="flex items-center justify-between gap-3 py-2 text-sm text-foreground"><span>{SWITCHES[k]?.[0] ?? words(k)}</span><div className="flex items-center gap-2"><Pill value={on ? 'on' : 'off'} tone={on ? 'good' : 'plain'} />
                {me.superAdmin && <Button size="sm" variant="outline" onClick={() => setAsk({ title: SWITCHES[k]?.[1] ?? words(k), text: `This is ${on ? 'on' : 'off'} now and applies to every school.`, button: on ? 'Switch off' : 'Switch on', path: 'subscriptions', body: () => ({ switch: k, on: !on }), done: 'Saved in DRAIS' })}>{on ? 'Switch off' : 'Switch on'}</Button>}</div></li>))}</ul></Panel>
          </>);
      }}</Loaded>
      <Ask ask={ask} onClose={() => setAsk(null)} onDone={() => { plans.reload(); subs.reload(); }} />
    </div>
  );
}
