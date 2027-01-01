'use client';

/** Electricity, water, TV, airtime and data, paid from the MarzPay balance. DRAIS asks for names and prices again before it pays. */
import { useState } from 'react';
import { Ask, Head, Loaded, Panel, Pill, Rows, field, ugx, useDrais, useMe, when } from '@/components/drais-control/kit';
import { Amount, AnswerLine, CodeFirst, Confirm, Labelled, MoneyOff, STATE, Wrong, digits, phoneComplete, useAnswer, useOrderKey, useRefresh } from '@/components/drais-control/money';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/Toast';

const SERVICES = { LIGHT: ['Electricity', 'Meter number'], NWSC: ['Water', 'Water account number'], DSTV: ['DStv', 'Smartcard number'], GOTV: ['GOtv', 'IUC number'], airtime: ['Airtime'], bundle: ['Data'] };
const nameOf = (s) => SERVICES[s]?.[0] ?? 'Payment';
const LABEL = { ...STATE, pending: 'Being processed', completed: 'Paid', failed: 'Not paid' };
const needsCode = (p) => p.service === 'LIGHT' && p.status === 'completed' && !p.token;
const inFours = (t) => t.replace(/(.{4})(?=.)/g, '$1 ');

export default function Bills() {
  const me = useMe(); const load = useDrais(me.has('bills.view') ? 'bills' : null); const [ask, setAsk] = useState(null); const [check, setCheck] = useState(null); const { showToast } = useToast();
  useRefresh(load, load.data?.purchases?.map((p) => (needsCode(p) ? { status: 'pending' } : p)));
  return (
    <div className="space-y-6">
      <Head title="Bills" note="Electricity, water, TV, airtime and data, paid from the MarzPay balance." load={load} />
      <Loaded load={load}>{(d) => (d.configured === false ? <p className="text-sm text-muted-foreground">MarzPay is not set up in DRAIS.</p> : (
        <>
          {d.balanceError && <Wrong>{d.balanceError}</Wrong>}
          {me.has('bills.pay') && (me.moneyOn ? me.money('bills.pay') && d.mine && <Order d={d} onAsk={setAsk} /> : <MoneyOff />)}
          <Panel title="Payments" flush><Rows rows={d.purchases} id={(p) => p.reference} empty="Nothing paid yet." cols={[
            { label: 'For', cell: (p) => <div>{nameOf(p.service)}<p className="text-xs font-normal text-muted-foreground">{[p.payeeName, p.meterNumber ?? p.phone, p.itemName, p.area].filter(Boolean).join(', ')}</p>
              {p.token && <p className="mt-1 flex flex-wrap items-center gap-2 text-sm"><span className="font-mono">{inFours(p.token)}</span><Button size="sm" variant="outline" onClick={() => navigator.clipboard.writeText(p.token).then(() => showToast('Meter code copied', 'success'), () => showToast('Select the code and copy it by hand', 'error'))}>Copy</Button></p>}
              {needsCode(p) && <p className="text-xs text-amber-700 dark:text-amber-300">Paid. The electricity code has not come yet.</p>}</div> },
            { label: 'Amount', right: true, cell: (p) => ugx(p.amountUgx) }, { label: 'Charge', right: true, cell: (p) => (p.chargeUgx ? ugx(p.chargeUgx) : '–') },
            { label: 'State', cell: (p) => <div><Pill value={p.status} label={LABEL[p.status]} />{p.reason && <p className="mt-1 max-w-xs text-xs text-muted-foreground">{p.reason}</p>}</div> }, { label: 'By', cell: (p) => p.userName ?? '–' }, { label: 'When', cell: (p) => when(p.createdAt) },
            { label: '', right: true, cell: (p) => (
              <div className="flex flex-wrap justify-end gap-2">
                {me.can('bills.view') && (['pending', 'initiated', 'review', 'failed'].includes(p.status) || needsCode(p)) && <Button size="sm" variant="outline" onClick={() => setCheck({ title: 'Check again', text: `Asks MarzPay what happened to this ${nameOf(p.service).toLowerCase()} payment. Nothing is paid.`, button: 'Check', path: 'bills', body: () => ({ action: 'recheck', reference: p.reference }), done: (a) => `MarzPay says: ${LABEL[a.purchase.status].toLowerCase()}` })}>Check again</Button>}
                {p.status === 'review' && !p.providerUuid && me.money('wallet.limits') && <Button size="sm" variant="outline" onClick={() => setAsk({ path: 'bills', title: 'Mark as not paid', button: 'Mark as not paid', body: { action: 'not_sent', reference: p.reference }, lines: [['For', nameOf(p.service)], ['Amount', ugx(p.amountUgx)], ['First', 'Look in the MarzPay dashboard. Only continue if this is not there.']], done: () => 'Marked as not paid' })}>Not paid</Button>}
              </div>) }]} /></Panel>
          <Confirm ask={ask} askCode={d.askCode} onClose={() => setAsk(null)} onDone={load.reload} />
        </>))}</Loaded>
      <Ask ask={check} onClose={() => setCheck(null)} onDone={load.reload} />
    </div>
  );
}

function Order({ d, onAsk }) {
  const [service, setService] = useState('LIGHT'); const m = d.mine;
  return (
    <Panel title="New payment" note={m.by === 'none_set' ? m.reason : `You can spend up to ${ugx(m.maxUgx)} now, decided by ${m.reason}. Withdrawals count too.`}>
      {d.askCode && !d.twoFactorOn ? <CodeFirst /> : m.maxUgx > 0 && (
        <div className="space-y-4">
          <fieldset className="grid grid-cols-3 gap-2 lg:grid-cols-6"><legend className="mb-1 text-sm font-medium text-foreground">What to pay</legend>
            {Object.keys(SERVICES).map((s) => <label key={s} className={`cursor-pointer rounded-md border px-2 py-2.5 text-center text-sm text-foreground focus-within:ring-2 focus-within:ring-ring ${service === s ? 'border-primary bg-primary/10 font-medium' : 'border-input'}`}><input type="radio" name="service" className="sr-only" checked={service === s} onChange={() => setService(s)} />{nameOf(s)}</label>)}
          </fieldset>
          <OrderForm key={service} service={service} d={d} onAsk={onAsk} />
        </div>)}
    </Panel>
  );
}

