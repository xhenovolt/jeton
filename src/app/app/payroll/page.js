'use client';
/** Payroll: pay runs, people and their pay, advances, PAYE and NSSF, and the rates. */
import { Face } from '@/components/people/Face';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Loader2, Plus, Trash2 } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import { Button } from '@/components/ui/button';
import { Ask, field, Head, Loaded, Panel, Pill, Problem, Rows, sendJson, Stat, Stats, ugx, useLoad } from '@/components/drais-control/kit';
import { date, Extras, label, link, money, paidFields, Tabs, Tick } from '@/components/payroll/parts';
import { useToast } from '@/components/ui/Toast';
import { DUES, monthName, PAY_WAYS, PAYE_MODES } from '@/lib/payroll/rules';

const TABS = [['runs', 'Pay runs'], ['people', 'People'], ['advances', 'Advances'], ['dues', 'PAYE and NSSF'], ['settings', 'Settings']];

export default function PayrollPage() {
  const load = useLoad('/api/payroll'); const [tab, setTab] = useState('runs'); const [ask, setAsk] = useState(null); const router = useRouter(); const d = load.data;
  useEffect(() => { const t = new URLSearchParams(location.search).get('tab'); if (TABS.some(([k]) => k === t)) setTab(t); }, []);
  const start = () => {
    const done = new Set(d.runs.map((r) => r.month)); const now = d.today.slice(0, 7); const next = [-1, 0, 1].map((n) => new Date(Date.UTC(+now.slice(0, 4), +now.slice(5) - 1 + n, 1)).toISOString().slice(0, 7));
    setAsk({ title: 'New pay run', text: 'It starts as a draft with everybody who has pay and is not in another pay run of that month. Nothing is paid yet.', button: 'Start', fields: [{ name: 'month', label: 'Month', type: 'month', required: true, value: next.slice(1).find((m) => !done.has(m)) ?? now, max: next[2] }], body: (v) => ({ month: v.month }), send: (_, b) => sendJson('/api/payroll/runs', b), done: (r) => { router.push(`/app/payroll/${r.id}`); return 'Pay run started'; } });
  };
  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6">
      <Head title="Payroll" note="Salaries, payslips, advances, PAYE and NSSF." load={load}>{d?.may.manage && <Button onClick={start}><Plus className="mr-1.5 h-4 w-4" /> New pay run</Button>}</Head>
      <Tabs tabs={TABS} tab={tab} onTab={setTab} />
      <Loaded load={load}>{() => (tab === 'people' ? <People may={d.may} settings={d.settings} /> : tab === 'advances' ? <Advances d={d} onDone={load.reload} /> : tab === 'dues' ? <Dues d={d} ask={setAsk} /> : tab === 'settings' ? <Settings key={JSON.stringify(d.settings)} value={d.settings} may={d.may.approve} onSaved={load.reload} /> : <Runs d={d} />)}</Loaded>
      <Ask ask={ask} onClose={() => setAsk(null)} onDone={load.reload} />
    </div>
  );
}

const STATE = (r) => (r.state === 'draft' ? ['Draft', 'plain'] : r.failed ? [`${r.failed} failed`, 'bad'] : r.paid === r.people ? ['Paid', 'good'] : r.sent ? [`${r.sent} sent, not confirmed`, 'warn'] : r.paid ? [`${r.paid} of ${r.people} paid`, 'warn'] : ['Approved, not paid', 'warn']);
function Runs({ d }) {
  const open = d.runs.filter((r) => r.state === 'approved').reduce((n, r) => n + r.open, 0); const dues = d.dues.reduce((n, x) => n + Math.max(0, x.left), 0); const late = d.dues.filter((x) => x.left > 0 && x.due < d.today).length;
  return (
    <>
      <Stats><Stat label="Salaries still to pay" value={ugx(open)} /><Stat label="PAYE and NSSF to pay" value={ugx(dues)} note={late ? `${late} past the due day` : null} /></Stats>
      <Panel flush title="Pay runs">
        <Rows rows={d.runs} id={(r) => r.id} empty={d.may.manage ? 'No pay runs yet. Give people their pay under People, then press New pay run.' : 'No pay runs yet.'} cols={[
          { label: 'Month', cell: (r) => <Link href={`/app/payroll/${r.id}`} className={link}>{monthName(r.month)}</Link> },
          { label: 'People', right: true, cell: (r) => r.people },
          { label: 'Earned', right: true, cell: (r) => money(r.gross) },
          { label: 'Take-home', right: true, cell: (r) => money(r.net) },
          { label: 'Cost to the company', right: true, cell: (r) => money(r.gross - r.taken + r.nssf_company) },
          { label: 'Status', cell: (r) => { const [l, t] = STATE(r); return <Pill label={l} tone={t} />; } },
        ]} />
      </Panel>
    </>
  );
}

