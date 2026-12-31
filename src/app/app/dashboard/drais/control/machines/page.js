'use client';

import { useState } from 'react';
import { Ask, Head, Loaded, Pages, Panel, Pick, Pill, Rows, Search, day, num, ugx, useDrais, useMe, when } from '@/components/drais-control/kit';
import { Button } from '@/components/ui/button';

const WHY = { expired: 'The subscription has ended', fee: 'The machine fee is not paid', unlinked: 'Not given to a school', allowed: 'Allowed by Xhenvolt', suspended: 'Suspended by Xhenvolt', retired: 'Retired' };

export default function Machines() {
  const me = useMe(); const [q, setQ] = useState(''); const [status, setStatus] = useState(''); const [page, setPage] = useState(1); const [ask, setAsk] = useState(null);
  const load = useDrais(`devices?${new URLSearchParams({ page: String(page), limit: '25', view: 'all', ...(q ? { q } : {}), ...(status ? { status } : {}) })}`);
  const rules = useDrais('machines'); const manage = me.can('devices.edit');
  const licence = new Map((rules.data?.machines ?? []).map((m) => [m.sn, m]));
  const reason = { name: 'reason', label: 'Reason', maxLength: 200 };
  const act = (d, action, title, text, more = {}) => setAsk({ title, text, button: title, path: 'devices', done: 'Saved in DRAIS', ...more, body: (v) => ({ sn: d.sn, action, ...v }) });
  const name = (d) => d.device_name || d.sn;
  return (
    <div className="space-y-6">
      <Head title="Machines" load={{ loading: load.loading, reload: () => { load.reload(); rules.reload(); } }} />
      <div className="flex flex-wrap gap-2">
        <Search placeholder="Name, serial number, place" onSearch={(t) => { setPage(1); setQ(t); }} />
        <Pick label="State" value={status} onChange={(v) => { setPage(1); setStatus(v); }} options={[['', 'All machines'], ['online', 'Online'], ['offline', 'Offline'], ['suspended', 'Suspended'], ['released', 'Released'], ['retired', 'Retired']]} />
      </div>
      <Loaded load={load}>{(d) => (
        <Panel title={`${num(d.counts.online)} of ${num(d.counts.in_service)} online`} note={`${num(d.counts.suspended)} suspended, ${num(d.counts.retired)} retired`} flush>
          <Rows rows={d.devices} id={(x) => x.sn} empty="No machine matches that." cols={[
            { label: 'Machine', cell: (x) => <div>{name(x)}{x.device_name && <p className="text-xs font-normal text-muted-foreground">{x.sn}</p>}</div> },
            { label: 'School', cell: (x) => x.school_name ?? 'In stock' },
            { label: 'State', cell: (x) => <Pill value={x.lifecycle === 'in_service' ? (x.is_online ? 'online' : 'offline') : x.lifecycle} /> },
            { label: 'Licence', cell: (x) => { const m = licence.get(x.sn); return !m || x.lifecycle === 'retired' ? '–' : <div><Pill value={m.state} />{m.reason && <p className="mt-1 text-xs text-muted-foreground">{m.reason === 'allowed' ? `Allowed until ${day(m.allowedUntil)}` : WHY[m.reason] ?? m.reason}</p>}</div>; } },
            { label: 'Last heard', cell: (x) => when(x.last_seen) },
            { label: '', right: true, cell: (x) => manage && x.lifecycle !== 'retired' && (
              <div className="flex flex-wrap justify-end gap-2">
                {/* DRAIS wants a machine taken back before it goes to another school. */}
                {(!x.school_id || x.lifecycle === 'released') && <Button size="sm" variant="outline" onClick={() => act(x, 'assign', 'Give to a school', name(x), { fields: [{ name: 'to_school_id', label: 'School', type: 'select', required: true, options: [['', 'Choose a school'], ...d.schools.map((s) => [s.id, s.name])] }, reason] })}>Give to a school</Button>}
                {x.lifecycle === 'suspended' ? <Button size="sm" onClick={() => act(x, 'activate', 'Activate', `${name(x)} works again.`)}>Activate</Button>
                  : <Button size="sm" variant="outline" onClick={() => act(x, 'suspend', 'Suspend', `${name(x)} stops taking attendance until it is activated.`, { danger: true, fields: [reason] })}>Suspend</Button>}
                {x.school_id && x.lifecycle !== 'released' && <Button size="sm" variant="ghost" onClick={() => act(x, 'release', 'Take back', `${name(x)} leaves ${x.school_name} and can go to another school. Past scans stay with ${x.school_name}.`, { danger: true, fields: [reason] })}>Take back</Button>}
                {me.superAdmin && x.school_id && <Button size="sm" variant="ghost" onClick={() => setAsk({ title: 'Allow for a while', text: `${name(x)} works until the chosen day, whatever the subscription says.`, button: 'Allow', path: 'machines', fields: [{ name: 'days', label: 'Days (0 to stop allowing)', type: 'number', min: 0, max: 365, value: 7, required: true }, reason], body: (v) => ({ action: 'allow', sn: x.sn, days: Number(v.days), reason: v.reason }), done: 'Saved in DRAIS' })}>Allow</Button>}
              </div>) },
          ]} />
          <Pages page={d.pagination.page} pages={d.pagination.totalPages} total={d.pagination.total} onPage={setPage} />
        </Panel>
      )}</Loaded>
      {rules.data && (
        <Panel title="Licence rule" note={rules.data.ruleOn ? 'On: machines stop when the subscription ends or the fee is not paid.' : 'Off: machines keep working whatever the subscription says.'}
          actions={me.superAdmin && <>
            <Button size="sm" variant="outline" onClick={() => setAsk({ title: rules.data.ruleOn ? 'Switch the rule off' : 'Switch the rule on', text: rules.data.ruleOn ? 'Stopped machines start working again.' : `${num(rules.data.machines.filter((m) => m.state !== 'active').length)} machines would stop now.`, danger: !rules.data.ruleOn, button: rules.data.ruleOn ? 'Switch off' : 'Switch on', path: 'machines', body: () => ({ action: 'rule', on: !rules.data.ruleOn }), done: 'Saved in DRAIS' })}>{rules.data.ruleOn ? 'Switch off' : 'Switch on'}</Button>
            <Button size="sm" variant="outline" onClick={() => setAsk({ title: 'Machine fee', button: 'Save', path: 'machines', fields: [{ name: 'amount', label: 'Fee (UGX)', type: 'number', min: 0, value: rules.data.feeUgx ?? '', help: 'Empty: no fee set.' }], body: (v) => ({ action: 'fee', amount: v.amount === '' ? null : Number(v.amount) }), done: 'Fee saved' })}>Change fee</Button></>}>
          <p className="text-sm text-foreground">Fee: {rules.data.feeUgx == null ? 'not set' : ugx(rules.data.feeUgx)}</p>
        </Panel>
      )}
      <Ask ask={ask} onClose={() => setAsk(null)} onDone={() => { load.reload(); rules.reload(); }} />
    </div>
  );
}
