'use client';

/** Withdrawing from the MarzPay account, everyone's limits, and the approved numbers and bank accounts. */
import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Panel, field, getJson, ugx, useDrais, useMe } from './kit';
import { Amount, AnswerLine, CodeFirst, Labelled, PhoneOwner, Wrong, digits, phoneComplete, sentTo, useAnswer, useOrderKey, usePhoneOwner } from './money';

const MIN = { phone: 500, bank: 2500 };

export function Withdraw({ d, onAsk }) {
  const me = useMe(); const m = d.mine; const max = m.effective.maxUgx; const key = useOrderKey();
  const [amount, setAmount] = useState(''); const [way, setWay] = useState('phone'); const [payee, setPayee] = useState(''); const [other, setOther] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const n = digits(amount); const choices = d.payees.filter((p) => p.active && (way === 'bank') === !!p.accountNumber);
  const to = choices.find((p) => String(p.id) === payee); const custom = way === 'phone' && payee === 'other'; const them = usePhoneOwner(custom ? other : '');
  const fees = useAnswer(n >= MIN.phone ? { path: `wallet?fee=1&amount=${n}` } : null, 500);
  const owner = useAnswer(to?.accountNumber ? { path: 'wallet', body: { action: 'check_payee', payeeId: to.id } } : null);
  const named = custom ? !!them.name : !!to && (!to.accountNumber || owner.state === 'found');
  const next = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    try {
      const { feeUgx, exact } = (await getJson(`/api/drais/control/wallet?fee=1&amount=${n}&${custom ? `phone=${encodeURIComponent(other)}` : `payee=${to.id}`}`)).fees[way];
      if (n + feeUgx > m.effective.freeUgx) setError(`The balance does not cover this and the fee of ${ugx(feeUgx)}.`);
      else onAsk({
        path: 'wallet', title: 'Confirm withdrawal', button: `Send ${ugx(n)}`,
        body: { action: 'withdraw', ...(custom ? { custom: { phone: other, name: them.name } } : { payeeId: to.id }), amount: n, clientKey: key.of(custom ? other : to.id, n) },
        lines: [['To', custom ? them.line : owner.state === 'found' ? owner.data.accountName : to.name], [way === 'bank' ? 'Account' : 'Number', custom ? other : sentTo(to)], ['Amount', ugx(n)], ["MarzPay's fee", `${ugx(feeUgx)}${exact ? '' : ' (published price)'}`], ['Leaves the balance', ugx(n + feeUgx)]],
        done: ({ withdrawal: w }) => { key.done(); setAmount(''); setOther(''); return w.status === 'completed' ? `${ugx(w.amountUgx)} sent to ${w.payeeName}` : w.status === 'failed' ? `Not sent: ${w.reason}` : `MarzPay is sending ${ugx(w.amountUgx)} to ${w.payeeName}. The result shows below.`; },
      });
    } catch (x) { setError(x.message); }
    setBusy(false);
  };
  return (
    <Panel title="Withdraw" note={m.effective.by === 'none_set' ? m.reason : `You can withdraw up to ${ugx(max)} now, decided by ${m.reason}.`}>
      {d.askCode && !d.twoFactorOn ? <CodeFirst /> : max > 0 && (
        <form onSubmit={next} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Amount value={amount} onChange={setAmount} />
            <fieldset><legend className="text-sm font-medium text-foreground">How</legend>
              <div className="mt-1 grid grid-cols-2 gap-2">
                {[['phone', 'Mobile money'], ['bank', 'Bank']].map(([k, label]) => (
                  <label key={k} className={`cursor-pointer rounded-md border px-3 py-2 text-sm focus-within:ring-2 focus-within:ring-ring ${way === k ? 'border-primary bg-primary/10' : 'border-input'}`}>
                    <input type="radio" name="way" className="sr-only" checked={way === k} onChange={() => { setWay(k); setPayee(''); }} /><span className="font-medium text-foreground">{label}</span>
                    <span className="block text-xs text-muted-foreground">{n < MIN[k] ? `From ${ugx(MIN[k])}` : fees.state === 'found' ? `Fee ${ugx(fees.data.fees[k].feeUgx)}` : fees.state === 'failed' ? 'Fee not known' : 'Getting the fee…'}</span>
                  </label>))}
              </div>
            </fieldset>
            <Labelled label="Send to"><select className={field} value={payee} onChange={(e) => setPayee(e.target.value)}>
              <option value="">{choices.length ? 'Choose' : `No approved ${way === 'bank' ? 'account' : 'number'} yet`}</option>{choices.map((p) => <option key={p.id} value={p.id}>{p.name}, {sentTo(p)}</option>)}{way === 'phone' && me.money('wallet.limits') && <option value="other">Another number…</option>}</select></Labelled>
            {custom && <Labelled label="Phone number"><input type="tel" className={field} value={other} onChange={(e) => setOther(e.target.value)} /></Labelled>}
          </div>
          {custom && phoneComplete(other) && <PhoneOwner o={them} />}
          <AnswerLine look={owner} asking="Asking the bank who owns this account…">{(o) => <>Account holder: <b>{o.accountName}</b></>}</AnswerLine>
          {n > max && <Wrong>That is more than you can withdraw now.</Wrong>}
          {n > 0 && n < MIN[way] && <Wrong>The least you can send {way === 'bank' ? 'to a bank' : 'to a phone'} is {ugx(MIN[way])}.</Wrong>}
          {error && <Wrong>{error}</Wrong>}
          <Button type="submit" disabled={busy || !named || n < MIN[way] || n > max}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Continue'}</Button>
        </form>
      )}
    </Panel>
  );
}

