'use client';

/** Everybody sees and withdraws their own pay. Super admins also pay other people here. */
import { useState } from 'react';
import { ChevronDown, Loader2 } from 'lucide-react';
import { Ask, Head, Loaded, Panel, Pill, field, getJson, ugx, useDrais, useMe, when } from '@/components/drais-control/kit';
import { Amount, CodeFirst, Confirm, Labelled, MoneyOff, STATE, Wrong, digits, sentTo, useOrderKey, useRefresh } from '@/components/drais-control/money';
import { Button } from '@/components/ui/button';

const least = (a) => (a?.accountNumber ? 2500 : 500);
const said = (w, to) => (w.status === 'completed' ? `${ugx(w.amountUgx)} sent to ${to}` : w.status === 'failed' ? `Not sent: ${w.reason}` : `MarzPay is sending ${ugx(w.amountUgx)} to ${to}`);
const AccountPick = ({ accounts, value, onChange }) => <Labelled label="Send to"><select className={field} value={value} onChange={(e) => onChange(Number(e.target.value))}>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}, {sentTo(a)}</option>)}</select></Labelled>;

export default function Pay() {
  const me = useMe(); const load = useDrais('pay'); const [ask, setAsk] = useState(null); const [small, setSmall] = useState(null);
  useRefresh(load, load.data?.mine.sent);
  const recheck = (w) => setSmall({ title: 'Check again', text: `Asks MarzPay what happened to ${ugx(w.amountUgx)}. Nothing is sent.`, button: 'Check', path: 'pay', body: () => ({ action: 'recheck', reference: w.reference }), done: (a) => `MarzPay says: ${STATE[a.withdrawal.status].toLowerCase()}` });
  const cancel = (a) => setSmall({ title: 'Remove from the balance', text: `${ugx(a.amountUgx)}${a.note ? ` for ${a.note}` : ''} will no longer be owed.`, button: 'Remove', danger: true, path: 'pay', body: () => ({ action: 'cancel', id: a.id }), done: 'Removed from the balance' });
  return (
    <div className="space-y-6">
      <Head title="Pay" note="Your pay, and paying staff." load={load} />
      <Loaded load={load}>{(d) => {
        const blocked = d.askCode && !d.twoFactorOn; const ready = d.configured && me.moneyOn && !blocked; const mine = d.mine;
        return (
          <>
            {!d.configured && <p className="text-sm text-muted-foreground">MarzPay is not set up in DRAIS, so nothing can be sent.</p>}
            {!me.moneyOn ? <MoneyOff /> : blocked && <CodeFirst />}
            <Panel title="My pay">
              <p className="text-sm text-muted-foreground">Ready to withdraw</p><p className="text-2xl font-semibold tabular-nums text-foreground">{ugx(mine.owedUgx)}</p>
              {mine.owedUgx > 0 && ready && (mine.accounts.some((a) => a.active) ? <MyPay pay={mine} onAsk={setAsk} /> : <p className="mt-3 text-sm text-amber-700 dark:text-amber-300">You have no account to withdraw to yet. Ask a super admin to add your number or bank account, under Money.</p>)}
              <History pay={mine} onRecheck={me.moneyOn || me.mode === 'change' ? recheck : null} />
            </Panel>
            {d.staff && <Staff people={d.staff} can={me.money('wallet.limits') && !blocked} canSend={ready} onAsk={setAsk} onCancel={cancel} />}
            <Confirm ask={ask} askCode={d.askCode} onClose={() => setAsk(null)} onDone={load.reload} />
          </>);
      }}</Loaded>
      <Ask ask={small} onClose={() => setSmall(null)} onDone={load.reload} />
    </div>
  );
}

function MyPay({ pay, onAsk }) {
  const accounts = pay.accounts.filter((a) => a.active); const [amount, setAmount] = useState(''); const [picked, setPicked] = useState(accounts[0].id); const key = useOrderKey();
  const to = accounts.find((a) => a.id === picked) ?? accounts[0]; const n = digits(amount);
  const next = (e) => { e.preventDefault(); onAsk({
    path: 'pay', title: 'Withdraw my pay', button: `Withdraw ${ugx(n)}`, body: { action: 'withdraw', accountId: to.id, amount: n, clientKey: key.of(to.id, n) },
    lines: [['You receive', ugx(n)], ['To', `${to.name}, ${sentTo(to)}`], ['Fee', 'Paid by the company'], ['Left after this', ugx(pay.owedUgx - n)]], done: (r) => { key.done(); setAmount(''); return said(r.withdrawal, r.withdrawal.payeeName); } }); };
  return (
    <form onSubmit={next} className="mt-4 space-y-3">
      <div className="grid gap-4 sm:grid-cols-2"><Amount value={amount} onChange={setAmount} /><AccountPick accounts={accounts} value={to.id} onChange={setPicked} /></div>
      {n > pay.owedUgx && <Wrong>That is more than your pay balance.</Wrong>}{n > 0 && n < least(to) && <Wrong>The least you can withdraw here is {ugx(least(to))}.</Wrong>}
      <div className="flex gap-2"><Button type="submit" disabled={n < least(to) || n > pay.owedUgx}>Continue</Button><Button type="button" variant="outline" onClick={() => setAmount(String(pay.owedUgx))}>All of it</Button></div>
    </form>
  );
}

