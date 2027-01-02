'use client';
/** One shareholder: details, shares, every change, money, dividends and papers. */
import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Ask, Head, Loaded, Panel, Pill, Rows, Stat, Stats, useLoad } from '@/components/drais-control/kit';
import { date, link } from '@/components/payroll/parts';
import { Facts, holderAsk, Move, MoveState, Papers, pct, Print, ugx, who } from '@/components/shareholders/parts';
import PersonFiles from '@/components/people/PersonFiles';
import { count, HOLDER_KINDS, KINDS, MONEY_KINDS } from '@/lib/shareholders/rules';

export default function ShareholderPage() {
  const { id } = useParams(); const load = useLoad(`/api/shareholders/${id}`); const list = useLoad('/api/shareholders'); const [ask, setAsk] = useState(null); const [open, setOpen] = useState(null); const d = load.data; const h = d?.holder; const shown = open && d?.moves.find((m) => m.id === open);
  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6">
      <Link href="/app/shareholders" className={`${link} text-sm`}>All shareholders</Link>
      <Head title={h?.name ?? 'Shareholder'} note={h && HOLDER_KINDS[h.kind]} load={load}>{h && <Print url={`/api/shareholders/print?holder=${id}`}>Statement</Print>}{d?.may.manage && list.data && <Button onClick={() => setAsk(holderAsk(h, list.data))}>Change details</Button>}</Head>
      <Loaded load={load}>{() => <>
        <Stats><Stat label="Shares" value={count(h.shares)} note={h.parts.length > 1 ? h.parts.map((p) => `${count(p.shares)} ${p.name}`).join(', ') : null} /><Stat label="Part of the company" value={pct(h.percent)} note={`${pct(h.votes)} of the votes`} /><Stat label="Paid for shares" value={ugx(d.totals.contributed - d.totals.back)} /><Stat label="Dividends received" value={ugx(d.totals.dividends)} note={d.totals.coming ? `${ugx(d.totals.coming)} still to be paid` : null} /></Stats>
        <Panel title="Details"><Facts rows={[['Phone', h.details.phone], ['Email', h.details.email], ['Address', h.details.address], ['ID or registration number', h.details.idNumber], ['TIN', h.details.tin], ['Login in Jeton', h.login ?? 'No login'], ['Note', h.details.note]]} /></Panel>
        <Panel title={h.kind === 'company' ? 'Logo and registration' : 'Photo and ID'} note="Only for people who may see the share register. The shareholder does not see these copies."><PersonFiles holder={id} /></Panel>
        <Panel flush title="Share changes"><Rows rows={d.moves} id={(m) => m.id} empty="No share changes yet." cols={[{ label: 'Change', cell: (m) => <button type="button" className={`${link} text-left`} onClick={() => setOpen(m.id)}>{KINDS[m.kind]}, number {m.number}</button> }, { label: 'Who', cell: (m) => who(m) }, { label: 'Shares', right: true, cell: (m) => `${m.to_id === id ? '+' : '-'}${count(m.shares)}` }, { label: 'Date', cell: (m) => (m.done_on ? date(m.done_on) : '–') }, { label: 'Status', cell: (m) => <MoveState m={m} /> }]} /></Panel>
        {d.money.length > 0 && <Panel flush title="Money"><Rows rows={d.money} id={(x) => x.id} cols={[{ label: 'What', cell: (x) => MONEY_KINDS[x.kind] }, { label: 'Amount', right: true, cell: (x) => <span className={x.undone_at ? 'text-muted-foreground line-through' : ''}>{ugx(x.amount)}</span> }, { label: 'Account', cell: (x) => x.account ?? '–' }, { label: 'Date', cell: (x) => date(x.paid_on) }, { label: 'Reference', cell: (x) => x.reference || '–' }]} /></Panel>}
        {d.dividends.length > 0 && <Panel flush title="Dividends"><Rows rows={d.dividends} id={(x) => x.id} cols={[{ label: 'Declared', cell: (x) => date(x.declared_on) }, { label: 'Before tax', right: true, cell: (x) => ugx(x.gross) }, { label: 'Tax', right: true, cell: (x) => ugx(x.tax) }, { label: 'To pay', right: true, cell: (x) => ugx(x.net) }, { label: 'Status', cell: (x) => <Pill label={x.payment_id ? `Paid ${date(x.paid_on)}` : 'Not paid yet'} tone={x.payment_id ? 'good' : 'warn'} /> }]} /></Panel>}
        <Panel title="Papers" note="Resolutions, transfer forms, certificates."><Papers papers={d.papers} holder={id} may={d.may.manage} onDone={load.reload} /></Panel>
        {shown && <Move m={shown} money={d.money} accounts={list.data?.accounts ?? []} may={d.may} onClose={() => setOpen(null)} onDone={load.reload} />}
      </>}</Loaded>
      <Ask ask={ask} onClose={() => setAsk(null)} onDone={() => { load.reload(); list.reload(); }} />
    </div>
  );
}
