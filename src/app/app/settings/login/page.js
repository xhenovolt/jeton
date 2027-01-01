'use client';

/** Settings, Login page: how it looks and what it wishes people, with a preview of any day. */
import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import LoginFrame from '@/components/auth/LoginFrame';
import { field, Loaded, Panel, sendJson, useLoad } from '@/components/drais-control/kit';
import { kampalaToday, occasions } from '@/lib/look/greetings';
import { DEFAULT_LOGIN, LOGIN_CHOICES } from '@/lib/look/login';

const short = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const Field = ({ label, children }) => <label className="block space-y-1.5 text-sm font-medium text-foreground"><span>{label}</span>{children}</label>;
/** Looks like the form but is only a picture of it. */
const FakeForm = () => (
  <div aria-hidden className="space-y-4">{['Email Address', 'Password'].map((l) => <div key={l}><p className="mb-1.5 text-sm font-medium text-foreground">{l}</p><div className="h-10 rounded-lg border border-border bg-background" /></div>)}
    <div className="rounded-lg bg-primary py-2.5 text-center text-sm font-medium text-primary-foreground">Sign In</div></div>
);

function Editor({ saved }) {
  const [d, setD] = useState(saved); const [kept, setKept] = useState(saved); const [date, setDate] = useState(kampalaToday()); const [note, setNote] = useState(null); const [busy, setBusy] = useState(false);
  const set = (k, v) => { setD((x) => ({ ...x, [k]: v })); setNote(null); }; const g = d.greetings; const setG = (k, v) => set('greetings', { ...g, [k]: v });
  const changed = JSON.stringify(d) !== JSON.stringify(kept); const year = Number(date.slice(0, 4)) || new Date().getFullYear(); const days = useMemo(() => occasions(year), [year]);
  const own = (i, k, v) => setG('custom', g.custom.map((c, n) => (n === i ? { ...c, [k]: v } : c)));
  useEffect(() => { if (!changed) return; const warn = (e) => e.preventDefault(); window.addEventListener('beforeunload', warn); return () => window.removeEventListener('beforeunload', warn); }, [changed]);
  const save = async () => {
    const bad = g.custom.find((c) => !c.title.trim() || !c.from || !c.to || c.from > c.to);
    if (bad) return setNote({ bad: true, text: 'Each message of your own needs words, a first day and a last day that is not earlier.' });
    setBusy(true);
    setNote(await sendJson('/api/settings/appearance', { login: d }, 'PUT').then((a) => { setD(a.login); setKept(a.login); return { text: 'Saved. The login page shows it within a minute.' }; }).catch((e) => ({ bad: true, text: e.message })));
    setBusy(false);
  };
  return (
    <div className="grid gap-6 xl:grid-cols-[26rem_1fr]">
      <div className="order-2 space-y-6 xl:order-1">
        <Panel title="Design">
          <div className="grid gap-4 sm:grid-cols-2">
            {['layout', 'background'].map((k) => <Field key={k} label={k === 'layout' ? 'Layout' : 'Background'}><select className={field} value={d[k]} disabled={k === 'background' && d.layout === 'split'} onChange={(e) => set(k, e.target.value)}>{Object.entries(LOGIN_CHOICES[k]).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>)}
            {(d.background === 'colours' || d.layout === 'split') && ['from', 'to'].map((k) => <Field key={k} label={k === 'from' ? 'First colour' : 'Second colour'}><input type="color" className="h-10 w-full cursor-pointer rounded-lg border border-border bg-transparent" value={d[k]} onChange={(e) => set(k, e.target.value)} /></Field>)}
            {[['headline', 'Heading on a normal day', 80], ['subtext', 'Line under it', 200], ['footer', 'Line at the bottom', 200]].map(([k, l, max]) => <div key={k} className="sm:col-span-2"><Field label={l}><input className={field} maxLength={max} value={d[k]} onChange={(e) => set(k, e.target.value)} /></Field></div>)}
          </div>
        </Panel>
        <Panel title="Greetings" note="On these days the greeting takes the place of the normal heading.">
          <div className="space-y-3 text-sm text-foreground">
            <label className="flex items-center gap-3"><input type="checkbox" className="h-4 w-4" checked={g.on} onChange={(e) => setG('on', e.target.checked)} />Greet people on holidays</label>
            <label className="flex items-center gap-3"><input type="checkbox" className="h-4 w-4" checked={g.animate} onChange={(e) => setG('animate', e.target.checked)} />Small moving decorations</label>
            {g.on && <ul className="divide-y divide-border border-t border-border">{days.map((o) => (
              <li key={`${o.id}-${o.from}`} className="flex items-center gap-3 py-2">
                <input type="checkbox" className="h-4 w-4 shrink-0" aria-label={o.name} checked={!g.off.includes(o.id)} onChange={(e) => setG('off', e.target.checked ? g.off.filter((x) => x !== o.id) : [...g.off, o.id])} />
                <span className="min-w-0 flex-1">{o.name}<span className="block text-xs text-muted-foreground">{o.from === o.to ? short(o.from) : `${short(o.from)} to ${short(o.to)}`}{['eidFitr', 'eidAdha', 'ramadan'].includes(o.id) ? ', expected: the moon decides' : ''}</span></span>
                <Button type="button" size="sm" variant="ghost" onClick={() => setDate(o.from)}>Preview</Button></li>))}</ul>}
          </div>
        </Panel>
        <Panel title="Your own messages" note="Shown before any holiday, between the two days.">
          <div className="space-y-4">{g.custom.map((c, i) => (
            <div key={i} className="grid grid-cols-2 gap-2 rounded-lg border border-border p-3">
              <div className="col-span-2"><Field label="Message"><input className={field} maxLength={80} value={c.title} onChange={(e) => own(i, 'title', e.target.value)} placeholder="Jeton turns two today!" /></Field></div>
              <div className="col-span-2"><Field label="Smaller line"><input className={field} maxLength={200} value={c.text} onChange={(e) => own(i, 'text', e.target.value)} /></Field></div>
              <Field label="First day"><input type="date" className={field} value={c.from} onChange={(e) => own(i, 'from', e.target.value)} /></Field><Field label="Last day"><input type="date" className={field} value={c.to} onChange={(e) => own(i, 'to', e.target.value)} /></Field>
              <Button type="button" size="sm" variant="outline" className="col-span-2" onClick={() => setG('custom', g.custom.filter((_, n) => n !== i))}>Remove this message</Button>
            </div>))}
            <Button type="button" variant="outline" disabled={g.custom.length >= 20} onClick={() => setG('custom', [...g.custom, { title: '', text: '', from: kampalaToday(), to: kampalaToday() }])}>Add a message</Button></div>
        </Panel>
      </div>
      <div className="order-1 space-y-4 xl:order-2 xl:sticky xl:top-20 xl:self-start">
        <div className="flex flex-wrap items-end gap-3"><Field label="Preview this day"><input type="date" className={field} value={date} onChange={(e) => setDate(e.target.value || kampalaToday())} /></Field>
          <Button className="sm:ml-auto" variant="outline" disabled={busy} onClick={() => { setD(DEFAULT_LOGIN); setNote(null); }}>Back to normal</Button><Button disabled={busy || !changed} onClick={save}>{busy ? 'Saving…' : 'Save'}</Button></div>
        {note ? <p role={note.bad ? 'alert' : 'status'} className={`text-sm ${note.bad ? 'text-red-600 dark:text-red-400' : 'text-foreground'}`}>{note.text}</p> : changed && <p className="text-sm text-muted-foreground">Not saved yet.</p>}
        <div className="overflow-hidden rounded-xl border border-border" inert><LoginFrame preview design={d} date={date}><FakeForm /></LoginFrame></div>
      </div>
    </div>
  );
}

export default function LoginPageSettings() {
  const load = useLoad('/api/settings/appearance');
  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6">
      <div><h1 className="text-2xl font-bold text-foreground">Login page</h1><p className="mt-1 text-sm text-muted-foreground">How the page looks where people sign in, and what it wishes them. Signing in itself does not change.</p></div>
      <Loaded load={load}>{(a) => <Editor saved={a.login} />}</Loaded>
    </div>
  );
}
