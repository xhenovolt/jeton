/** Puts the name of the person on a change, for the history the database writes by itself. Used by db.js only. */
import { HISTORY_SCHEMA, SECRET, WATCHED } from './schema.js';
import { who } from './who.js';

const TARGET = new RegExp(`\\b(?:insert\\s+into|update|delete\\s+from)\\s+(?:only\\s+)?(?:public\\.)?"?(?:${[...WATCHED, ...SECRET].join('|')})"?(?![\\w"])`, 'i');
/** Only changes to a watched table cost anything extra. */
export const needsName = (text) => typeof text === 'string' && !!who()?.user && TARGET.test(text);

const nameText = (client) => { const { user, via, ip } = who() ?? {}; return user ? `SELECT set_config('jeton.who', ${client.escapeLiteral(JSON.stringify({ user, via, ip }))}, true)` : null; };

/** Makes the tables on first use, and starts watching tables that were added later. Never stops the work itself. */
const state = (globalThis.__jetonHistory ??= { ready: null });
export const startHistory = (client) => (state.ready ??= (async () => {
  try {
    await client.query(`BEGIN; SET LOCAL lock_timeout = '3s'; SELECT pg_advisory_xact_lock(1007)`);
    const made = (await client.query(`SELECT to_regprocedure('jeton_history_start()') IS NOT NULL AS made`)).rows[0].made;
    await client.query(made ? 'SELECT jeton_history_start()' : HISTORY_SCHEMA);
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[history] could not start:', e.message);
    setTimeout(() => { state.ready = null; }, 600_000).unref?.();
  }
})());

/** BEGIN, with the name of the person. For code that holds its own connection. */
export async function beginAs(client) {
  if (who()?.user) await startHistory(client);
  const name = nameText(client); await client.query(name ? `BEGIN; ${name}` : 'BEGIN');
}

/** One change with a name on it. A lost connection after COMMIT was sent is not tried again: it may have been saved. */
export async function runAs(client, text, params) {
  await beginAs(client); let sent = false;
  try {
    const result = await client.query(text, params);
    sent = true; await client.query('COMMIT'); return result;
  } catch (e) {
    if (sent) e.maybeSaved = true; else await client.query('ROLLBACK').catch(() => {});
    throw e;
  }
}
