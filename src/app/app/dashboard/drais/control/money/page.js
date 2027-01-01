'use client';

import { useState } from 'react';
import { Ask, Head, Loaded, Pages, Panel, Pick, Pill, Rows, Search, Stat, Stats, num, ugx, useDrais, useMe, when, words } from '@/components/drais-control/kit';
import { Button } from '@/components/ui/button';
import { Confirm, MoneyOff, STATE, sentTo, useRefresh } from '@/components/drais-control/money';
import { Accounts, Limits, Withdraw } from '@/components/drais-control/wallet';

export default function Money() {
  const me = useMe(); const [q, setQ] = useState(''); const [status, setStatus] = useState(''); const [page, setPage] = useState(1); const [ask, setAsk] = useState(null);
  const bi = useDrais(me.has('bi.view') ? 'bi' : null); const wallet = useDrais(me.has('wallet.view') ? 'wallet' : null);
  const pay = useDrais(me.has('payments.view') ? `payments?${new URLSearchParams({ page: String(page), limit: '25', ...(q ? { q } : {}), ...(status ? { status } : {}) })}` : null);
  useRefresh(wallet, wallet.data?.withdrawals); const [send, setSend] = useState(null);
  return (
    <div className="space-y-6">
      <Head title="Money" note="School payments and the MarzPay account." load={{ loading: bi.loading || wallet.loading || pay.loading, reload: () => { bi.reload(); wallet.reload(); pay.reload(); } }} />
      {me.has('wallet.view') && <Loaded load={wallet}>{(d) => (d.configured === false ? <p className="text-sm text-muted-foreground">MarzPay is not set up in DRAIS.</p> : (
        <>
          <Stats>
            <Stat label="MarzPay balance" value={d.balance ? ugx(d.balance.availableUgx) : 'Not known'} note={d.balanceError ?? (d.balance?.frozen ? 'The account is frozen' : 'Can be withdrawn')} />
            {d.balance?.cardUgx != null && <Stat label="From cards" value={ugx(d.balance.cardUgx)} note={d.balance.cardHeldUgx ? `${ugx(d.balance.cardHeldUgx)} held` : null} />}
          </Stats>
          {me.has('wallet.withdraw') && (me.moneyOn ? me.money('wallet.withdraw') && d.mine && <Withdraw d={d} onAsk={setSend} /> : <MoneyOff />)}
          <Panel title="Money sent" flush><Rows rows={d.withdrawals.slice(0, 30)} id={(w) => w.reference} empty="Nothing has been sent yet." cols={[
            { label: 'To', cell: (w) => <div>{w.payeeName ?? '–'}<p className="text-xs font-normal text-muted-foreground">{[sentTo(w), w.kind === 'salary' ? 'own pay' : w.note].filter(Boolean).join(', ')}</p></div> }, { label: 'Amount', right: true, cell: (w) => ugx(w.amountUgx) }, { label: 'Fee', right: true, cell: (w) => (w.chargeUgx == null ? '–' : ugx(w.chargeUgx)) },
            { label: 'State', cell: (w) => <div><Pill value={w.status} label={STATE[w.status]} />{w.reason && <p className="mt-1 max-w-xs text-xs text-muted-foreground">{w.reason}</p>}</div> }, { label: 'By', cell: (w) => w.userName ?? '–' }, { label: 'When', cell: (w) => when(w.createdAt) },
            { label: '', right: true, cell: (w) => (
              <div className="flex flex-wrap justify-end gap-2">
                {me.can('wallet.view') && ['pending', 'initiated', 'review', 'failed'].includes(w.status) && <Button size="sm" variant="outline" onClick={() => setAsk({ title: 'Check again', text: `Asks MarzPay what happened to ${ugx(w.amountUgx)} for ${w.payeeName}. Nothing is sent.`, button: 'Check', path: 'wallet', body: () => ({ action: 'recheck', reference: w.reference }), done: (a) => `MarzPay says: ${STATE[a.withdrawal.status].toLowerCase()}`, after: wallet.reload })}>Check again</Button>}
                {w.status === 'review' && !w.providerUuid && me.money('wallet.limits') && <Button size="sm" variant="outline" onClick={() => setSend({ path: 'wallet', title: 'Mark as not sent', button: 'Mark as not sent', body: { action: 'not_sent', reference: w.reference }, done: () => 'Marked as not sent', lines: [['Amount', ugx(w.amountUgx)], ['To', `${w.payeeName}, ${sentTo(w)}`], ['First', 'Look in the MarzPay dashboard. Only continue if this is not there.']] })}>Not sent</Button>}
              </div>) }]} /></Panel>
          {me.money('wallet.limits') && d.operators && <><Limits d={d} onAsk={setSend} /><Accounts d={d} onAsk={setSend} /></>}
        </>))}</Loaded>}
      {me.has('bi.view') && <Loaded load={bi}>{(d) => (
        <Stats>
          <Stat label="Income a month from plans" value={`${d.currency} ${num(d.mrr)}`} note={`${d.currency} ${num(d.arr)} a year`} />
          <Stat label="Invoices paid in 30 days" value={`${d.currency} ${num(d.revenue.last_30d)}`} note={`${d.currency} ${num(d.revenue.all_time)} in all`} />
          <Stat label="Invoices not paid" value={`${d.currency} ${num(d.outstanding)}`} />
          <Stat label="Schools lost in 30 days" value={num(d.churn_30d)} />
        </Stats>)}</Loaded>}
      {me.has('payments.view') && (
        <>
          <div className="flex flex-wrap gap-2">
            <Search placeholder="School, receipt or reference" onSearch={(t) => { setPage(1); setQ(t); }} />
            <Pick label="State" value={status} onChange={(v) => { setPage(1); setStatus(v); }} options={[['', 'All payments'], ['successful', 'Successful'], ['pending', 'Pending'], ['review', 'Needs review'], ['failed', 'Failed']]} />
          </div>
          <Loaded load={pay}>{(d) => (
            <Panel title="Online payments" note={`${ugx(d.paidUgx)} received${d.needReview ? `, ${num(d.needReview)} to review` : ''}`} flush>
              <Rows rows={d.payments} id={(p) => p.reference} empty="No payments here." cols={[
                { label: 'School', cell: (p) => <div>{p.school ?? '–'}<p className="text-xs font-normal text-muted-foreground">{p.description ?? words(p.purpose)}</p></div> }, { label: 'Receipt', cell: (p) => p.receiptNo }, { label: 'Amount', right: true, cell: (p) => ugx(p.amountUgx) }, { label: 'Paid from', cell: (p) => p.phone ?? words(p.network) },
                { label: 'State', cell: (p) => <div><Pill value={p.status} />{p.reason && <p className="mt-1 text-xs text-muted-foreground">{p.reason}</p>}</div> }, { label: 'When', cell: (p) => when(p.paidAt ?? p.createdAt) },
                { label: '', right: true, cell: (p) => me.can('payments.recheck') && ['pending', 'review', 'initiated', 'failed'].includes(p.status) && <Button size="sm" variant="outline" onClick={() => setAsk({ title: 'Check again', text: `Asks MarzPay about ${p.receiptNo}. It is counted only if it was really paid, and only once.`, button: 'Check', path: 'payments', body: () => ({ action: 'recheck', reference: p.reference }), done: (a) => `MarzPay says: ${words(a.status).toLowerCase()}` })}>Check again</Button> },
              ]} />
              <Pages page={d.page} pages={d.pages} total={d.total} onPage={setPage} />
            </Panel>)}</Loaded>
        </>)}
      <Ask ask={ask} onClose={() => setAsk(null)} onDone={ask?.after ?? pay.reload} />
      <Confirm ask={send} askCode={wallet.data?.askCode} onClose={() => setSend(null)} onDone={wallet.reload} />
    </div>
  );
}
