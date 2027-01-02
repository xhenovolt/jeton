'use client';
/** Everything that waits for a decision, whichever part of Jeton it comes from. */
import { useState } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Ask, Head, Loaded, Panel, Pick, Pill, Problem, Rows, sendJson, useLoad, when } from '@/components/drais-control/kit';
import { link } from '@/components/payroll/parts';
import { askWaiting } from '@/components/layout/use-waiting';

const What = ({ i }) => <div className="min-w-0 max-w-xl space-y-1"><p className="break-words font-medium text-foreground">{i.title}</p>{i.details.length > 0 && <p className="break-words text-xs font-normal text-muted-foreground">{i.details.join(', ')}</p>}<Pill label={i.kind} /></div>;
const Who = ({ i }) => <div>{i.mine ? 'You' : i.by ?? '–'}<p className="whitespace-nowrap text-xs text-muted-foreground">{when(i.at)}</p></div>;
const go = 'inline-flex h-8 items-center whitespace-nowrap rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground hover:bg-primary/90';
export default function ApprovalsPage() {
  const load = useLoad('/api/waiting'); const [ask, setAsk] = useState(null); const [kind, setKind] = useState('');
  const decide = (i, yes) => setAsk({
    title: yes ? (i.yesText ? `${i.yesText}?` : 'Approve this?') : i.noText ? `${i.noText}?` : 'Do not approve this?', text: [i.title, ...i.details].join(', ') + (yes && i.ask.note ? `. ${i.ask.note}` : ''), button: yes ? i.yesText ?? 'Approve' : i.noText ?? 'Do not approve', danger: !yes, path: i.ask.path, method: i.ask.method, send: sendJson,
    fields: !yes && i.ask.reason ? [{ name: 'why', label: 'Why', required: true, maxLength: 300 }] : [], body: (v) => ({ ...(yes ? i.ask.yes : i.ask.no), ...(!yes && i.ask.reason ? { [i.ask.reason === true ? 'reason' : i.ask.reason]: v.why } : {}) }), done: yes ? 'Done' : 'Your answer is saved',
  });
  const done = () => { load.reload(); askWaiting(true); };
  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6">
      <Head title="Approvals" note="Everything that waits for a decision, from every part of Jeton." load={load} />
      <Loaded load={load}>{(d) => { const kinds = [...new Set([...d.yours, ...d.others].map((i) => i.kind))].sort(); const only = (l) => l.filter((i) => !kind || i.kind === kind); return <>
        {d.problems.length > 0 && <Problem error={new Error(`These could not be loaded, so something may be missing here: ${d.problems.join(', ')}.`)} retry={load.reload} />}
        {kinds.length > 1 && <Pick label="What to show" value={kind} onChange={setKind} options={[['', 'Everything'], ...kinds.map((k) => [k, k])]} />}
        <Panel flush title={`For you to decide (${d.yours.length})`}><Rows rows={only(d.yours)} id={(i) => i.key} empty="Nothing waits for you." cols={[{ label: 'What', cell: (i) => <What i={i} /> }, { label: 'Asked by', cell: (i) => <Who i={i} /> },
          { label: '', right: true, cell: (i) => <div className="flex flex-wrap items-center justify-end gap-2">{i.ask ? <>{i.link && <Link href={i.link} className={`${link} px-1 text-sm`}>Look at it</Link>}<Button size="sm" onClick={() => decide(i, true)}>{i.yesText ?? 'Approve'}</Button><Button size="sm" variant="outline" onClick={() => decide(i, false)}>{i.noText ?? 'Do not approve'}</Button></> : <Link href={i.link} className={go}>{i.button}</Link>}</div> }]} /></Panel>
        <Panel flush title={`Waiting for somebody else (${d.others.length})`}><Rows rows={only(d.others)} id={(i) => i.key} empty="Nothing waits for others." cols={[{ label: 'What', cell: (i) => <What i={i} /> }, { label: 'Asked by', cell: (i) => <Who i={i} /> }, { label: 'What it waits for', cell: (i) => <div className="max-w-64 text-sm font-normal text-muted-foreground">{i.why}{i.link && <> <Link href={i.link} className={link}>Look at it</Link></>}</div> }]} /></Panel>
      </>; }}</Loaded>
      <Ask ask={ask} onClose={() => setAsk(null)} onDone={done} />
    </div>
  );
}
