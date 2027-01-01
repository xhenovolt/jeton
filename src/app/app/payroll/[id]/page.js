'use client';
/** One pay run: changed while it is a draft, then approved, then paid. */
import { useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, Loader2 } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import { Button } from '@/components/ui/button';
import { Ask, day, field, Head, Loaded, Panel, Pill, Problem, Rows, sendJson, Stat, Stats, ugx, useLoad } from '@/components/drais-control/kit';
import { date, Extras, label, link, money, paidFields, PAY, saveCsv, SlipButton } from '@/components/payroll/parts';
import { SendDialog, Sends, useSending } from '@/components/payroll/sends';
import { useToast } from '@/components/ui/Toast';
import { monthName, PAY_WAYS } from '@/lib/payroll/rules';

export default function PayRunPage() {
  const { id } = useParams(); const load = useLoad(`/api/payroll/runs/${id}`); const [ask, setAsk] = useState(null);
  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
      <Link href="/app/payroll" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" /> Payroll</Link>
      <Loaded load={load}>{(d) => <Run key={d.run.state} d={d} load={load} ask={setAsk} />}</Loaded>
      <Ask ask={ask} onClose={() => setAsk(null)} onDone={load.reload} />
    </div>
  );
}

function Run({ d, load, ask }) {
  const { run, may } = d; const draft = run.state === 'draft'; const router = useRouter(); const [edit, setEdit] = useState(null); const [picked, setPicked] = useState([]);
  const url = `/api/payroll/runs/${run.id}`; const act = (action, more) => ({ body: (v) => ({ action, ...v }), send: (_, b) => sendJson(url, b), ...more });
  const sum = (k) => run.lines.reduce((n, l) => n + l[k], 0); const name = monthName(run.month);
  const ids = picked.filter((x) => run.lines.some((l) => l.id === x && l.pay_state !== 'paid') && !d.sends.some((s) => s.line_id === x && ['queued', 'asked', 'sent', 'review'].includes(s.state))); const open = run.lines.filter((l) => l.pay_state !== 'paid'); const chosen = run.lines.filter((l) => ids.includes(l.id)); const total = chosen.reduce((n, l) => n + l.net, 0); const sent = chosen.length > 0 && chosen.every((l) => l.pay_state === 'sent');
  const who = `${chosen.length} ${chosen.length === 1 ? 'person' : 'people'}, UGX ${money(total)}`; const clear = (text) => () => { setPicked([]); return text; };
  const sending = useSending(run.id, d.sends, load.reload, may.send); const [dialog, setDialog] = useState(null); const marz = d.wallets.length > 0;
  // What MarzPay is busy with is settled by MarzPay, so it cannot be ticked.
  const busy = new Set(d.sends.filter((s) => ['queued', 'asked', 'sent', 'review'].includes(s.state)).map((s) => s.line_id)); const free = open.filter((l) => !busy.has(l.id));
  const blocked = d.run.settings.twoPeople && d.mine;
  const lists = [['pay', 'Payment list', () => [['Name', 'Paid by', 'Bank or network', 'Number', 'Amount (UGX)', 'Status'], ...run.lines.map((l) => [l.name, PAY_WAYS[l.person.payWay] ?? '', l.person.payName, l.person.payNumber, l.net, PAY[l.pay_state][0]])]],
    ['paye', 'PAYE list', () => [['Name', 'TIN', 'Taxed pay', 'PAYE'], ...run.lines.filter((l) => l.paye).map((l) => [l.name, l.person.tin, l.counted, l.paye])]],
    ['nssf', 'NSSF list', () => [['Name', 'NSSF number', 'Pay', 'From the worker', 'From the company', 'Total'], ...run.lines.filter((l) => l.nssf_company || l.nssf_worker).map((l) => [l.name, l.person.nssfNumber, l.counted, l.nssf_worker, l.nssf_company, l.nssf_worker + l.nssf_company])]]];
  const pick = (l) => <input type="checkbox" aria-label={`Choose ${l.name}`} checked={ids.includes(l.id)} disabled={l.pay_state === 'paid' || busy.has(l.id)} onChange={(e) => setPicked(e.target.checked ? [...ids, l.id] : ids.filter((x) => x !== l.id))} className="mr-3 h-4 w-4 align-middle" />;
  return (
    <>
      <Head title={`Salaries for ${name}`} note={draft ? 'Draft. Nothing is counted or paid until it is approved.' : `Approved${run.approvedBy ? ` by ${run.approvedBy}` : ''} on ${day(run.approvedAt)}.`} load={load}>
        {draft ? <>
          {may.manage && <Button variant="ghost" onClick={() => ask(act('delete', { title: 'Delete this draft?', text: 'Salaries and people stay as they are.', button: 'Delete', danger: true, done: () => { router.push('/app/payroll'); return 'Draft deleted'; } }))}>Delete</Button>}
          {may.manage && <Button variant="outline" onClick={() => ask(act('redo', { title: 'Read Staff again?', text: 'The draft starts again with the salaries, people and rates of now. Changes made in this draft are lost.', button: 'Read again', done: 'Done' }))}>Read Staff again</Button>}
          {may.approve && <Button disabled={!run.lines.length || run.wrong.length > 0 || blocked} onClick={() => ask(act('approve', { title: `Approve salaries for ${name}?`, text: `${run.lines.length} ${run.lines.length === 1 ? 'person' : 'people'}, UGX ${money(sum('net'))} take-home. The cost goes into Accounting and the payslips become ready. Nobody is paid by this.`, button: 'Approve', done: 'Approved' }))}>Approve</Button>}
        </> : <>
          <select aria-label="Download a list" value="" onChange={(e) => { const l = lists.find(([k]) => k === e.target.value); if (l) saveCsv(`${l[1]} ${name}.csv`, l[2]()); }} className={`${field} sm:w-44`}><option value="">Download a list</option>{lists.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          {may.approve && <Button variant="outline" onClick={() => ask(act('reopen', { title: 'Open this pay run again?', text: 'It becomes a draft, its payslips disappear and its cost leaves Accounting until it is approved again. This only works while nobody has been paid.', button: 'Open again', done: 'It is a draft again' }))}>Open again</Button>}
        </>}
      </Head>
      {draft && blocked && <Problem error={{ message: 'You prepared this pay run, so somebody else has to approve it.' }} />}
      {draft && run.wrong.map((w) => <Problem key={w} error={{ message: w }} />)}
      <Stats><Stat label="Earned" value={ugx(sum('gross'))} /><Stat label="Take-home" value={ugx(sum('net'))} note={!draft && open.length ? `UGX ${money(open.reduce((n, l) => n + l.net, 0))} still to pay` : null} /><Stat label="PAYE and NSSF" value={ugx(sum('paye') + sum('nssf_worker') + sum('nssf_company') + sum('lst'))} /><Stat label="Cost to the company" value={ugx(sum('gross') - sum('taken') + sum('nssf_company'))} /></Stats>

      {!draft && (may.pay || marz) && free.length > 0 && (
        <Panel title={chosen.length ? who : 'Who has been paid?'} note={marz ? 'Choose people below. Send their salaries from here, or record what you paid another way.' : 'Choose people below. Jeton records payments; it does not send the money.'} actions={<Button size="sm" variant="ghost" onClick={() => setPicked(ids.length === free.length ? [] : free.map((l) => l.id))}>{ids.length === free.length ? 'Choose nobody' : 'Choose everybody'}</Button>}>
          <div className="flex flex-wrap gap-2">
            {marz && <Button disabled={!chosen.length || chosen.some((l) => l.pay_state === 'sent')} onClick={() => setDialog(ids)}>Send through MarzPay</Button>}
            {may.pay && <><Button variant={marz ? 'outline' : 'default'} disabled={!chosen.length} onClick={() => ask(act('paid', { title: 'Record as paid', text: `${who}. Only once the money has really arrived.`, button: 'Record as paid', fields: paidFields(d.accounts, d.today), body: (v) => ({ action: 'paid', ids, ...v }), done: clear('Payment recorded') }))}>Record as paid</Button>
            {sent ? <Button variant="outline" onClick={() => ask(act('failed', { title: 'The payment failed?', text: `${who}. They can be paid again afterwards.`, button: 'It failed', fields: [{ name: 'note', label: 'What happened (optional)', maxLength: 200 }], body: (v) => ({ action: 'failed', ids, ...v }), done: clear('Marked as failed') }))}>It failed</Button>
              : <Button variant="outline" disabled={!chosen.length || chosen.some((l) => l.pay_state === 'sent')} onClick={() => ask(act('sent', { title: 'Sent, waiting for confirmation', text: `${who}. No money is taken from the account in Jeton until you record it as paid.`, button: 'Mark as sent', fields: [{ name: 'note', label: 'Note (optional)', maxLength: 200 }], body: (v) => ({ action: 'sent', ids, ...v }), done: clear('Marked as sent') }))}>Mark as sent</Button>}</>}
          </div>
        </Panel>
      )}

      {d.sends.length > 0 && <Sends run={run.id} sends={d.sends} sending={sending} may={may.send} ask={ask} reload={load.reload} />}

      <Panel flush title={`${run.lines.length} ${run.lines.length === 1 ? 'person' : 'people'}`} actions={draft && may.manage && run.missing.length > 0 && <select aria-label="Add somebody" value="" onChange={(e) => { const p = run.missing.find((x) => x.id === e.target.value); if (p) ask(act('add', { title: `Add ${p.name}?`, button: 'Add', body: () => ({ action: 'add', staff: p.id }), done: 'Added' })); }} className={`${field} sm:w-52`}><option value="">Add somebody</option>{run.missing.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>}>
        <Rows rows={run.lines} id={(l) => l.id} empty="There is nobody in this pay run." cols={[
          { label: 'Name', cell: (l) => <div className="flex items-start">{!draft && (may.pay || marz) && open.length > 0 && pick(l)}<div>{l.name}{l.note && <div className="text-xs font-normal text-muted-foreground">{l.note}</div>}</div></div> },
          { label: 'Basic', right: true, cell: (l) => money(l.basic) },
          { label: 'Added', right: true, cell: (l) => (l.gross > l.basic ? <span title={l.extras.filter((x) => !x.take).map((x) => `${x.name} ${money(x.amount)}`).join(', ')}>{money(l.gross - l.basic)}</span> : '–') },
          { label: 'PAYE', right: true, cell: (l) => (l.paye ? `${money(l.paye)}${l.paye_hand == null ? '' : ' *'}` : '–') },
          { label: 'NSSF', right: true, cell: (l) => (l.nssf_worker ? money(l.nssf_worker) : '–') },
          ...(run.lines.some((l) => l.lst) ? [{ label: 'Service tax', right: true, cell: (l) => (l.lst ? money(l.lst) : '–') }] : []),
          { label: 'Other', right: true, cell: (l) => (l.taken + l.advance ? <span title={[l.advance && `Advance ${money(l.advance)}`, ...l.extras.filter((x) => x.take).map((x) => `${x.name} ${money(x.amount)}`)].filter(Boolean).join(', ')}>{money(l.taken + l.advance)}</span> : '–') },
          { label: 'Take-home', right: true, cell: (l) => <strong className={l.net < 0 ? 'text-red-600 dark:text-red-400' : ''}>{money(l.net)}</strong> },
          ...(draft ? [] : [{ label: 'Status', cell: (l) => <div>{(([text, tone]) => <Pill label={text} tone={tone} />)(d.sends.some((s) => s.line_id === l.id && s.state === 'queued') ? ['Waiting to be sent', 'plain'] : PAY[l.pay_state])}{l.pay_note && <div className="mt-1 text-xs text-muted-foreground">{l.pay_note}</div>}</div> }]),
          { label: '', right: true, cell: (l) => (draft ? may.manage && <Button size="sm" variant="outline" aria-label={`Change ${l.name}`} onClick={() => setEdit(l)}>Change</Button> : <SlipButton id={l.id} name={l.name} />) },
        ]} />
        {run.lines.some((l) => l.paye_hand != null) && <p className="border-t border-border px-5 py-3 text-xs text-muted-foreground">* PAYE typed by hand.</p>}
      </Panel>

      {run.payments.length > 0 && <Panel flush title="Payments"><Rows rows={run.payments} id={(p) => p.id} cols={[
        { label: 'Day', cell: (p) => date(p.paid_on) }, { label: 'From', cell: (p) => p.account }, { label: 'Amount', right: true, cell: (p) => money(p.amount) }, { label: 'Reference', cell: (p) => p.reference || '–' },
        { label: 'Status', cell: (p) => (p.undone_at ? <div><Pill label="Undone" tone="bad" /><div className="mt-1 text-xs text-muted-foreground">{p.undo_reason}</div></div> : <Pill label={`${p.people} ${p.people === 1 ? 'person' : 'people'} paid`} tone="good" />) },
        { label: '', right: true, cell: (p) => (!p.undone_at && may.pay ? <Button size="sm" variant="ghost" onClick={() => ask({ title: 'Undo this payment?', text: `Everybody in it becomes unpaid again, and UGX ${money(p.amount)} goes back to ${p.account}. The first record stays.`, button: 'Undo', danger: true, fields: [{ name: 'reason', label: 'Why', required: true, maxLength: 200 }], body: (v) => ({ id: p.id, reason: v.reason }), send: (_, b) => sendJson('/api/payroll/payments', b, 'DELETE'), done: 'Undone' })}>Undo</Button> : null) },
      ]} /></Panel>}
      {dialog && <SendDialog run={run.id} ids={dialog} wallets={d.wallets} onClose={() => setDialog(null)} onStarted={() => { setDialog(null); setPicked([]); sending.start(); load.reload(); }} />}
      {edit && <Line l={edit} url={url} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); load.reload(); }} />}
    </>
  );
}

