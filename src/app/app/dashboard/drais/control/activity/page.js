'use client';

import { useState } from 'react';
import { Ask, Head, Loaded, Pages, Panel, Pill, Rows, Search, num, useDrais, useMe, when, words } from '@/components/drais-control/kit';
import { Button } from '@/components/ui/button';

const detail = (m) => {
  let v = m; if (typeof m === 'string') { try { v = JSON.parse(m); } catch { return m; } }
  return !v || typeof v !== 'object' ? '' : Object.entries(v).filter(([, x]) => x != null && typeof x !== 'object').slice(0, 4).map(([k, x]) => `${words(k).toLowerCase()}: ${x}`).join(', ');
};

export default function Activity() {
  const me = useMe(); const [q, setQ] = useState(''); const [page, setPage] = useState(1); const [ask, setAsk] = useState(null);
  const audit = useDrais(me.has('audit.view') ? `audit?${new URLSearchParams({ page: String(page), limit: '25', ...(q ? { q } : {}) })}` : null);
  const locks = useDrais(me.has('accounts.view') ? 'school-users/locks' : null); const inside = useDrais(me.has('schools.view') ? 'impersonations' : null);
  return (
    <div className="space-y-6">
      <Head title="Activity and access" load={{ loading: audit.loading || locks.loading || inside.loading, reload: () => { audit.reload(); locks.reload(); inside.reload(); } }} />
      {me.has('accounts.view') && <Loaded load={locks}>{(d) => (
        <Panel title="Accounts that cannot sign in" note={`Locked now, or with wrong passwords in the last ${d.windowMinutes} minutes.`} flush><Rows rows={d.rows} id={(u) => u.id} empty="Nobody is locked out." cols={[
          { label: 'Person', cell: (u) => <div>{u.name || u.email}<p className="text-xs font-normal text-muted-foreground">{u.email}</p></div> }, { label: 'School', cell: (u) => u.school_name ?? '–' }, { label: 'State', cell: (u) => <Pill value={u.is_locked ? 'locked' : 'wrong passwords'} tone={u.is_locked ? 'bad' : 'warn'} /> }, { label: 'Wrong tries', right: true, cell: (u) => num(u.failed_attempts) }, { label: 'Free again', cell: (u) => (u.is_locked ? `in ${Math.ceil(u.retry_after_sec / 60)} min` : '–') },
          { label: '', right: true, cell: (u) => me.can('accounts.edit') && u.is_locked && <Button size="sm" variant="outline" onClick={() => setAsk({ title: 'Unlock', text: `${u.name || u.email} can sign in again now.`, button: 'Unlock', path: 'school-users/locks', fields: [{ name: 'reason', label: 'Reason', maxLength: 200 }], body: (v) => ({ userId: u.id, action: 'unlock', reason: v.reason }), done: 'Unlocked' })}>Unlock</Button> }]} /></Panel>)}</Loaded>}
      {me.has('schools.view') && <Loaded load={inside}>{(d) => (
        <Panel title="Xhenvolt staff inside a school now" flush><Rows rows={d.active} id={(s) => s.id} empty="Nobody." cols={[
          { label: 'Operator', cell: (s) => s.operator }, { label: 'School', cell: (s) => s.school }, { label: 'Working as', cell: (s) => s.operating_as }, { label: 'Ends', cell: (s) => when(s.expires_at) }]} /></Panel>)}</Loaded>}
      {me.has('audit.view') && <>
        <Search placeholder="Search the audit log" onSearch={(t) => { setPage(1); setQ(t); }} />
        <Loaded load={audit}>{(d) => (
          <Panel title="Audit log" flush><Rows rows={d.rows} id={(r) => r.id} empty={q ? 'Nothing matches that.' : 'Nothing yet.'} cols={[
            { label: 'What', cell: (r) => <div className="max-w-md">{words(r.action)}<p className="break-words text-xs font-normal text-muted-foreground">{detail(r.metadata)}</p></div> }, { label: 'On', cell: (r) => <span className="break-all">{r.resource}</span> }, { label: 'By', cell: (r) => r.user_name ?? 'DRAIS' }, { label: 'When', cell: (r) => when(r.created_at) }]} />
            <Pages page={d.pagination.page} pages={d.pagination.totalPages} total={d.pagination.total} onPage={setPage} /></Panel>)}</Loaded></>}
      <Ask ask={ask} onClose={() => setAsk(null)} onDone={locks.reload} />
    </div>
  );
}
