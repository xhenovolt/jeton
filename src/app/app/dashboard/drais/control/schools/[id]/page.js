'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Ask, Head, Loaded, Panel, Pill, Rows, Stat, Stats, day, num, sendJson, useDrais, useLoad, useMe, when, words } from '@/components/drais-control/kit';
import { Button } from '@/components/ui/button';
import { usePermissions } from '@/components/providers/PermissionProvider';

const LIMIT = { learners: 'Learners', staff: 'Staff', devices: 'Machines', sms_monthly: 'SMS this month', storage_mb: 'Storage (MB)' };
const money = (n, cur) => `${cur || 'UGX'} ${num(n)}`;

/** The client in Jeton that this school belongs to. */
function Client({ school, setAsk, book, may }) {
  const mine = book.data?.links.find((l) => l.school_id === Number(school.id)); const clients = book.data?.clients ?? [];
  const same = clients.find((c) => c.name.trim().toLowerCase() === school.name.trim().toLowerCase()); const edit = may('clients.edit', 'clients.update'); const make = may('clients.create') && !same;
  const choose = () => setAsk({
    title: 'Client in Jeton', text: `Whose school is ${school.name}?`, button: 'Save', path: '/api/drais/clients', send: sendJson, done: 'Saved',
    fields: [{ name: 'client', label: 'Client', type: 'select', required: true, value: mine?.client_id ?? same?.id ?? '', options: [['', 'Choose a client'], ...(make ? [['new', `New client: ${school.name}`]] : []), ...(edit ? clients.map((c) => [c.id, c.name]) : [])] }],
    body: (v) => ({ action: 'link', schoolId: school.id, ...(v.client === 'new' ? { newClient: { email: school.email, phone: school.phone } } : { clientId: v.client }) }),
  });
  return (
    <Panel title="Client in Jeton" actions={(edit || make) && <>
      {mine && edit && <Button size="sm" variant="ghost" onClick={() => setAsk({ title: 'Remove the link', text: `${school.name} and the client ${mine.client_name} both stay. Only the link between them goes.`, button: 'Remove link', path: '/api/drais/clients', send: sendJson, body: () => ({ action: 'unlink', schoolId: school.id }), done: 'Link removed' })}>Remove link</Button>}
      <Button size="sm" variant="outline" onClick={choose}>{mine ? 'Change' : 'Choose'}</Button></>}>
      {mine ? <Link className="text-sm font-medium text-primary hover:underline" href={`/app/clients/${mine.client_id}`}>{mine.client_name}</Link> : <p className="text-sm text-muted-foreground">Not linked to a client yet.</p>}
    </Panel>
  );
}

const SMS = { sending: 'Being sent now.', unknown: 'Sending was interrupted, so the school may already have it.' };
function Confirmation({ c, edit, act }) {
  const text = c.state === 'sent' ? `Sent to ${c.sentTo} on ${when(c.at)}.` : c.state === 'failed' ? `Not sent: ${c.error}` : SMS[c.state] ?? c.why ?? 'Not sent for this subscription.';
  return <Panel title="Confirmation SMS" note="Tells the school that its subscription is active." actions={c.canSend && edit && <Button size="sm" variant="outline" onClick={() => act('Send the confirmation SMS', c.state === 'unknown' ? 'The school may already have this message. Send it anyway?' : 'One SMS to the school, or to an administrator when the school has no number.', 'Send', 'send_confirmation', { done: 'SMS sent' })}>{c.state === 'none' ? 'Send' : 'Send again'}</Button>}><p className="text-sm text-muted-foreground">{text}</p></Panel>;
}

export default function School() {
  const { id } = useParams(); const me = useMe(); const path = `schools/${id}`; const [ask, setAsk] = useState(null);
  const load = useDrais(path); const billing = useDrais(me.has('billing.view') ? `${path}/billing` : null); const plans = useDrais(me.can('schools.edit') ? 'plans' : null);
  const { hasPermission, user } = usePermissions(); const may = (...any) => !!user?.is_superadmin || any.some((p) => hasPermission(p));
  const book = useLoad(may('clients.view') ? '/api/drais/clients' : null);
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
                    <Button variant="outline" onClick={() => act('Change details', 'The school sees the new name on its screens and reports.', 'Save', 'set_details', { fields: [
                      { name: 'name', label: 'School name', required: true, maxLength: 150, value: s.name }, { name: 'district', label: 'District', maxLength: 120, value: s.district ?? '' }, { name: 'country', label: 'Country', maxLength: 120, value: s.country ?? '' },
                      { name: 'phone', label: 'Phone', type: 'tel', maxLength: 30, value: s.phone ?? '', help: 'Messages about the subscription go to this number.' }, { name: 'email', label: 'Email', type: 'email', maxLength: 150, value: s.email ?? '' }],
                      body: (v) => Object.fromEntries(Object.entries(v).filter(([k, x]) => x.trim() !== (s[k] ?? ''))) })}>Change details</Button>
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
            {(book.data || d.confirmation) && <div className="grid items-start gap-6 lg:grid-cols-2">
              {book.data && <Client school={s} setAsk={setAsk} book={book} may={may} />}
              {d.confirmation && <Confirmation c={d.confirmation} edit={edit} act={act} />}
            </div>}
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
            {billing.data && <Panel title="Payments" flush><Rows rows={billing.data.payments} id={(p) => p.id} empty="No payments." cols={[
              { label: 'Day', cell: (p) => day(p.received_at) }, { label: 'Paid by', cell: (p) => words(p.method) }, { label: 'Reference', cell: (p) => p.reference || '–' }, { label: 'Invoice', cell: (p) => `No. ${p.invoice_id}` }, { label: 'Amount', right: true, cell: (p) => money(p.amount, p.currency) }]} /></Panel>}
            {d.history && <Panel title="History" note="The last 30 changes." flush><Rows rows={d.history} id={(h) => h.id} empty="Nothing yet." cols={[
              { label: 'What', cell: (h) => h.what }, { label: 'Who', cell: (h) => h.who ?? 'DRAIS' }, { label: 'When', cell: (h) => when(h.at) }]} /></Panel>}
          </>
        );
      }}</Loaded>
      <Ask ask={ask} onClose={() => setAsk(null)} onDone={() => { load.reload(); billing.reload(); book.reload(); }} />
    </div>
  );
}