function Line({ l, url, onClose, onSaved }) {
  const [v, setV] = useState({ basic: l.basic, extras: l.extras, advance: l.advance, payeHand: l.paye_hand ?? '', note: l.note }); const [busy, setBusy] = useState(false); const [error, setError] = useState(null); const { showToast } = useToast(); const set = (x) => setV({ ...v, ...x });
  const go = async (send, said) => { setBusy(true); setError(null); try { await send(); showToast(said, 'success'); onSaved(); } catch (x) { setError(x); setBusy(false); } };
  const box = (k, title, help) => <label className={label}>{title}<input type="number" min="0" step="1" inputMode="numeric" value={v[k]} onChange={(e) => set({ [k]: e.target.value })} className={`${field} mt-1 font-normal`} />{help && <span className="mt-1 block text-xs font-normal text-muted-foreground">{help}</span>}</label>;
  return (
    <Modal isOpen onClose={busy ? () => {} : onClose} title={l.name} subtitle="For this month only" size="lg">
      <form onSubmit={(e) => { e.preventDefault(); go(() => sendJson(url, { line: l.id, ...v }, 'PATCH'), 'Saved'); }} className="space-y-5">
        {box('basic', 'Basic pay in UGX', 'Lower it for somebody who worked only part of the month.')}
        <Extras list={v.extras} onChange={(extras) => set({ extras })} />
        <div className="grid gap-4 sm:grid-cols-2">{box('advance', 'Advance to take back', 'Empty: the usual amount. 0: nothing this month.')}{box('payeHand', 'PAYE typed by hand', `Empty: Jeton works it out${l.paye_hand == null ? ` (${money(l.paye)})` : ''}.`)}</div>
        <label className={label}>Note on the payslip<input value={v.note} maxLength={300} onChange={(e) => set({ note: e.target.value })} className={`${field} mt-1 font-normal`} /></label>
        {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error.message}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="ghost" className="mr-auto" disabled={busy} onClick={() => go(() => sendJson(url, { action: 'drop', line: l.id }), `${l.name} is out of this pay run`)}>Take out of this month</Button>
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>Cancel</Button><Button type="submit" disabled={busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Save'}</Button>
        </div>
      </form>
    </Modal>
  );
}
