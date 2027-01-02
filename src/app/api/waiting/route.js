/** GET: everything that waits for a decision, as far as this person may see it. ?count=1: only how many wait for them. */
import { NextResponse } from 'next/server';
import { verifyAuth } from '@/lib/auth-utils.js';
import { waitingFor } from '@/lib/waiting/service.js';
export const dynamic = 'force-dynamic';
const answer = (b, status = 200) => NextResponse.json(b, { status, headers: { 'cache-control': 'private, no-store' } });
export async function GET(request) {
  const auth = await verifyAuth(request); if (!auth) return answer({ error: 'Sign in first' }, 401);
  try { const w = await waitingFor(auth); return answer(new URL(request.url).searchParams.get('count') ? { count: w.yours.length } : { ...w, superadmin: auth.is_superadmin === true }); } catch (e) { console.error('[waiting]', e.message); return answer({ error: 'The list could not be loaded' }, 500); }
}
