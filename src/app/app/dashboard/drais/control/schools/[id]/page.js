'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Ask, Head, Loaded, Panel, Pill, Rows, Stat, Stats, day, num, useDrais, useMe, when, words } from '@/components/drais-control/kit';
import { Button } from '@/components/ui/button';

const LIMIT = { learners: 'Learners', staff: 'Staff', devices: 'Machines', sms_monthly: 'SMS this month', storage_mb: 'Storage (MB)' };
const money = (n, cur) => `${cur || 'UGX'} ${num(n)}`;

export default function School() {
  const { id } = useParams(); const me = useMe(); const path = `schools/${id}`; const [ask, setAsk] = useState(null);
  const load = useDrais(path); const billing = useDrais(me.has('billing.view') ? `${path}/billing` : null); const plans = useDrais(me.can('schools.edit') ? 'plans' : null);
  const act = (title, text, button, action, more = {}) => setAsk({ title, text, button, path, done: 'Saved in DRAIS', ...more, body: (v) => ({ action, ...(more.body ? more.body(v) : v) }) });
  const reason = { name: 'reason', label: 'Reason', maxLength: 200, help: 'Kept in the DRAIS audit log.' };
  return (
    <div className="space-y-6">
      <Link href="/app/dashboard/drais/control/schools" className="text-sm text-primary hover:underline">All schools</Link>
      <Loaded load={load}>{(d) => {
        const s = d.school; const status = s.deleted_at ? 'deleted' : s.status ?? 'active'; const edit = me.can('schools.edit'); const remove = me.can('schools.delete');
        const enabled = new Map((d.modules.enabled ?? []).map((m) => [m.code, m.isEnabled]));
        const planOptions = (plans.data?.plans ?? []).filter((p) => p.is_active).map((p) => [p.code, p.name]);
        return (
          <>
            <Head title={s.name} note={[s.district, s.country, s.phone, s.email].filter(Boolean).join(', ')} load={load}><Pill value={status} /></Head>
            <Stats>
              <Stat label="Plan" value={d.plan?.name ?? words(s.subscription_plan)} note={`${words(s.subscription_status)}${s.subscription_end_date ? `, ends ${day(s.subscription_end_date)}` : ''}`} />
              <Stat label="Scans in 24 hours" value={num(d.punches_24h)} />
              <Stat label="Machines online" value={`${d.devices.filter((x) => Number(x.is_online)).length} of ${d.devices.length}`} />
              <Stat label="SMS in 48 hours" value={num(d.sms_48h.reduce((a, r) => a + Number(r.n), 0))} />
            </Stats>
            {(edit || remove) && (
              <Panel title="Actions">
                <div className="flex flex-wrap gap-2">
                  {edit && !s.deleted_at && <>
                    <Button variant="outline" onClick={() => act('Renew', `Adds one more period of the current plan to ${s.name}.`, 'Renew', 'renew')}>Renew</Button>
                    <Button variant="outline" onClick={() => act('Extend', `Moves the end date of ${s.name}. No payment is recorded.`, 'Extend', 'extend_days', { fields: [{ name: 'days', label: 'Days to add', type: 'number', min: 1, max: 3650, value: 7, required: true }], body: (v) => ({ days: Number(v.days) }) })}>Extend</Button>
                    <Button variant="outline" disabled={!planOptions.length} onClick={() => act('Change plan', `The new plan starts now for ${s.name}.`, 'Change plan', 'assign_plan', { fields: [{ name: 'plan_code', label: 'Plan', type: 'select', required: true, value: s.subscription_plan ?? planOptions[0]?.[0], options: planOptions }] })}>Change plan</Button>
                    {status === 'suspended'
                      ? <Button onClick={() => act('Activate', `People at ${s.name} can sign in again.`, 'Activate', 'set_status', { body: () => ({ status: 'active' }) })}>Activate</Button>
                      : <Button variant="outline" onClick={() => act('Suspend', `People at ${s.name} cannot use DRAIS until it is activated again. Nothing is deleted.`, 'Suspend', 'set_status', { danger: true, fields: [reason], body: (v) => ({ status: 'suspended', reason: v.reason || null }) })}>Suspend</Button>}
                  </>}
                  {remove && (s.deleted_at || status === 'archived'
                    ? <Button onClick={() => act('Restore', `${s.name} becomes active again.`, 'Restore', 'restore')}>Restore</Button>
                    : <>
                      <Button variant="outline" onClick={() => act('Archive', `${s.name} is put away. It can be restored.`, 'Archive', 'archive', { danger: true, fields: [reason] })}>Archive</Button>
                      <Button variant="outline" onClick={() => act('Delete', `${s.name} disappears from the lists. Its records stay and it can be restored.`, 'Delete', 'soft_delete', { danger: true, fields: [reason] })}>Delete</Button>
                    </>)}
                </div>
              </Panel>
            )}
            <div className="grid gap-6 lg:grid-cols-2">
              <Panel title="Use of the plan">
                {!d.plan_usage ? <p className="text-sm text-muted-foreground">No plan with limits.</p> : (
                  <ul className="space-y-3">{d.plan_usage.map((u) => (
                    <li key={u.key} className="text-sm">
                      <div className="flex justify-between gap-3 text-foreground"><span>{LIMIT[u.key] ?? words(u.key)}</span><span className="tabular-nums">{num(u.used)}{u.unlimited ? ', no limit' : ` of ${num(u.limit)}`}</span></div>
                      {!u.unlimited && <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted"><div className={`h-full rounded-full ${u.over ? 'bg-red-500' : u.pct >= 90 ? 'bg-amber-500' : 'bg-primary'}`} style={{ width: `${u.pct}%` }} /></div>}
                    </li>))}
                  </ul>)}
              </Panel>
              <Panel title="Modules">
                <ul className="divide-y divide-border">{d.modules.catalog.map((m) => {
                  const on = enabled.get(m.code) ?? true;
                  return (
                    <li key={m.code} className="flex items-center justify-between gap-3 py-2 text-sm text-foreground"><span>{m.label}</span>
                      {edit ? <button role="switch" aria-checked={on} aria-label={m.label} onClick={() => act(on ? `Switch off ${m.label}` : `Switch on ${m.label}`, `For ${s.name}.`, on ? 'Switch off' : 'Switch on', 'set_module', { body: () => ({ module_code: m.code, enabled: !on }) })} className={`h-6 w-11 shrink-0 rounded-full p-0.5 transition-colors ${on ? 'bg-primary' : 'bg-muted-foreground/40'}`}><span className={`block h-5 w-5 rounded-full bg-white transition-transform ${on ? 'translate-x-5' : ''}`} /></button> : <Pill value={on ? 'on' : 'off'} tone={on ? 'good' : 'plain'} />}
                    </li>);
                })}</ul>
              </Panel>
            </div>
            <Panel title="Machines" flush><Rows rows={d.devices} id={(x) => x.sn} empty="No machines." cols={[
              { label: 'Machine', cell: (x) => x.device_name || x.sn }, { label: 'Serial number', cell: (x) => x.sn }, { label: 'State', cell: (x) => <Pill value={Number(x.is_online) ? 'online' : 'offline'} /> }, { label: 'Last heard', cell: (x) => when(x.last_seen) }]} /></Panel>
            {billing.error && <p className="text-sm text-muted-foreground">Invoices could not be loaded: {billing.error.message}</p>}
            {billing.data && (
              <Panel title="Invoices" note={`${money(billing.data.totalOutstanding, billing.data.invoices[0]?.currency)} outstanding`} flush
                actions={me.can('billing.edit') && <Button size="sm" variant="outline" onClick={() => setAsk({ title: 'New invoice', text: `The next invoice for ${s.name} on its plan.`, button: 'Make invoice', path: `${path}/billing`, body: () => ({ action: 'generate_invoice' }), done: 'Invoice made' })}>New invoice</Button>}>
                <Rows rows={billing.data.invoices} id={(i) => i.id} empty="No invoices." cols={[
                  { label: 'Invoice', cell: (i) => `No. ${i.id}` }, { label: 'Due', cell: (i) => day(i.due_date) }, { label: 'Amount', right: true, cell: (i) => money(i.amount, i.currency) }, { label: 'Paid', right: true, cell: (i) => money(i.paid, i.currency) }, { label: 'State', cell: (i) => <Pill value={i.status} /> },
                  { label: '', right: true, cell: (i) => me.can('billing.edit') && !['paid', 'void'].includes(i.status) && (
                    <div className="flex justify-end gap-2">
                      <Button size="sm" variant="outline" onClick={() => setAsk({
                        title: 'Record a payment', text: 'For money already received outside DRAIS. Paying in full renews the school.', button: 'Record', path: `${path}/billing`, done: 'Payment recorded',
                        fields: [{ name: 'amount', label: `Amount (${i.currency || 'UGX'})`, type: 'number', min: 1, value: i.outstanding, required: true }, { name: 'method', label: 'Paid by', type: 'select', value: 'cash', options: [['cash', 'Cash'], ['mobile_money', 'Mobile money'], ['bank', 'Bank'], ['other', 'Other']] }, { name: 'reference', label: 'Reference', maxLength: 100 }],
                        body: (v) => ({ action: 'record_payment', invoice_id: i.id, ...v, amount: Number(v.amount) }),
                      })}>Record payment</Button>
                      <Button size="sm" variant="ghost" onClick={() => setAsk({ title: 'Cancel invoice', text: 'The invoice stays in the list, marked void.', button: 'Cancel invoice', danger: true, path: `${path}/billing`, body: () => ({ action: 'void_invoice', invoice_id: i.id }), done: 'Invoice cancelled' })}>Void</Button>
                    </div>) }]} />
              </Panel>
            )}
          </>
        );
      }}</Loaded>
      <Ask ask={ask} onClose={() => setAsk(null)} onDone={() => { load.reload(); billing.reload(); }} />
    </div>
  );
}
