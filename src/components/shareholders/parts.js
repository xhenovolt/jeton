'use client';
/** Shared pieces of the shareholder screens. */
import { useRef, useState } from 'react';
import { Download, Loader2 } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import { Button } from '@/components/ui/button';
import { Ask, field, Pill, Problem, sendJson } from '@/components/drais-control/kit';
import { date, label, link, Tick } from '@/components/payroll/parts';
import { useToast } from '@/components/ui/Toast';
import { BODIES, count, FIRST_OFFER, KINDS, MONEY_KINDS, STATES, today } from '@/lib/shareholders/rules';

export const pct = (n) => `${Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 })}%`;
export const ugx = (n) => (n == null ? '–' : `UGX ${count(n)}`);
export const TONE = { asked: 'warn', waiting: 'warn', approved: 'warn', done: 'good', refused: 'bad', withdrawn: 'plain' };
export const MoveState = ({ m }) => <Pill label={m.corrected ? 'Corrected later' : STATES[m.state]} tone={m.corrected ? 'plain' : TONE[m.state]} />;
export const who = (m) => (!m.from_id && m.kind !== 'undo' ? `To ${m.to_name}` : !m.from_id ? `Back to ${m.to_name}` : !m.to_id ? `From ${m.from_name}` : `${m.from_name} to ${m.to_name}`);
export const Facts = ({ rows }) => <dl className="divide-y divide-border text-sm">{rows.filter(([, v]) => v != null && v !== '').map(([k, v]) => <div key={k} className="flex flex-wrap justify-between gap-x-4 gap-y-0.5 py-2"><dt className="text-muted-foreground">{k}</dt><dd className="min-w-0 break-words text-right text-foreground">{v}</dd></div>)}</dl>;

/** A PDF from the server, or the same page to print where the server cannot make one. */
export function Print({ url, children, size }) {
  const [busy, setBusy] = useState(false); const { showToast } = useToast();
  const go = async () => {
    setBusy(true);
    try {
      const res = await fetch(url, { cache: 'no-store' });
      if (res.ok && !res.headers.get('content-type')?.includes('json')) {
        const a = document.createElement('a'); a.href = URL.createObjectURL(await res.blob()); a.download = res.headers.get('content-disposition')?.match(/filename="(.+?)"/)?.[1] ?? 'paper.pdf'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 30_000);
      } else {
        const d = await res.json().catch(() => ({})); if (!d.html) throw new Error(d.error || 'The paper could not be made. Try again.');
        const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;width:0;height:0;border:0'; f.srcdoc = d.html; f.onload = () => { f.contentWindow.print(); setTimeout(() => f.remove(), 60_000); }; document.body.append(f);
      }
    } catch (e) { showToast(e.message, 'error'); }
    setBusy(false);
  };
  return <Button size={size} variant="outline" disabled={busy} onClick={go}>{busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Download className="mr-1.5 h-4 w-4" />}{children}</Button>;
}

const put = (path, body, method) => sendJson(path, body, method);
/** The decision that the company took on paper. Jeton only writes it down. */
export const decisionFields = (reference = 'Minutes or resolution number') => [
  { name: 'body', label: 'Who decided it', type: 'select', required: true, options: [['', 'Choose'], ...Object.entries(BODIES)] },
  { name: 'on', label: 'Day of the decision', type: 'date', required: true, value: '', max: today() },
  { name: 'reference', label: reference, required: true, maxLength: 200, help: 'Where the decision is written. When the articles allow it, the number of the article.' },
];
const firstOffer = { name: 'firstOffer', label: 'Right of the other shareholders to be asked first', type: 'select', required: true, options: [['', 'Choose'], ...Object.entries(FIRST_OFFER)], help: 'Look in the articles or the shareholders’ agreement.' };
const why = (l = 'Why') => ({ name: 'reason', label: l, required: true, maxLength: 200 });
const room = (m) => Math.max(0, Math.round((m.shares * (m.price ?? 0) - m.paid) * 100) / 100);

