'use client';
/** Jeton's own SMS: write one, see what was sent, and set up who sends it. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Ask, field, getJson, Head, Loaded, num, Panel, Pill, Problem, Rows, sendJson, useLoad, when } from '@/components/drais-control/kit';
import { MAX_PEOPLE, MAX_TEXT, parts, PROVIDERS, readPeople, typedNumbers } from '@/lib/sms/rules';
import { toE164Ug } from '@/lib/phone-ug';

const link = 'font-medium text-blue-600 underline-offset-2 hover:underline dark:text-blue-400';

export default function SmsPage() {
  const load = useLoad('/api/sms'); const [tab, setTab] = useState(null); const d = load.data;
  const tabs = d ? [...(d.maySend ? [['write', 'Write']] : []), ['sent', 'Sent'], ...(d.mayManage ? [['providers', 'Providers']] : [])] : [];
  const now = tab ?? (d && !d.main && d.mayManage ? 'providers' : tabs[0]?.[0]);
  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6">
      <Head title="SMS" note={d?.main ? `Sent through ${d.main.name}${d.main.balance == null ? '' : `, balance ${d.main.currency ?? ''} ${num(d.main.balance)}${d.main.currency ? '' : ' credits'}`}.` : null} load={load} />
      {d && !d.main && <Problem error={{ message: d.mayManage ? 'No SMS can be sent yet. Add a provider, send a test, then make it the main one.' : 'No SMS can be sent yet. Somebody who manages SMS has to set up a provider.' }} />}
      {d?.main?.problem && <Problem error={{ message: `${d.main.name}: ${d.main.problem}` }} />}
      {tabs.length > 1 && <div role="tablist" className="flex gap-1 border-b border-border">{tabs.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={now === k} onClick={() => setTab(k)} className={`-mb-px border-b-2 px-4 py-2 text-sm ${now === k ? 'border-blue-600 font-medium text-foreground dark:border-blue-400' : 'border-transparent text-muted-foreground hover:text-foreground'}`}>{l}</button>)}</div>}
      <Loaded load={load}>{() => (now === 'write' ? <Write ready={!!d.main} onSent={() => { load.reload(); setTab('sent'); }} /> : now === 'providers' ? <Providers onChange={load.reload} /> : <Sent load={load} />)}</Loaded>
    </div>
  );
}

function Write({ ready, onSent }) {
  const book = useLoad('/api/sms?contacts=1');
  const [text, setText] = useState(''); const [numbers, setNumbers] = useState(''); const [chosen, setChosen] = useState(() => new Set()); const [find, setFind] = useState(''); const [ask, setAsk] = useState(null);
  const id = useRef(null);
  const groups = book.data ? [['Staff', book.data.staff], ['Clients', book.data.clients]] : [];
  const all = groups.flatMap(([, g]) => g);
  const { good, bad } = useMemo(() => readPeople([...all.filter((c) => chosen.has(c.id)), ...typedNumbers(numbers)]), [book.data, chosen, numbers]); // eslint-disable-line react-hooks/exhaustive-deps
  const sms = parts(text.trim());
  const flip = (ids, on) => setChosen((s) => { const n = new Set(s); ids.forEach((i) => (on ? n.add(i) : n.delete(i))); return n; });
  const send = () => {
    id.current ??= crypto.randomUUID();
    setAsk({
      title: 'Send this SMS?', text: `To ${num(good.length)} ${good.length === 1 ? 'person' : 'people'}, ${num(good.length * sms)} SMS in all. This uses your SMS balance.`, button: 'Send',
      send: () => sendJson('/api/sms', { id: id.current, text, numbers, contacts: [...chosen] }), done: 'Sending started',
    });
  };
  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <Panel title="Message">
        <div className="space-y-4">
          <label className="block text-sm font-medium text-foreground">Text<textarea rows={6} maxLength={MAX_TEXT} value={text} onChange={(e) => setText(e.target.value)} className={`${field} mt-1 h-auto py-2 font-normal`} />
            <span className="mt-1 block text-xs font-normal text-muted-foreground">{sms ? `${num([...text.trim()].length)} characters, ${sms} SMS for each person` : `At most ${MAX_TEXT} characters.`}</span></label>
          <label className="block text-sm font-medium text-foreground">Other numbers<textarea rows={3} value={numbers} onChange={(e) => setNumbers(e.target.value)} placeholder="0741 000 000, 0752 000 000" className={`${field} mt-1 h-auto py-2 font-normal`} />
            {bad.length > 0 && <span className="mt-1 block text-xs font-normal text-red-600 dark:text-red-400">Not a Ugandan mobile number: {bad.slice(0, 4).join(', ')}</span>}</label>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">{num(good.length)} {good.length === 1 ? 'person' : 'people'} chosen{good.length > MAX_PEOPLE ? `, at most ${MAX_PEOPLE} at a time` : ''}</p>
            <Button disabled={!ready || !sms || !good.length || good.length > MAX_PEOPLE || bad.length > 0} onClick={send}>Send</Button>
          </div>
        </div>
      </Panel>
      <Panel title="People" flush actions={all.length > 8 && <input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Search" aria-label="Search people" className={`${field} sm:w-44`} />}>
        <Loaded load={book}>{() => (!all.length ? <p className="px-5 pb-5 text-sm text-muted-foreground">No staff or clients with a phone number.</p> : (
          <div className="max-h-[28rem] overflow-y-auto border-t border-border">
            {groups.map(([label, g]) => {
              const shown = g.filter((c) => c.name.toLowerCase().includes(find.trim().toLowerCase())); const can = shown.filter((c) => toE164Ug(c.phone)).map((c) => c.id); const allOn = can.length > 0 && can.every((i) => chosen.has(i));
              return shown.length > 0 && (
                <fieldset key={label}>
                  <legend className="sr-only">{label}</legend>
                  <label className="sticky top-0 flex items-center gap-3 border-b border-border bg-muted px-5 py-2 text-sm font-medium text-foreground"><input type="checkbox" className="h-4 w-4" checked={allOn} disabled={!can.length} onChange={(e) => flip(can, e.target.checked)} />{label} ({num(shown.length)})</label>
                  {shown.map((c) => { const ok = toE164Ug(c.phone); return (
                    <label key={c.id} className={`flex items-center gap-3 border-b border-border px-5 py-2.5 text-sm ${ok ? 'text-foreground' : 'text-muted-foreground'}`}><input type="checkbox" className="h-4 w-4 shrink-0" disabled={!ok} checked={chosen.has(c.id)} onChange={(e) => flip([c.id], e.target.checked)} /><span className="min-w-0 flex-1 break-words">{c.name}</span><span className="shrink-0 text-muted-foreground">{ok ? c.phone : 'Number not usable'}</span></label>); })}
                </fieldset>);
            })}
          </div>))}</Loaded>
      </Panel>
      <Ask ask={ask} onClose={() => setAsk(null)} onDone={(r) => { if (r) onSent(); }} />
    </div>
  );
}

const STATE = { waiting: ['Waiting', 'warn'], sending: ['Sending', 'warn'], accepted: ['Sent', 'good'], delivered: ['Delivered', 'good'], failed: ['Failed', 'bad'], unclear: ['Not clear', 'warn'], stopped: ['Stopped', 'plain'] };
const sum = (b) => [[b.sent - b.delivered, 'sent'], [b.delivered, 'delivered'], [b.failed, 'failed'], [b.unclear, 'not clear'], [b.stopped, 'stopped'], [b.waiting, 'waiting']].filter(([n]) => n > 0).map(([n, l]) => `${num(n)} ${l}`).join(', ');

function Sent({ load }) {
  const { sent, maySend } = load.data; const [open, setOpen] = useState(null); const [going, setGoing] = useState(null); const [problem, setProblem] = useState(null);
  const alive = useRef(true); useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  // Goes on until nothing of it waits. Leaving the page is fine: what is left waits, and "Go on" starts it again.
  const go = async (id) => {
    setGoing(id); setProblem(null);
    try {
      for (let quiet = 0; alive.current && quiet < 40;) {
        const r = await sendJson('/api/sms', { id, action: 'continue' });
        load.reload();
        if (r.error) throw new Error(r.error);
        if (!r.left) break;
        quiet = r.wait ? quiet + 1 : 0;
        await new Promise((done) => setTimeout(done, (r.wait ?? 2) * 1000));
      }
    } catch (e) { if (alive.current) setProblem(e); }
    if (alive.current) setGoing(null);
  };
  const first = sent[0]; const started = useRef(null);
  useEffect(() => { if (maySend && first?.waiting > 0 && Date.now() - new Date(first.at) < 600_000 && started.current !== first.id) { started.current = first.id; go(first.id); } }, [first?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const stop = async (id) => { try { await sendJson('/api/sms', { id, action: 'stop' }); } catch (e) { setProblem(e); } load.reload(); };
  return (
    <>
      {problem && <Problem error={problem} />}
      {open && <People batch={open} onClose={() => setOpen(null)} />}
      <Panel flush title="Sent" note="The last 60 messages. “Delivered” is only known when the provider reports it.">
        <Rows rows={sent} id={(b) => b.id} empty="Nothing was sent yet." cols={[
          { label: 'Message', cell: (b) => <button type="button" className={`${link} line-clamp-2 text-left`} onClick={() => setOpen(b)}>{b.text}</button> },
          { label: 'To', cell: (b) => (b.people === 1 ? b.first : `${num(b.people)} people`) },
          { label: 'Result', cell: (b) => sum(b) },
          { label: 'Who', cell: (b) => b.by?.split('@')[0] ?? '–' },
          { label: 'When', cell: (b) => <span className="whitespace-nowrap">{when(b.at)}</span> },
          { label: '', right: true, cell: (b) => (maySend && b.waiting > 0 ? <div className="flex justify-end gap-2">{going === b.id ? null : <Button size="sm" variant="outline" disabled={!!going} onClick={() => go(b.id)}>Go on</Button>}<Button size="sm" variant="outline" onClick={() => stop(b.id)}>Stop</Button></div> : null) },
        ]} />
      </Panel>
    </>
  );
}

function People({ batch, onClose }) {
  const load = useLoad(`/api/sms?batch=${batch.id}`); const at = useRef(null);
  useEffect(() => { at.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, [batch.id]);
  return (
    <div ref={at}><Panel flush title="Who it went to" actions={<Button size="sm" variant="outline" onClick={onClose}>Close</Button>}>
      <p className="whitespace-pre-wrap break-words px-5 pb-4 text-sm text-foreground">{batch.text}</p>
      <Loaded load={load}>{(d) => <Rows rows={d.people} id={(p) => p.phone} empty="Nobody." cols={[
        { label: 'Person', cell: (p) => p.name ?? p.phone }, { label: 'Number', cell: (p) => (p.name ? p.phone : '–') },
        { label: 'Result', cell: (p) => <><Pill label={STATE[p.status][0]} tone={STATE[p.status][1]} />{p.error && <span className="mt-1 block max-w-sm break-words text-xs text-muted-foreground">{p.error}</span>}</> },
        { label: 'Through', cell: (p) => p.provider ?? '–' }, { label: 'Cost', right: true, cell: (p) => p.cost ?? '–' },
      ]} />}</Loaded>
    </Panel></div>
  );
}

function Providers({ onChange }) {
  const load = useLoad('/api/sms/providers'); const [ask, setAsk] = useState(null);
  const done = () => { load.reload(); onChange(); };
  const edit = (type, p) => setAsk({
    title: PROVIDERS[type].name, text: 'The login is checked with the provider, then kept encrypted.', button: 'Save', done: 'Saved',
    fields: PROVIDERS[type].fields.map((f) => ({ name: f.key, label: f.label, type: f.options ? 'select' : f.secret ? 'password' : f.number ? 'number' : 'text', options: f.options, maxLength: f.max, min: f.number ? 1 : undefined, max: f.number ? 1000 : undefined, value: f.secret ? '' : p?.config[f.key] ?? f.options?.[0][0] ?? '', help: f.secret && p?.config[f.key] ? 'Saved. Leave empty to keep it.' : f.number ? `Empty: ${PROVIDERS[type].rate}.` : f.help })),
    send: (_, body) => sendJson('/api/sms/providers', body), body: (v) => ({ type, config: v }),
  });
  const act = (p, action, o) => setAsk({ title: o.title, text: o.text, button: o.button, danger: o.danger, fields: o.fields, done: o.done, body: (v) => ({ action, ...o.more?.(v) }), send: (_, body) => (action === 'remove' ? sendJson(`/api/sms/providers/${p.id}`, {}, 'DELETE') : sendJson(`/api/sms/providers/${p.id}`, body)) });
  const test = (p) => { const id = crypto.randomUUID(); act(p, 'test', { title: `Test ${p.name}`, text: 'Sends one real SMS and uses your balance with the provider.', button: 'Send test', fields: [{ name: 'phone', label: 'Your phone number', type: 'tel', required: true }], more: (v) => ({ id, phone: v.phone }), done: (r) => <p>{p.name} accepted the message{r.cost ? `. Cost: ${r.cost}` : ''}. Check your phone.</p> }); };
  return (
    <Loaded load={load}>{(d) => (
      <div className="space-y-6">
        {d.keyMissing && <Problem error={{ message: d.keyMissing }} />}
        {d.providers.map((p) => (
          <Panel key={p.id} title={p.name} note={p.balance == null ? null : `Balance ${p.currency ?? ''} ${num(p.balance)}${p.currency ? '' : ' credits'}, checked ${when(p.balanceAt)}`} actions={<>{p.role && <Pill label={p.role === 'main' ? 'Main' : 'Backup'} tone="good" />}{!p.tested && <Pill label="Not tested yet" tone="warn" />}</>}>
            <div className="space-y-4">
              {p.problem && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{p.problem}</p>}
              {p.role === 'backup' && <p className="text-sm text-muted-foreground">Sends a message only when the main provider refuses it.</p>}
              {p.reports && <p className="text-sm text-muted-foreground">To see what was delivered, paste this address in EgoSMS under Settings, API Settings:<code className="mt-1 block break-all rounded bg-muted p-2 text-xs text-foreground">{window.location.origin}{p.reports}</code></p>}
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => edit(p.type, p)}>Change</Button>
                <Button size="sm" variant="outline" onClick={() => act(p, 'check', { title: `Check ${p.name}`, text: 'Asks the provider whether the login works. No SMS is sent.', button: 'Check', done: (r) => (r.balance ? `The login works. Balance ${r.balance.currency ?? ''} ${num(r.balance.amount)}` : 'This provider has no check. Send a test SMS.') })}>Check login</Button>
                <Button size="sm" variant="outline" onClick={() => test(p)}>Send test</Button>
                {p.tested && p.role !== 'main' && <Button size="sm" variant="outline" onClick={() => act(p, 'main', { title: 'Main provider', text: `All of Jeton’s SMS will go through ${p.name}.`, button: 'Make main', done: 'Saved' })}>Make main</Button>}
                {p.tested && !p.role && <Button size="sm" variant="outline" onClick={() => act(p, 'backup', { title: 'Backup provider', text: `${p.name} will send a message only when the main provider refuses it.`, button: 'Make backup', done: 'Saved' })}>Make backup</Button>}
                {p.role === 'backup' && <Button size="sm" variant="outline" onClick={() => act(p, 'none', { title: 'Stop using as backup', text: p.name, button: 'Stop using', done: 'Saved' })}>Stop as backup</Button>}
                {p.role !== 'main' && <Button size="sm" variant="ghost" onClick={() => act(p, 'remove', { title: `Remove ${p.name}`, text: 'Its login is deleted from Jeton. What it sent stays in the list.', button: 'Remove', danger: true, done: 'Removed' })}>Remove</Button>}
              </div>
            </div>
          </Panel>
        ))}
        {!d.keyMissing && Object.keys(PROVIDERS).some((t) => !d.providers.some((p) => p.type === t)) && (
          <Panel title="Add a provider" note="The same companies DRAIS can use. Jeton keeps its own login, so DRAIS is not touched.">
            <div className="flex flex-wrap gap-2">{Object.entries(PROVIDERS).filter(([t]) => !d.providers.some((p) => p.type === t)).map(([t, p]) => <Button key={t} variant="outline" onClick={() => edit(t, null)}>{p.name}</Button>)}</div>
          </Panel>)}
        <Ask ask={ask} onClose={() => setAsk(null)} onDone={done} />
      </div>
    )}</Loaded>
  );
}
