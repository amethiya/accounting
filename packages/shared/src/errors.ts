import { z } from 'zod';

/** Wire shape of `FieldIssue` (validation-codes.ts). `code` stays a plain string so a newer server's code never breaks an older client's parse. */
const fieldIssue = z.object({
  code: z.string(),
  params: z.record(z.string(), z.union([z.string(), z.number()])).optional(),
});

/**
 * The single error envelope every endpoint returns (HANDOFF §6.5).
 * `code` is the coarse, stable class (`NOT_FOUND`); `reason` is the
 * fine-grained code the UI translates (`MASTERS_PARTY_NOT_FOUND`) and
 * `params` the values its wording needs (T-0502 D1-D3). The server always
 * sets `reason`; it is optional here only so a non-API response (a proxy's
 * HTML 502) still parses on the client. `message` and `fields` are English
 * developer fallbacks and must not be rendered by the UI.
 */
export const errorEnvelope = z.object({
  error: z.object({
    code: z.string(),
    reason: z.string().optional(),
    message: z.string(),
    params: z.record(z.string(), z.union([z.string(), z.number()])).optional(),
    /** English fallback of the field-level problems, keyed by the field path. */
    fields: z.record(z.string(), z.array(z.string())).optional(),
    /** The same problems as codes (same paths, same order). */
    fieldIssues: z.record(z.string(), z.array(fieldIssue)).optional(),
    /** Structured extra data for a few reasons (T-2301: contrast violations). Never rendered as prose. */
    details: z.record(z.string(), z.unknown()).optional(),
  }),
});
export type ErrorEnvelope = z.infer<typeof errorEnvelope>;

/**
 * Error codes shared with both portals. Add here, never inline a string at a call site.
 */
export const ERROR_CODES = {
  UNAUTHENTICATED: 'UNAUTHENTICATED',
  /** The session was ended elsewhere — see docs/security/single-active-session.md. */
  SESSION_REVOKED: 'SESSION_REVOKED',
  /** Too many failed login attempts; distinct from a plain wrong password (T-0204). */
  ACCOUNT_LOCKED: 'ACCOUNT_LOCKED',
  /** Correct password, but the account has MFA enabled and no code was submitted yet (T-0204). */
  MFA_REQUIRED: 'MFA_REQUIRED',
  FORBIDDEN: 'FORBIDDEN',
  COMPANY_REQUIRED: 'COMPANY_REQUIRED',
  COMPANY_FORBIDDEN: 'COMPANY_FORBIDDEN',
  VALIDATION_FAILED: 'VALIDATION_FAILED',
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  UNBALANCED_VOUCHER: 'UNBALANCED_VOUCHER',
  PERIOD_LOCKED: 'PERIOD_LOCKED',
  PARSER_UNAVAILABLE: 'PARSER_UNAVAILABLE',
  RATE_LIMITED: 'RATE_LIMITED',
  INTERNAL: 'INTERNAL',
} as const;

export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];
