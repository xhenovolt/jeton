/** GET: a file kept in Jeton's own database, for whoever is signed in and has its address. */
import { NextResponse } from 'next/server';
import { signedIn } from '@/lib/storage/route.js';
import { shown } from '@/lib/storage/rules.js';
import { storedFile } from '@/lib/storage/service.js';
export const dynamic = 'force-dynamic';
export const GET = signedIn(async ({ request, id }) => {
  const f = await storedFile(id); const inline = shown(f.type); const headers = { 'content-type': inline ? f.type : 'application/octet-stream', 'content-disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(f.name)}`, 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox", 'cache-control': 'private, max-age=86400, immutable', 'accept-ranges': 'bytes' };
  // Browsers ask for parts of a film or a recording, and some do not play it otherwise.
  const m = /^bytes=(\d+)-(\d*)$/.exec(request.headers.get('range') ?? ''); if (m) { const from = Number(m[1]); const to = Math.min(m[2] ? Number(m[2]) : f.size - 1, f.size - 1); if (from > to) return new NextResponse(null, { status: 416, headers: { 'content-range': `bytes */${f.size}` } }); return new NextResponse(f.content.subarray(from, to + 1), { status: 206, headers: { ...headers, 'content-range': `bytes ${from}-${to}/${f.size}`, 'content-length': String(to - from + 1) } }); }
  return new NextResponse(f.content, { headers: { ...headers, 'content-length': String(f.size) } });
});
