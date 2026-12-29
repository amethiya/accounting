import { passwordPolicy } from '@books/shared';
import { config } from 'dotenv';
import { isAbsolute, resolve } from 'node:path';
import { z } from 'zod';

// The workspace keeps a single .env at the repo root, but scripts run with their
// own package as the working directory, so the default dotenv lookup misses it.
// Load the root file first, then any package-local .env, which wins if present.
// This file lives at Backend/api/src/config, four levels below repo root
// (config -> src -> api -> Backend -> root).
const REPO_ROOT = resolve(import.meta.dirname, '../../../..');
config({ path: resolve(REPO_ROOT, '.env') });
config();

const LIVE_SECRET_MIN = 32;

/**
 * The complete set of environment variables the API needs (HANDOFF §11).
 * Anything not listed here should not be read from process.env elsewhere —
 * add it here first so it is validated and fails fast, in one place.
 */
const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  /** T-1307: the API log level (`debug` shows the PDF renderer's blocked-request count). Tests stay silent. */
  API_LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  /** Runtime connection. Must be a non-owner role so RLS policies apply (see migration 0001). */
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  /** Owner connection, used only by migrations. Falls back to DATABASE_URL for convenience. */
  DATABASE_MIGRATION_URL: z.string().min(1).optional(),
  REDIS_URL: z.string().min(1, 'REDIS_URL is required'),
  JWT_SECRET: z.string().min(1, 'JWT_SECRET is required'),
  JWT_REFRESH_SECRET: z.string().min(1, 'JWT_REFRESH_SECRET is required'),
  FILE_STORAGE_PATH: z.string().min(1, 'FILE_STORAGE_PATH is required'),
  PARSER_SERVICE_URL: z.string().url('PARSER_SERVICE_URL must be a valid URL'),
  DEFAULT_BRAND: z.string().min(1, 'DEFAULT_BRAND is required'),
  /** Global per-IP request limit per minute (@fastify/rate-limit). One page load of the portal makes 30 to 70 requests, and an office shares one address, so 100 locked accountants out; 3000 is what docker-compose.prod.yml already sets. */
  RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(3000),
  /** The addresses of the reverse proxy in front of the API (IP, CIDR, or `uniquelocal` for a private network). With it the rate limit and the audit log see the visitor's address, not the proxy's. Unset when browsers call the API directly: they could then make up their own address. */
  TRUST_PROXY: z.string().trim().min(1).optional(),
  /** T-0703: how long an invitation link stays valid. 168 hours = 7 days (Q-USR-01 A). */
  INVITE_TTL_HOURS: z.coerce.number().int().min(1).max(24 * 90).default(168),
  /** T-0703 D7: `file` is the only transport (HANDOFF §0, §9.11): .eml files under FILE_STORAGE_PATH/mail-outbox. */
  MAIL_TRANSPORT: z.enum(['file']).default('file'),
  /** The From address of outgoing mail. */
  MAIL_FROM: z.string().min(1, 'MAIL_FROM is required').email('MAIL_FROM must be an email address'),
  /** The web app's public origin: the base of the link in an invitation email (D5). */
  WEB_APP_URL: z.string().url('WEB_APP_URL must be a valid URL'),
  /** The public website's address. Referral links open its contact page; without it customers share only their code. */
  WEBSITE_URL: z.string().url('WEBSITE_URL must be a valid URL').optional(),
  /** T-2302 D1: the platform's base domain. `<partner-slug>.<this>` selects that partner's brand (Q-WL-01 A). `*.localhost` resolves to 127.0.0.1 in Chrome and Firefox. */
  PLATFORM_BASE_DOMAIN: z.string().trim().min(1).default('localhost'),
  /** T-5601: the host name a partner's own domain points to (CNAME). Defaults to PLATFORM_BASE_DOMAIN. */
  PARTNER_DOMAIN_TARGET: z.string().trim().min(1).optional(),
  /** T-2302 D1: the API's public origin; T-2303 uses it for absolute image URLs in email. */
  API_PUBLIC_URL: z.string().url().optional(),
  /** T-2105: the folder nightly encrypted backups go to, best on another disk. Backups are off until this and BACKUP_KEY are set. */
  BACKUP_PATH: z.string().trim().min(1).refine(isAbsolute, 'BACKUP_PATH must be an absolute path').optional(),
  /** T-2105: the secret backups are encrypted with. Keep a copy away from this server: without it no backup can be opened. */
  BACKUP_KEY: z.string().min(32, 'BACKUP_KEY must be at least 32 characters').optional(),
  /** T-2105: how many backups to keep; the oldest go first. */
  BACKUP_KEEP: z.coerce.number().int().min(1).max(3650).default(14),
  /** T-2105: a role that may read past row security (superuser or BYPASSRLS). Defaults to DATABASE_MIGRATION_URL. */
  BACKUP_DATABASE_URL: z.string().min(1).optional(),
  /** T-2105: the folder with pg_dump and pg_restore, when they are not on the PATH. */
  PG_BIN_PATH: z.string().min(1).optional(),
  /** T-2204: how customers pay the platform online. `mock` = a test page where no money moves; ignored in production. */
  PAYMENT_GATEWAY: z.enum(['none', 'mock']).default('none'),
  /** Cash from one person in one day at or above this many rupees shows a reminder of the income-tax limit. It never blocks. */
  CASH_RECEIPT_WARNING_AMOUNT: z.string().regex(/^\d+(\.\d{1,2})?$/).default('200000'),
  /** Signs payment notifications. Optional for `mock`, which otherwise makes its own secret at every start. */
  PAYMENT_WEBHOOK_SECRET: z.string().min(16).optional(),
  /** Bills by WhatsApp: the number customers write to, in digits with country code. The five below go together; without them WhatsApp is off. */
  WHATSAPP_NUMBER: z.string().regex(/^[1-9][0-9]{7,14}$/, 'WHATSAPP_NUMBER must be digits with country code, such as 919876543210').optional(),
  /** Meta's own id of that number (WhatsApp > API setup). */
  WHATSAPP_PHONE_NUMBER_ID: z.string().min(1).optional(),
  /** A permanent system user token with the whatsapp_business_messaging permission. */
  WHATSAPP_ACCESS_TOKEN: z.string().min(1).optional(),
  /** The Meta app's secret: it proves that a message really came from WhatsApp. */
  WHATSAPP_APP_SECRET: z.string().min(1).optional(),
  /** Any long random text; typed once into Meta's webhook form so it knows this server is yours. */
  WHATSAPP_VERIFY_TOKEN: z.string().min(16).optional(),
  WHATSAPP_API_URL: z.string().url().default('https://graph.facebook.com/v25.0'),
  /** T-6102: alerts on the phone app. `expo` hands them to Expo's push service, which passes them to Google and Apple. */
  PUSH_SERVICE: z.enum(['none', 'expo']).default('none'),
  /** Only when "enhanced security for push" is switched on in the Expo account. */
  PUSH_ACCESS_TOKEN: z.string().min(1).or(z.literal('')).optional(),
  PUSH_API_URL: z.string().url().default('https://exp.host/--/api/v2/push/send'),
  /** For tests and local trials only: every AI company's address is replaced by this one. The key itself is entered in the admin portal, never here. */
  AI_API_URL: z.string().url().optional(),
  /** For tests and local trials only: replaces the GST company's address. The account itself is entered in the admin portal. */
  GST_CONNECT_API_URL: z.string().url().optional(),
  /** Read only by src/scripts/setup.ts: the first Super Admin of a new server, created only while there is none. */
  FIRST_ADMIN_EMAIL: z.string().trim().email().or(z.literal('')).optional(),
  FIRST_ADMIN_PASSWORD: passwordPolicy.or(z.literal('')).optional(),
}).refine((e) => {
  const set = [e.WHATSAPP_NUMBER, e.WHATSAPP_PHONE_NUMBER_ID, e.WHATSAPP_ACCESS_TOKEN, e.WHATSAPP_APP_SECRET, e.WHATSAPP_VERIFY_TOKEN].filter((v) => v !== undefined).length;
  return set === 0 || set === 5;
}, { path: ['WHATSAPP_NUMBER'], message: 'Set all five WHATSAPP_ values together, or none' }).refine((e) => (e.BACKUP_PATH === undefined) === (e.BACKUP_KEY === undefined), { path: ['BACKUP_KEY'], message: 'BACKUP_PATH and BACKUP_KEY must be set together' }).superRefine((e, ctx) => {
  // Anyone who knows these can sign in as anyone, and the sample values are public.
  if (e.NODE_ENV !== 'production') return;
  for (const key of ['JWT_SECRET', 'JWT_REFRESH_SECRET'] as const) {
    if (e[key].length < LIVE_SECRET_MIN) ctx.addIssue({ code: z.ZodIssueCode.custom, path: [key], message: `must be at least ${LIVE_SECRET_MIN} random characters on a live server` });
  }
  if (e.JWT_SECRET === e.JWT_REFRESH_SECRET) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['JWT_REFRESH_SECRET'], message: 'must differ from JWT_SECRET' });
});

