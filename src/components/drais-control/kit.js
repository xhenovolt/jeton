'use client';

/** Shared pieces of the DRAIS Control screens. */
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Loader2, RefreshCw } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import { Button } from '@/components/ui/button';
import { SkeletonTable } from '@/components/ui/Skeleton';
import { useToast } from '@/components/ui/Toast';
import { usePermissions } from '@/components/providers/PermissionProvider';

export const num = (n) => (n == null ? '–' : Number(n).toLocaleString('en-US'));
export const ugx = (n) => (n == null ? '–' : `UGX ${Number(n).toLocaleString('en-US')}`);
export const day = (d) => (d ? new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '–');
export const when = (d) => (d ? new Date(d).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'Never');
export const words = (s) => { const t = String(s ?? '').replace(/[_.:]+/g, ' ').trim(); return t ? t[0].toUpperCase() + t.slice(1) : '–'; };
const base = 'h-10 rounded-md border border-input bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring';
export const field = `${base} w-full`;

async function call(url, options) {
  let res;
  try { res = await fetch(url, { cache: 'no-store', ...options }); } catch { throw Object.assign(new Error('No connection to Jeton. Check the internet and try again.'), { unsure: true }); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || `The server answered ${res.status}`), { status: res.status, unsure: res.status >= 502, needs2fa: data.needs2fa, code: data.code });
  return data;
}
export const getJson = (url) => call(url);
export const sendJson = (url, body, method = 'POST') => call(url, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) });

/** One change in DRAIS. The id makes sure the same press is never carried out twice. */
export const changeDrais = (path, body, method = 'POST') => call(`/api/drais/control/${path}`, {
  method, headers: { 'content-type': 'application/json', 'x-operation-id': crypto.randomUUID() }, body: JSON.stringify(body ?? {}),
});

/** Loads a Jeton address. Keeps the last answer on screen while loading again. Pass null to load nothing. */
export function useLoad(url) {
  const [state, setState] = useState({ data: null, error: null, loading: !!url });
  const [turn, setTurn] = useState(0); const latest = useRef(0);
  useEffect(() => {
    if (!url) { setState({ data: null, error: null, loading: false }); return; }
    const mine = ++latest.current;
    setState((s) => ({ ...s, loading: true }));
    getJson(url).then((data) => { if (mine === latest.current) setState({ data, error: null, loading: false }); },
      (error) => { if (mine === latest.current) setState((s) => ({ ...s, error, loading: false })); });
  }, [url, turn]);
  const reload = useCallback(() => setTurn((n) => n + 1), []);
  return { ...state, reload };
}
export const useDrais = (path) => useLoad(path && `/api/drais/control/${path}`);

const Me = createContext(null);
export const MeProvider = Me.Provider;
/** What this person may do in DRAIS. can() is for changes: it also needs change mode and Jeton's own permission. */
export function useMe() {
  const me = useContext(Me); const { hasPermission, user } = usePermissions();
  const has = (p) => !!me?.permissions?.includes(p);
  const inJeton = !!user?.is_superadmin || hasPermission('drais.control');
  const mayChange = ['change', 'money'].includes(me?.mode) && inJeton;
  const moneyOn = me?.mode === 'money';
  return { ...me, has, can: (p) => mayChange && has(p), moneyOn, money: (p) => moneyOn && inJeton && has(p), superAdmin: !!me?.operator?.superAdmin && mayChange };
}

const TONES = {
  good: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200', bad: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200',
  warn: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200', plain: 'bg-muted text-muted-foreground',
};
const TONE_OF = {
  active: 'good', paid: 'good', successful: 'good', completed: 'good', done: 'good', online: 'good', resolved: 'good', in_service: 'good', sent: 'good', healthy: 'good', connected: 'good',
  rejected: 'bad', suspended: 'bad', expired: 'bad', failed: 'bad', critical: 'bad', high: 'bad', overdue: 'bad', blocked: 'bad', dead: 'bad', stopped: 'bad', locked: 'bad',
  trial: 'warn', grace: 'warn', pending: 'warn', review: 'warn', warning: 'warn', medium: 'warn', partial: 'warn', open: 'warn', offline: 'warn', initiated: 'warn', processing: 'warn',
};
export const Pill = ({ value, label, tone }) => <span className={`inline-block self-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${TONES[tone ?? TONE_OF[String(value).toLowerCase()] ?? 'plain']}`}>{label ?? words(value)}</span>;