function History({ pay, onRecheck, onCancel }) {
  const rows = [...pay.added.map((a) => ({ at: a.createdAt, a })), ...pay.sent.map((w) => ({ at: w.createdAt, w }))].sort((x, y) => new Date(y.at) - new Date(x.at));
  if (!rows.length) return <p className="mt-3 text-sm text-muted-foreground">Nothing yet.</p>;
  return (
    <ul className="mt-4 divide-y divide-border border-t border-border">
      {rows.map(({ a, w, at }) => (
        <li key={a ? `a${a.id}` : w.reference} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 py-2.5 text-sm">
          <div className="min-w-0"><p className={a?.cancelled ? 'text-muted-foreground line-through' : 'text-foreground'}>{a ? a.note ?? 'Pay' : `${w.kind === 'salary' ? 'Withdrawn' : w.note ?? 'Pay'} to ${sentTo(w)}`}</p><p className="text-xs text-muted-foreground">{when(at)}{w && w.kind !== 'salary' && ', sent directly'}{w?.reason && `. ${w.reason}`}</p></div>
          <div className="ml-auto flex flex-wrap items-center justify-end gap-2"><span className="tabular-nums text-foreground">{a ? '+' : w.kind === 'salary' ? '−' : ''}{ugx((a ?? w).amountUgx)}</span>{w && <Pill value={w.status} label={STATE[w.status]} />}
            {w && onRecheck && w.kind === 'salary' && ['pending', 'initiated', 'review', 'failed'].includes(w.status) && <Button size="sm" variant="outline" onClick={() => onRecheck(w)}>Check again</Button>}
            {a && onCancel && !a.cancelled && a.amountUgx <= pay.owedUgx && <Button size="sm" variant="outline" onClick={() => onCancel(a)}>Remove</Button>}</div>
        </li>))}
    </ul>
  );
}

function Staff({ people, can, canSend, onAsk, onCancel }) {
  const [open, setOpen] = useState(null);
  return (
    <Panel title="Pay staff" note="Send it now, or add it to their balance so they withdraw it themselves. Their accounts are set up under Money." flush>
      {!people.length && <p className="px-5 pb-5 text-sm text-muted-foreground">There is nobody else to pay. People are added in the DRAIS Control Center, under Operators.</p>}
      <ul className="divide-y divide-border border-t border-border">
        {people.map((p) => (
          <li key={p.userId}>
            <button type="button" aria-expanded={open === p.userId} onClick={() => setOpen(open === p.userId ? null : p.userId)} className="flex w-full items-center justify-between gap-3 px-5 py-3 text-left text-sm hover:bg-muted/40">
              <span className="min-w-0"><span className="font-medium text-foreground">{p.name}</span><span className="block text-muted-foreground">{p.accounts.filter((a) => a.active).map(sentTo).join(', ') || 'No account yet'}</span></span>
              <span className="flex items-center gap-2 text-right"><span><span className="block tabular-nums text-foreground">{ugx(p.owedUgx)}</span><span className="text-xs text-muted-foreground">not withdrawn yet</span></span><ChevronDown className={`h-4 w-4 text-muted-foreground ${open === p.userId ? 'rotate-180' : ''}`} /></span>
            </button>
            {open === p.userId && <div className="px-5 pb-4">{can && <PayForm person={p} canSend={canSend} onAsk={onAsk} />}<History pay={p} onCancel={can ? onCancel : null} /></div>}
          </li>))}
      </ul>
    </Panel>
  );
}

function PayForm({ person, canSend, onAsk }) {
  const accounts = person.accounts.filter((a) => a.active); const [now, setNow] = useState(false); const [amount, setAmount] = useState(''); const [picked, setPicked] = useState(accounts[0]?.id);
  const [note, setNote] = useState(() => `Salary ${new Date().toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}`); const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const key = useOrderKey();
  const to = accounts.find((a) => a.id === picked) ?? accounts[0]; const n = digits(amount);
  const next = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    const common = { userId: person.userId, amount: n, note, clientKey: key.of(now, to?.id, n, note) }; const done = (text) => { key.done(); setAmount(''); return text; };
    try {
      if (!now) onAsk({ path: 'pay', title: `Pay ${person.name}`, button: `Add ${ugx(n)}`, body: { action: 'add', ...common }, lines: [['Amount', ugx(n)], ['For', note], ['Result', `${person.name} can withdraw it at any time.`]], done: () => done(`${ugx(n)} added to ${person.name}'s balance`) });
      else {
        const { feeUgx, exact } = await getJson(`/api/drais/control/pay?fee=1&amount=${n}&account=${to.id}`);
        onAsk({ path: 'pay', title: `Pay ${person.name}`, button: `Send ${ugx(n)}`, body: { action: 'send', accountId: to.id, ...common }, lines: [['To', `${to.name}, ${sentTo(to)}`], ['For', note], ['Amount', ugx(n)], ["MarzPay's fee", `${ugx(feeUgx)}${exact ? '' : ' (published price)'}`], ['Leaves the balance', ugx(n + feeUgx)]], done: (r) => done(said(r.withdrawal, person.name)) });
      }
    } catch (x) { setError(x.message); }
    setBusy(false);
  };
  return (
    <form onSubmit={next} className="space-y-3 pt-1">
      <div className="grid gap-3 sm:grid-cols-2">
        <Amount value={amount} onChange={setAmount} /><Labelled label="What it is for"><input className={field} maxLength={160} value={note} onChange={(e) => setNote(e.target.value)} /></Labelled>
        <Labelled label="How"><select className={field} value={now ? 'now' : 'later'} onChange={(e) => setNow(e.target.value === 'now')}><option value="later">Add to their balance</option><option value="now" disabled={!canSend || !to}>{to ? 'Send it now' : 'Send it now (no account yet)'}</option></select></Labelled>
        {now && to && <AccountPick accounts={accounts} value={to.id} onChange={setPicked} />}
      </div>
      {now && n > 0 && n < least(to) && <Wrong>The least you can send here is {ugx(least(to))}.</Wrong>}{error && <Wrong>{error}</Wrong>}
      <Button type="submit" disabled={busy || (now && !to) || n < (now ? least(to) : 1)}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Continue'}</Button>
    </form>
  );
}