const LIMITS = [['maxUgx', 'Most each time (UGX)'], ['maxPercent', 'Share of the balance (%)'], ['dailyUgx', 'Each day (UGX)'], ['monthlyUgx', 'Each month (UGX)']];

export function Limits({ d, onAsk }) {
  const [open, setOpen] = useState(null);
  return (
    <Panel title="Withdrawal limits" note="The lowest limit applies. Withdrawals, bills and airtime count together. Nobody can change their own." flush>
      <ul className="divide-y divide-border border-t border-border">
        {d.operators.map((o) => (
          <li key={o.userId} className="px-5 py-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0"><p className="font-medium text-foreground">{o.name}{o.userId === d.meId && ' (you)'}</p>
                <p className="text-muted-foreground">{o.limits ? `${ugx(o.limits.maxUgx)} each time, ${o.limits.maxPercent}% of the balance, ${ugx(o.limits.dailyUgx)} a day, ${ugx(o.limits.monthlyUgx)} a month` : o.isSuperAdmin ? 'Super admin, no limits set' : 'No limits set, so cannot take money out'}{!o.canWithdraw && (o.canPayBills ? '. May pay bills but not withdraw' : '. Not allowed to withdraw or pay bills')}</p></div>
              {o.userId !== d.meId && <Button size="sm" variant="outline" onClick={() => setOpen(open === o.userId ? null : o.userId)}>{open === o.userId ? 'Close' : o.limits ? 'Change' : 'Set limits'}</Button>}
            </div>
            {open === o.userId && <LimitForm o={o} onAsk={(a) => { setOpen(null); onAsk(a); }} />}
          </li>))}
      </ul>
    </Panel>
  );
}
function LimitForm({ o, onAsk }) {
  const [v, setV] = useState(() => Object.fromEntries(LIMITS.map(([k]) => [k, o.limits ? String(o.limits[k]) : ''])));
  const l = { maxUgx: digits(v.maxUgx), maxPercent: Number(v.maxPercent) || 0, dailyUgx: digits(v.dailyUgx), monthlyUgx: digits(v.monthlyUgx) };
  const save = (limits, lines, title, button, said) => onAsk({ path: 'wallet', title, button, body: { action: 'limits', userId: o.userId, limits }, lines, done: () => said });
  return (
    <form className="mt-3 space-y-3" onSubmit={(e) => { e.preventDefault(); save(l, [['Each time', ugx(l.maxUgx)], ['Share of the balance', `${l.maxPercent}%`], ['Each day', ugx(l.dailyUgx)], ['Each month', ugx(l.monthlyUgx)]], `Limits for ${o.name}`, 'Save limits', `Limits saved for ${o.name}`); }}>
      <div className="grid gap-3 sm:grid-cols-4">{LIMITS.map(([k, label]) => <Labelled key={k} label={label}><input className={field} inputMode="decimal" value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} /></Labelled>)}</div>
      <div className="flex gap-2"><Button size="sm" type="submit" disabled={Object.values(l).some((x) => x <= 0)}>Save</Button>
        {o.limits && <Button size="sm" type="button" variant="outline" onClick={() => save(null, [['Result', o.isSuperAdmin ? 'Only the balance will hold this super admin back.' : `${o.name} will not be able to withdraw or pay bills.`]], `Remove limits for ${o.name}`, 'Remove limits', `Limits removed for ${o.name}`)}>Remove</Button>}</div>
    </form>
  );
}

