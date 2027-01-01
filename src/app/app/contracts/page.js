'use client';
/** Contracts and NDAs for every kind of worker: the list, the texts they start from, and the saved signatures. */
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Loader2, Plus } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import { Button } from '@/components/ui/button';
import { Ask, day, field, Head, Loaded, Panel, Pill, Problem, Rows, sendJson, useLoad } from '@/components/drais-control/kit';
import { Signature } from '@/components/contracts/signature';
import { STATES } from '@/components/contracts/states';
import { Words, withKeys } from '@/components/contracts/words';
import { useToast } from '@/components/ui/Toast';
import { PAPERS } from '@/lib/contracts/rules';

const link = 'font-medium text-blue-600 underline-offset-2 hover:underline dark:text-blue-400';

export default function ContractsPage() {
  const load = useLoad('/api/contracts'); const [tab, setTab] = useState('list'); const [making, setMaking] = useState(false); const d = load.data;
  const tabs = d ? [['list', 'Contracts'], ...(d.mayManage ? [['texts', 'Starting texts']] : []), ...(d.maySign ? [['signatures', 'Signatures']] : [])] : [];
  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6">
      <Head title="Contracts" note="Work contracts and NDAs for every kind of worker." load={load}>{d?.mayManage && <Button onClick={() => setMaking(true)}><Plus className="mr-1.5 h-4 w-4" /> New</Button>}</Head>
      {d && !d.companyNamed && <Problem error={{ message: 'The company’s name is not set yet, so contracts would show “JETON”. Set it under Settings, Company.' }} />}
      {tabs.length > 1 && <div role="tablist" className="flex gap-1 overflow-x-auto border-b border-border">{tabs.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`-mb-px whitespace-nowrap border-b-2 px-4 py-2 text-sm ${tab === k ? 'border-blue-600 font-medium text-foreground dark:border-blue-400' : 'border-transparent text-muted-foreground hover:text-foreground'}`}>{l}</button>)}</div>}
      <Loaded load={load}>{() => (tab === 'texts' ? <Texts /> : tab === 'signatures' ? <Signatures /> : <List rows={d.contracts} mayManage={d.mayManage} />)}</Loaded>
      {making && <New onClose={() => setMaking(false)} />}
    </div>
  );
}

function List({ rows, mayManage }) {
  const [find, setFind] = useState(''); const [state, setState] = useState('');
  const shown = useMemo(() => { const f = find.trim().toLowerCase(); return rows.filter((r) => (!state || r.state === state) && (!f || [r.worker, r.title, r.number, r.kind].some((v) => v?.toLowerCase().includes(f)))); }, [rows, find, state]);
  const states = [...new Set(rows.map((r) => r.state))];
  return (
    <Panel flush title={`${shown.length} ${shown.length === 1 ? 'paper' : 'papers'}`} actions={rows.length > 1 && <><input type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Search" aria-label="Search contracts" className={`${field} sm:w-48`} />
      <select value={state} onChange={(e) => setState(e.target.value)} aria-label="Status" className={`${field} sm:w-44`}><option value="">Every status</option>{states.map((s) => <option key={s} value={s}>{STATES[s][0]}</option>)}</select></>}>
      <Rows rows={shown} id={(r) => r.id} empty={rows.length ? 'Nothing found.' : mayManage ? 'No contracts yet. Press New to write the first one.' : 'No contracts yet.'} cols={[
        { label: 'Worker', cell: (r) => <Link href={`/app/contracts/${r.id}`} className={link}>{r.worker || 'No name yet'}</Link> },
        { label: 'Paper', cell: (r) => <div>{r.title}<div className="text-xs text-muted-foreground">{r.kind}</div></div> },
        { label: 'Number', cell: (r) => (r.number ? <span className="whitespace-nowrap">{r.number}</span> : '–') },
        { label: 'Status', cell: (r) => <Pill label={STATES[r.state][0]} tone={STATES[r.state][1]} /> },
        { label: 'Date', cell: (r) => <span className="whitespace-nowrap">{day(r.at)}</span> },
      ]} />
    </Panel>
  );
}