/** Everything about one share change, with the next step that this person may take. */
export function Move({ m, money, accounts, may, onClose, onDone }) {
  const [ask, setAsk] = useState(null); const changed = useRef(false); const url = `/api/shareholders/moves/${m.id}`; const open = ['asked', 'waiting', 'approved'].includes(m.state);
  const step = (v) => setAsk({ path: url, send: put, ...v });
  const own = money.filter((x) => x.move_id === m.id); const left = room(m); const pays = may.pay && ['approved', 'done'].includes(m.state) && !m.corrected && left > 0 && ['issue', 'cancel'].includes(m.kind);
  const pay = () => setAsk({
    title: m.kind === 'cancel' ? 'Record what was paid back' : 'Record what was paid', path: '/api/shareholders/money', send: put, button: 'Save', text: 'Only record what was really paid. Money for shares is share capital. It is never counted as income.', done: 'Saved',
    fields: [...(m.kind === 'issue' ? [{ name: 'kind', label: 'How', type: 'select', value: 'in', options: [['in', 'Paid into an account of the company'], ['before', MONEY_KINDS.before], ['other', MONEY_KINDS.other]], help: 'Only the first one adds money to an account.' }] : []),
      { name: 'amount', label: 'Amount in UGX', type: 'number', min: 0.01, step: 'any', required: true, value: String(left) }, { name: 'account', label: 'Account', type: 'select', value: accounts.length === 1 ? accounts[0].id : '', options: [['', m.kind === 'issue' ? 'None, it did not come to an account' : 'Choose an account'], ...accounts.map((a) => [a.id, a.name])] },
      { name: 'on', label: 'Day it was paid', type: 'date', required: true, value: today(), max: today() }, { name: 'reference', label: 'Reference', maxLength: 120, help: 'The number on the bank or mobile money message, or the receipt.' }],
    body: (v) => ({ kind: 'back', ...v, move: m.id }),
  });
  return (
    <>
      <Modal isOpen={!ask} onClose={onClose} title={`${KINDS[m.kind]}, number ${m.number}`} size="md">
        <div className="space-y-5">
          <Facts rows={[['Status', <MoveState key="s" m={m} />], ['Waits for', m.waits_for_name], ['Corrects', m.about_number && `Number ${m.about_number}`], ['Kind of share', m.class], ['From', m.from_name], ['To', m.to_name], ['Shares', count(m.shares)], ['Price of one share', m.price == null ? null : m.price === 0 ? 'Nothing is paid' : ugx(m.price)], ['All together', m.price ? ugx(m.shares * m.price) : null],
            [m.kind === 'cancel' ? 'Paid back so far' : 'Paid so far', ['issue', 'cancel'].includes(m.kind) && m.price ? ugx(m.paid) : null], ['Note', m.note], ['Asked for by', m.asked_by_name], ['Entered by', m.created_by], ['Decided by', m.body && BODIES[m.body]], ['Decision', m.reference && `${m.reference}, ${date(m.decided_on)}`], ['Others asked first', m.first_offer && FIRST_OFFER[m.first_offer]], ['Approved in Jeton by', m.approved_by], ['Shares changed hands', m.done_on && date(m.done_on)], ['Completed with', m.done_reference], ['Completed by', m.done_by], ['Ended by', m.closed_by], ['Reason', m.close_reason]]} />
          {own.length > 0 && <div><p className="text-sm font-medium text-foreground">Money</p><ul className="mt-1 divide-y divide-border text-sm">{own.map((x) => <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 py-2"><span className={x.undone_at ? 'text-muted-foreground line-through' : 'text-foreground'}>{ugx(x.amount)}<span className="block text-xs text-muted-foreground">{MONEY_KINDS[x.kind]}{x.account ? `, ${x.account}` : ''}, {date(x.paid_on)}</span></span>
            {!x.undone_at && may.pay && <Button size="sm" variant="ghost" onClick={() => setAsk(undoAsk(x))}>Undo</Button>}</li>)}</ul></div>}
          <div className="flex flex-wrap gap-2">
            {m.state === 'asked' && may.manage && <><Button onClick={() => step({ title: 'They agreed', button: 'Save', text: 'For a shareholder who answers by letter or phone instead of in Jeton.', fields: [why('How and when they answered')], body: (v) => ({ do: 'answer', yes: true, ...v }), done: 'Saved' })}>They agreed</Button><Button variant="outline" onClick={() => step({ title: 'They said no', button: 'Save', fields: [why('How and when they answered')], body: (v) => ({ do: 'answer', yes: false, ...v }), done: 'Saved' })}>They said no</Button></>}
            {m.state === 'waiting' && may.approve && <Button onClick={() => step({ title: 'Approve this change', button: 'Approve', text: 'Write down the decision the company took. The shares do not change hands yet.', fields: [...(m.kind === 'issue' && m.price == null ? [{ name: 'price', label: 'Price of one share in UGX', type: 'number', min: 0, step: 'any', required: true, help: 'Type 0 when nothing is paid for them.' }] : []), ...decisionFields(), ...(['issue', 'transfer'].includes(m.kind) ? [firstOffer] : [])], body: (v) => ({ do: 'approve', ...v }), done: 'Approved' })}>Approve</Button>}
            {m.state === 'approved' && may.approve && <Button onClick={() => step({ title: 'Complete this change', button: 'Complete', text: m.kind === 'undo' ? 'The register is corrected from the day of the wrong change.' : 'From this day the register shows the new owner. This cannot be altered afterwards, only corrected with another change.', warning: m.kind === 'issue' && left > 0 ? `${ugx(left)} of the price is not recorded as paid yet. You can go on if that was agreed.` : null, fields: [...(m.kind === 'undo' ? [] : [{ name: 'doneOn', label: 'Day the shares changed hands', type: 'date', required: true, value: today(), max: today() }]), { name: 'doneReference', label: 'Paper that completes it', required: true, maxLength: 200, help: 'Such as the signed transfer form or the return of allotment.' }], body: (v) => ({ do: 'complete', ...v }), done: (r) => (r.dividend ? <p>Completed. A dividend that was already declared for a later day keeps its list. Check whether it is still right.</p> : 'Completed') })}>Complete</Button>}
            {pays && <Button variant="outline" onClick={pay}>Record money</Button>}
            {open && (may.approve || may.manage) && <Button variant="ghost" onClick={() => step({ title: may.approve && m.state !== 'asked' ? 'Refuse this change?' : 'Withdraw this change?', button: may.approve && m.state !== 'asked' ? 'Refuse' : 'Withdraw', danger: true, fields: [why()], body: (v) => ({ do: may.approve && m.state !== 'asked' ? 'refuse' : 'withdraw', ...v }), done: 'Saved' })}>{may.approve && m.state !== 'asked' ? 'Refuse' : 'Withdraw'}</Button>}
            {m.state === 'done' && m.kind !== 'undo' && !m.corrected && may.manage && <Button variant="ghost" onClick={() => step({ title: 'Correct a wrong entry', button: 'Prepare the correction', text: 'This prepares the same change the other way round. It has to be approved and completed as well. Both stay in the history.', fields: [why('What was wrong')], body: (v) => ({ do: 'correct', ...v }), done: 'The correction now waits for approval' })}>Correct a mistake</Button>}
          </div>
        </div>
      </Modal>
      <Ask ask={ask} onClose={() => (changed.current ? onClose() : setAsk(null))} onDone={() => { changed.current = true; onDone(); }} />
    </>
  );
}
export const undoAsk = (x) => ({ title: 'Undo this record?', text: x.account ? 'The account gets a second record that cancels this one. Both stay visible.' : 'It stays in the history, crossed out.', button: 'Undo', danger: true, path: '/api/shareholders/money', method: 'DELETE', send: put, fields: [why()], body: (v) => ({ id: x.id, ...v }), done: 'Undone' });