function People({ may, settings }) {
  const load = useLoad('/api/payroll/people'); const [edit, setEdit] = useState(null);
  const how = (p) => (!p.on ? 'Not on payroll' : [settings.paye && p.payeMode !== 'none' ? (p.payeMode === 'percent' ? `Tax ${p.payePercent}%` : 'PAYE') : null, settings.nssf && p.nssf ? 'NSSF' : null, settings.lst && p.lst ? 'LST' : null].filter(Boolean).join(', ') || 'No tax or NSSF');
  return (
    <Loaded load={load}>{({ people }) => (
      <Panel flush title="People and their pay" note="Everybody in Staff who still works here.">
        <Rows rows={people} id={(p) => p.id} empty="There is nobody in Staff yet. Add people under People, Team." cols={[
          { label: 'Name', cell: (p) => <div className="flex items-center gap-2"><Face staff={p.id} name={p.name} className="h-8 w-8 text-xs" /><div>{p.name}{p.position && <div className="text-xs font-normal text-muted-foreground">{p.position}</div>}</div></div> },
          { label: 'Monthly pay', right: true, cell: (p) => (p.salary ? `${p.currency} ${money(p.salary)}` : <span className="text-muted-foreground">Not set</span>) },
          { label: 'Extras', cell: (p) => (p.extras.length ? p.extras.map((x) => `${x.name} ${x.take ? '−' : '+'}${money(x.amount)}`).join(', ') : '–') },
          { label: 'Tax and NSSF', cell: how },
          { label: 'Paid by', cell: (p) => (p.payWay ? [PAY_WAYS[p.payWay], p.payName].filter(Boolean).join(', ') : '–') },
          ...(may.manage ? [{ label: '', right: true, cell: (p) => <Button size="sm" variant="outline" aria-label={`Change the pay of ${p.name}`} onClick={() => setEdit(p)}>Change</Button> }] : []),
        ]} />
        {edit && <Person p={edit} settings={settings} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); load.reload(); }} />}
      </Panel>
    )}</Loaded>
  );
}

