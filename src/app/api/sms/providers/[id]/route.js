/**
 * One SMS provider. All of it needs sms.manage.
 *   POST { action: 'check' }                 asks the provider whether the login works, and the balance
 *        { action: 'test', id, phone }       sends one real SMS through it
 *        { action: 'main' | 'backup' | 'none' }
 *   DELETE
 */
import { NextResponse } from 'next/server';
import { requirePermission } from '@/lib/permissions.js';
import { logAuthEvent, extractRequestMetadata } from '@/lib/audit.js';
import { toE164Ug, UG_PHONE_HINT } from '@/lib/phone-ug.js';
import { checkProvider, removeProvider, sendSms, setRole } from '@/lib/sms/service.js';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;
const fail = (error, status = 400) => NextResponse.json({ error }, { status });

export async function POST(request, { params }) {
  const perm = await requirePermission(request, 'sms.manage');
  if (perm instanceof NextResponse) return perm;
  const id = Number((await params).id); const b = await request.json().catch(() => ({}));
  const ip = extractRequestMetadata(request).ip?.split(',')[0].trim(); let r;
  if (b.action === 'check') r = await checkProvider(id);
  else if (b.action === 'test') {
    const phone = toE164Ug(b.phone);
    if (!phone) return fail(UG_PHONE_HINT);
    if (!/^[0-9a-f-]{36}$/i.test(String(b.id))) return fail('Invalid request');
    r = await sendSms({ id: b.id, phone, text: 'Test message from Jeton. SMS works.', user: perm.auth, providerId: id });
  } else if (['main', 'backup', 'none'].includes(b.action)) r = await setRole(id, b.action === 'none' ? null : b.action);
  else return fail('Unknown action');
  if (b.action !== 'check') await logAuthEvent(`SMS_PROVIDER_${b.action.toUpperCase()}`, perm.auth.userId, { provider: id, error: r.error }, { ip });
  return r.error ? fail(r.error) : NextResponse.json({ success: true, ...r });
}

export async function DELETE(request, { params }) {
  const perm = await requirePermission(request, 'sms.manage');
  if (perm instanceof NextResponse) return perm;
  const id = Number((await params).id); const r = await removeProvider(id);
  await logAuthEvent('SMS_PROVIDER_REMOVED', perm.auth.userId, { provider: id, error: r.error }, { ip: extractRequestMetadata(request).ip?.split(',')[0].trim() });
  return r.error ? fail(r.error) : NextResponse.json({ success: true });
}