/** Prepare a share change, or enter one that already happened. */
export function NewMove({ d, start = {}, onClose, onDone }) {
  const [v, setV] = useState({ kind: 'issue', class: d.classes.length === 1 ? d.classes[0].id : '', from: '', to: '', shares: '', price: '', note: '', past: false, body: '', on: '', reference: '', firstOffer: '', doneOn: '', doneReference: '', paid: 'before', paidAmount: '', ...start });
  const [busy, setBusy] = useState(false); const [error, setError] = useState(null); const { showToast } = useToast();
  const set = (k) => (e) => setV({ ...v, [k]: e.target.value }); const mayPast = d.may.approve && !d.settings.second;
  const input = (k, l, props = {}, help) => <label className={label}>{l}<input value={v[k]} onChange={set(k)} className={`${field} mt-1 font-normal`} {...props} />{help && <span className="mt-1 block text-xs font-normal text-muted-foreground">{help}</span>}</label>;
  const pick = (k, l, options, props = {}) => <label className={label}>{l}<select value={v[k]} onChange={set(k)} required className={`${field} mt-1 font-normal`} {...props}><option value="">Choose</option>{options.map(([a, b]) => <option key={a} value={a}>{b}</option>)}</select></label>;
  const held = (id) => d.holders.find((h) => h.id === id)?.parts.find((p) => p.class_id === v.class)?.shares ?? 0;
  const people = d.holders.map((h) => [h.id, h.name]); const owners = d.holders.filter((h) => !v.class || held(h.id)).map((h) => [h.id, v.class ? `${h.name}, holds ${count(held(h.id))}` : h.name]);
  const go = async (e) => { e.preventDefault(); setBusy(true); setError(null); try { await sendJson('/api/shareholders/moves', v); showToast(v.past ? 'The register is up to date' : 'It now waits for approval', 'success'); onDone(); onClose(); } catch (x) { setError(x); setBusy(false); } };
  return (
    <Modal isOpen onClose={busy ? () => {} : onClose} title="Change who owns shares" size="md">
      <form onSubmit={go} className="space-y-4">
        {pick('kind', 'What changes', [['issue', 'The company gives out new shares'], ['transfer', 'Shares go from one shareholder to another'], ['cancel', 'The company takes shares back']])}
        {d.classes.length > 1 && pick('class', 'Kind of share', d.classes.map((c) => [c.id, c.name]))}
        {v.kind !== 'issue' && pick('from', 'From', owners)}
        {v.kind !== 'cancel' && pick('to', 'To', people.filter(([id]) => id !== v.from))}
        <div className="grid gap-4 sm:grid-cols-2">{input('shares', 'Number of shares', { type: 'number', min: 1, step: 1, required: true })}{input('price', 'Price of one share, UGX', { type: 'number', min: 0, step: 'any', required: v.kind === 'issue' && v.past }, 'Type 0 when nothing is paid.')}</div>
        {input('note', 'Note (optional)', { maxLength: 500 })}
        {mayPast && <Tick checked={v.past} onChange={(past) => setV({ ...v, past })} help="Enter it with the date and the decision from the company’s papers, in one step.">This already happened</Tick>}
        {v.past && <>
          {input('doneOn', v.kind === 'issue' ? 'Owner since' : 'Day the shares changed hands', { type: 'date', max: today(), required: true })}
          {pick('body', 'Who decided it', Object.entries(BODIES))}
          <div className="grid gap-4 sm:grid-cols-2">{input('on', 'Day of the decision', { type: 'date', max: today(), required: true })}{input('reference', 'Where the decision is written', { maxLength: 200, required: true })}</div>
          {v.kind !== 'cancel' && pick('firstOffer', 'Right of the other shareholders to be asked first', Object.entries(FIRST_OFFER))}
          {input('doneReference', 'Paper that shows it', { maxLength: 200, required: true }, 'Such as the register, the transfer form or the return of allotment.')}
          {v.kind === 'issue' && Number(v.price) > 0 && <div className="grid gap-4 sm:grid-cols-2">{input('paidAmount', 'Already paid for them, UGX', { type: 'number', min: 0, step: 'any' }, 'This adds no money to an account.')}{pick('paid', 'How', [['before', 'With money'], ['other', 'With something else']])}</div>}
        </>}
        {error && <Problem error={error} />}
        <div className="flex gap-2"><Button type="button" variant="outline" className="flex-1" disabled={busy} onClick={onClose}>Cancel</Button><Button type="submit" className="flex-1" disabled={busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : v.past ? 'Enter' : 'Prepare'}</Button></div>
      </form>
    </Modal>
  );
}