export const Stat = ({ label, value, note }) => (
  <div className="rounded-xl border border-border bg-card p-4">
    <p className="text-sm text-muted-foreground">{label}</p>
    <p className="mt-1 text-2xl font-semibold text-foreground tabular-nums [overflow-wrap:anywhere]">{value}</p>
    {note && <p className="mt-1 text-xs text-muted-foreground">{note}</p>}
  </div>
);
export const Stats = ({ children }) => <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{children}</div>;

export const Panel = ({ title, note, actions, children, flush }) => (
  <section className="overflow-hidden rounded-xl border border-border bg-card">
    {(title || actions) && (
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-4 pb-3">
        <div className="min-w-0"><h2 className="font-semibold text-foreground">{title}</h2>{note && <p className="text-sm text-muted-foreground">{note}</p>}</div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    )}
    <div className={flush ? '' : `px-5 pb-5 ${title || actions ? '' : 'pt-5'}`}>{children}</div>
  </section>
);

export const Head = ({ title, note, load, children }) => (
  <div className="flex flex-wrap items-start justify-between gap-3">
    <div className="min-w-0"><h1 className="text-2xl font-bold text-foreground">{title}</h1>{note && <p className="mt-1 text-sm text-muted-foreground">{note}</p>}</div>
    <div className="flex flex-wrap gap-2">
      {children}
      {load && <Button variant="outline" onClick={load.reload} disabled={load.loading} aria-label="Refresh"><RefreshCw className={`h-4 w-4 ${load.loading ? 'animate-spin' : ''}`} /></Button>}
    </div>
  </div>
);

export const Problem = ({ error, retry }) => (
  <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
    <AlertTriangle className="h-5 w-5 shrink-0" /><p className="min-w-0 flex-1">{error.message}</p>
    {retry && <Button size="sm" variant="outline" onClick={retry}>Try again</Button>}
  </div>
);

/** Skeleton, then problem, then content. A failed refresh keeps what was already shown. */
export function Loaded({ load, children }) {
  return (
    <>
      {load.error && <Problem error={load.error} retry={load.reload} />}
      {load.data ? children(load.data) : load.loading && <SkeletonTable rows={6} cols={4} />}
    </>
  );
}

