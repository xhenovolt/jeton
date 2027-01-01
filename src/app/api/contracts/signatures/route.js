/** Signatures kept in Jeton, such as the CEO's. GET, POST { name, title, image }, DELETE ?id=. contracts.sign */
import { answer, withRight } from '@/lib/contracts/route.js';
import { addSignature, isId, listSignatures, removeSignature } from '@/lib/contracts/service.js';

export const dynamic = 'force-dynamic';

export const GET = withRight('sign', async () => answer({ signatures: await listSignatures() }));
export const POST = withRight('sign', async ({ body, auth, log }) => {
  const b = await body(); const id = await addSignature(b, auth.userId); await log('SIGNATURE_SAVED', { signature: id, name: String(b.name).slice(0, 120) });
  return answer({ id });
});
export const DELETE = withRight('sign', async ({ q, log }) => {
  if (!isId(q.get('id'))) return answer({ error: 'Invalid request' }, 400);
  await log('SIGNATURE_DELETED', { signature: q.get('id'), ...(await removeSignature(q.get('id'))) }); return answer({ success: true });
});