export type Env = z.infer<typeof envSchema>;

/**
 * Validates a raw environment (defaults to `process.env`) and returns a typed,
 * safe-to-use config object. Throws a single readable error listing every
 * missing/invalid variable — fail fast rather than crash later on `undefined`.
 */
export function loadEnv(source: Record<string, string | undefined> = process.env): Env {
  const result = envSchema.safeParse(source);

  if (!result.success) {
    const problems = result.error.issues.map(
      (issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`,
    );
    throw new Error(
      `Invalid environment configuration. Fix the following and restart:\n${problems.join('\n')}`,
    );
  }

  return result.data;
}

/**
 * The app's live environment, validated once at import time. Importing this
 * module with required variables missing crashes the process immediately —
 * that is the intended fail-fast behaviour, not a bug.
 */
export const env = loadEnv();

/**
 * Absolute directory both services read uploaded files from (M2-D12). A
 * relative FILE_STORAGE_PATH resolves against the REPO ROOT — the same anchor
 * as the `.env` lookup above — never against the process working directory,
 * which differs between `pnpm --filter` scripts, the worker and tests.
 * Backend/parser resolves it the same way (`Path(__file__).resolve().parents[3]`).
 */
export const FILE_STORAGE_ROOT = isAbsolute(env.FILE_STORAGE_PATH)
  ? resolve(env.FILE_STORAGE_PATH)
  : resolve(REPO_ROOT, env.FILE_STORAGE_PATH);

/** The website's address without a trailing slash, or null when it is not set. */
export const WEBSITE_URL = env.WEBSITE_URL?.replace(/\/+$/, '') ?? null;
/** T-2302 D1: the API's public origin (no trailing slash). */
export const API_PUBLIC_URL = (env.API_PUBLIC_URL ?? `http://localhost:${env.PORT}`).replace(/\/+$/, '');