export const holderAsk = (h, d) => ({
  title: h ? 'Change details' : 'Add a shareholder', path: h ? `/api/shareholders/${h.id}` : '/api/shareholders', method: h ? 'PATCH' : 'POST', send: put, button: 'Save', done: 'Saved', body: (v) => v,
  fields: [{ name: 'kind', label: 'This is a', type: 'select', value: h?.kind ?? 'person', options: [['person', 'Person'], ['company', 'Company or organisation']] }, { name: 'name', label: 'Name, as in the company’s papers', required: true, maxLength: 200, value: h?.name },
    { name: 'phone', label: 'Phone (optional)', maxLength: 60, value: h?.details.phone }, { name: 'email', label: 'Email (optional)', maxLength: 200, value: h?.details.email }, { name: 'address', label: 'Address (optional)', maxLength: 300, value: h?.details.address },
    { name: 'idNumber', label: 'National ID or registration number (optional)', maxLength: 80, value: h?.details.idNumber }, { name: 'tin', label: 'TIN (optional)', maxLength: 40, value: h?.details.tin },
    { name: 'user', label: 'Login in Jeton (optional)', type: 'select', value: h?.user_id ?? '', options: [['', 'No login'], ...(h?.user_id ? [[h.user_id, h.login]] : []), ...d.users.map((u) => [u.id, u.name])], help: 'With a login they can see their own shares under My Shares. Their role needs the right “See their own shares”.' },
    { name: 'note', label: 'Note (optional)', maxLength: 1000, value: h?.details.note }],
});

