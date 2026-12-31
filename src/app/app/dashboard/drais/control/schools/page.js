'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Ask, Head, Loaded, Pages, Panel, Pick, Pill, Rows, Search, day, num, useDrais, useMe, when, words } from '@/components/drais-control/kit';
import { Button } from '@/components/ui/button';

export default function Schools() {
  const me = useMe(); const [q, setQ] = useState(''); const [page, setPage] = useState(1); const [gone, setGone] = useState('0'); const [ask, setAsk] = useState(null);
  const load = useDrais(`schools?${new URLSearchParams({ page: String(page), limit: '25', ...(q ? { q } : {}), ...(gone === '1' ? { include_deleted: '1' } : {}) })}`);
  const plans = useDrais(me.can('schools.create') ? 'plans' : null);
  const add = () => setAsk({
    title: 'Add a school', text: 'Creates the school and its first administrator. DRAIS makes a temporary password, shown once.', button: 'Add school', path: 'schools/provision',
    fields: [
      { name: 'name', label: 'School name', required: true, maxLength: 150 }, { name: 'district', label: 'District' },
      { name: 'adminName', label: "Administrator's name", required: true }, { name: 'adminEmail', label: "Administrator's email", type: 'email', required: true }, { name: 'adminPhone', label: "Administrator's phone", type: 'tel' },
      { name: 'planCode', label: 'Plan', type: 'select', options: [['', 'DRAIS default'], ...(plans.data?.plans ?? []).filter((p) => p.is_active).map((p) => [p.code, p.name])] },
    ],
    body: (v) => ({ ...v, planCode: v.planCode || null }),
    done: (a) => <><p>The school is ready. Give these to the administrator now: the password is not shown again.</p><dl className="space-y-1 rounded-lg bg-muted p-3"><div>Email: <b>{a.admin_email}</b></div><div>Temporary password: <b className="font-mono">{a.temp_password}</b></div></dl></>,
  });
  return (
    <div className="space-y-6">
      <Head title="Schools" load={load}>{me.can('schools.create') && <Button onClick={add}>Add a school</Button>}</Head>
      <div className="flex flex-wrap gap-2">
        <Search placeholder="Search schools" onSearch={(t) => { setPage(1); setQ(t); }} />
        <Pick label="Which schools" value={gone} onChange={(v) => { setPage(1); setGone(v); }} options={[['0', 'Current schools'], ['1', 'Including deleted']]} />
      </div>
      <Loaded load={load}>{(d) => (
        <Panel flush>
          <Rows rows={d.rows} id={(s) => s.id} empty={q ? 'No school matches that.' : 'No schools yet.'} cols={[
            { label: 'School', cell: (s) => <div><Link className="font-medium text-primary hover:underline" href={`/app/dashboard/drais/control/schools/${s.id}`}>{s.name}</Link>{s.district && <p className="text-xs font-normal text-muted-foreground">{s.district}</p>}</div> },
            { label: 'Status', cell: (s) => <Pill value={s.deleted_at ? 'deleted' : s.status ?? 'active'} /> },
            { label: 'Plan', cell: (s) => <span>{words(s.subscription?.plan) }<span className="block text-xs text-muted-foreground">{s.subscription?.end ? `to ${day(s.subscription.end)}` : words(s.subscription?.status)}</span></span> },
            { label: 'Learners', right: true, cell: (s) => num(s.learners) }, { label: 'Staff', right: true, cell: (s) => num(s.staff) },
            { label: 'Machines online', right: true, cell: (s) => `${num(s.devices.online)} of ${num(s.devices.total)}` },
            { label: 'Last sync', cell: (s) => when(s.last_sync) },
          ]} />
          <Pages page={d.pagination.page} pages={d.pagination.totalPages} total={d.pagination.total} onPage={setPage} />
        </Panel>
      )}</Loaded>
      <Ask ask={ask} onClose={() => setAsk(null)} onDone={load.reload} />
    </div>
  );
}
