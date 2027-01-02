/** POST ?for=chat, profile, cover or design: the file itself as the body, its name in x-file-name. Gives back its address. */
import { answer, signedIn } from '@/lib/storage/route.js';
import { mayUpload } from '@/lib/storage/may.js';
import { keepFile } from '@/lib/storage/service.js';
export const dynamic = 'force-dynamic';
export const POST = signedIn(async ({ request, auth, q }) => {
  const type = request.headers.get('content-type'); const purpose = q.get('for');
  let name = ''; try { name = decodeURIComponent(request.headers.get('x-file-name') ?? ''); } catch { /* a name that cannot be read is left out */ }
  await mayUpload(auth, purpose, { type, size: Number(request.headers.get('content-length')) || 0, name });
  const bytes = Buffer.from(await request.arrayBuffer());
  const f = await keepFile({ purpose, name, type, bytes, userId: auth.userId }); return answer({ url: f.url, place: f.place }, 201);
});
