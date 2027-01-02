/** Where uploaded files go. Superadmin only. The secret is never sent back. */
import { NextResponse } from 'next/server';
import { requireSuperadmin } from '@/lib/storage/superadmin.js';
import { logAuthEvent, extractRequestMetadata } from '@/lib/audit.js';
import { answer } from '@/lib/storage/route.js';
import { StorageError } from '@/lib/storage/rules.js';
import { saveStorage, storageSettings } from '@/lib/storage/service.js';
export const dynamic = 'force-dynamic';
const fail = (e) => (e instanceof StorageError ? answer({ error: e.message }, e.status) : (console.error('[storage]', e.message), answer({ error: 'Something went wrong on the server. Nothing was changed.' }, 500)));
export async function GET(request) { const auth = await requireSuperadmin(request); if (auth instanceof NextResponse) return auth; try { return answer(await storageSettings()); } catch (e) { return fail(e); } }
export async function PUT(request) {
  const auth = await requireSuperadmin(request); if (auth instanceof NextResponse) return auth;
  try { const done = await saveStorage(await request.json().catch(() => ({})), auth.userId); await logAuthEvent('FILE_STORAGE_CHANGED', auth.userId, done, { ip: extractRequestMetadata(request).ip?.split(',')[0].trim() }); return answer(await storageSettings()); } catch (e) { return fail(e); }
}