/** Papers kept with a shareholder. */
export function Papers({ papers, holder, may, onDone }) {
  const [adding, setAdding] = useState(false); const [v, setV] = useState({ name: '', shared: false }); const [file, setFile] = useState(null); const [busy, setBusy] = useState(false); const [error, setError] = useState(null); const [ask, setAsk] = useState(null); const { showToast } = useToast();
  const save = async (e) => {
    e.preventDefault(); setBusy(true); setError(null);
    try { if (file.size > 3 * 1024 * 1024) throw new Error('The file is larger than 3 MB. Make it smaller first.'); const content = await new Promise((ok, bad) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => bad(new Error('The file could not be read')); r.readAsDataURL(file); }); await sendJson('/api/shareholders/papers', { ...v, holder, content }); showToast('Saved', 'success'); setAdding(false); setV({ name: '', shared: false }); setFile(null); onDone(); } catch (x) { setError(x); }
    setBusy(false);
  };
  return (
    <div className="space-y-4">
      {papers.length ? <ul className="divide-y divide-border">{papers.map((p) => <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"><div className="min-w-0"><a href={`/api/shareholders/papers/${p.id}`} className={link}>{p.name}</a><p className="text-xs text-muted-foreground">{date(String(p.created_at).slice(0, 10))}{may ? (p.shared ? ', the shareholder may see it' : ', only for the company') : ''}</p></div>
        {may && <Button size="sm" variant="ghost" onClick={() => setAsk({ title: 'Take this paper off the list?', text: p.name, button: 'Take off', danger: true, send: () => sendJson(`/api/shareholders/papers?id=${p.id}`, null, 'DELETE'), done: 'Done' })}>Take off</Button>}</li>)}</ul> : <p className="text-sm text-muted-foreground">No papers yet.</p>}
      {may && !adding && <Button variant="outline" onClick={() => setAdding(true)}>Add a paper</Button>}
      {adding && <form onSubmit={save} className="max-w-lg space-y-4 rounded-lg border border-border p-4">
        <label className={label}>What it is<input required maxLength={150} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} className={`${field} mt-1 font-normal`} /></label>
        <label className={label}>File<input required type="file" accept="application/pdf,image/jpeg,image/png" onChange={(e) => setFile(e.target.files[0] ?? null)} className="mt-1 block w-full text-sm font-normal text-foreground file:mr-3 file:rounded-md file:border file:border-input file:bg-background file:px-3 file:py-2 file:text-sm file:text-foreground" /><span className="mt-1 block text-xs font-normal text-muted-foreground">PDF, JPG or PNG, up to 3 MB.</span></label>
        <Tick checked={v.shared} onChange={(shared) => setV({ ...v, shared })}>The shareholder may see it</Tick>
        {error && <Problem error={error} />}
        <div className="flex gap-2"><Button type="submit" disabled={busy || !file}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Save'}</Button><Button type="button" variant="outline" disabled={busy} onClick={() => setAdding(false)}>Cancel</Button></div>
      </form>}
      <Ask ask={ask} onClose={() => setAsk(null)} onDone={onDone} />
    </div>
  );
}