function Person({ p, settings, onClose, onSaved }) {
  const foreign = p.currency !== 'UGX'; const [v, setV] = useState({ ...p, salary: p.salary || '', keepCurrency: foreign, payePercent: p.payePercent ?? '' }); const [busy, setBusy] = useState(false); const [error, setError] = useState(null); const { showToast } = useToast();
  const set = (x) => setV({ ...v, ...x }); const text = (k, l, props) => <label className={label}>{l}<input value={v[k] ?? ''} onChange={(e) => set({ [k]: e.target.value })} className={`${field} mt-1 font-normal`} {...props} /></label>;
  const banks = useLoad(settings.marz ? '/api/payroll/sends' : null).data?.banks ?? [];
  const go = async (e) => { e.preventDefault(); setBusy(true); setError(null); try { await sendJson('/api/payroll/people', v, 'PUT'); showToast('Saved', 'success'); onSaved(); } catch (x) { setError(x); setBusy(false); } };
  return (
    <Modal isOpen onClose={busy ? () => {} : onClose} title={`Pay of ${p.name}`} size="lg">
      <form onSubmit={go} className="space-y-5">
        <Tick checked={v.on} onChange={(on) => set({ on })}>Put this person in every new pay run</Tick>
        {foreign && v.keepCurrency ? <p className="text-sm text-foreground">The salary is {p.currency} {money(p.salary)}. Each pay run turns it into UGX at the latest rate. <button type="button" className={link} onClick={() => set({ keepCurrency: false, salary: '' })}>Set it in UGX instead</button></p>
          : text('salary', 'Monthly pay before tax, in UGX', { type: 'number', min: 0, step: 1, inputMode: 'numeric', required: false })}
        <Extras list={v.extras} onChange={(extras) => set({ extras })} />
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={label}>Tax<select value={v.payeMode} onChange={(e) => set({ payeMode: e.target.value })} className={`${field} mt-1 font-normal`}>{Object.entries(PAYE_MODES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>{!settings.paye && v.payeMode !== 'none' && <span className="mt-1 block text-xs font-normal text-muted-foreground">PAYE is switched off under Settings.</span>}</label>
          {v.payeMode === 'percent' && text('payePercent', 'Percentage', { type: 'number', min: 0, max: 100, step: 'any', required: true })}
        </div>
        <div className="space-y-2"><Tick checked={v.nssf} onChange={(nssf) => set({ nssf })}>NSSF</Tick>{settings.lst && <Tick checked={v.lst} onChange={(lst) => set({ lst })}>Local service tax</Tick>}</div>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={label}>Paid by<select value={v.payWay ?? ''} onChange={(e) => set({ payWay: e.target.value })} className={`${field} mt-1 font-normal`}><option value="">Not chosen</option>{Object.entries(PAY_WAYS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          {v.payWay && v.payWay !== 'cash' && text('payName', v.payWay === 'bank' ? 'Bank' : 'Network', { maxLength: 120, ...(v.payWay === 'bank' && banks.length ? { list: 'marz-banks' } : {}) })}{banks.length > 0 && <datalist id="marz-banks">{banks.map((x) => <option key={x} value={x} />)}</datalist>}
          {v.payWay && v.payWay !== 'cash' && text('payNumber', v.payWay === 'bank' ? 'Account number' : 'Phone number', { maxLength: 60, inputMode: 'numeric' })}
          {text('tin', 'TIN', { maxLength: 30 })}{text('nssfNumber', 'NSSF number', { maxLength: 40 })}
        </div>
        <p className="text-xs text-muted-foreground">Changes count for new pay runs. In a draft, press “Read Staff again”.</p>
        {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error.message}</p>}
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" disabled={busy} onClick={onClose}>Cancel</Button><Button type="submit" disabled={busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Save'}</Button></div>
      </form>
    </Modal>
  );
}

const ADV = { pending: ['Asked for', 'warn'], approved: ['Approved, not given', 'warn'], rejected: ['Refused', 'bad'], disbursed: ['Given', 'good'], recovered: ['Taken back', 'plain'] };
function Advances({ d, onDone }) {
  const load = useLoad('/api/payroll/advances'); const people = useLoad(d.may.manage ? '/api/payroll/people' : null); const [ask, setAsk] = useState(null);
  const send = (body) => sendJson('/api/payroll/advances', body); const done = () => { load.reload(); onDone(); };
  const add = () => setAsk({ title: 'New advance', button: 'Save', fields: [
    { name: 'staff', label: 'For', type: 'select', required: true, options: [['', 'Choose somebody'], ...(people.data?.people ?? []).map((p) => [p.id, p.name])] }, { name: 'amount', label: 'Amount in UGX', type: 'number', min: 1, required: true },
    { name: 'perMonth', label: 'Take back each month (optional)', type: 'number', min: 1, help: 'Empty: all of it from the next salary.' }, { name: 'reason', label: 'What it is for', required: true, maxLength: 250 }], body: (v) => v, send: (_, b) => send({ action: 'add', ...b }), done: 'Advance saved' });
  const act = (a, action, title, text, button, more) => () => setAsk({ title, text, button, ...more, body: (v) => v, send: (_, b) => send({ action, id: a.id, ...b }), done: 'Done' });
  return (
    <Loaded load={load}>{({ advances }) => (!advances ? <Problem error={{ message: 'The table for advances is missing. Run migration 949 under Control and Security, Database.' }} /> : (
      <Panel flush title="Advances" note="Once an advance is given, pay runs take it back by themselves." actions={d.may.manage && <Button size="sm" variant="outline" disabled={!people.data} onClick={add}><Plus className="mr-1.5 h-4 w-4" /> New advance</Button>}>
        <Rows rows={advances} id={(a) => a.id} empty="No advances yet." cols={[
          { label: 'Name', cell: (a) => <div>{a.name ?? 'No longer in Staff'}<div className="text-xs font-normal text-muted-foreground">{a.reason}</div></div> },
          { label: 'Amount', right: true, cell: (a) => `${a.currency === 'UGX' ? '' : `${a.currency} `}${money(a.amount)}` },
          { label: 'Each month', right: true, cell: (a) => (a.per_month ? money(a.per_month) : 'All at once') },
          { label: 'Still owed', right: true, cell: (a) => (['disbursed', 'recovered'].includes(a.status) ? money(a.status === 'recovered' ? 0 : a.left_over) : '–') },
          { label: 'Status', cell: (a) => <div><Pill label={ADV[a.status]?.[0]} tone={ADV[a.status]?.[1]} />{a.paid_on && <div className="mt-1 text-xs text-muted-foreground">{date(a.paid_on)}, {a.account}</div>}</div> },
          { label: '', right: true, cell: (a) => { const b = [
            a.status === 'pending' && d.may.approve && <Button key="y" size="sm" variant="outline" onClick={act(a, 'approve', 'Approve this advance?', `UGX ${money(a.amount)} for ${a.name}.`, 'Approve')}>Approve</Button>,
            a.status === 'pending' && d.may.approve && <Button key="n" size="sm" variant="ghost" onClick={act(a, 'reject', 'Refuse this advance?', `UGX ${money(a.amount)} for ${a.name}.`, 'Refuse')}>Refuse</Button>,
            a.status === 'approved' && d.may.pay && <Button key="g" size="sm" variant="outline" onClick={act(a, 'give', `Advance given to ${a.name}`, `UGX ${money(a.amount)}. Jeton records the payment. It does not send the money.`, 'Record it', { fields: paidFields(d.accounts, d.today) })}>Record as given</Button>,
            a.payment_id && a.status === 'disbursed' && !a.used && d.may.pay && <Undo key="u" id={a.payment_id} what={`the advance to ${a.name}`} ask={setAsk} />].filter(Boolean); return b.length ? <div className="flex flex-wrap justify-end gap-2">{b}</div> : null; } },
        ]} />
        <Ask ask={ask} onClose={() => setAsk(null)} onDone={done} />
      </Panel>
    ))}</Loaded>
  );
}
const Undo = ({ id, what, ask }) => <Button size="sm" variant="ghost" onClick={() => ask({ title: `Undo ${what}?`, text: 'Use this when the money came back or was recorded by mistake. The first record stays, and a second one puts the money back in the account.', button: 'Undo', danger: true, fields: [{ name: 'reason', label: 'Why', required: true, maxLength: 200 }], body: (v) => ({ id, reason: v.reason }), send: (_, b) => sendJson('/api/payroll/payments', b, 'DELETE'), done: 'Undone' })}>Undo</Button>;

function Dues({ d, ask }) {
  const pay = (x) => ask({ title: `${DUES[x.kind]} for ${monthName(x.month)}`, text: 'Jeton records the payment. It does not send the money.', button: 'Record it', fields: [{ name: 'amount', label: 'Amount in UGX', type: 'number', min: 1, max: x.left, required: true, value: x.left }, ...paidFields(d.accounts, d.today)], body: (v) => ({ kind: x.kind, month: x.month, ...v }), send: (_, b) => sendJson('/api/payroll/payments', b), done: 'Payment recorded' });
  return (
    <Panel flush title="Owed from approved pay runs" note="Each is due on the 15th of the next month. NSSF includes the company’s own part.">
      <Rows rows={d.dues} id={(x) => x.month + x.kind} empty="Nothing yet. It appears once a pay run is approved." cols={[
        { label: 'Month', cell: (x) => monthName(x.month) }, { label: 'What', cell: (x) => DUES[x.kind] }, { label: 'Amount', right: true, cell: (x) => money(x.amount) },
        { label: 'Left to pay', right: true, cell: (x) => money(x.left) },
        { label: 'Status', cell: (x) => <div>{x.left <= 0 ? <Pill label="Paid" tone="good" /> : x.due < d.today ? <Pill label={`Late, was due ${date(x.due)}`} tone="bad" /> : <Pill label={`Due ${date(x.due)}`} tone="warn" />}
          {x.payments.map((p) => <div key={p.id} className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">{money(p.amount)} on {date(p.paid_on)}, {p.account}{d.may.pay && <Undo id={p.id} what={`this ${DUES[x.kind]} payment`} ask={ask} />}</div>)}</div> },
        { label: '', right: true, cell: (x) => (x.left > 0 && d.may.pay ? <Button size="sm" variant="outline" onClick={() => pay(x)}>Record payment</Button> : null) },
      ]} />
    </Panel>
  );
}

const MONTHS = Array.from({ length: 12 }, (_, i) => new Date(2027, i, 1).toLocaleDateString(undefined, { month: 'short' }));
function Settings({ value, may, onSaved }) {
  const [v, setV] = useState(value); const [busy, setBusy] = useState(false); const [error, setError] = useState(null); const { showToast } = useToast(); const set = (x) => setV({ ...v, ...x });
  const go = async (e) => { e.preventDefault(); setBusy(true); setError(null); try { await sendJson('/api/payroll/settings', v, 'PUT'); showToast('Saved. New pay runs use it.', 'success'); onSaved(); } catch (x) { setError(x); } setBusy(false); };
  const bands = (key, k, unit) => (
    <div className="space-y-2">
      <div className="grid max-w-md grid-cols-[1fr_1fr_2.5rem] gap-2 text-xs text-muted-foreground"><span>Monthly pay above (UGX)</span><span>{unit}</span></div>
      {v[key].map((b, i) => { const edit = (x) => set({ [key]: v[key].map((y, j) => (j === i ? { ...y, ...x } : y)) }); return (
        <div key={i} className="grid max-w-md grid-cols-[1fr_1fr_2.5rem] gap-2">
          <input type="number" min="0" required value={b.over} onChange={(e) => edit({ over: e.target.value })} aria-label="Above" className={field} /><input type="number" min="0" step="any" required value={b[k]} onChange={(e) => edit({ [k]: e.target.value })} aria-label={unit} className={field} />
          {may && <Button type="button" variant="ghost" size="icon" className="p-0" aria-label="Remove this band" onClick={() => set({ [key]: v[key].filter((_, j) => j !== i) })}><Trash2 className="h-4 w-4 shrink-0" /></Button>}
        </div>); })}
      {may && <Button type="button" size="sm" variant="outline" onClick={() => set({ [key]: [...v[key], { over: '', [k]: '' }] })}><Plus className="mr-1.5 h-4 w-4" /> Add a band</Button>}
    </div>
  );
  return (
    <form onSubmit={go}><fieldset disabled={!may || busy} className="space-y-6">
      <Problem error={{ message: 'The rates are the ones published for Uganda from July 2026. Ask your accountant or URA to check them before the first pay run.' }} />
      <Panel title="PAYE"><div className="space-y-4"><Tick checked={v.paye} onChange={(paye) => set({ paye })}>Take PAYE from salaries</Tick>{v.paye && bands('payeBands', 'rate', 'Tax on that part (%)')}</div></Panel>
      <Panel title="NSSF"><div className="space-y-4"><Tick checked={v.nssf} onChange={(nssf) => set({ nssf })}>Pay NSSF</Tick>{v.nssf && <div className="grid max-w-md gap-4 sm:grid-cols-2">{[['nssfWorker', 'From the worker (%)'], ['nssfCompany', 'From the company (%)']].map(([k, l]) => <label key={k} className={label}>{l}<input type="number" min="0" max="100" step="any" required value={v[k]} onChange={(e) => set({ [k]: e.target.value })} className={`${field} mt-1 font-normal`} /></label>)}</div>}</div></Panel>
      <Panel title="Local service tax"><div className="space-y-4"><Tick checked={v.lst} onChange={(lst) => set({ lst })} help="Goes to your district or city. The year’s amount is split over the months you choose.">Take local service tax from salaries</Tick>
        {v.lst && <><div className="flex flex-wrap gap-x-4 gap-y-2">{MONTHS.map((m, i) => <Tick key={m} checked={v.lstMonths.includes(i + 1)} onChange={(on) => set({ lstMonths: on ? [...v.lstMonths, i + 1] : v.lstMonths.filter((x) => x !== i + 1) })}>{m}</Tick>)}</div>{bands('lstBands', 'year', 'For the whole year (UGX)')}</>}</div></Panel>
      <Panel title="Approval"><Tick checked={v.twoPeople} onChange={(twoPeople) => set({ twoPeople })} help="Whoever prepared or last changed a pay run cannot approve it, superadmins included.">A second person has to approve each pay run</Tick></Panel>
      <Panel title="MarzPay"><Tick checked={v.marz} onChange={(marz) => set({ marz })} help="People with the right “Send salaries from the MarzPay wallet” then get a Send button in approved pay runs. Each time, they type their password. MarzPay takes a charge for every payment.">Send salaries through MarzPay</Tick></Panel>
      {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error.message}</p>}
      {may && <Button type="submit">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Save'}</Button>}
    </fieldset></form>
  );
}
