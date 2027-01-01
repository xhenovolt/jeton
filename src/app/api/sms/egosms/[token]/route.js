/** Delivery reports from EgoSMS. They are not signed, so the address holds a secret; without it nothing is read. */
import { NextResponse } from 'next/server';
import { timingSafeEqual } from 'node:crypto';
import { egoReport, reportToken } from '@/lib/sms/service.js';

export const dynamic = 'force-dynamic';

export async function POST(request, { params }) {
  const given = Buffer.from((await params).token); const expected = Buffer.from(reportToken() ?? '');
  if (!expected.length || given.length !== expected.length || !timingSafeEqual(given, expected)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const raw = await request.text(); let body = null;
  try { body = raw.length <= 10_000 ? JSON.parse(raw) : null; } catch { /* answered below */ }
  return (await egoReport(body)) ? NextResponse.json({ success: true }) : NextResponse.json({ error: 'Not a delivery report' }, { status: 400 });
}
