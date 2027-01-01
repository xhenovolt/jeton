'use client';
/** One contract or NDA. While it is being written every part can be changed, and the paper beside it follows. */
import { use, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Download, Loader2, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Ask, day, field, getJson, Loaded, Panel, Pill, Problem, sendJson, useLoad, when } from '@/components/drais-control/kit';
import { Signature } from '@/components/contracts/signature';
import { STATES } from '@/components/contracts/states';
import { Words, withKeys } from '@/components/contracts/words';
import { EVERY, FIELDS, fieldsOf, ROLES } from '@/lib/contracts/rules';

const link = 'font-medium text-blue-600 underline-offset-2 hover:underline dark:text-blue-400';
const label = 'block text-sm font-medium text-foreground';
const input = `${field} mt-1 font-normal`;

export default function ContractPage({ params }) {
  const { id } = use(params); const load = useLoad(`/api/contracts/${id}`); const d = load.data;
  return (
    <div className="mx-auto max-w-7xl space-y-5 p-4 sm:p-6">
      <Link href="/app/contracts" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" /> Contracts</Link>
      <Loaded load={load}>{() => (d.contract.state === 'writing' && d.mayManage ? <Editor key={`${id}-${d.contract.version}`} start={d.contract} maySign={d.maySign} reload={load.reload} /> : <Finished c={d.contract} mayManage={d.mayManage} reload={load.reload} />)}</Loaded>
    </div>
  );
}

/** The paper. It keeps its place on the page when it is drawn again. Scripts cannot run in it. */
function Paper({ html, title }) {
  const ref = useRef(null); const y = useRef(0);
  const ready = () => { const w = ref.current?.contentWindow; if (!w) return; w.scrollTo(0, y.current); w.onscroll = () => { y.current = w.scrollY; }; };
  return <iframe ref={ref} onLoad={ready} title={title} sandbox="allow-same-origin" srcDoc={html} className="h-[75vh] w-full rounded-xl border border-border bg-white lg:h-[calc(100vh-11rem)]" />;
}

function DownloadButton({ id, number, disabled, before, children }) {
  const [busy, setBusy] = useState(false); const [error, setError] = useState(null);
  const go = async () => {
    setBusy(true); setError(null);
    try {
      await before?.();
      const res = await fetch(`/api/contracts/${id}/pdf`, { cache: 'no-store' });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `The server answered ${res.status}`);
      if (res.headers.get('content-type')?.startsWith('application/pdf')) {
        const a = document.createElement('a'); a.href = URL.createObjectURL(await res.blob()); a.download = res.headers.get('content-disposition')?.match(/filename="(.+?)"/)?.[1] ?? `${number ?? 'contract'}.pdf`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 30_000);
      } else {
        // The server has no browser to make a PDF with, so this one prints the same page; "Save as PDF" is in its print window.
        const { html } = await res.json(); const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;width:0;height:0;border:0'; f.srcdoc = html;
        f.onload = () => { f.contentWindow.print(); setTimeout(() => f.remove(), 60_000); }; document.body.append(f);
      }
    } catch (e) { setError(e); }
    setBusy(false);
  };
  return <><Button variant={number ? 'default' : 'outline'} onClick={go} disabled={busy || disabled}>{busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Download className="mr-1.5 h-4 w-4" />} {children}</Button>{error && <p role="alert" className="w-full text-sm text-red-600 dark:text-red-400">{error.message}</p>}</>;
}

