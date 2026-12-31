/**
 * Signs a request to the DRAIS Control Center. DRAIS checks it against the public
 * key a super admin pasted there (DRAIS: src/lib/control/jeton-rules.ts; keep the two in step).
 */
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, sign } from 'node:crypto';

export const HEADER = 'x-jeton-request';

export function newKeyPair() {
  const pair = generateKeyPairSync('ed25519');
  return {
    publicKey: pair.publicKey.export({ format: 'der', type: 'spki' }).toString('base64'),
    privateKey: pair.privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64'),
  };
}

/** Short form both systems show, so a person can compare them. */
export const fingerprint = (publicKey) =>
  createHash('sha256').update(createPublicKey({ key: Buffer.from(publicKey, 'base64'), format: 'der', type: 'spki' }).export({ format: 'der', type: 'spki' }))
    .digest('hex').slice(0, 16).match(/.{4}/g).join(' ');

/** `path` includes the query. `id` is used once: DRAIS refuses the same change twice. */
export function signRequest(privateKey, { method, path, body = '', userId, name, ip, id, now = Date.now() }) {
  const part = Buffer.from(JSON.stringify({
    v: 1, sub: String(userId), name: name ?? '', ip: ip ?? null, iat: Math.floor(now / 1000), jti: id,
    m: method, p: path, h: createHash('sha256').update(body).digest('hex'),
  })).toString('base64url');
  const key = createPrivateKey({ key: Buffer.from(privateKey, 'base64'), format: 'der', type: 'pkcs8' });
  return `${part}.${sign(null, Buffer.from(part), key).toString('base64url')}`;
}
