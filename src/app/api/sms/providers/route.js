/**
 * The companies that send Jeton's SMS. All of it needs sms.manage.
 *   GET                         the saved ones; a secret is only ever shown as "saved"
 *   POST { type, config }       adds one or changes it, after the provider accepted the login
 */
import { NextResponse } from 'next/server';
import { requirePermission } from '@/lib/permissions.js';
import { logAuthEvent, extractRequestMetadata } from '@/lib/audit.js';
import { keyMissing, listProviders, saveProvider } from '@/lib/sms/service.js';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const perm = await requirePermission(request, 'sms.manage');
  if (perm instanceof NextResponse) return perm;
  return NextResponse.json({ providers: await listProviders(true), keyMissing: keyMissing() }, { headers: { 'cache-control': 'no-store' } });
}

export async function POST(request) {
  const perm = await requirePermission(request, 'sms.manage');
  if (perm instanceof NextResponse) return perm;
  const b = await request.json().catch(() => ({}));
  const r = await saveProvider(String(b.type), b.config && typeof b.config === 'object' ? b.config : {}, perm.auth.userId);
  await logAuthEvent(r.error ? 'SMS_PROVIDER_REFUSED' : 'SMS_PROVIDER_SAVED', perm.auth.userId, { provider: String(b.type).slice(0, 30), error: r.error }, { ip: extractRequestMetadata(request).ip?.split(',')[0].trim() });
  return r.error ? NextResponse.json({ error: r.error }, { status: 400 }) : NextResponse.json({ success: true, id: r.id });
}
