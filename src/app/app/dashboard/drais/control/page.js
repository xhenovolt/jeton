'use client';

import { useState } from 'react';
import { Ask, Head, Loaded, Panel, Pill, Rows, Stat, Stats, num, useDrais, useMe, when } from '@/components/drais-control/kit';
import { Button } from '@/components/ui/button';

export default function Overview() {
  const me = useMe(); const load = useDrais(me.has('dashboard.view') ? 'overview' : null); const alerts = useDrais(me.has('dashboard.view') ? 'alerts' : null);
  const [ask, setAsk] = useState(null);
  const badge = (t, d) => (t.demo && d.tiles.badge ? 'Demo data' : null);
  return (
    <div className="space-y-6">
      <Head title="DRAIS overview" note="Read from DRAIS just now." load={{ loading: load.loading, reload: () => { load.reload(); alerts.reload(); } }} />
      <Loaded load={load}>{(d) => (
        <>
          <Stats>
            <Stat label="Schools" value={num(d.tiles.schools.value)} note={badge(d.tiles.schools, d) ?? (d.schools && `${num(d.schools.active)} active, ${num(d.schools.suspended)} suspended`)} />
            <Stat label="Learners" value={num(d.tiles.learners.value)} note={badge(d.tiles.learners, d)} />
            <Stat label="Machines online" value={`${num(d.devices.online)} of ${num(d.devices.total)}`} note={d.devices.suspended ? `${num(d.devices.suspended)} suspended` : null} />
            <Stat label="SMS in 24 hours" value={num(d.sms_24h.sent)} note={d.sms_24h.failed ? `${num(d.sms_24h.failed)} failed` : 'None failed'} />
          </Stats>
          <Panel title="Needs attention">
            {d.problems.length === 0 ? <p className="text-sm text-muted-foreground">Nothing right now.</p>
              : <ul className="space-y-2">{d.problems.map((p, i) => <li key={i} className="flex items-start gap-3 text-sm text-foreground"><Pill value={p.severity} /><span className="min-w-0">{p.text}</span></li>)}</ul>}
          </Panel>
        </>
      )}</Loaded>
      <Loaded load={alerts}>{(d) => (
        <Panel title="Alerts" flush>
          <Rows rows={d.alerts} id={(a) => a.id} empty="No alerts." cols={[
            { label: 'Alert', cell: (a) => a.message }, { label: 'School', cell: (a) => a.school ?? '–' }, { label: 'Level', cell: (a) => <Pill value={a.severity} /> }, { label: 'When', cell: (a) => when(a.created_at) },
            { label: '', right: true, cell: (a) => (a.acknowledged_at ? <span className="text-muted-foreground">Seen</span> : me.can('dashboard.view') && <Button size="sm" variant="outline" onClick={() => setAsk({ title: 'Mark as seen', text: a.message, button: 'Mark as seen', path: 'alerts', body: () => ({ id: a.id }), done: 'Marked as seen' })}>Mark as seen</Button>) },
          ]} />
        </Panel>
      )}</Loaded>
      <Ask ask={ask} onClose={() => setAsk(null)} onDone={alerts.reload} />
    </div>
  );
}
