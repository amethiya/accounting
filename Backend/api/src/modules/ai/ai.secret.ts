import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

import { env } from '../../config/env.js';

/** The AI company's key at rest. It must be read back to be used, so it is encrypted, not hashed. Bound to this server's JWT_SECRET: change that and the key must be typed in again. */
const KEY = createHash('sha256').update(`ai-key:${env.JWT_SECRET}`).digest();
const IV = 12;
const TAG = 16;

export function sealKey(plain: string): string {
  const iv = randomBytes(IV);
  const cipher = createCipheriv('aes-256-gcm', KEY, iv);
  const body = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64');
}

/** Null when it cannot be read back, which means the server's secret has changed since. */
export function openKey(sealed: string): string | null {
  try {
    const bytes = Buffer.from(sealed, 'base64');
    const decipher = createDecipheriv('aes-256-gcm', KEY, bytes.subarray(0, IV));
    decipher.setAuthTag(bytes.subarray(IV, IV + TAG));
    return Buffer.concat([decipher.update(bytes.subarray(IV + TAG)), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}