function OrderForm({ service, d, onAsk }) {
  const [meter, setMeter] = useState(''); const [area, setArea] = useState(''); const [phone, setPhone] = useState(''); const [typed, setTyped] = useState(''); const [code, setCode] = useState(''); const key = useOrderKey();
  const numberLabel = SERVICES[service][1]; const bill = !!numberLabel; const tv = service === 'DSTV' || service === 'GOTV'; const priced = tv || service === 'bundle';
  const number = meter.replace(/[\s-]/g, ''); const phoneOk = phoneComplete(phone);
  const areas = useAnswer(service === 'NWSC' ? { path: 'bills?areas=1' } : null);
  const list = useAnswer(tv ? { path: `bills?packages=${service}` } : service === 'bundle' && phoneOk ? { path: `bills?bundles=1&phone=${encodeURIComponent(phone)}` } : null, tv ? 0 : 500);
  const who = useAnswer(bill && /^\d{6,20}$/.test(number) && (service !== 'NWSC' || area) ? { path: 'bills', body: { action: 'check', service, meter: number, area } } : null, 800);
  const account = who.state === 'found' ? who.data : null; const items = list.state === 'found' ? list.data.items : null;
  // The package the customer has now is offered first, until another one is chosen.
  const item = items?.find((x) => x.code === (code || (tv ? account?.packageCode : '')));
  const amount = priced ? item?.priceUgx ?? 0 : digits(typed); const min = bill ? 1000 : 500; const charge = bill ? d.billChargeUgx : 0; const m = d.mine;
  const problem = !amount ? '' : amount < min ? `The least you can pay is ${ugx(min)}.` : amount > m.maxUgx ? 'That is more than you can spend now.' : amount + charge > m.freeUgx ? `The balance does not cover this and the charge of ${ugx(charge)}.` : '';
  const next = (e) => {
    e.preventDefault(); const seenName = account?.customerName ?? null;
    onAsk({
      path: 'bills', title: `Confirm: ${nameOf(service)}`, button: `Pay ${ugx(amount)}`,
      body: { action: 'pay', service, meter: number, area, phone, itemCode: item?.code ?? '', amount, seenName, clientKey: key.of(number, area, phone, item?.code, amount) },
      lines: [
        ...(bill ? [['Customer', seenName ?? 'MarzPay gave no name. Check the number carefully.'], [numberLabel, number]] : [['Phone number', phone]]), ...(area ? [['Area', area]] : []), ...(item ? [[tv ? 'Package' : 'Bundle', item.name]] : []),
        ['Amount', ugx(amount)], ...(bill ? [["MarzPay's charge", `${ugx(charge)} (published price)`]] : []), ['Leaves the balance', ugx(amount + charge)],
      ],
      done: ({ purchase: p }) => { key.done(); setTyped(''); setCode(''); const what = `${ugx(p.amountUgx)} ${nameOf(p.service)}`; return p.status === 'completed' ? `${what} paid${p.token ? `. Meter code: ${inFours(p.token)}` : ''}` : p.status === 'failed' ? `Not paid: ${p.reason}` : `MarzPay is processing ${what}. The result shows below.`; },
    });
  };
  return (
    <form onSubmit={next} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        {service === 'NWSC' && <Labelled label="Area"><select className={field} value={area} onChange={(e) => setArea(e.target.value)}><option value="">{areas.state === 'found' ? 'Choose' : areas.state === 'failed' ? 'Not available' : 'Loading…'}</option>{areas.data?.areas.map((a) => <option key={a}>{a}</option>)}</select></Labelled>}
        {bill && <Labelled label={numberLabel}><input inputMode="numeric" className={field} value={meter} onChange={(e) => { setMeter(e.target.value); setCode(''); }} /></Labelled>}
        <Labelled label={bill ? 'Contact phone number' : 'Phone number to top up'}><input type="tel" className={field} value={phone} onChange={(e) => { setPhone(e.target.value); if (!bill) setCode(''); }} /></Labelled>
        {priced ? (
          <Labelled label={tv ? 'Package' : 'Bundle'}><select className={field} disabled={!items} value={item?.code ?? ''} onChange={(e) => setCode(e.target.value)}><option value="">{items ? 'Choose' : list.state === 'failed' ? 'Not available' : list.state === 'checking' ? 'Loading…' : 'Enter the phone number first'}</option>{items?.map((x) => <option key={x.code} value={x.code}>{x.name}, {ugx(x.priceUgx)}</option>)}</select></Labelled>
        ) : <Amount value={typed} onChange={setTyped} />}
      </div>
      <AnswerLine look={who} asking="Asking MarzPay whose account this is…">{(a) => <>Customer: <b>{a.customerName ?? 'no name was given'}</b>{a.packageName && `, now on ${a.packageName}`}</>}</AnswerLine>
      {[areas, list].filter((x) => x.state === 'failed').map((x) => <Wrong key={x.error}>{x.error} <button type="button" className="underline" onClick={x.again}>Try again</button></Wrong>)}
      {problem && <Wrong>{problem}</Wrong>}
      <Button type="submit" disabled={!phoneOk || !amount || !!problem || (bill && !account)}>Continue</Button>
    </form>
  );
}