function Editor({ start, maySign, reload }) {
  const [c, setC] = useState(() => withKeys({ title: start.title, intro: start.intro, clauses: start.clauses, worker_name: start.worker_name, details: start.details, signers: start.signers.map((s) => ({ ...s, key: crypto.randomUUID() })) }));
  const [paper, setPaper] = useState({ html: start.html, missing: start.missing }); const [status, setStatus] = useState('saved'); const [error, setError] = useState(null); const [ask, setAsk] = useState(null); const [tab, setTab] = useState('details'); const [view, setView] = useState('edit');
  const router = useRouter(); const saved = useLoad(maySign ? '/api/contracts/signatures' : null);
  const now = useRef(c); const version = useRef(start.version); const timer = useRef(null); const line = useRef(Promise.resolve()); const dirty = useRef(false);

  // One save at a time, always of the newest text.
  const save = useCallback(() => {
    clearTimeout(timer.current);
    line.current = line.current.catch(() => {}).then(async () => {
      if (!dirty.current) return;
      dirty.current = false; setStatus('saving');
      try { const r = await sendJson(`/api/contracts/${start.id}`, { ...now.current, version: version.current }, 'PATCH'); version.current = r.version; setPaper(r); setError(null); setStatus(dirty.current ? 'typing' : 'saved'); } catch (e) { dirty.current = true; setError(e); setStatus('problem'); throw e; }
    });
    return line.current;
  }, [start.id]);
  const change = (part) => { const next = { ...now.current, ...part }; now.current = next; setC(next); dirty.current = true; setStatus('typing'); clearTimeout(timer.current); timer.current = setTimeout(() => save().catch(() => {}), 700); };
  useEffect(() => {
    const stay = (e) => { if (dirty.current) e.preventDefault(); };
    window.addEventListener('beforeunload', stay);
    return () => { window.removeEventListener('beforeunload', stay); if (dirty.current) save().catch(() => {}); };
  }, [save]);

  const finish = async () => {
    try { await save(); } catch { return; }
    const blank = now.current.signers.filter((s) => s.how === 'blank').map((s) => s.role || s.name);
    const { missing } = await getJson(`/api/contracts/${start.id}`).then((r) => r.contract, () => paper);
    setAsk({
      title: 'Finish this paper?', warning: missing.length ? `Still empty, and printed as lines to fill in by hand: ${missing.join(', ')}.` : null,
      text: `It gets its number and QR code, and its text can no longer be changed. To change it later, make a new version.${blank.length ? ` To be signed by hand: ${blank.join(', ')}.` : ''}`, button: 'Finish',
      send: () => sendJson(`/api/contracts/${start.id}`, { action: 'finish', version: version.current }), done: (r) => { setTimeout(reload); return `Finished as ${r.number}`; },
    });
  };
  const signer = (i, part) => change({ signers: c.signers.map((s, n) => (n === i ? { ...s, ...part } : s)) });
  const tabs = [['details', 'Details'], ['text', 'Text'], ['sign', 'Signatures']];
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0"><h1 className="text-2xl font-bold text-foreground">{c.worker_name || 'No name yet'}</h1><p className="mt-1 text-sm text-muted-foreground">{c.title}, {start.kind.toLowerCase()}. <span role="status">{{ saved: 'Saved.', saving: 'Saving…', typing: 'Saving…', problem: 'Not saved.' }[status]}</span></p></div>
        <div className="flex flex-wrap gap-2">
          <Button variant="ghost" onClick={() => setAsk({ title: 'Delete this draft?', text: 'It was never finished, so nothing else is kept of it.', button: 'Delete', danger: true, send: () => sendJson(`/api/contracts/${start.id}`, null, 'DELETE'), done: () => { dirty.current = false; router.push('/app/contracts'); return 'Deleted'; } })}>Delete</Button>
          <DownloadButton id={start.id} before={save}>Draft PDF</DownloadButton>
          <Button onClick={finish}>Finish</Button>
        </div>
      </div>
      {error && <Problem error={error} retry={error.status === 409 ? reload : () => save().catch(() => {})} />}
      <div className="flex gap-2 lg:hidden">{[['edit', 'Write'], ['paper', 'See the paper']].map(([k, l]) => <Button key={k} size="sm" variant={view === k ? 'default' : 'outline'} aria-pressed={view === k} onClick={() => setView(k)}>{l}</Button>)}</div>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className={view === 'edit' ? '' : 'hidden lg:block'}>
          <div role="tablist" className="mb-4 flex gap-1 border-b border-border">{tabs.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`-mb-px border-b-2 px-4 py-2 text-sm ${tab === k ? 'border-blue-600 font-medium text-foreground dark:border-blue-400' : 'border-transparent text-muted-foreground hover:text-foreground'}`}>{l}</button>)}</div>
          {tab === 'details' && <Details c={c} paper={start.paper} missing={paper.missing} change={change} />}
          {tab === 'text' && <Words value={c} paper={start.paper} onChange={(v) => change({ title: v.title, intro: v.intro, clauses: v.clauses })} />}
          {tab === 'sign' && (
            <div className="space-y-4">
              {c.signers.map((s, i) => <Signer key={s.key} s={s} i={i} saved={saved.data?.signatures} maySign={maySign} set={(p) => signer(i, p)} remove={() => change({ signers: c.signers.filter((_, n) => n !== i) })} />)}
              <Button variant="outline" disabled={c.signers.length >= 12} onClick={() => change({ signers: [...c.signers, { role: '', name: '', title: '', how: 'blank', date: '', key: crypto.randomUUID() }] })}><Plus className="h-4 w-4 mr-1.5" /> Add a person</Button>
            </div>
          )}
        </div>
        <div className={`lg:sticky lg:top-20 ${view === 'paper' ? '' : 'hidden lg:block'}`}><Paper html={paper.html} title="The paper" /></div>
      </div>
      <Ask ask={ask} onClose={() => setAsk(null)} />
    </>
  );
}

