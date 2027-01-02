'use client';
/** Who changed what: the values before and after. */
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Loaded, Panel, Pick, Pill, getJson, useLoad, words } from '@/components/drais-control/kit';

const URL = '/api/admin/change-history'; const WHAT = { added: ['Added', 'good'], changed: ['Changed', 'warn'], removed: ['Removed', 'bad'] };
const time = (d) => new Date(d).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const ISO = /^\d{4}-\d\d-\d\dT\d\d:\d\d/;
const say = (v) => { if (v == null || v === '') return 'empty'; if (v === true) return 'yes'; if (v === false) return 'no'; if (Array.isArray(v)) return v.length ? v.map(say).join(', ') : 'nothing'; if (typeof v === 'object') return Object.entries(v).map(([k, x]) => `${words(k.replace(/([A-Z])/g, ' $1').toLowerCase())}: ${say(x)}`).join('; '); return typeof v === 'string' && ISO.test(v) ? time(v) : String(v); };
const field = (k) => words(k.replace(/_id$/, ''));

function Fields({ r }) {
  const [all, setAll] = useState(false); const list = all ? r.fields : r.fields.slice(0, r.what === 'changed' ? 6 : 3);
  return (<>
    <dl className="mt-2 space-y-1 text-sm">{list.map((f) => (
      <div key={f.k} className="break-words"><dt className="inline text-muted-foreground">{f.k === 'value' ? 'Settings' : field(f.k)}: </dt>
        <dd className="inline text-foreground">{f.hidden ? 'changed, you have no right to see pay' : r.what === 'changed' ? (f.before === 'hidden' || f.after === 'hidden' ? 'changed, not shown' : <><span className="text-muted-foreground line-through decoration-1">{say(f.before)}</span> <span aria-label="became">→</span> {say(f.after)}</>) : say(r.what === 'added' ? f.after : f.before)}</dd></div>))}</dl>
    {r.fields.length > list.length && <button type="button" onClick={() => setAll(true)} className="mt-1 text-sm font-medium text-primary underline-offset-2 hover:underline">Show all {r.fields.length}</button>}
  </>);
}

export default function Changes() {
  const [tbl, setTbl] = useState(''); const [who, setWho] = useState(''); const [row, setRow] = useState(null); const [more, setMore] = useState({ list: [], more: false }); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const at = `${URL}?${new URLSearchParams({ ...(tbl && { tbl }), ...(who && { who }), ...(row && { row: row.row }) })}`; const load = useLoad(at);
  useEffect(() => { setMore({ list: [], more: !!load.data?.more }); setError(''); }, [load.data]);
  const older = async (last) => { setBusy(true); setError(''); try { const d = await getJson(`${at}&before=${last}`); setMore((m) => ({ list: [...m.list, ...d.list], more: d.more })); } catch (e) { setError(e.message); } setBusy(false); };
  const change = (set) => (v) => { setRow(null); set(v); };
  return (
    <div className="space-y-4">
      <Loaded load={load}>{(d) => { const list = [...d.list, ...more.list]; return (<>
        <div className="flex flex-wrap items-center gap-3">
          {row ? <><p className="text-sm text-foreground">Everything that happened to <span className="font-medium">{row.label}{row.name ? `, ${row.name}` : ''}</span></p><Button size="sm" variant="outline" onClick={() => { setRow(null); setTbl(''); }}>Show everything</Button></>
            : <><Pick label="Kind of record" value={tbl} onChange={change(setTbl)} options={[['', 'Every kind of record'], ...d.tables.map((t) => [t.value, t.label])]} /><Pick label="Person" value={who} onChange={change(setWho)} options={[['', 'Everybody'], ...d.people.map((p) => [p.value, p.label]), ['none', 'Jeton itself']]} /></>}
        </div>
        <Panel flush>{!list.length ? <p className="px-5 py-10 text-center text-sm text-muted-foreground">Nothing has been changed yet since Jeton started writing this down.</p> : <ul className="divide-y divide-border">{list.map((r) => (
          <li key={r.id} className="px-5 py-4">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1"><Pill label={WHAT[r.what][0]} tone={WHAT[r.what][1]} /><p className="min-w-0 break-words text-sm font-medium text-foreground">{r.label}{r.name ? `: ${r.name}` : ''}</p>
              {!row && r.row && <button type="button" onClick={() => { setTbl(r.tbl); setWho(''); setRow(r); }} className="text-sm text-primary underline-offset-2 hover:underline">History</button>}</div>
            <p className="mt-1 text-xs text-muted-foreground">{r.by ?? 'Jeton itself'}, {time(r.at)}{r.ip ? `, from ${r.ip}` : ''}</p>
            <Fields r={r} />
          </li>))}</ul>}</Panel>
        {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
        {more.more && <Button variant="outline" disabled={busy} onClick={() => older(list.at(-1).id)}>{busy ? 'Loading' : 'Show older'}</Button>}
      </>); }}</Loaded>
    </div>
  );
}
