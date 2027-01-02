/**
 * Runs the migration files of Jeton, or pasted SQL, for the Database page.
 *
 * A script runs as one piece: if a statement fails, nothing of it is kept. Each run is written down in `database_runs`
 * before it starts, and its success is saved together with its changes. So "success" there always means it happened,
 * and anything else always means it did not (the few statements that cannot run as one piece are the exception).
 */
import { beginAs } from './history/write.js';
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { query, openClient } from '@/lib/db.js';
import { splitSql } from '@/lib/sql-split.js';

export const MAX_SQL = 1_000_000;

/** Same text as migrations/997_database_runs.sql (a test compares them). */
export const DATABASE_RUNS_SCHEMA = `
CREATE TABLE IF NOT EXISTS database_runs (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  file TEXT,
  checksum CHAR(64) NOT NULL,
  sql TEXT NOT NULL,
  statements INT NOT NULL,
  status TEXT NOT NULL DEFAULT 'started' CHECK (status IN ('started', 'success', 'failed')),
  error TEXT,
  ms INT,
  run_by UUID,
  run_by_email TEXT NOT NULL,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_database_runs_file ON database_runs (file, id);
`;

export class RunRefused extends Error {}

const sha = (s) => createHash('sha256').update(s).digest('hex');
const folder = () => path.join(/* turbopackIgnore: true */ process.cwd(), 'migrations');
const names = async () => (await readdir(folder())).filter((f) => /^[\w.-]+\.sql$/.test(f));

/** Newest number first; files without a number last. */
export const newestFirst = (a, b) => (parseInt(b, 10) || -1) - (parseInt(a, 10) || -1) || a.replace(/\.sql$/, '').localeCompare(b.replace(/\.sql$/, ''));

/** Every migration file with its last run, and the last 50 runs. */
export async function listDatabase() {
  const [files, last, runs] = await Promise.all([names(), ...[
    'SELECT DISTINCT ON (file) file, checksum, status, started_at, run_by_email FROM database_runs WHERE file IS NOT NULL ORDER BY file, id DESC',
    `SELECT id, file, LEFT(sql, 200) AS sql, statements, status, error, ms, run_by_email, started_at, started_at < NOW() - INTERVAL '6 minutes' AS old FROM database_runs ORDER BY id DESC LIMIT 50`,
  ].map((q) => query(q).then((r) => r.rows, (e) => { if (e?.code === '42P01') return []; throw e; }))]);
  const by = new Map(last.map((r) => [r.file, r]));
  return {
    files: await Promise.all(files.sort(newestFirst).map(async (name) => {
      const r = by.get(name);
      const status = !r ? 'none' : r.status !== 'success' ? 'failed' : r.checksum.trim() === sha(await readFile(path.join(folder(), name), 'utf8')) ? 'success' : 'changed';
      return { name, undo: /_down\.sql$/.test(name), status, at: r?.started_at ?? null, by: r?.run_by_email ?? null };
    })),
    runs: runs.map(({ old, ...r }) => ({ ...r, id: Number(r.id), status: r.status === 'started' && old ? 'stopped' : r.status })),
  };
}

/** Only a name from the folder is ever opened, so a request cannot reach another file. */
export async function readMigration(name) {
  if (!(await names()).includes(name)) return null;
  const sql = await readFile(path.join(folder(), name), 'utf8');
  return { sql, checksum: sha(sql) };
}

/** job: { file, checksum } or { sql } */
export async function runSql(job, user) {
  let sql = job.sql; const file = job.file ?? null;
  if (file) {
    const f = await readMigration(file);
    if (!f) throw new RunRefused('Jeton has no such file.');
    if (f.checksum !== job.checksum) throw new RunRefused('The file has changed since you opened it. Open it again first.');
    sql = f.sql;
  }
  const split = splitSql(sql);
  if (!split.ok) throw new RunRefused(split.error);
  const { statements, alone } = split;
  if (!statements.length) throw new RunRefused('There is no SQL to run.');

  const from = Date.now(); const notes = []; let done = 0;
  const client = await openClient();
  let id = null;
  try {
    if (!alone) {
      await beginAs(client);
      if (!(await client.query('SELECT pg_try_advisory_xact_lock(997) AS got')).rows[0].got) throw new RunRefused('Another run is still going. Wait for it to finish.');
      // A change that waits for a busy table makes everybody else wait behind it, so it gives up after a while.
      await client.query("SET LOCAL lock_timeout = '20s'; SET LOCAL statement_timeout = '240s'");
    }
    await query(DATABASE_RUNS_SCHEMA);
    id = (await query('INSERT INTO database_runs (file, checksum, sql, statements, run_by, run_by_email) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id',
      [file, sha(sql), sql, statements.length, user.userId, user.email])).rows[0].id;
    const finish = (run) => run("UPDATE public.database_runs SET status = 'success', ms = $2 WHERE id = $1", [id, Date.now() - from]);
    for (const { sql: one } of statements) {
      const r = await client.query(one);
      if (r.fields?.length) notes.push(`Statement ${done + 1}: found ${r.rows.length} rows (not shown)`);
      else if (/^(INSERT|UPDATE|DELETE|MERGE)$/.test(r.command)) notes.push(`Statement ${done + 1}: ${r.rowCount} rows changed`);
      done++;
    }
    if (alone) await finish(query);
    else {
      // The script may have changed settings of this connection, which the database can hand to somebody else afterwards.
      await client.query('RESET SESSION AUTHORIZATION; RESET ROLE; RESET ALL');
      const kept = await finish((q, p) => client.query(q, p));
      if (kept.rowCount !== 1) throw new Error('The record of this run is gone, so nothing was kept.');
      await client.query('COMMIT');
    }
    return { ok: true, done, total: statements.length, ms: Date.now() - from, notes: notes.slice(0, 200) };
  } catch (e) {
    if (!alone) await client.query('ROLLBACK').catch(() => {});
    if (e instanceof RunRefused || id === null) throw e;
    const error = String(e?.message ?? e).slice(0, 1500); const ms = Date.now() - from;
    // Never over a success: if only the answer to COMMIT was lost, the record already says it happened.
    const marked = await query("UPDATE database_runs SET status = 'failed', error = $2, ms = $3 WHERE id = $1 AND status = 'started'", [id, `Statement ${Math.min(done + 1, statements.length)} of ${statements.length}: ${error}`, ms]).catch(() => null);
    if (marked?.rowCount === 0) return { ok: true, done, total: statements.length, ms, notes: notes.slice(0, 200) };
    return { ok: false, done, total: statements.length, ms, error, failedSql: statements[Math.min(done, statements.length - 1)].sql.slice(0, 1500), notes: [] };
  } finally { await client.end().catch(() => {}); } // closed, so nothing the script left behind is used again
}
