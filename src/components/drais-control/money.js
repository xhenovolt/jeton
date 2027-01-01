'use client';

/**
 * Shared pieces of the screens where money leaves the MarzPay account.
 * Everything shown before sending is a preview: DRAIS reads the balance, the limits, the owner's
 * name and the password itself, and decides.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, Loader2 } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/Toast';
import { changeDrais, field, getJson, useMe } from './kit';

export const STATE = { rejected: 'Refused', initiated: 'Starting', pending: 'Being sent', completed: 'Sent', failed: 'Not sent', review: 'Needs review' };
export const digits = (s) => Number(String(s).replace(/[^\d]/g, '')) || 0;
export const sentTo = (p) => (p.accountNumber ? `${p.bankName} ${p.accountNumber}` : p.phone ?? '');
export const phoneComplete = (s) => /^(\+?256|0)?[37]\d{8}$/.test(s.replace(/[\s-]/g, ''));
const waiting = (w) => w.status === 'pending' || w.status === 'initiated';

/** Loads again every 12 seconds while something is still being sent. */
export function useRefresh(load, rows) {
  const on = !!rows?.some(waiting); const { reload } = load;
  useEffect(() => { if (!on) return; const t = setInterval(reload, 12_000); return () => clearInterval(t); }, [on, reload]);
}

/** One key per order: the same order confirmed again after a lost answer never pays twice. */
export function useOrderKey() {
  const kept = useRef({ order: '', key: '' });
  return {
    of: (...order) => { const o = JSON.stringify(order); if (kept.current.order !== o) kept.current = { order: o, key: crypto.randomUUID() }; return kept.current.key; },
    done: () => { kept.current = { order: '', key: '' }; },
  };
}

/**
 * Asks DRAIS a question as soon as the details stop changing. The answer belongs to exactly these
 * details: change anything and it is gone until it has been asked again.
 * question: null, { path } to read, or { path, body } for a check that changes nothing.
 */
export function useAnswer(question, delay = 0) {
  const [turn, setTurn] = useState(0); const [got, setGot] = useState(null);
  const key = question ? JSON.stringify([question, turn]) : '';
  useEffect(() => {
    if (!key) return;
    let on = true;
    const timer = setTimeout(() => {
      const [q] = JSON.parse(key);
      (q.body ? changeDrais(q.path, q.body) : getJson(`/api/drais/control/${q.path}`))
        .then((data) => ({ state: 'found', data }), (e) => ({ state: 'failed', error: e.message }))
        .then((answer) => { if (on) setGot({ key, answer }); });
    }, delay);
    return () => { on = false; clearTimeout(timer); };
  }, [key, delay]);
  const again = useCallback(() => setTurn((n) => n + 1), []);
  return { ...(!key ? { state: 'none' } : got?.key === key ? got.answer : { state: 'checking' }), again };
}

