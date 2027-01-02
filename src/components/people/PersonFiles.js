'use client';
/** The photo and the papers of one employee or shareholder. */
import { useState } from 'react';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/Toast';
import Modal from '@/components/ui/Modal';
import { Ask, Loaded, Pill, sendJson, useLoad } from '@/components/drais-control/kit';
import { date, link } from '@/components/payroll/parts';
import { FILE_KINDS, PROOF, missing } from '@/lib/people/rules';
import TakePicture from './TakePicture';

/** A small round photo, or the first letter of the name. */
export function Face({ photo, name, className = 'h-10 w-10 text-sm' }) {
  const [bad, setBad] = useState(null);
  // eslint-disable-next-line @next/next/no-img-element
  if (photo && bad !== photo) return <img src={`/api/people/files/${photo}`} alt="" loading="lazy" onError={() => setBad(photo)} className={`${className} shrink-0 rounded-full object-cover`} />;
  return <span aria-hidden="true" className={`${className} flex shrink-0 items-center justify-center rounded-full bg-blue-100 font-bold text-blue-700 dark:bg-blue-900/30 dark:text-blue-300`}>{name?.charAt(0)}</span>;
}
export const Missing = ({ of }) => (of ? missing(of).map((t) => <Pill key={t} label={t} tone="warn" />) : null);

const MAIN = { person: ['id_front', 'id_back', 'passport', 'licence'], company: ['registration'] }; const MORE = ['tin', 'letter', 'cv', 'certificate', 'other'];
export default function PersonFiles({ staff, holder, onChange }) {
  const url = `/api/people/files?${staff ? `staff=${staff}` : `holder=${holder}`}`; const load = useLoad(url); const { showToast } = useToast(); const [taking, setTaking] = useState(null); const [ask, setAsk] = useState(null); const [open, setOpen] = useState(null); const d = load.data;
  const changed = () => { load.reload(); onChange?.(); };
  const remove = (id, name) => setAsk({ title: `Remove ${name.toLowerCase() === name ? name : name[0].toLowerCase() + name.slice(1)}?`, text: d.name, button: 'Remove', danger: true, done: 'Removed', send: () => sendJson(`/api/people/files?id=${id}`, null, 'DELETE') });
  const Row = ({ f, kind }) => (
    <li className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
      <div className="min-w-0"><p className="font-medium text-foreground">{f?.name ?? FILE_KINDS[kind].name}</p>
        <p className="text-xs text-muted-foreground">{f ? [f.number && `Number ${f.number}`, f.expires && `valid until ${date(f.expires)}`, `added ${date(String(f.created_at).slice(0, 10))}${f.by ? ` by ${f.by}` : ''}`].filter(Boolean).join(', ') : 'Not added'}</p></div>
      <div className="flex flex-wrap items-center gap-1">
        {f && (f.type === 'application/pdf' ? <a href={`/api/people/files/${f.id}`} className={`${link} px-3`}>Download</a> : <Button size="sm" variant="outline" onClick={() => setOpen(f)}>View</Button>)}
        {d.may.addPapers && (!f || FILE_KINDS[kind].one) && <Button size="sm" variant={f ? 'ghost' : 'outline'} aria-label={`${f ? 'Replace' : 'Add'} ${FILE_KINDS[kind].name}`} onClick={() => setTaking({ kind, kinds: [kind] })}>{f ? 'Replace' : 'Add'}</Button>}
        {f && d.may.addPapers && <Button size="sm" variant="ghost" aria-label={`Remove ${f.name}`} onClick={() => remove(f.id, f.name)}>Remove</Button>}
      </div>
    </li>
  );
  return (
    <Loaded load={load}>{() => { const main = MAIN[d.company ? 'company' : 'person']; const shown = main.filter((k) => d.may.addPapers || d.files.some((f) => f.kind === k)); return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-4">
          <Face photo={d.photo} name={d.name} className="h-28 w-28 text-3xl" />
          <div className="space-y-2">
            <div className="flex flex-wrap gap-2">{d.may.papers && (d.proof === 'ok' ? <Pill label={d.company ? 'Registration on file' : 'ID on file'} tone="good" /> : <Pill label={d.company ? 'No registration' : PROOF[d.proof]} tone="warn" />)}</div>
            {d.may.addPhoto && <div className="flex flex-wrap gap-2"><Button size="sm" variant={d.photo ? 'outline' : 'default'} onClick={() => setTaking({ kind: 'photo', kinds: ['photo'] })}>{d.photo ? 'Change photo' : 'Add photo'}</Button>{d.photo && <Button size="sm" variant="ghost" onClick={() => remove(d.photo, 'the photo')}>Remove photo</Button>}</div>}
          </div>
        </div>
        {d.may.papers ? <div>
          <ul className="divide-y divide-border border-y border-border">{shown.map((k) => <Row key={k} kind={k} f={d.files.find((f) => f.kind === k)} />)}{d.files.filter((f) => !main.includes(f.kind)).map((f) => <Row key={f.id} kind={f.kind} f={f} />)}</ul>
          {!shown.length && !d.files.length && <p className="text-sm text-muted-foreground">No papers yet.</p>}
          {d.may.addPapers && <Button variant="outline" size="sm" className="mt-3" onClick={() => setTaking({ kind: MORE[0], kinds: MORE })}><Plus className="mr-1.5 h-4 w-4" /> Other paper</Button>}
        </div> : <p className="text-sm text-muted-foreground">Your role does not show the copies of papers.</p>}
        {taking && <TakePicture {...taking} url={url} who={d.name} onClose={() => setTaking(null)} onDone={(t) => { showToast(t, 'success'); changed(); }} />}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {open && <Modal isOpen onClose={() => setOpen(null)} title={`${open.name}, ${d.name}`} size="lg"><img src={`/api/people/files/${open.id}`} alt={open.name} className="mx-auto max-h-[70vh] rounded-lg" /></Modal>}
        <Ask ask={ask} onClose={() => setAsk(null)} onDone={changed} />
      </div>); }}</Loaded>
  );
}
