import { NextResponse } from 'next/server';
import { verifyAuth } from '../auth-utils.js';
import { StorageError } from './rules.js';
export const answer = (b, status = 200) => NextResponse.json(b, { status, headers: { 'cache-control': 'private, no-store' } });
export const signedIn = (run) => async (request, ctx) => {
  const auth = await verifyAuth(request); if (!auth) return answer({ error: 'Authentication required' }, 401);
  try { return await run({ request, auth, id: (await ctx?.params)?.id, q: new URL(request.url).searchParams }); } catch (e) { if (e instanceof StorageError) return answer({ error: e.message }, e.status); console.error('[files]', e.message); return answer({ error: 'Something went wrong on the server. The file was not saved.' }, 500); }
};
