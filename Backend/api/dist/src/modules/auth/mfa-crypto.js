import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { env } from '../../config/env.js';
/**
 * Encryption for `users.mfa_secret` ("TOTP secret, encrypted at rest" —
 * db/schema/identity.ts). This has to be reversible (TOTP verification needs
 * the plaintext secret back), unlike a password, which is one-way hashed in
 * lib/password.ts.
 *
 * The key is derived from JWT_SECRET rather than a new env var: adding
 * ENCRYPTION_KEY would mean editing config/env.ts, which is outside this
 * ticket's file set (see the report to the lead) and is shared, contended
 * ground with the other modules being built in parallel. Reusing existing
 * secret material via a one-way KDF (SHA-256) is a deliberate, narrow choice
 * to avoid that — flagged for the lead to confirm or replace with a
 * dedicated key later.
 */
const KEY = createHash('sha256').update(env.JWT_SECRET).digest();
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;
export function encryptMfaSecret(plainSecret) {
    const iv = randomBytes(IV_LENGTH);
    const cipher = createCipheriv('aes-256-gcm', KEY, iv);
    const encrypted = Buffer.concat([cipher.update(plainSecret, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return Buffer.concat([iv, tag, encrypted]).toString('base64');
}
export function decryptMfaSecret(stored) {
    const buf = Buffer.from(stored, 'base64');
    const iv = buf.subarray(0, IV_LENGTH);
    const tag = buf.subarray(IV_LENGTH, IV_LENGTH + AUTH_TAG_LENGTH);
    const encrypted = buf.subarray(IV_LENGTH + AUTH_TAG_LENGTH);
    const decipher = createDecipheriv('aes-256-gcm', KEY, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
}
//# sourceMappingURL=mfa-crypto.js.map