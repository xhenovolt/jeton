'use client';
/** Too many rights in one hand, forgotten logins, switched-off controls. */
import Link from 'next/link';
import { Head, Loaded, Panel, Pill, Stat, Stats, useLoad } from '@/components/drais-control/kit';

const LEVEL = { bad: ['Put right', 'bad'], look: ['Look at this', 'warn'], good: ['Good', 'good'] };
export default function ControlCheck() {
  const load = useLoad('/api/admin/control-check');
  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4 sm:p-6">
      <Head title="Control Check" note="Who can do too much, and what is not protected. It only looks and changes nothing." load={load} />
      <Loaded load={load}>{(d) => (<>
        <Stats>{Object.entries(LEVEL).map(([k, [label]]) => <Stat key={k} label={label} value={d.list.filter((f) => f.level === k).length} />)}</Stats>
        <Panel flush><ul className="divide-y divide-border">{d.list.map((f) => (
          <li key={f.title} className="flex flex-col gap-2 px-5 py-4 sm:flex-row sm:items-start sm:gap-4">
            <div className="w-28 shrink-0"><Pill label={LEVEL[f.level][0]} tone={LEVEL[f.level][1]} /></div>
            <div className="min-w-0 flex-1 text-sm"><p className="font-medium text-foreground">{f.title}</p><p className="mt-0.5 text-muted-foreground">{f.text}</p>
              {f.who.length > 0 && <ul className="mt-2 space-y-0.5 break-words text-foreground">{f.who.map((w, i) => <li key={i}>{w}</li>)}</ul>}</div>
            {f.href && f.level !== 'good' && <Link href={f.href} className="shrink-0 text-sm font-medium text-primary underline-offset-2 hover:underline">Open</Link>}
          </li>))}</ul></Panel>
      </>)}</Loaded>
    </div>
  );
}
