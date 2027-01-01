/**
 * Runs migrations and SQL on Jeton's own database. Superadmin only, whatever permissions a role has.
 *   GET           the migration files with their last run, and the last runs
 *   GET ?file=    the SQL of one file
 *   POST { password, file, checksum } or { password, sql }    the password is asked every time; every run is recorded
 */
import { NextResponse } from 'next/server';
import { verifyAuth } from '@/lib/auth-utils.js';
import { verifyCredentials } from '@/lib/auth.js';
import { attemptIsBlocked, clearAttempts, WINDOW_MINUTES } from '@/lib/login-limit.js';
import { logAuthEvent, extractRequestMetadata } from '@/lib/audit.js';
import { listDatabase, MAX_SQL, readMigration, RunRefused, runSql } from '@/lib/database-runs.js';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const fail = (error, status) => NextResponse.json({ error }, { status });
const answer = (body) => NextResponse.json(body, { headers: { 'cache-control': 'no-store' } });

async function superadmin(request) {
  const auth = await verifyAuth(request);
  if (!auth) return fail('Sign in first', 401);
  return auth.is_superadmin ? auth : fail('Only a superadmin can use this page', 403);
}

export async function GET(request) {
  const auth = await superadmin(request);
  if (auth instanceof NextResponse) return auth;
  const name = new URL(request.url).searchParams.get('file');
  try {
    if (!name) return answer(await listDatabase());
    const file = await readMigration(name);
    return file ? answer(file) : fail('Jeton has no such file', 404);
  } catch (e) { console.error('[database]', e.message); return fail('The list could not be loaded', 500); }
}

export async function POST(request) {
  const auth = await superadmin(request);
  if (auth instanceof NextResponse) return auth;
  // A form on another website cannot send JSON without the browser asking first.
  if (!request.headers.get('content-type')?.startsWith('application/json')) return fail('JSON expected', 415);
  const b = await request.json().catch(() => null);
  const job = typeof b?.file === 'string' && typeof b.checksum === 'string' ? { file: b.file, checksum: b.checksum } : typeof b?.sql === 'string' ? { sql: b.sql } : null;
  if (!job || typeof b.password !== 'string') return fail('Invalid request', 400);
  if (job.sql?.length > MAX_SQL) return fail('The SQL is too long (1 MB at most)', 413);

  const ip = extractRequestMetadata(request).ip?.split(',')[0].trim() || null;
  if (await attemptIsBlocked(auth.email, ip)) return fail(`Too many attempts. Wait ${WINDOW_MINUTES} minutes and try again.`, 429);
  const user = await verifyCredentials(auth.email, b.password);
  if (!user || user.error) { await logAuthEvent('DATABASE_RUN_WRONG_PASSWORD', auth.userId, {}, { ip }); return fail('Wrong password', 403); }
  await clearAttempts(auth.email, ip);

  try {
    const r = await runSql(job, auth);
    await logAuthEvent(r.ok ? 'DATABASE_RUN' : 'DATABASE_RUN_FAILED', auth.userId, { file: job.file ?? null, statements: r.total, error: r.error }, { ip });
    return answer(r);
  } catch (e) {
    if (e instanceof RunRefused) return fail(e.message, 409);
    console.error('[database] run', e.message);
    return fail('The run could not start. Nothing was changed.', 500);
  }
}
