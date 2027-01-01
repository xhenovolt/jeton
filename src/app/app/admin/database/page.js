'use client';
/** Runs migrations and SQL on Jeton's own database. Superadmin only; the server checks again and asks the password every time. */
import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { usePermissions } from '@/components/providers/PermissionProvider';
import { field, getJson, Head, Loaded, num, Panel, Pill, Problem, Rows, sendJson, useLoad, when } from '@/components/drais-control/kit';
import { splitSql } from '@/lib/sql-split';

const API = '/api/admin/database';
const STATE = { success: ['Done', 'good'], changed: ['Done, file changed since', 'warn'], failed: ['Failed', 'bad'], started: ['Running', 'warn'], stopped: ['Did not finish', 'bad'], none: ['No record', 'plain'] };
const State = ({ of }) => <Pill label={STATE[of][0]} tone={STATE[of][1]} />;

export default function DatabasePage() {
  const { user } = usePermissions();
  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6">
      {!user ? null : user.is_superadmin ? <Database /> : <Problem error={{ message: 'Only a superadmin can use this page.' }} />}
    </div>
  );
}

function Database() {
  const load = useLoad(API);
  const [sql, setSql] = useState(''); const [job, setJob] = useState(null); const [problem, setProblem] = useState(null); const [all, setAll] = useState(false);
  const open = async (f) => {
    setProblem(null);
    try {
      const d = await getJson(`${API}?file=${encodeURIComponent(f.name)}`);
      setJob({ title: f.name, file: f.name, ...d, warning: f.undo ? 'This file takes a change back. It can delete what was saved since.' : f.status === 'success' ? 'This file was already run.' : f.status === 'none' ? 'Jeton has no record of this file. It may have been run before this page existed.' : null });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e) { setProblem(e); }
  };
  return (
    <>
      <Head title="Database" note="Run migrations and SQL on Jeton's own database. Only superadmins can open this page." load={load} />
      {problem && <Problem error={problem} />}
      {job ? <Runner key={job.title} job={job} onClose={() => setJob(null)} onRun={load.reload} /> : (
        <Panel title="SQL">
          <div className="space-y-3">
            <textarea value={sql} onChange={(e) => setSql(e.target.value)} rows={9} spellCheck={false} dir="ltr" aria-label="SQL to run" placeholder="ALTER TABLE …;" className={`${field} h-auto py-2 font-mono`} />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="min-w-0 flex-1 basis-64 text-sm text-muted-foreground">Every run is kept with its SQL, so do not paste passwords or keys.</p>
              <Button disabled={!sql.trim()} onClick={() => setJob({ title: 'SQL', sql })}>Check SQL</Button>
            </div>
          </div>
        </Panel>
      )}
      <Loaded load={load}>{(d) => (
        <>
          <Panel flush title="Migration files" note="Newest first. Jeton makes most of its own tables, so a file without a record is often already in place." actions={d.files.length > 10 && <Button size="sm" variant="outline" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${d.files.length}`}</Button>}>
            <Rows id={(f) => f.name} rows={all ? d.files : d.files.slice(0, 10)} empty="No files." cols={[
              { label: 'File', cell: (f) => <span className="break-all font-mono text-[13px]">{f.name}</span> },
              { label: 'State', cell: (f) => <State of={f.status} /> },
              { label: 'Last run', cell: (f) => (f.at ? `${when(f.at)}, ${f.by}` : '–') },
              { label: '', right: true, cell: (f) => <Button size="sm" variant="outline" onClick={() => open(f)}>Open</Button> },
            ]} />
          </Panel>
          <Panel flush title="Runs">
            <Rows id={(r) => r.id} rows={d.runs} empty="Nothing was run from this page yet." cols={[
              { label: 'What', cell: (r) => <><span className="line-clamp-2 break-all font-mono text-[13px]">{r.file ?? r.sql}</span>{r.error && <span className="mt-1 block break-words text-xs font-normal text-red-600 dark:text-red-400">{r.error}</span>}</> },
              { label: 'State', cell: (r) => <State of={r.status} /> },
              { label: 'Who', cell: (r) => <span className="break-all">{r.run_by_email}</span> },
              { label: 'When', cell: (r) => when(r.started_at) },
            ]} />
          </Panel>
        </>
      )}</Loaded>
    </>
  );
}

function Runner({ job, onClose, onRun }) {
  const split = useMemo(() => splitSql(job.sql), [job.sql]);
  const [password, setPassword] = useState(''); const [word, setWord] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState(null); const [result, setResult] = useState(null);
  const list = split.statements ?? []; const risky = list.filter((s) => s.risk).length;
  const run = async (e) => {
    e.preventDefault(); setBusy(true); setError(null);
    try { setResult(await sendJson(API, { password, ...(job.file ? { file: job.file, checksum: job.checksum } : { sql: job.sql }) })); }
    catch (x) { setError(x.unsure ? { message: 'The answer was lost. Look under Runs below before you try again.' } : x); }
    setPassword(''); setBusy(false); onRun();
  };
  return (
    <Panel title={<span className="break-all">{job.title}</span>} note={result || !list.length ? null : `${num(list.length)} ${list.length === 1 ? 'statement' : 'statements'}${risky ? `, ${num(risky)} can change or delete existing data` : ''}.`} actions={<Button size="sm" variant="outline" onClick={onClose} disabled={busy}>{result ? 'Close' : 'Back'}</Button>}>
      {result ? <Result r={result} /> : !list.length ? <p role="alert" className="text-sm text-red-600 dark:text-red-400">{split.error ?? 'There is no SQL to run.'}</p> : (
        <div className="space-y-4">
          {job.warning && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-100">{job.warning}</p>}
          <ol dir="ltr" className="max-h-96 divide-y divide-border overflow-auto rounded-lg border border-border">
            {list.map((s, i) => (
              <li key={i} className="p-3">
                {s.risk && <p className="mb-1 flex items-center gap-1.5 text-sm font-medium text-red-600 dark:text-red-400"><AlertTriangle className="h-4 w-4 shrink-0" />{s.risk}</p>}
                <pre className="whitespace-pre-wrap break-words font-mono text-[13px] text-foreground">{s.sql}</pre>
              </li>
            ))}
          </ol>
          <p className="text-sm text-muted-foreground">{split.alone ? 'This statement cannot be undone by the database if it stops halfway.' : 'If one statement fails, nothing is changed.'}</p>
          <form onSubmit={run} className="grid gap-3 sm:flex sm:flex-wrap sm:items-end">
            <label className="block text-sm font-medium text-foreground sm:w-64">Your Jeton password<input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className={`${field} mt-1`} /></label>
            {risky > 0 && <label className="block text-sm font-medium text-foreground sm:w-48">Type RUN to confirm<input autoComplete="off" value={word} onChange={(e) => setWord(e.target.value)} className={`${field} mt-1`} /></label>}
            <Button type="submit" variant={risky ? 'destructive' : 'default'} disabled={busy || !password || (risky > 0 && word.trim().toUpperCase() !== 'RUN')}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Run'}</Button>
          </form>
          {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error.message}</p>}
        </div>
      )}
    </Panel>
  );
}

const Result = ({ r }) => (
  <div role="status" className="space-y-3 text-sm text-foreground">
    <p className={`flex items-center gap-2 font-medium ${r.ok ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>{r.ok ? <CheckCircle2 className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}{r.ok ? `Done: ${num(r.total)} ${r.total === 1 ? 'statement' : 'statements'} in ${(r.ms / 1000).toFixed(1)} seconds.` : `Statement ${Math.min(r.done + 1, r.total)} of ${r.total} failed. Nothing was changed.`}</p>
    {!r.ok && <><p className="break-words">{r.error}</p><pre dir="ltr" className="max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-muted p-3 font-mono text-[13px]">{r.failedSql}</pre></>}
    {r.notes.length > 0 && <ul className="max-h-48 space-y-1 overflow-auto text-muted-foreground">{r.notes.map((n, i) => <li key={i}>{n}</li>)}</ul>}
  </div>
);
