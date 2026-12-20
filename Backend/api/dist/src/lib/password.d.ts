/**
 * Password hashing (T-0204). argon2id only — never store or compare a
 * plaintext password anywhere, and never log one (HANDOFF §9, T-0204 AC5).
 */
export declare function hashPassword(password: string): Promise<string>;
/**
 * Never throws on a malformed/foreign hash (e.g. a user row with a null or
 * corrupted `password_hash`) — treats it as "does not match" instead, so a
 * caller never has to worry about the password ending up in a thrown error.
 */
export declare function verifyPassword(hash: string, password: string): Promise<boolean>;
