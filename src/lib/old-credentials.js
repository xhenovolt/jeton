import crypto from 'crypto';

/** Read a value saved in the old `iv:data` format, or null if no known key opens it. */
export function readOldCredential(stored) {
  const [iv, data] = String(stored).split(':');
  for (const key of [process.env.CREDENTIALS_ENCRYPTION_KEY, '0'.repeat(32)]) {
    if (!key) continue;
    try {
      const d = crypto.createDecipheriv('aes-256-cbc', Buffer.from(key.padEnd(32)), Buffer.from(iv, 'hex'));
      return d.update(data, 'hex', 'utf8') + d.final('utf8');
    } catch { /* not this key */ }
  }
  return null;
}