export function AnswerLine({ look, asking, children }) {
  if (look.state === 'none') return null;
  return (
    <div className="text-sm" aria-live="polite">
      {look.state === 'checking' && <p className="flex items-center gap-2 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> {asking}</p>}
      {look.state === 'found' && <p className="flex items-center gap-2 text-foreground"><CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" /><span>{children(look.data)}</span></p>}
      {look.state === 'failed' && <Wrong>{look.error} <button type="button" onClick={look.again} className="underline">Try again</button></Wrong>}
    </div>
  );
}

/** The registered name of a number. When MarzPay cannot be asked, the name is typed and marked as not checked. */
export function usePhoneOwner(phone) {
  const [typed, setTyped] = useState('');
  useEffect(() => setTyped(''), [phone]);
  // MarzPay charges for each question, so it is asked only about a complete number.
  const look = useAnswer(phoneComplete(phone) ? { path: 'wallet', body: { action: 'check_number', phone: phone.replace(/[\s-]/g, '') } } : null, 700);
  const found = look.state === 'found' ? look.data : null;
  const name = found?.accountName ?? (found && typed.trim().length >= 2 ? typed.trim() : null);
  return { look, name, typed, setTyped, line: `${name}${found?.accountName ? '' : ' (not checked)'}` };
}
export function PhoneOwner({ o }) {
  if (o.look.state !== 'found' || o.look.data.accountName) return <AnswerLine look={o.look} asking="Asking whose number this is…">{(d) => <>Registered to <b>{d.accountName}</b></>}</AnswerLine>;
  return (
    <div className="space-y-2">
      <p className="text-sm text-amber-700 dark:text-amber-300">The name was not checked. {o.look.data.unchecked} <button type="button" onClick={o.look.again} className="underline">Try again</button></p>
      <Labelled label="Owner's name"><input className={field} value={o.typed} onChange={(e) => o.setTyped(e.target.value)} /></Labelled>
    </div>
  );
}

export const Labelled = ({ label, children, className = '' }) => <label className={`block text-sm font-medium text-foreground ${className}`}>{label}<div className="mt-1">{children}</div></label>;
export const Wrong = ({ children }) => <p className="text-sm text-red-600 dark:text-red-400">{children}</p>;
export const Amount = ({ value, onChange, label = 'Amount (UGX)' }) => <Labelled label={label}><input className={`${field} tabular-nums`} inputMode="numeric" value={value} onChange={(e) => onChange(e.target.value)} /></Labelled>;

/** Why nothing can be sent from here, when that is so. */
export function MoneyOff() {
  const { operator } = useMe();
  return <p className="rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground">Sending money from Jeton is switched off. {operator?.superAdmin ? 'Allow it' : 'A super admin can allow it'} in the DRAIS Control Center, under Jeton, with &ldquo;Change and send money&rdquo;.</p>;
}
export const CodeFirst = () => <p className="text-sm text-amber-700 dark:text-amber-300">This needs an authenticator code. Turn on two-factor authentication in the DRAIS Control Center, under Sessions, first.</p>;

/**
 * The last step before money moves: what will happen, and the person's Control Center password.
 * ask: { path, title, lines: [[label, text]], button, body, done(answer) => text }
 */
export function Confirm({ ask, askCode, onClose, onDone }) {
  const [password, setPassword] = useState(''); const [code, setCode] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const { showToast } = useToast();
  useEffect(() => { setPassword(''); setCode(''); setError(''); setBusy(false); }, [ask]);
  if (!ask) return null;
  const go = async (e) => {
    e.preventDefault(); if (busy) return; setBusy(true); setError('');
    try {
      const said = ask.done(await changeDrais(ask.path, { ...ask.body, password, code }));
      showToast(said, /^Not /.test(said) ? 'error' : 'success'); onClose();
    } catch (x) {
      setError(x.unsure && ask.body.clientKey ? 'The answer did not arrive. Press the button again: the same request is never carried out twice.' : x.message);
      setCode(''); setBusy(false);
    }
    onDone?.();
  };
  return (
    <Modal isOpen onClose={busy ? () => {} : onClose} title={ask.title} size="sm">
      <form onSubmit={go} className="space-y-4">
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">{ask.lines.map(([k, v]) => <div key={k} className="contents"><dt className="text-muted-foreground">{k}</dt><dd className="break-words text-right font-medium text-foreground">{v}</dd></div>)}</dl>
        <Labelled label="Your DRAIS Control Center password"><input type="password" required autoComplete="off" className={field} value={password} onChange={(e) => setPassword(e.target.value)} /></Labelled>
        {askCode && <Labelled label="Code from your authenticator app"><input inputMode="numeric" autoComplete="one-time-code" maxLength={7} required className={field} value={code} onChange={(e) => setCode(e.target.value)} /></Labelled>}
        {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
        <div className="flex gap-2">
          <Button type="button" variant="outline" className="flex-1" disabled={busy} onClick={onClose}>Cancel</Button>
          <Button type="submit" className="flex-1" disabled={busy || !password}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : ask.button}</Button>
        </div>
      </form>
    </Modal>
  );
}
