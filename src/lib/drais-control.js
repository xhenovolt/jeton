/**
 * Jeton's way into the DRAIS Control Center.
 *
 * Jeton holds a private key, locked with ENCRYPTION_KEY; DRAIS holds the public one. Every
 * request says which Jeton person is asking. DRAIS decides what that person may do, from the
 * Control Center account they linked. Nothing DRAIS owns is stored here.
 */
import { randomUUID } from 'node:crypto';
import { query } from '@/lib/db.js';
import { encryptSecret, decryptSecret, isEncryptionKeyValid } from '@/lib/encryption.js';
import { HEADER, fingerprint, newKeyPair, signRequest } from '@/lib/drais-control-sign.js';

const TIMEOUT_MS = 20_000;
/** MarzPay and the banks are asked while these wait. Just under the route's own limit of 60 seconds. */
const MONEY_TIMEOUT_MS = 55_000;
export const MONEY_ROUTES = ['wallet', 'bills', 'pay'];

export class DraisControlError extends Error {
  constructor(message, status, code) { super(message); this.status = status; this.code = code; }
}

/** https://host of DRAIS, from DRAIS_CONTROL_URL or the address already used for the platform API. */
export function draisOrigin(env = process.env) {
  const raw = env.DRAIS_CONTROL_URL || env.DRAIS_PLATFORM_BASE_URL;
  try { return raw ? new URL(raw).origin : null; } catch { return null; }
}

const TABLE = `CREATE TABLE IF NOT EXISTS drais_control_key (
  id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1), public_key TEXT NOT NULL, private_key_encrypted TEXT NOT NULL,
  created_by TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`;

async function readKey() {
  const get = () => query('SELECT public_key, private_key_encrypted, created_at FROM drais_control_key WHERE id = 1');
  try { return (await get()).rows[0] ?? null; } catch (e) {
    if (e?.code !== '42P01') throw e; // anything but "table does not exist"
    await query(TABLE);
    return (await get()).rows[0] ?? null;
  }
}

/** What the Connection page shows. Never includes the private key. */
export async function connectionInfo() {
  const key = await readKey();
  return {
    address: draisOrigin(), canCreate: isEncryptionKeyValid(),
    publicKey: key?.public_key ?? null, fingerprint: key ? fingerprint(key.public_key) : null, createdAt: key?.created_at ?? null,
  };
}

/** Makes the key. With replace, the old one stops working: the new one has to be pasted into DRAIS. */
export async function createKey(userId, replace = false) {
  if (!isEncryptionKeyValid()) throw new DraisControlError('Jeton cannot keep a key safely yet: ENCRYPTION_KEY is missing or wrong in its settings.', 503, 'NO_ENCRYPTION_KEY');
  await readKey();
  const pair = newKeyPair();
  await query(
    `INSERT INTO drais_control_key (id, public_key, private_key_encrypted, created_by) VALUES (1, $1, $2, $3)
     ON CONFLICT (id) DO ${replace ? 'UPDATE SET public_key = EXCLUDED.public_key, private_key_encrypted = EXCLUDED.private_key_encrypted, created_by = EXCLUDED.created_by, created_at = NOW()' : 'NOTHING'}`,
    [pair.publicKey, encryptSecret(pair.privateKey), String(userId)]
  );
  return connectionInfo();
}

/**
 * One request to DRAIS for one person. Never repeated automatically: when the answer to a
 * change is lost, the person is told to look first.
 * Returns { status, data }.
 */
export async function draisControl({ method = 'GET', path, body, user, ip, id = randomUUID() }) {
  const origin = draisOrigin();
  if (!origin) throw new DraisControlError('Jeton does not know the address of DRAIS. Set DRAIS_CONTROL_URL in its settings.', 503, 'NO_ADDRESS');
  const key = await readKey();
  if (!key) throw new DraisControlError('Jeton is not connected to DRAIS yet.', 409, 'NOT_CONNECTED');
  let privateKey;
  try { privateKey = decryptSecret(key.private_key_encrypted); } catch {
    throw new DraisControlError('The connection key cannot be opened. ENCRYPTION_KEY was probably changed: make a new key on the Connection page.', 503, 'KEY_LOCKED');
  }
  const url = new URL(`/api/control-center/${path}`, origin);
  const text = method === 'GET' || body === undefined ? '' : JSON.stringify(body);
  const changing = method !== 'GET';
  let res;
  try {
    res = await fetch(url, {
      method, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(MONEY_ROUTES.includes(path.split('?')[0]) ? MONEY_TIMEOUT_MS : TIMEOUT_MS), body: text || undefined,
      headers: {
        ...(text ? { 'content-type': 'application/json' } : {}),
        [HEADER]: signRequest(privateKey, { method, path: url.pathname + url.search, body: text, userId: user.id, name: user.name, ip, id }),
      },
    });
  } catch (e) {
    console.error('[drais-control]', method, url.pathname, e?.name, e?.message);
    throw new DraisControlError(changing
      ? 'DRAIS did not answer, so this may or may not have been done. Refresh and check before trying again.'
      : 'DRAIS did not answer. Try again in a moment.', 504, 'NO_ANSWER');
  }
  const data = await res.json().catch(() => null);
  if (!data) throw new DraisControlError(`DRAIS answered with something Jeton cannot read (${res.status}).`, 502, 'BAD_ANSWER');
  return { status: res.status, data };
}