function Details({ c, paper, missing, change }) {
  const set = (k, v) => change({ details: { ...c.details, [k]: v } }); const more = c.details.more ?? [];
  const setMore = (list) => set('more', list);
  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={label}>Worker’s name<input value={c.worker_name} maxLength={200} onChange={(e) => change({ worker_name: e.target.value })} className={input} /></label>
        {fieldsOf(paper).map((k) => {
          const [l, type, , hint] = FIELDS[k]; const v = c.details[k] ?? '';
          return (
            <label key={k} className={`${label} ${type === 'long' ? 'sm:col-span-2' : ''}`}>{l}
              {type === 'long' ? <textarea rows={5} maxLength={4000} value={v} onChange={(e) => set(k, e.target.value)} className={`${input} h-auto py-2`} />
                : type === 'every' ? <select value={v} onChange={(e) => set(k, e.target.value)} className={input}>{Object.entries(EVERY).map(([o, w]) => <option key={o} value={o}>{w[0].toUpperCase() + w.slice(1)}</option>)}</select>
                  : <input type={type} min={type === 'number' ? 0 : undefined} maxLength={300} value={v} onChange={(e) => set(k, e.target.value)} className={input} />}
              {hint && <span className="mt-1 block text-xs font-normal text-muted-foreground">{hint}</span>}
            </label>
          );
        })}
      </div>
      <div className="space-y-2">
        <h3 className="text-sm font-medium text-foreground">Other details</h3>
        {more.map((m, i) => (
          <div key={i} className="flex gap-2">
            <input value={m.label} maxLength={80} placeholder="Next of kin" aria-label="Name of the detail" onChange={(e) => setMore(more.map((x, n) => (n === i ? { ...x, label: e.target.value } : x)))} className={field} />
            <input value={m.value} maxLength={300} aria-label="Value" onChange={(e) => setMore(more.map((x, n) => (n === i ? { ...x, value: e.target.value } : x)))} className={field} />
            <Button variant="ghost" aria-label="Remove this detail" onClick={() => setMore(more.filter((_, n) => n !== i))}><Trash2 className="h-4 w-4" /></Button>
          </div>
        ))}
        <Button variant="outline" size="sm" onClick={() => setMore([...more, { label: '', value: '' }])}><Plus className="h-4 w-4 mr-1.5" /> Add a detail</Button>
      </div>
      {missing.length > 0 && <p className="text-sm text-muted-foreground">Printed as lines to fill in by hand, because they are empty: {missing.join(', ')}.</p>}
    </div>
  );
}

