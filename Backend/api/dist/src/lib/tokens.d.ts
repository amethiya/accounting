/**
 * Token shapes and lifetimes for T-0204 / T-0201.
 * See docs/security/single-active-session.md §2.2.
 */
/** Access token TTL: 10 minutes. */
export declare const ACCESS_TOKEN_TTL_SECONDS: number;
/** Refresh token TTL: 7 days. Also the Redis session-registry key TTL (design doc §3.1). */
export declare const REFRESH_TOKEN_TTL_SECONDS: number;
/**
 * T-0605: how long the immediately previous refresh token stays acceptable
 * after a rotation. Covers a rotated token that never reached the client
 * (reload mid-refresh, two tabs racing) without leaving a stolen old token
 * useful for more than this long.
 */
export declare const REFRESH_REUSE_GRACE_SECONDS = 30;
/** The claims carried by an access token — nothing else (design doc §2.2). */
export interface AccessTokenPayload {
    sub: string;
    sid: string;
}
/**
 * Opaque 256-bit random refresh token. Only ever stored as its SHA-256 hash
 * (hashToken below) — the plaintext value returned here is shown to the
 * client exactly once, at issuance.
 */
export declare function generateRefreshToken(): string;
/**
 * SHA-256 hex digest. Used for refresh tokens (`user_sessions.refresh_token_hash`)
 * and for MFA recovery codes alike — both are high-entropy random values compared
 * for exact match, so a fast one-way hash is appropriate (unlike passwords, which
 * use argon2id in lib/password.ts).
 */
export declare function hashToken(value: string): string;
/** A single-use MFA recovery code, formatted for readability, e.g. "7F2K-9XQ1-3RTS". */
export declare function generateRecoveryCode(): string;
/** T-0703: an invitation token. 256 random bits, base64url; only its SHA-256 (hashToken) is ever stored. */
export declare function generateInvitationToken(): string;
/** Constant-time comparison of two hex digests (T-0703). False for different lengths. */
export declare function hashesMatch(a: string, b: string): boolean;
