import argon2 from 'argon2';

/**
 * Password hashing (T-0204). argon2id only — never store or compare a
 * plaintext password anywhere, and never log one (HANDOFF §9, T-0204 AC5).
 */

export async function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, { type: argon2.argon2id });
}

const NOBODY = hashPassword('nobody has this password');

/** Takes as long as checking a real password, and is always false: for an email that has no account. */
export async function verifyAgainstNothing(password: string): Promise<false> {
  await verifyPassword(await NOBODY, password);
  return false;
}

/**
 * Never throws on a malformed/foreign hash (e.g. a user row with a null or
 * corrupted `password_hash`) — treats it as "does not match" instead, so a
 * caller never has to worry about the password ending up in a thrown error.
 */
export async function verifyPassword(hash: string, password: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, password);
  } catch {
    return false;
  }
}
