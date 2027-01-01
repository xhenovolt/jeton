'use client';
/** Sending salaries through MarzPay: what will be sent, and what became of it. */
import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Loader2 } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import { Button } from '@/components/ui/button';
import { field, Panel, Pill, Rows, sendJson, when } from '@/components/drais-control/kit';
import { label, money } from '@/components/payroll/parts';

const URL = '/api/payroll/sends';
const STATE = { queued: ['Waiting', 'plain'], asked: ['On its way', 'warn'], sent: ['On its way', 'warn'], review: ['Needs checking', 'bad'], done: ['Arrived', 'good'], failed: ['Not sent', 'bad'], cancelled: ['Taken back', 'plain'], undone: ['Undone', 'plain'] };
const Warn = ({ children }) => <div className="mt-1 flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-300"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /><span>{children}</span></div>;

export function SendDialog({ run, ids, wallets, onClose, onStarted }) {
  const [wallet, setWallet] = useState(wallets[0].id); const [plan, setPlan] = useState(null); const [password, setPassword] = useState(''); const [busy, setBusy] = useState('plan'); const [error, setError] = useState(null); const turn = useRef(0);
  const look = async (w, names = false) => {
    const me = ++turn.current; setBusy(names ? 'names' : 'plan'); setError(null); if (!names) setPlan(null);
    try { const p = await sendJson(URL, { action: 'plan', run, ids, wallet: w, names }); if (me === turn.current) setPlan(p); } catch (e) { if (me === turn.current) setError(e); }
    if (me === turn.current) setBusy(null);
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { look(wallet); return () => { turn.current++; }; }, []);
  const good = plan?.people.filter((p) => p.to) ?? []; const sum = (k) => good.reduce((n, p) => n + p[k], 0); const total = sum('amount') + sum('charge'); const short = plan?.balance != null && plan.balance < total; const phones = good.some((p) => p.to.way === 'mobile' && !p.owner);
  const go = async (e) => {
    e.preventDefault(); setBusy('send'); setError(null);
    try { await sendJson(URL, { action: 'start', run, wallet, password, people: good.map((p) => ({ id: p.id, key: p.key, amount: p.amount })) }); onStarted(); } catch (x) { setError(x); setBusy(null); if (x.unsure) onStarted(); }
  };
  return (
    <Modal isOpen onClose={busy === 'send' ? () => {} : onClose} title="Send through MarzPay" size="lg">
      <form onSubmit={go} className="space-y-5">
        {wallets.length > 1 && <label className={label}>From the wallet<select value={wallet} disabled={!!busy} onChange={(e) => { setWallet(e.target.value); look(e.target.value); }} className={`${field} mt-1 font-normal`}>{wallets.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select></label>}
        {busy === 'plan' && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Checking numbers, charges and the wallet</p>}
        {plan && <>
          <ul className="max-h-72 divide-y divide-border overflow-y-auto rounded-lg border border-border">{plan.people.map((p) => (
            <li key={p.id} className="flex justify-between gap-4 px-3 py-2.5 text-sm"><div className="min-w-0">
              <div className="font-medium text-foreground">{p.name}</div>
              {p.to ? <div className="text-xs text-muted-foreground">{p.to.place} {p.to.number}{p.owner && `, ${p.owner}`}</div> : <div className="text-xs text-red-600 dark:text-red-400">{p.problem}. Left out.</div>}
              {p.to && p.otherName && <Warn>The name there is different. Check that it is the right person.</Warn>}{p.to && p.changed && <Warn>Changed after approval. It was {p.changed}.</Warn>}{p.twin && <Warn>The same as for {p.twin}.</Warn>}
            </div><div className={`shrink-0 text-right ${p.to ? 'text-foreground' : 'text-muted-foreground line-through'}`}>{money(p.amount)}</div></li>))}</ul>
          {phones && <div className="flex flex-wrap items-center gap-3"><Button type="button" size="sm" variant="outline" disabled={!!busy} onClick={() => look(wallet, true)}>{busy === 'names' ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Check names on the phone numbers'}</Button><span className="text-xs text-muted-foreground">MarzPay charges for each number it checks.</span></div>}
          {plan.noNames && <p className="text-sm text-muted-foreground">{plan.noNames}</p>}
          <dl className="grid grid-cols-[1fr_auto] gap-y-1 text-sm text-foreground"><dt>{good.length} {good.length === 1 ? 'person' : 'people'}</dt><dd className="text-right">UGX {money(sum('amount'))}</dd><dt>MarzPay charges, about</dt><dd className="text-right">{money(sum('charge'))}</dd><dt className="font-semibold">Leaves the wallet</dt><dd className="text-right font-semibold">UGX {money(total)}</dd><dt className="text-muted-foreground">In the wallet now</dt><dd className={`text-right ${short ? 'text-red-600 dark:text-red-400' : 'text-muted-foreground'}`}>{plan.balance == null ? 'Not known' : `UGX ${money(plan.balance)}`}</dd></dl>
          {plan.trouble && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{plan.trouble}</p>}
          {short && <p role="alert" className="text-sm text-red-600 dark:text-red-400">There is not enough in the wallet. Add money in MarzPay, or choose fewer people.</p>}
          {good.length > 0 && <label className={label}>Your password<input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className={`${field} mt-1 font-normal`} /><span className="mt-1 block text-xs font-normal text-muted-foreground">This sends real money. It cannot be called back once it is on its way.</span></label>}
        </>}
        {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error.message}</p>}
        <div className="flex flex-wrap justify-end gap-2"><Button type="button" variant="outline" disabled={busy === 'send'} onClick={onClose}>Cancel</Button>
          {!plan && !busy ? <Button type="button" onClick={() => look(wallet)}>Try again</Button> : <Button type="submit" disabled={!!busy || !good.length || short || !!plan?.trouble}>{busy === 'send' ? <Loader2 className="h-4 w-4 animate-spin" /> : `Send UGX ${money(sum('amount'))}`}</Button>}</div>
      </form>
    </Modal>
  );
}

/** Keeps sending while this page is open and somebody pressed Send or Continue. It never starts by itself. */
export function useSending(run, sends, reload, may) {
  const [going, setGoing] = useState(false); const [note, setNote] = useState(null); const fresh = useRef(reload); fresh.current = reload;
  const moving = sends.some((s) => s.state === 'asked' || s.state === 'sent');
  useEffect(() => {
    if (!going || !may) return undefined; let live = true; let timer;
    const step = async () => {
      let r; try { r = await sendJson(URL, { action: 'step', run }); } catch (e) { if (live) { setNote(`${e.message} Sending has stopped.`); setGoing(false); fresh.current(); } return; }
      if (!live) return; fresh.current();
      if (r.stopped) { setNote(`${r.stopped} Nobody else was sent.`); setGoing(false); } else if (!r.left) setGoing(false); else timer = setTimeout(step, r.wait ? 11_000 : 300);
    };
    step(); return () => { live = false; clearTimeout(timer); };
  }, [going, run, may]);
  useEffect(() => {
    if (!moving) return undefined; let live = true;
    const look = async () => { try { await sendJson(URL, { action: 'check', run }); } catch { return; } if (live) fresh.current(); };
    const first = setTimeout(look, 1500); const t = setInterval(look, 11_000); return () => { live = false; clearTimeout(first); clearInterval(t); };
  }, [moving, run]);
  return { going, note, start: () => { setNote(null); setGoing(true); }, stop: () => setGoing(false) };
}

export function Sends({ run, sends, sending, may, ask, reload }) {
  const waiting = sends.filter((s) => s.state === 'queued').length; const act = (b) => sendJson(URL, { run, ...b });
  const decide = (s) => ask({ title: `Did ${s.name} get the money?`, warning: 'Look in the MarzPay dashboard first. If you say it was not sent and it was, this person could be paid twice.', text: `UGX ${money(s.amount)} to ${s.place} ${s.number}. ${s.reason}`, button: 'Save', fields: [{ name: 'arrived', label: 'What the dashboard says', type: 'select', required: true, options: [['', 'Choose'], ['yes', 'It arrived'], ['no', 'It was not sent']] }], body: (v) => ({ action: 'decide', send: s.id, arrived: v.arrived === 'yes' }), send: (_, b) => act(b), done: 'Saved' });
  return (
    <Panel flush title="Sent through MarzPay" actions={may && waiting > 0 && <div className="flex gap-2">
      {sending.going ? <span className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Sending, {waiting} waiting</span> : <Button size="sm" onClick={sending.start}>Continue with {waiting}</Button>}
      <Button size="sm" variant="outline" onClick={() => { sending.stop(); ask({ title: 'Stop sending?', text: 'Everybody still waiting becomes unpaid again. Payments already on their way go on.', button: 'Stop', body: () => ({ action: 'cancel' }), send: (_, b) => act(b), done: 'Stopped' }); }}>Stop</Button></div>}>
      {(sending.note || sending.going) && <p role="status" className={`border-b border-border px-5 py-3 text-sm ${sending.note ? 'text-red-600 dark:text-red-400' : 'text-muted-foreground'}`}>{sending.note ?? 'Keep this page open until nobody is waiting. Bank transfers go one at a time.'}</p>}
      <Rows rows={sends} id={(s) => s.id} cols={[
        { label: 'Name', cell: (s) => s.name }, { label: 'To', cell: (s) => <div>{s.place} {s.number}{s.owner && <div className="text-xs font-normal text-muted-foreground">{s.owner}</div>}</div> },
        { label: 'Amount', right: true, cell: (s) => money(s.amount) }, { label: 'Charge', right: true, cell: (s) => (s.state === 'done' || s.state === 'undone' ? money(s.charge) : '–') },
        { label: 'When', cell: (s) => <div>{when(s.ended_at ?? s.created_at)}{s.by && <div className="text-xs font-normal text-muted-foreground">{s.by}</div>}</div> },
        { label: 'Status', cell: (s) => <div><Pill label={STATE[s.state][0]} tone={STATE[s.state][1]} />{s.reason && <div className="mt-1 max-w-xs text-xs text-muted-foreground">{s.reason}</div>}</div> },
        ...(may && sends.some((s) => s.state === 'review') ? [{ label: '', right: true, cell: (s) => (s.state === 'review' ? <div className="flex justify-end gap-2"><Button size="sm" variant="ghost" onClick={() => ask({ title: 'Ask MarzPay again?', button: 'Ask', body: () => ({ action: 'again', send: s.id }), send: (_, b) => act(b), done: (r) => { reload(); return r.state === 'review' ? 'MarzPay still cannot say' : 'MarzPay has answered'; } })}>Ask again</Button><Button size="sm" variant="outline" onClick={() => decide(s)}>Decide</Button></div> : null) }] : []),
      ]} />
    </Panel>
  );
}
