'use client';

/** Shows the DRAIS screens only to someone linked to DRAIS, with the tabs their account may open. */
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Cable, Eye } from 'lucide-react';
import { SkeletonDashboard } from '@/components/ui/Skeleton';
import { Button } from '@/components/ui/button';
import { MeProvider, Problem, useLoad } from './kit';

const BASE = '/app/dashboard/drais/control';
export const TABS = [
  ['', 'Overview', ['dashboard.view']],
  ['/schools', 'Schools', ['schools.view']],
  ['/plans', 'Plans', ['plans.view']],
  ['/machines', 'Machines', ['devices.view']],
  ['/money', 'Money', ['payments.view', 'wallet.view', 'bi.view']],
  ['/bills', 'Bills', ['bills.view']],
  ['/pay', 'Pay', []],
  ['/messages', 'Messages', ['sms.view', 'comm.view']],
  ['/monitoring', 'Monitoring', ['system_health.view', 'sentinel.view']],
  ['/activity', 'Activity', ['audit.view', 'accounts.view', 'schools.view']],
];

const WHY = {
  NOT_CONNECTED: ['Connect Jeton to DRAIS', 'Two short steps: make a key here, then paste it into the DRAIS Control Center.'],
  SWITCHED_OFF: ['The connection is switched off', 'A super admin switched it off in the DRAIS Control Center, under Jeton.'],
  pending: ['Waiting for approval', 'Your link was sent. A super admin approves it in the DRAIS Control Center, under Jeton.'],
  blocked: ['Your DRAIS account cannot be used', 'It is suspended or its access has ended. A super admin can change that in the DRAIS Control Center.'],
  none: ['Link your DRAIS account', 'Sign in once with your own Control Center password. You then have the same permissions here as there.'],
};

export default function Gate({ children }) {
  const path = usePathname(); const load = useLoad('/api/drais/link'); const me = load.data?.me;
  if (!load.data) return <div className="p-4 md:p-6">{load.error ? <Problem error={load.error} retry={load.reload} /> : <SkeletonDashboard />}</div>;
  if (me.link !== 'active') {
    const known = WHY[me.code] ?? (me.link === 'none' && me.error ? ['DRAIS cannot be reached', me.error] : WHY[me.link] ?? WHY.none);
    return (
      <div className="mx-auto mt-8 max-w-lg rounded-2xl border border-border bg-card p-8 text-center">
        <Cable className="mx-auto h-10 w-10 text-primary" />
        <h1 className="mt-4 text-xl font-semibold text-foreground">{known[0]}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{known[1]}</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Link href="/app/dashboard/drais/connection"><Button>Open Connection</Button></Link>
          <Button variant="outline" onClick={load.reload}>Check again</Button>
        </div>
        <p className="mt-6 text-sm text-muted-foreground">Until then the <Link className="text-primary underline" href="/app/dashboard/drais/schools">basic school list</Link> still works.</p>
      </div>
    );
  }
  const tabs = TABS.filter(([, , any]) => !any.length || any.some((p) => me.permissions.includes(p)));
  return (
    <MeProvider value={me}>
      <div className="space-y-6 p-4 md:p-6">
        <nav aria-label="DRAIS Control" className="flex gap-1 overflow-x-auto border-b border-border">
          {tabs.map(([p, label]) => {
            const on = p ? path.startsWith(BASE + p) : path === BASE;
            return <Link key={p} href={BASE + p} aria-current={on ? 'page' : undefined} className={`whitespace-nowrap border-b-2 px-3 py-2.5 text-sm ${on ? 'border-primary font-semibold text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'}`}>{label}</Link>;
          })}
        </nav>
        {me.mode === 'view' && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Eye className="h-4 w-4 shrink-0" /> View only. A super admin can allow changes in the DRAIS Control Center, under Jeton.</p>}
        {children}
      </div>
    </MeProvider>
  );
}
