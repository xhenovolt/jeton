'use client';
/** Ready-made roles: make one with a press, and change it afterwards like any other. */
import { useState } from 'react';
import Modal from '@/components/ui/Modal';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/Toast';
import { Loaded, sendJson, useLoad } from '@/components/drais-control/kit';

const URL = '/api/admin/roles/ready';
export default function ReadyRoles({ onClose, onMade }) {
  const load = useLoad(URL); const { showToast } = useToast(); const [busy, setBusy] = useState(''); const [open, setOpen] = useState('');
  const make = async (r) => { setBusy(r.key); try { await sendJson(URL, { key: r.key }); showToast(`${r.name} is ready. Nobody has it yet.`, 'success'); load.reload(); onMade(); } catch (e) { showToast(e.message, 'error'); } setBusy(''); };
  return (
    <Modal isOpen onClose={onClose} title="Ready-made roles" size="lg">
      <p className="mb-4 text-sm text-muted-foreground">Add the ones you need, and change their rights whenever you want. Roles you already have stay as they are.</p>
      <Loaded load={load}>{(d) => <ul className="divide-y divide-border">{d.roles.map((r) => (
        <li key={r.key} className="py-3"><div className="flex items-start justify-between gap-4"><div className="min-w-0"><p className="text-sm font-medium text-foreground">{r.name}</p><p className="text-sm text-muted-foreground">{r.text}</p>
          <button type="button" aria-expanded={open === r.key} onClick={() => setOpen(open === r.key ? '' : r.key)} className="mt-1 text-sm text-primary underline-offset-2 hover:underline">{open === r.key ? 'Hide' : 'See'} its {r.rights.length === 1 ? 'right' : `${r.rights.length} rights`}</button></div>
          {r.there ? <span className="shrink-0 pt-1 text-sm text-muted-foreground">Added</span> : <Button size="sm" variant="outline" disabled={!!busy} onClick={() => make(r)}>{busy === r.key ? 'Adding' : 'Add'}</Button>}</div>
          {open === r.key && <p className="mt-2 text-sm text-muted-foreground">{r.rights.join(', ')}</p>}</li>))}</ul>}</Loaded>
    </Modal>
  );
}