function Signer({ s, i, saved, maySign, set, remove }) {
  const pick = (x) => ({ saved: x.id, name: x.name, title: x.title });
  const how = (v) => set({ how: v, ...(v === 'saved' && saved?.length === 1 ? pick(saved[0]) : {}) });
  const name = `signer-${i}`;
  return (
    <Panel>
      <div className="space-y-4">
        <div className="flex items-end gap-2">
          <label className={`${label} flex-1`}>Signs as<input value={s.role} maxLength={80} list={`${name}-roles`} onChange={(e) => set({ role: e.target.value })} className={input} /><datalist id={`${name}-roles`}>{ROLES.map((r) => <option key={r} value={r} />)}</datalist></label>
          <Button variant="ghost" aria-label={`Remove: ${s.role || 'person'}`} onClick={remove}><Trash2 className="h-4 w-4" /></Button>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={label}>Name<input value={s.name} maxLength={120} onChange={(e) => set({ name: e.target.value })} className={input} /></label>
          <label className={label}>Title<input value={s.title} maxLength={120} onChange={(e) => set({ title: e.target.value })} className={input} /></label>
        </div>
        <fieldset>
          <legend className="text-sm font-medium text-foreground">Signature</legend>
          <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2 text-sm text-foreground">
            {[['blank', 'Leave blank, sign by hand'], ...(maySign || s.how === 'saved' ? [['saved', 'Use a saved signature']] : []), ['image', 'Sign here']].map(([k, l]) => <label key={k} className="flex items-center gap-2"><input type="radio" name={name} checked={s.how === k} onChange={() => how(k)} />{l}</label>)}
          </div>
        </fieldset>
        {s.how === 'saved' && maySign && saved && (saved.length ? <select value={s.saved ?? ''} aria-label="Saved signature" onChange={(e) => set(pick(saved.find((x) => x.id === e.target.value)))} className={field}><option value="" disabled>Choose</option>{saved.map((x) => <option key={x.id} value={x.id}>{x.name}{x.title ? `, ${x.title}` : ''}</option>)}</select>
          : <p className="text-sm text-muted-foreground">No signature is saved yet. Add one under Contracts, Signatures.</p>)}
        {s.how === 'image' && <Signature value={s.image} onChange={(image) => set({ image })} />}
        {s.how !== 'blank' && <label className={label}>Date of signing<input type="date" value={s.date} onChange={(e) => set({ date: e.target.value })} className={`${input} block sm:w-56`} /><span className="mt-1 block text-xs font-normal text-muted-foreground">Empty: the day the paper is finished.</span></label>}
      </div>
    </Panel>
  );
}

