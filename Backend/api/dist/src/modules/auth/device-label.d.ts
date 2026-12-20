/**
 * A short, human-readable label derived from a User-Agent header, e.g.
 * "Chrome on macOS" (db/schema/identity.ts: `user_sessions.device_label`).
 * Deliberately a small heuristic rather than a new dependency — good enough
 * for a session list, not a full UA parser.
 */
export declare function deriveDeviceLabel(userAgent: string | null | undefined): string | null;