/** cols: [{ label, cell(row), right, wide }]. The first column is the title of each card on a phone. */
export function Rows({ rows, cols, id, empty }) {
  if (!rows?.length) return <p className="px-5 pb-6 pt-2 text-sm text-muted-foreground">{empty}</p>;
  return (
    <>
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full text-sm">
          <thead><tr className="border-y border-border bg-muted/40">{cols.map((c, i) => <th key={i} scope="col" className={`px-5 py-2.5 font-medium text-muted-foreground ${c.right ? 'text-right' : 'text-left'}`}>{c.label}</th>)}</tr></thead>
          <tbody>{rows.map((r) => <tr key={id(r)} className="border-b border-border last:border-0">{cols.map((c, i) => <td key={i} className={`px-5 py-3 align-middle text-foreground ${c.right ? 'whitespace-nowrap text-right tabular-nums' : ''}`}>{c.cell(r)}</td>)}</tr>)}</tbody>
        </table>
      </div>
      <ul className="divide-y divide-border border-t border-border md:hidden">
        {rows.map((r) => (
          <li key={id(r)} className="space-y-1.5 px-5 py-3 text-sm text-foreground">
            <div className="font-medium">{cols[0].cell(r)}</div>
            {cols.slice(1).map((c, i) => { const v = c.cell(r); return v == null || v === '' || v === '–' ? null : <div key={i} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">{c.label && <span className="text-muted-foreground">{c.label}</span>}<div className={c.label ? 'text-right' : 'w-full'}>{v}</div></div>; })}
          </li>
        ))}
      </ul>
    </>
  );
}

/** Text that is sent on after the person stops typing. */
export function Search({ onSearch, placeholder }) {
  const [text, setText] = useState(''); const first = useRef(true);
  useEffect(() => { if (first.current) { first.current = false; return; } const t = setTimeout(() => onSearch(text.trim()), 350); return () => clearTimeout(t); }, [text, onSearch]);
  return <input type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder} aria-label={placeholder} className={`${field} sm:w-64`} />;
}
export const Pick = ({ value, onChange, label, options }) => <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} className={`${base} w-full sm:w-56`}>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>;

export const Pages = ({ page, pages, total, onPage }) => pages > 1 && (
  <div className="flex items-center justify-between gap-3 border-t border-border px-5 py-3 text-sm text-muted-foreground">
    <span>{num(total)} in all, page {page} of {pages}</span>
    <div className="flex gap-2"><Button size="sm" variant="outline" disabled={page <= 1} onClick={() => onPage(page - 1)}>Back</Button><Button size="sm" variant="outline" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</Button></div>
  </div>
);

/**
 * Asks before a change, with whatever has to be filled in. Give `ask`:
 *   { title, text, button, danger, path, method, fields: [{ name, label, type, options, value, required, help, min, max, step }],
 *     body(values), send (another way to send it than to DRAIS), done: 'text' | (answer) => node }
 * A node from done() stays on screen until closed (for a temporary password).
 */
export function Ask({ ask, onClose, onDone }) {
  const [values, setValues] = useState({}); const [busy, setBusy] = useState(false); const [error, setError] = useState(null); const [shown, setShown] = useState(null);
  const { showToast } = useToast();
  useEffect(() => { setValues(Object.fromEntries((ask?.fields ?? []).map((f) => [f.name, f.value ?? '']))); setError(null); setShown(null); setBusy(false); }, [ask]);
  if (!ask) return null;
  const go = async (e) => {
    e.preventDefault(); setBusy(true); setError(null);
    try {
      const answer = await (ask.send ?? changeDrais)(ask.path, ask.body ? ask.body(values) : {}, ask.method);
      const said = typeof ask.done === 'function' ? ask.done(answer) : ask.done;
      onDone?.(answer);
      if (typeof said === 'string') { showToast(said, 'success'); onClose(); } else setShown(said);
    } catch (x) { setError(x); if (x.unsure) onDone?.(null); }
    setBusy(false);
  };
  return (
    <Modal isOpen onClose={busy ? () => {} : onClose} title={ask.title} size="sm">
      {shown ? <div className="space-y-4 text-sm text-foreground">{shown}<Button className="w-full" onClick={onClose}>Close</Button></div> : (
        <form onSubmit={go} className="space-y-4">
          {ask.warning && <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-100">{ask.warning}</p>}
          {ask.text && <p className="text-sm text-muted-foreground">{ask.text}</p>}
          {(ask.fields ?? []).map((f) => (
            <label key={f.name} className="block text-sm font-medium text-foreground">{f.label}
              {f.type === 'select' ? (
                <select required={f.required} value={values[f.name] ?? ''} onChange={(e) => setValues({ ...values, [f.name]: e.target.value })} className={`${field} mt-1`}>{f.options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
              ) : <input type={f.type ?? 'text'} required={f.required} min={f.min} max={f.max} step={f.step} maxLength={f.maxLength} value={values[f.name] ?? ''} onChange={(e) => setValues({ ...values, [f.name]: e.target.value })} className={`${field} mt-1`} />}
              {f.help && <span className="mt-1 block text-xs font-normal text-muted-foreground">{f.help}</span>}
            </label>
          ))}
          {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error.message}</p>}
          <div className="flex gap-2">
            <Button type="button" variant="outline" className="flex-1" disabled={busy} onClick={onClose}>Cancel</Button>
            {/* After a lost answer the change may already be done, so it is not offered again from here. */}
            <Button type="submit" variant={ask.danger ? 'destructive' : 'default'} className="flex-1" disabled={busy || error?.unsure}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : ask.button}</Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
