/** POST ?for= { type, size, name }: a signed form, to send a file straight to Cloudinary. direct is null when it has to come to Jeton instead. */
import { answer, signedIn } from '@/lib/storage/route.js';
import { mayUpload } from '@/lib/storage/may.js';
import { MAX_NEON } from '@/lib/storage/rules.js';
import { ticket } from '@/lib/storage/service.js';
export const dynamic = 'force-dynamic';
export const POST = signedIn(async ({ request, auth, q }) => { const b = await request.json().catch(() => ({})); await mayUpload(auth, q.get('for'), { type: b.type, size: Number(b.size) || 0, name: String(b.name ?? '') }); return answer({ direct: await ticket(q.get('for'), b.type), most: MAX_NEON }); });
