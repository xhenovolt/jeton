'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Ask, changeDrais, Head, Loaded, Pages, Panel, Pick, Pill, Rows, Search, day, num, sendJson, useDrais, useLoad, useMe, when, words } from '@/components/drais-control/kit';
import { Button } from '@/components/ui/button';
import { usePermissions } from '@/components/providers/PermissionProvider';

export default function Schools() {
  const me = useMe(); const [q, setQ] = useState(''); const [page, setPage] = useState(1); const [gone, setGone] = useState('0'); const [ask, setAsk] = useState(null);
  const load = useDrais(`schools?${new URLSearchParams({ page: String(page), limit: '25', ...(q ? { q } : {}), ...(gone === '1' ? { include_deleted: '1' } : {}) })}`);
  const plans = useDrais(me.can('schools.create') ? 'plans' : null);
  const { hasPermission, user } = usePermissions(); const may = (...any) => !!user?.is_superadmin || any.some((p) => hasPermission(p));
  const book = useLoad(may('clients.view') ? '/api/drais/clients' : null); const clientOf = new Map((book.data?.links ?? []).map((l) => [l.school_id, l]));
  const clientChoices = [...(may('clients.create') ? [['new', 'Make a client with these details']] : []), ['', 'No client for now'], ...(may('clients.edit', 'clients.update') ? (book.data?.clients ?? []).map((c) => [c.id, c.name]) : [])];
  /** Adds the school, then links its client. The school is kept and its password shown even when the link fails. */
  const send = async (path, v) => {
    const { client, again, ...school } = v; let made;
    try { made = await changeDrais(path, { ...school, same_name_ok: again === 'yes' }); } catch (e) { if (e.code === 'SAME_NAME') add({ ...v, again: 'yes' }, e.message); throw e; }
    if (!client) return made;
    try { const l = await sendJson('/api/drais/clients', { action: 'link', schoolId: made.school_id, ...(client === 'new' ? { newClient: { name: v.adminName, email: v.adminEmail, phone: v.adminPhone } } : { clientId: client }) }); return { ...made, client: l.client }; }
    catch (e) { return { ...made, linkError: e.message }; }
  };
  const add = (v = {}, warning) => setAsk({ warning, send,
    title: 'Add a school', text: 'Creates the school and its first administrator. DRAIS makes a temporary password, shown once.', button: warning ? 'Add it anyway' : 'Add school', path: 'schools/provision',
    fields: [
      { name: 'name', label: 'School name', required: true, maxLength: 150, value: v.name }, { name: 'district', label: 'District', value: v.district },
      { name: 'adminName', label: "Administrator's name", required: true, value: v.adminName }, { name: 'adminEmail', label: "Administrator's email", type: 'email', required: true, value: v.adminEmail }, { name: 'adminPhone', label: "Administrator's phone", type: 'tel', value: v.adminPhone },
      { name: 'planCode', label: 'Plan', type: 'select', value: v.planCode, options: [['', 'DRAIS default'], ...(plans.data?.plans ?? []).filter((p) => p.is_active).map((p) => [p.code, p.name])] },
      ...(book.data && clientChoices.length > 1 ? [{ name: 'client', label: 'Client in Jeton', type: 'select', value: v.client ?? clientChoices[0][0], options: clientChoices, help: 'Connects the school to its deals and payments in Jeton.' }] : []),
    ],
    body: (x) => ({ ...x, planCode: x.planCode || null, again: x.name === v.name ? v.again : undefined }),
    done: (a) => <><p>The school is ready. Give these to the administrator now: the password is not shown again.</p><dl className="space-y-1 rounded-lg bg-muted p-3"><div>Email: <b>{a.admin_email}</b></div><div>Temporary password: <b className="font-mono">{a.temp_password}</b></div></dl>{a.client && <p>Its client is {a.client.name}.</p>}{a.linkError && <p className="text-amber-700 dark:text-amber-300">The client was not linked: {a.linkError} You can link it on the school’s page.</p>}</>,
  });
  // From a client's page: ?client=<id> opens the form with that client chosen.
  const opened = useRef(false); const ready = me.can('schools.create') && !!book.data;
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('client');
    if (!ready || opened.current || !id) return;
    opened.current = true; window.history.replaceState(null, '', window.location.pathname);
    add({ client: id, name: book.data.clients.find((c) => c.id === id)?.name });
  });
  return (
    <div className="space-y-6">
      <Head title="Schools" load={load}>{me.can('schools.create') && <Button onClick={() => add()}>Add a school</Button>}</Head>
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
            ...(book.data ? [{ label: 'Client', cell: (s) => { const c = clientOf.get(s.id); return c ? <Link className="text-primary hover:underline" href={`/app/clients/${c.client_id}`}>{c.client_name}</Link> : <span className="text-muted-foreground">Not linked</span>; } }] : []),
            { label: 'Learners', right: true, cell: (s) => num(s.learners) }, { label: 'Staff', right: true, cell: (s) => num(s.staff) },
            { label: 'Machines online', right: true, cell: (s) => `${num(s.devices.online)} of ${num(s.devices.total)}` },
            { label: 'Last sync', cell: (s) => when(s.last_sync) },
          ]} />
          <Pages page={d.pagination.page} pages={d.pagination.totalPages} total={d.pagination.total} onPage={setPage} />
        </Panel>
      )}</Loaded>
      <Ask ask={ask} onClose={() => setAsk(null)} onDone={() => { load.reload(); book.reload(); }} />
    </div>
  );
}
