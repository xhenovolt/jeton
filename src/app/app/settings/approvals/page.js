'use client';
/** Switch the approval limit on or off, and choose the amount. Only a superadmin can change it. */
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Head, Loaded, Panel, field, sendJson, ugx, useLoad } from '@/components/drais-control/kit';
import { useToast } from '@/components/ui/Toast';

const URL = '/api/payment-approvals';
function Form({ d, reload }) {
  const { showToast } = useToast(); const [on, setOn] = useState(d.settings.on); const [amount, setAmount] = useState(String(d.settings.amount)); const [kinds, setKinds] = useState(d.settings.kinds); const [addUp, setAddUp] = useState(!!d.settings.addUp); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  useEffect(() => { setOn(d.settings.on); setAmount(Number(d.settings.amount).toLocaleString('en-US')); setKinds(d.settings.kinds); setAddUp(!!d.settings.addUp); }, [d.settings]);
  const n = Number(amount.replace(/[,\s]/g, '')); const others = d.approvers.filter((p) => !p.me); const locked = !d.superadmin;
  const save = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    try { await sendJson(URL, { on, amount: amount.trim() ? n : NaN, kinds, addUp }, 'PUT'); showToast(on ? `Payments above ${ugx(n)} now need a second person` : 'The approval limit is off', 'success'); reload(); } catch (x) { setError(x.message); }
    setBusy(false);
  };
  return (
    <form onSubmit={save} className="space-y-6">
      <Panel title="Approval limit" note="A payment above the amount is not carried out until another person approves it.">
        <fieldset disabled={locked || busy} className="space-y-5">
          <label className="flex items-center gap-3 text-sm font-medium text-foreground"><input type="checkbox" className="h-4 w-4 accent-primary" checked={on} onChange={(e) => setOn(e.target.checked)} />Large payments need a second person</label>
          <label className="block max-w-xs text-sm font-medium text-foreground">Above this amount (UGX)<input inputMode="numeric" className={`${field} mt-1 tabular-nums`} value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
          <div><p className="text-sm font-medium text-foreground">For</p><div className="mt-2 space-y-2">{Object.entries(d.kinds).map(([k, label]) => <label key={k} className="flex items-center gap-3 text-sm text-foreground"><input type="checkbox" className="h-4 w-4 accent-primary" checked={kinds.includes(k)} onChange={(e) => setKinds(e.target.checked ? [...kinds, k] : kinds.filter((x) => x !== k))} />{label}</label>)}</div></div>
          <label className="flex items-start gap-3 text-sm text-foreground"><input type="checkbox" className="mt-0.5 h-4 w-4 accent-primary" checked={addUp} onChange={(e) => setAddUp(e.target.checked)} /><span>Add up smaller payments<span className="block text-muted-foreground">Payments of the same kind by one person within 24 hours count together. Otherwise each payment is looked at by itself.</span></span></label>
          {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
          {locked ? <p className="text-sm text-muted-foreground">Only a superadmin can change this.</p> : <Button type="submit">Save</Button>}
        </fieldset>
      </Panel>
      <Panel title="Who can approve" note="Superadmins, and everybody whose role has the right to approve payments. Nobody can approve their own.">
        <ul className="space-y-1 text-sm text-foreground">{d.approvers.map((p, i) => <li key={i}>{p.name}{p.me && <span className="text-muted-foreground"> (you)</span>}</li>)}</ul>
        {d.superadmin && !others.length && <p role="alert" className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-100">Only you can approve at the moment, so your own large payments would wait for nobody. Give somebody else the right first.</p>}
        {d.superadmin && <p className="mt-3 text-sm text-muted-foreground">Give the right &ldquo;Approve payments above the approval limit&rdquo;, in the group Finance, in the <Link href="/app/admin/role-permissions" className="font-medium text-primary underline-offset-2 hover:underline">Permission Manager</Link>.</p>}
      </Panel>
    </form>
  );
}
export default function ApprovalSettings() {
  const load = useLoad(URL);
  return <div className="mx-auto max-w-2xl space-y-6 p-4 sm:p-6"><Head title="Approval Limit" note="Switch it on or off whenever you want." /><Loaded load={load}>{(d) => <Form d={d} reload={load.reload} />}</Loaded></div>;
}
