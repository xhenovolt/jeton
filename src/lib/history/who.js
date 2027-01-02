/** Who is behind the request that is running now, so that a change in the database can carry a name. */
import { AsyncLocalStorage } from 'node:async_hooks';

// One for the whole process, even when the bundler puts this file in several places.
const store = (globalThis.__jetonWho ??= new AsyncLocalStorage());

/** Call it before the first await of a sign-in check: everything the route does after that sees the same object. */
export function begin(request) {
  const box = { user: null, via: null, ip: null };
  try {
    if (request?.url) box.via = `${request.method} ${new URL(request.url).pathname}`.slice(0, 200);
    box.ip = request?.headers?.get?.('x-forwarded-for')?.split(',')[0].trim().slice(0, 60) || null;
  } catch { /* only the name matters */ }
  store.enterWith(box);
  return box;
}
export const who = () => store.getStore() ?? null;