export function Accounts({ d, onAsk }) {
  const others = d.operators.filter((x) => x.userId !== d.meId);
  const nameOf = (id) => d.operators.find((x) => x.userId === id)?.name ?? 'somebody who can no longer sign in';
  const active = (p, on) => onAsk({ path: 'wallet', title: on ? 'Allow money here again' : 'Block this account', button: on ? 'Allow' : 'Block', body: { action: 'number_active', id: p.id, active: on }, lines: [['Name', p.name], ['Goes to', sentTo(p)]], done: () => (on ? `${p.name} can receive money again` : `${p.name} can no longer receive money`) });
  const owner = (p, value) => { const id = Number(value) || null; onAsk({ path: 'wallet', title: 'Change who this belongs to', button: 'Save', body: { action: 'set_owner', id: p.id, ownerId: id }, lines: [['Account', `${p.name}, ${sentTo(p)}`], ['Belongs to', id ? nameOf(id) : 'The company']], done: () => 'Saved' }); };
  return (
    <Panel title="Approved numbers and bank accounts" note="Only a super admin can send anywhere else. One that belongs to a person is where they receive their pay." flush>
      <ul className="divide-y divide-border border-t border-border">
        {d.payees.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm">
            <div className="min-w-0"><p className={p.active ? 'font-medium text-foreground' : 'text-muted-foreground line-through'}>{p.name}</p><p className="text-muted-foreground">{sentTo(p)}{p.ownerUserId != null && `, belongs to ${nameOf(p.ownerUserId)}`}</p></div>
            <div className="flex gap-2">
              {p.ownerUserId !== d.meId && <select aria-label={`Who ${p.name} belongs to`} className={`${field} w-40`} value={p.ownerUserId ?? ''} onChange={(e) => owner(p, e.target.value)}><option value="">The company</option>{others.map((x) => <option key={x.userId} value={x.userId}>{x.name}</option>)}</select>}
              <Button size="sm" variant="outline" className="h-10" onClick={() => active(p, !p.active)}>{p.active ? 'Block' : 'Allow'}</Button>
            </div>
          </li>))}
        {!d.payees.length && <li className="px-5 py-3 text-sm text-muted-foreground">None yet.</li>}
      </ul>
      <AddAccount others={others} onAsk={onAsk} />
    </Panel>
  );
}
function AddAccount({ others, onAsk }) {
  const [kind, setKind] = useState('phone'); const [who, setWho] = useState(''); const [phone, setPhone] = useState(''); const [bank, setBank] = useState(''); const [number, setNumber] = useState('');
  const them = usePhoneOwner(kind === 'phone' ? phone : ''); const banks = useDrais(kind === 'bank' ? 'wallet?banks=1' : null);
  const account = number.replace(/[\s-]/g, ''); const look = useAnswer(kind === 'bank' && bank && account.length >= 6 ? { path: 'wallet', body: { action: 'check_account', bankName: bank, accountNumber: account } } : null, 900);
  const belongs = [['Belongs to', who ? others.find((x) => String(x.userId) === who).name : 'The company']]; const ownerId = Number(who) || null;
  const add = (e) => {
    e.preventDefault();
    if (kind === 'phone') onAsk({ path: 'wallet', title: 'Approve a number', button: 'Approve', body: { action: 'add_number', name: them.name, phone, ownerId }, lines: [['Name', them.line], ['Number', phone], ...belongs], done: () => { setPhone(''); return 'Number approved'; } });
    else onAsk({ path: 'wallet', title: 'Approve a bank account', button: 'Approve', body: { action: 'add_account', bankName: bank, accountNumber: look.data.accountNumber, accountName: look.data.accountName, ownerId }, lines: [['Account holder', look.data.accountName], ['Bank', bank], ['Account', look.data.accountNumber], ...belongs], done: () => { setNumber(''); return 'Bank account approved'; } });
  };
  return (
    <form onSubmit={add} className="space-y-3 border-t border-border px-5 py-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Labelled label="Add"><select className={field} value={kind} onChange={(e) => setKind(e.target.value)}><option value="phone">Mobile money number</option><option value="bank">Bank account</option></select></Labelled>
        <Labelled label="Belongs to"><select className={field} value={who} onChange={(e) => setWho(e.target.value)}><option value="">The company</option>{others.map((x) => <option key={x.userId} value={x.userId}>{x.name}</option>)}</select></Labelled>
        {kind === 'phone' ? <Labelled label="Number"><input type="tel" className={field} value={phone} onChange={(e) => setPhone(e.target.value)} /></Labelled> : (
          <>
            <Labelled label="Bank"><select className={field} value={bank} onChange={(e) => setBank(e.target.value)}><option value="">{banks.data ? 'Choose' : banks.error ? 'Not available' : 'Loading…'}</option>{banks.data?.banks.map((b) => <option key={b}>{b}</option>)}</select></Labelled>
            <Labelled label="Account number"><input inputMode="numeric" className={field} value={number} onChange={(e) => setNumber(e.target.value)} /></Labelled>
          </>)}
      </div>
      {banks.error && <Wrong>{banks.error.message}</Wrong>}
      {kind === 'phone' && phoneComplete(phone) && <PhoneOwner o={them} />}
      <AnswerLine look={look} asking="Asking the bank who owns this account…">{(o) => <>Account holder: <b>{o.accountName}</b></>}</AnswerLine>
      <Button size="sm" type="submit" disabled={kind === 'phone' ? !them.name : look.state !== 'found'}>Continue</Button>
    </form>
  );
}
