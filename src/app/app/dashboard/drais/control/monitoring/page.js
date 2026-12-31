'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Ask, Head, Loaded, Panel, Pick, Pill, Rows, Stat, Stats, num, useDrais, useMe, when, words } from '@/components/drais-control/kit';
import { Button } from '@/components/ui/button';

const MODES = { off: 'Off', banner: 'Notice shown', read_only: 'Schools can only look' };

export default function Monitoring() {
  const me = useMe(); const [show, setShow] = useState('active'); const [ask, setAsk] = useState(null); const sys = me.has('system_health.view'); const sen = me.has('sentinel.view');
  const health = useDrais(sys ? 'health' : null); const jobs = useDrais(sys ? 'jobs' : null); const maint = useDrais(sys ? 'maintenance' : null); const inc = useDrais(sen ? `sentinel/incidents?status=${show}` : null);
  const all = [health, jobs, maint, inc];
  const act = (i, action, title, text, more = {}) => setAsk({ title, text, button: title, path: 'sentinel/incidents', done: 'Saved in DRAIS', ...more, body: (v) => ({ id: i.id, action, ...v }) });
  return (
    <div className="space-y-6">
      <Head title="Monitoring" load={{ loading: all.some((l) => l.loading), reload: () => all.forEach((l) => l.reload()) }} />
      {sys && health.data && <Stats>
        <Stat label="Schools checked" value={num(health.data.summary.total)} /><Stat label="With problems" value={num(health.data.summary.schoolsWithIssues)} /><Stat label="Critical problems" value={num(health.data.summary.bySeverity.critical)} />
        <Stat label="Maintenance" value={maint.data ? MODES[maint.data.mode] ?? words(maint.data.mode) : '–'} />
      </Stats>}
      {sen && <>
        <Pick label="Incidents" value={show} onChange={setShow} options={[['active', 'Open incidents'], ['resolved', 'Resolved'], ['suppressed', 'Ignored']]} />
        <Loaded load={inc}>{(d) => (
          <Panel title="Incidents" flush><Rows rows={d.incidents} id={(i) => i.id} empty={show === 'active' ? 'No open incidents.' : 'None.'} cols={[
            { label: 'What', cell: (i) => <div className="max-w-xl">{i.probableCause}<p className="text-xs font-normal text-muted-foreground">{i.recommendedAction}</p></div> }, { label: 'School', cell: (i) => i.schoolName ?? 'All' }, { label: 'Level', cell: (i) => <Pill value={i.severity} /> }, { label: 'Seen', cell: (i) => `${when(i.lastDetectedAt)}, ${num(i.occurrenceCount)} times` },
            { label: '', right: true, cell: (i) => me.can('sentinel.manage') && ['open', 'acknowledged'].includes(i.status) && (
              <div className="flex flex-wrap justify-end gap-2">
                {i.status === 'open' && <Button size="sm" variant="outline" onClick={() => act(i, 'acknowledge', 'I am on it', i.probableCause)}>I am on it</Button>}
                <Button size="sm" variant="outline" onClick={() => act(i, 'resolve', 'Resolve', 'It opens again by itself if the problem comes back.')}>Resolve</Button>
                <Button size="sm" variant="ghost" onClick={() => act(i, 'suppress', 'Ignore', 'DRAIS stops reporting this one.', { danger: true, fields: [{ name: 'reason', label: 'Reason', required: true, maxLength: 200 }] })}>Ignore</Button></div>) }]} /></Panel>)}</Loaded></>}
      {sys && <Loaded load={health}>{(d) => (
        <Panel title="Schools with problems" flush><Rows rows={d.schools.filter((s) => s.issues.length)} id={(s) => s.id} empty="Every school looks fine." cols={[
          { label: 'School', cell: (s) => <Link className="font-medium text-primary hover:underline" href={`/app/dashboard/drais/control/schools/${s.id}`}>{s.name}</Link> }, { label: 'Worst', cell: (s) => <Pill value={s.worst} /> }, { label: 'Problems', cell: (s) => <ul className="space-y-0.5">{s.issues.map((i, n) => <li key={n}>{i.detail}</li>)}</ul> }]} /></Panel>)}</Loaded>}
      {sys && <Loaded load={jobs}>{(d) => (
        <Panel title="Background work" flush><Rows rows={d.jobs.slice(0, 20)} id={(j) => j.id} empty="Nothing in the queue." cols={[
          { label: 'Work', cell: (j) => words(j.type) }, { label: 'State', cell: (j) => <Pill value={j.status} /> }, { label: 'Tries', right: true, cell: (j) => `${j.attempts} of ${j.max_attempts}` }, { label: 'Last error', cell: (j) => j.last_error ?? '–' }, { label: 'When', cell: (j) => when(j.updated_at ?? j.created_at) }]} /></Panel>)}</Loaded>}
      <Ask ask={ask} onClose={() => setAsk(null)} onDone={inc.reload} />
    </div>
  );
}
