/**
 * GET /api/subscriptions/drais - the DRAIS subscriptions, straight from DRAIS.
 * When DRAIS cannot be reached: the last list this same person was given, with its date. It is kept per
 * person because DRAIS shows each one only the schools they may see.
 */
import { NextResponse } from 'next/server';
import { query } from '@/lib/db.js';
import { requirePermission } from '@/lib/permissions.js';
import { extractRequestMetadata } from '@/lib/audit.js';
import { draisControl, DraisControlError } from '@/lib/drais-control.js';

export const dynamic = 'force-dynamic';

const TABLE = `CREATE TABLE IF NOT EXISTS drais_subscription_copy (user_id UUID PRIMARY KEY, data JSONB NOT NULL, saved_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`;
async function keep(userId, schools) {
  const save = () => query(
    `INSERT INTO drais_subscription_copy (user_id, data) VALUES ($1, $2) ON CONFLICT (user_id) DO UPDATE SET data = EXCLUDED.data, saved_at = NOW()`, [userId, JSON.stringify(schools)]);
  try { await save(); } catch (e) { if (e?.code !== '42P01') throw e; await query(TABLE); await save(); }
}
async function kept(userId) {
  try { return (await query(`SELECT data, saved_at FROM drais_subscription_copy WHERE user_id = $1`, [userId])).rows[0] ?? null; } catch (e) { if (e?.code === '42P01') return null; throw e; }
}

export async function GET(request) {
  const perm = await requirePermission(request, 'drais.view');
  if (perm instanceof NextResponse) return perm;
  const { userId, email } = perm.auth; const answer = (body) => NextResponse.json(body, { headers: { 'cache-control': 'no-store' } });
  let why; let refused = false;
  try {
    const r = await draisControl({ path: 'subscriptions', user: { id: userId, name: email }, ip: extractRequestMetadata(request).ip.split(',')[0].trim() });
    if (r.status === 200 && Array.isArray(r.data.schools)) {
      await keep(userId, r.data.schools).catch((e) => console.error('[drais subscriptions] copy not kept:', e?.message));
      return answer({ live: true, schools: r.data.schools, at: new Date().toISOString() });
    }
    // DRAIS answered and said no: an old copy must not show what this person may no longer see.
    refused = r.status === 401 || r.status === 403;
    why = refused ? 'DRAIS did not let you see subscriptions. Check your link on the Connection page.' : `DRAIS could not give the list (${r.status}).`;
  } catch (e) {
    if (!(e instanceof DraisControlError)) throw e;
    why = e.message;
    if (e.code === 'NOT_CONNECTED') return answer({ live: false, connected: false, schools: [], at: null, why });
  }
  const copy = refused ? null : await kept(userId);
  return answer({ live: false, connected: true, schools: copy?.data ?? [], at: copy?.saved_at ?? null, why });
}
