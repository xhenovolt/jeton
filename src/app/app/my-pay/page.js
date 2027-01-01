'use client';
/** A worker's own payslips and advances. */
import { Head, Loaded, Panel, Pill, Rows, useLoad } from '@/components/drais-control/kit';
import { date, money, PAY, SlipButton } from '@/components/payroll/parts';
import { monthName } from '@/lib/payroll/rules';

const ADV = { pending: ['Asked for', 'warn'], approved: ['Approved', 'warn'], rejected: ['Refused', 'bad'], disbursed: ['Given', 'good'], recovered: ['Paid back', 'plain'] };
export default function MyPayPage() {
  const load = useLoad('/api/payroll/mine');
  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4 sm:p-6">
      <Head title="My Pay" note="Your own payslips and advances." load={load} />
      <Loaded load={load}>{(d) => (!d.me ? <Panel><p className="text-sm text-muted-foreground">Your login is not linked to anybody in Staff, so there are no payslips to show. Ask whoever manages Staff to link it.</p></Panel> : <>
        <Panel flush title="Payslips"><Rows rows={d.slips} id={(s) => s.id} empty="No payslips yet." cols={[
          { label: 'Month', cell: (s) => monthName(s.month) }, { label: 'Earned', right: true, cell: (s) => `UGX ${money(s.gross)}` }, { label: 'Take-home', right: true, cell: (s) => `UGX ${money(s.net)}` },
          { label: 'Status', cell: (s) => <Pill label={s.state === 'paid' ? (s.paidOn ? `Paid ${date(s.paidOn)}` : 'Nothing to pay') : s.state === 'sent' ? 'On its way' : 'Not paid yet'} tone={s.state === 'paid' ? PAY.paid[1] : 'warn'} /> },
          { label: '', right: true, cell: (s) => <SlipButton id={s.id} /> }]} /></Panel>
        {d.advances.length > 0 && <Panel flush title="Advances"><Rows rows={d.advances} id={(a) => a.id} cols={[{ label: 'For', cell: (a) => a.reason }, { label: 'Amount', right: true, cell: (a) => `UGX ${money(a.amount)}` }, { label: 'Still owed', right: true, cell: (a) => (a.status === 'disbursed' ? `UGX ${money(a.left_over)}` : '–') }, { label: 'Status', cell: (a) => <Pill label={ADV[a.status]?.[0]} tone={ADV[a.status]?.[1]} /> }]} /></Panel>}
      </>)}</Loaded>
    </div>
  );
}
