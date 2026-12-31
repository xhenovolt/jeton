'use client';

import { useState } from 'react';
import { Ask, Head, Loaded, Panel, Rows, Stat, Stats, num, ugx, useDrais, useMe, words } from '@/components/drais-control/kit';
import { Button } from '@/components/ui/button';

export default function Messages() {
  const me = useMe(); const [ask, setAsk] = useState(null);
  const sms = useDrais(me.has('sms.view') ? 'sms' : null); const price = useDrais(me.has('sms_pricing.view') ? 'sms/pricing' : null); const comm = useDrais(me.has('comm.view') ? 'comm' : null); const route = useDrais(me.has('sms_routing.view') ? 'sms/routing' : null);
  const prices = new Map((price.data?.schools ?? []).map((s) => [s.id, s])); const routes = new Map((route.data?.schools ?? []).map((s) => [s.id, s]));
  const reload = () => [sms, price, comm, route].forEach((l) => l.reload());
  const effective = (e) => (typeof e === 'string' ? e : e?.label ?? e?.text ?? '–');
  return (
    <div className="space-y-6">
      <Head title="Messages" note="Writing and sending messages stays in DRAIS." load={{ loading: [sms, price, comm, route].some((l) => l.loading), reload }} />
      {me.has('sms.view') && <Loaded load={sms}>{(d) => (
        <>
          <Stats>
            <Stat label="Provider balance" value={d.provider.ok ? `${d.provider.currency ?? ''} ${num(d.provider.amount)}` : 'Not known'} note={d.provider.ok ? `About ${num(d.provider.estimated_sms)} SMS` : d.provider.error} />
            <Stat label="SMS given to schools" value={num(d.totals.allocated)} /><Stat label="SMS used" value={num(d.totals.used)} />
            <Stat label="Price of an SMS" value={ugx(d.pricing.retail_price)} note={`Costs ${ugx(d.pricing.internal_cost)}`} />
          </Stats>
          <Panel title="Schools" flush actions={me.can('sms_pricing.edit') && price.data && <Button size="sm" variant="outline" onClick={() => setAsk({ title: 'Price for all schools', text: 'For schools without a price of their own.', button: 'Save', method: 'PUT', path: 'sms/pricing', fields: [{ name: 'p', label: 'Price of one SMS (UGX)', type: 'number', min: 1, max: 10000, value: price.data.defaultPriceUgx, required: true }], body: (v) => ({ defaultPriceUgx: Number(v.p) }), done: 'Price saved' })}>Change price</Button>}>
            <Rows rows={d.rows} id={(s) => s.school_id} empty="No schools." cols={[
              { label: 'School', cell: (s) => s.name }, { label: 'Given', right: true, cell: (s) => (s.quota == null ? 'No limit' : num(s.quota)) }, { label: 'Used', right: true, cell: (s) => num(s.used) },
              { label: 'Left', right: true, cell: (s) => (s.remaining == null ? '–' : <span className={s.remaining <= 0 ? 'font-semibold text-red-600 dark:text-red-400' : ''}>{num(s.remaining)}</span>) },
              ...(price.data ? [{ label: 'Price', right: true, cell: (s) => ugx(prices.get(s.school_id)?.priceUgx) }] : []),
              ...(route.data ? [{ label: 'Sent through', cell: (s) => effective(routes.get(s.school_id)?.effective) }] : []),
              { label: '', right: true, cell: (s) => (
                <div className="flex flex-wrap justify-end gap-2">
                  {me.can('billing.edit') && <Button size="sm" variant="outline" onClick={() => setAsk({ title: 'Add SMS', text: `For ${s.name}. This adds to what it has.`, button: 'Add', path: 'sms', fields: [{ name: 'n', label: 'How many SMS', type: 'number', min: 1, required: true }], body: (v) => ({ school_id: s.school_id, add_sms: Number(v.n) }), done: 'SMS added' })}>Add SMS</Button>}
                  {me.can('sms_pricing.edit') && price.data && <Button size="sm" variant="ghost" onClick={() => setAsk({ title: 'Price for this school', text: s.name, button: 'Save', method: 'PUT', path: 'sms/pricing', fields: [{ name: 'p', label: 'Price of one SMS (UGX)', type: 'number', min: 1, max: 10000, value: prices.get(s.school_id)?.overrideUgx ?? '', help: `Empty: ${ugx(price.data.defaultPriceUgx)}, like other schools.` }], body: (v) => ({ schoolIds: [s.school_id], priceUgx: v.p === '' ? null : Number(v.p) }), done: 'Price saved' })}>Price</Button>}
                </div>) },
            ]} />
          </Panel>
        </>)}</Loaded>}
      {me.has('comm.view') && <Loaded load={comm}>{(d) => (
        <Panel title={`Sent in ${d.days} days`} flush><Rows rows={d.overview} id={(c) => c.channel} empty="Nothing was sent." cols={[
          { label: 'Channel', cell: (c) => (c.channel === 'sms' ? 'SMS' : words(c.channel)) }, { label: 'All', right: true, cell: (c) => num(c.total) }, { label: 'Sent', right: true, cell: (c) => num(c.sent) }, { label: 'Delivered', right: true, cell: (c) => num(c.delivered) }, { label: 'Failed', right: true, cell: (c) => num(c.failed) }, { label: 'Delivery rate', right: true, cell: (c) => (c.deliveryRate == null ? '–' : `${c.deliveryRate}%`) }]} /></Panel>)}</Loaded>}
      <Ask ask={ask} onClose={() => setAsk(null)} onDone={reload} />
    </div>
  );
}