function Finished({ c, mayManage, reload }) {
  const [ask, setAsk] = useState(null); const [busy, setBusy] = useState(false); const [error, setError] = useState(null); const router = useRouter();
  const act = async (run) => { setBusy(true); setError(null); try { await run(); } catch (e) { setError(e); } setBusy(false); };
  const upload = (e) => {
    const file = e.target.files?.[0]; e.target.value = ''; if (!file) return;
    act(async () => {
      if (file.size > 4_000_000) throw new Error('The file is too big. At most 4 MB.');
      const res = await fetch(`/api/contracts/${c.id}/scan`, { method: 'POST', headers: { 'content-type': 'application/octet-stream', 'x-file-name': encodeURIComponent(file.name) }, body: file });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `The server answered ${res.status}`);
      reload();
    });
  };
  const valid = ['signing', 'signed', 'finished'].includes(c.state); const draft = c.state === 'writing';
  const decide = (approve) => setAsk({
    title: approve ? 'Approve this paper?' : 'Do not approve?', button: approve ? 'Approve' : 'Do not approve', danger: !approve, fields: approve ? [] : [{ name: 'reason', label: 'Reason', required: true }], body: (v) => v,
    send: async (_, v) => { await sendJson(`/api/documents/generated/${c.documentId}/approve`, { approve, reason: v.reason }); if (approve) await sendJson(`/api/documents/generated/${c.documentId}/issue`); }, done: 'Recorded',
  });
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0"><h1 className="text-2xl font-bold text-foreground">{c.worker_name}</h1><p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">{c.title}, {c.kind.toLowerCase()}{c.number && `, ${c.number}, ${day(c.at)}`} <Pill label={STATES[c.state][0]} tone={STATES[c.state][1]} /></p></div>
        <div className="flex flex-wrap gap-2">
          {mayManage && c.state === 'approval' && <><Button onClick={() => decide(true)}>Approve</Button><Button variant="outline" onClick={() => decide(false)}>Do not approve</Button></>}
          {mayManage && !draft && !['cancelled', 'replaced', 'rejected'].includes(c.state) && <Button variant="ghost" onClick={() => setAsk({ title: 'Cancel this paper?', text: 'Whoever scans its QR code then sees that it is no longer valid. It stays on record.', button: 'Cancel the paper', danger: true, fields: [{ name: 'reason', label: 'Reason', required: true, maxLength: 1000 }], body: (v) => ({ action: 'cancel', reason: v.reason }), send: (_, b) => sendJson(`/api/contracts/${c.id}`, b), done: 'Cancelled' })}>Cancel it</Button>}
          {mayManage && !draft && c.state !== 'replaced' && <Button variant="outline" disabled={busy} onClick={() => act(async () => router.push(`/app/contracts/${(await sendJson(`/api/contracts/${c.id}`, { action: 'new_version' })).id}`))}>New version</Button>}
          <DownloadButton id={c.id} number={c.number}>PDF</DownloadButton>
        </div>
      </div>
      {error && <Problem error={error} />}
      {c.state === 'cancelled' && c.reason && <Problem error={{ message: `Cancelled: ${c.reason}` }} />}
      {c.state === 'replaced' && c.next && <p className="text-sm text-muted-foreground">There is a newer version. <Link href={`/app/contracts/${c.next}`} className={link}>Open it</Link></p>}
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_20rem]">
        <Paper html={c.html} title="The paper" />
        {!draft && (
          <div className="space-y-5">
            <Panel title="Signatures">
              {c.signatures.length ? <ul className="space-y-3 text-sm">{c.signatures.map((s, i) => <li key={i} className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="text-foreground">{s.party_name}</p>{s.party_role !== s.party_name && <p className="text-muted-foreground">{s.party_role}</p>}</div><Pill label={s.status === 'signed' ? 'Signed' : 'By hand'} tone={s.status === 'signed' ? 'good' : 'warn'} /></li>)}</ul> : <p className="text-sm text-muted-foreground">This paper has no places for signatures.</p>}
            </Panel>
            {(valid || c.scans.length > 0) && (
              <Panel title="Signed copy" note={c.scans.length ? null : 'After it was signed by hand, scan it and keep it here.'}>
                <ul className="space-y-2 text-sm">{c.scans.map((s) => <li key={s.id}><a href={`/api/contracts/${c.id}/scan?file=${s.id}`} className={`${link} break-all`}>{s.name}</a><span className="block text-xs text-muted-foreground">{when(s.uploaded_at)}</span></li>)}</ul>
                {mayManage && valid && <label className={`mt-3 inline-flex h-10 cursor-pointer items-center rounded-md border border-input bg-background px-4 text-sm text-foreground focus-within:ring-2 focus-within:ring-ring hover:bg-muted ${busy ? 'pointer-events-none opacity-50' : ''}`}>{busy ? 'Saving…' : 'Add the signed copy'}<input type="file" accept="application/pdf,image/png,image/jpeg" onChange={upload} className="sr-only" /></label>}
              </Panel>
            )}
            <Panel title="Check page"><p className="text-sm text-muted-foreground">The QR code on the paper opens this page, which shows if the paper is real and still valid.</p><a href={c.check} target="_blank" rel="noopener noreferrer" className={`${link} mt-2 inline-block text-sm`}>Open the check page</a></Panel>
          </div>
        )}
      </div>
      <Ask ask={ask} onClose={() => setAsk(null)} onDone={reload} />
    </>
  );
}
