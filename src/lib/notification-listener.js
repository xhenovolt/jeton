/**
 * One database connection that listens for new notifications, shared by every open page.
 * The pool is small. When each page held a connection of its own, a handful of open tabs left none for anything else.
 */
import { getPool } from '@/lib/db.js';

const listeners = new Set();
let connecting = null; // the one connection, while anybody listens

function stop(broken) {
  const was = connecting; connecting = null;
  was?.then((client) => {
    client.removeAllListeners('notification');
    if (broken) return client.release(true);
    return client.query('UNLISTEN new_notification').then(() => client.release(), () => client.release(true));
  }, () => {});
}

async function connect() {
  const client = await getPool().connect();
  client.on('notification', (msg) => {
    let payload; try { payload = JSON.parse(msg.payload); } catch { return; }
    for (const l of listeners) l.onMessage(payload);
  });
  client.once('error', () => { const all = [...listeners]; listeners.clear(); stop(true); for (const l of all) l.onLost(); });
  try { await client.query('LISTEN new_notification'); } catch (e) { client.release(true); throw e; }
  return client;
}

/** Calls onMessage(payload) for each new notification, onLost() when the connection breaks. Resolves to a function that stops it. */
export async function listen(onMessage, onLost) {
  const l = { onMessage, onLost }; listeners.add(l);
  const mine = (connecting ??= connect());
  try { await mine; } catch (e) { listeners.delete(l); if (connecting === mine) connecting = null; throw e; }
  return () => { if (listeners.delete(l) && !listeners.size) stop(false); };
}