const KIND_OF = { full_time: 'Permanent employee', part_time: 'Part-time employee', contractor: 'Contractor or freelancer', intern: 'Intern or trainee' };
function New({ onClose }) {
  const load = useLoad('/api/contracts?start=1'); const router = useRouter();
  const [v, setV] = useState({ paper: 'contract', kind: '', staff: '', name: '' }); const [busy, setBusy] = useState(false); const [error, setError] = useState(null);
  const texts = (load.data?.texts ?? []).filter((t) => t.paper === v.paper); const text = texts.find((t) => t.kind === v.kind);
  const person = (id) => { const s = load.data.staff.find((x) => x.id === id); const kind = KIND_OF[s?.employment_type]; setV({ ...v, staff: id, kind: v.kind || (texts.some((t) => t.kind === kind) ? kind : '') }); };
  const go = async (e) => {
    e.preventDefault(); setBusy(true); setError(null);
    try { const r = await sendJson('/api/contracts', { paper: v.paper, textId: text?.id, staffId: v.staff || null, name: v.name }); router.push(`/app/contracts/${r.id}`); } catch (x) { setError(x); setBusy(false); }
  };
  const label = 'block text-sm font-medium text-foreground';
  return (
    <Modal isOpen onClose={busy ? () => {} : onClose} title="New contract or NDA" size="sm">
      <Loaded load={load}>{(d) => (
        <form onSubmit={go} className="space-y-4">
          <label className={label}>Paper<select value={v.paper} onChange={(e) => setV({ ...v, paper: e.target.value })} className={`${field} mt-1 font-normal`}>{Object.entries(PAPERS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label className={label}>Worker<select value={v.staff} onChange={(e) => person(e.target.value)} className={`${field} mt-1 font-normal`}><option value="">Somebody who is not in Staff yet</option>{d.staff.map((s) => <option key={s.id} value={s.id}>{s.name}{s.position ? `, ${s.position}` : ''}</option>)}</select></label>
          {!v.staff && <label className={label}>Name<input required maxLength={200} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} className={`${field} mt-1 font-normal`} /></label>}
          <label className={label}>Kind of worker<select required value={text ? v.kind : ''} onChange={(e) => setV({ ...v, kind: e.target.value })} className={`${field} mt-1 font-normal`}><option value="">Choose</option>{texts.map((t) => <option key={t.id} value={t.kind}>{t.kind}</option>)}</select>
            <span className="mt-1 block text-xs font-normal text-muted-foreground">It decides which text the paper starts with. Everything can be changed afterwards.</span></label>
          {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error.message}</p>}
          <div className="flex gap-2"><Button type="button" variant="outline" className="flex-1" disabled={busy} onClick={onClose}>Cancel</Button><Button type="submit" className="flex-1" disabled={busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Start writing'}</Button></div>
        </form>
      )}</Loaded>
    </Modal>
  );
}

function Texts() {
  const load = useLoad('/api/contracts/texts'); const [edit, setEdit] = useState(null); const [ask, setAsk] = useState(null);
  if (edit) return <TextEditor start={edit} onClose={() => setEdit(null)} onDone={() => { setEdit(null); load.reload(); }} />;
  const all = load.data?.texts ?? []; const kinds = [...new Set(all.map((t) => t.kind))];
  const add = (kind, paper) => setAsk({
    title: kind ? `Add the ${paper === 'nda' ? 'NDA' : 'work contract'}` : 'Add a kind of worker', button: 'Continue',
    fields: [...(kind ? [] : [{ name: 'kind', label: 'Kind of worker', required: true, maxLength: 80, help: 'For example: Driver, or Team leader' }, { name: 'paper', label: 'Paper', type: 'select', value: 'contract', options: Object.entries(PAPERS) }]),
      { name: 'from', label: 'Start from the text for', type: 'select', value: kinds[0], options: [...kinds.map((k) => [k, k]), ['', 'An empty text']] }],
    body: (v) => v, send: async (_, v) => v, done: (v) => {
      const p = kind ? paper : v.paper; const t = all.find((x) => x.paper === p && x.kind === v.from);
      setTimeout(() => setEdit({ paper: p, kind: kind ?? v.kind, title: t?.title ?? '', intro: t?.intro ?? '', clauses: t?.clauses ?? [{ title: '', text: '' }] })); return null;
    },
  });
  const cell = (kind, paper) => { const t = all.find((x) => x.kind === kind && x.paper === paper); return t ? <span className="flex flex-wrap items-center gap-2"><Button size="sm" variant="outline" aria-label={`Change the ${paper === 'nda' ? 'NDA' : 'contract'} for: ${kind}`} onClick={() => setEdit(t)}>Change</Button><span className="text-xs text-muted-foreground">{t.clauses.length} clauses</span></span> : <Button size="sm" variant="ghost" onClick={() => add(kind, paper)}><Plus className="mr-1.5 h-4 w-4" /> Add</Button>; };
  return (
    <>
      <Panel flush title="Starting texts" note="Every new contract starts as a copy of one of these. Changing a text here does not change contracts that exist. Let a lawyer read the texts before you use them." actions={<Button variant="outline" onClick={() => add()}><Plus className="mr-1.5 h-4 w-4" /> Kind of worker</Button>}>
        <Loaded load={load}>{() => <Rows rows={kinds.map((k) => ({ k }))} id={(r) => r.k} empty="No texts yet." cols={[{ label: 'Kind of worker', cell: (r) => r.k }, { label: 'Work contract', cell: (r) => cell(r.k, 'contract') }, { label: 'NDA', cell: (r) => cell(r.k, 'nda') }]} />}</Loaded>
      </Panel>
      <Ask ask={ask} onClose={() => setAsk(null)} />
    </>
  );
}

function TextEditor({ start, onClose, onDone }) {
  const [v, setV] = useState(() => withKeys({ title: start.title, intro: start.intro, clauses: start.clauses })); const [kind, setKind] = useState(start.kind); const [busy, setBusy] = useState(false); const [error, setError] = useState(null); const [ask, setAsk] = useState(null);
  const { showToast } = useToast();
  const save = async () => { setBusy(true); setError(null); try { await sendJson('/api/contracts/texts', { id: start.id, paper: start.paper, kind, ...v }); showToast('Saved', 'success'); onDone(); } catch (e) { setError(e); setBusy(false); } };
  return (
    <Panel title={`${PAPERS[start.paper]}: ${start.kind}`}>
      <div className="space-y-5">
        <label className="block text-sm font-medium text-foreground">Kind of worker<input value={kind} maxLength={80} onChange={(e) => setKind(e.target.value)} className={`${field} mt-1 font-normal`} /></label>
        <Words value={v} onChange={setV} paper={start.paper} />
        {error && <Problem error={error} />}
        <div className="flex flex-wrap gap-2"><Button onClick={save} disabled={busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Save'}</Button><Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
          {start.id && <Button variant="ghost" className="sm:ml-auto" disabled={busy} onClick={() => setAsk({ title: 'Delete this text?', text: 'Contracts that were made from it stay as they are.', button: 'Delete', danger: true, send: () => sendJson(`/api/contracts/texts?id=${start.id}`, null, 'DELETE'), done: () => { setTimeout(onDone); return 'Deleted'; } })}>Delete this text</Button>}</div>
      </div>
      <Ask ask={ask} onClose={() => setAsk(null)} />
    </Panel>
  );
}

function Signatures() {
  const load = useLoad('/api/contracts/signatures'); const [adding, setAdding] = useState(false); const [ask, setAsk] = useState(null);
  const [v, setV] = useState({ name: '', title: '', image: null }); const [error, setError] = useState(null); const [busy, setBusy] = useState(false); const { showToast } = useToast();
  const save = async (e) => { e.preventDefault(); setBusy(true); setError(null); try { await sendJson('/api/contracts/signatures', v); showToast('Saved', 'success'); setAdding(false); setV({ name: '', title: '', image: null }); load.reload(); } catch (x) { setError(x); } setBusy(false); };
  return (
    <>
      <Panel title="Saved signatures" note="For people who sign often, such as the CEO. Only those with the right to sign can see and use them, and every use is recorded." actions={!adding && <Button variant="outline" onClick={() => setAdding(true)}><Plus className="mr-1.5 h-4 w-4" /> Signature</Button>}>
        {adding && (
          <form onSubmit={save} className="mb-5 max-w-lg space-y-4 rounded-lg border border-border p-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-sm font-medium text-foreground">Name<input required maxLength={120} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} className={`${field} mt-1 font-normal`} /></label>
              <label className="block text-sm font-medium text-foreground">Title<input maxLength={120} value={v.title} placeholder="Chief Executive Officer" onChange={(e) => setV({ ...v, title: e.target.value })} className={`${field} mt-1 font-normal`} /></label>
            </div>
            <Signature value={v.image} onChange={(image) => setV({ ...v, image })} />
            {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error.message}</p>}
            <div className="flex gap-2"><Button type="submit" disabled={busy || !v.image}>Save</Button><Button type="button" variant="outline" disabled={busy} onClick={() => setAdding(false)}>Cancel</Button></div>
          </form>
        )}
        <Loaded load={load}>{(d) => (d.signatures.length ? (
          <ul className="grid gap-4 sm:grid-cols-2">{d.signatures.map((s) => (
            <li key={s.id} className="rounded-lg border border-border p-4">
              <div className="rounded-md bg-white p-3"><img src={s.image} alt={`Signature of ${s.name}`} className="mx-auto h-16 max-w-full object-contain" /></div>
              <div className="mt-3 flex items-center justify-between gap-3"><div className="min-w-0 text-sm"><p className="truncate font-medium text-foreground">{s.name}</p><p className="truncate text-muted-foreground">{s.title}</p></div>
                <Button size="sm" variant="ghost" onClick={() => setAsk({ title: `Delete the signature of ${s.name}?`, text: 'Finished contracts keep it. Contracts still being written need a new one.', button: 'Delete', danger: true, send: () => sendJson(`/api/contracts/signatures?id=${s.id}`, null, 'DELETE'), done: 'Deleted' })}>Delete</Button></div>
            </li>
          ))}</ul>
        ) : !adding && <p className="text-sm text-muted-foreground">No saved signatures yet.</p>)}</Loaded>
      </Panel>
      <Ask ask={ask} onClose={() => setAsk(null)} onDone={load.reload} />
    </>
  );
}
