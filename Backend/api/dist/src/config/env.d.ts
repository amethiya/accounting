import { z } from 'zod';
/**
 * The complete set of environment variables the API needs (HANDOFF §11).
 * Anything not listed here should not be read from process.env elsewhere —
 * add it here first so it is validated and fails fast, in one place.
 */
declare const envSchema: z.ZodObject<{
    NODE_ENV: z.ZodDefault<z.ZodEnum<["development", "test", "production"]>>;
    PORT: z.ZodDefault<z.ZodNumber>;
    /** T-1307: the API log level (`debug` shows the PDF renderer's blocked-request count). Tests stay silent. */
    API_LOG_LEVEL: z.ZodDefault<z.ZodEnum<["debug", "info", "warn", "error"]>>;
    /** Runtime connection. Must be a non-owner role so RLS policies apply (see migration 0001). */
    DATABASE_URL: z.ZodString;
    /** Owner connection, used only by migrations. Falls back to DATABASE_URL for convenience. */
    DATABASE_MIGRATION_URL: z.ZodOptional<z.ZodString>;
    REDIS_URL: z.ZodString;
    JWT_SECRET: z.ZodString;
    JWT_REFRESH_SECRET: z.ZodString;
    FILE_STORAGE_PATH: z.ZodString;
    PARSER_SERVICE_URL: z.ZodString;
    DEFAULT_BRAND: z.ZodString;
    /** Global per-IP request limit per minute (@fastify/rate-limit). */
    RATE_LIMIT_MAX: z.ZodDefault<z.ZodNumber>;
    /** T-0703: how long an invitation link stays valid. 168 hours = 7 days (Q-USR-01 A). */
    INVITE_TTL_HOURS: z.ZodDefault<z.ZodNumber>;
    /** T-0703 D7: `file` is the only transport (HANDOFF §0, §9.11): .eml files under FILE_STORAGE_PATH/mail-outbox. */
    MAIL_TRANSPORT: z.ZodDefault<z.ZodEnum<["file"]>>;
    /** The From address of outgoing mail. */
    MAIL_FROM: z.ZodString;
    /** The web app's public origin: the base of the link in an invitation email (D5). */
    WEB_APP_URL: z.ZodString;
    /** T-2302 D1: the platform's base domain. `<partner-slug>.<this>` selects that partner's brand (Q-WL-01 A). `*.localhost` resolves to 127.0.0.1 in Chrome and Firefox. */
    PLATFORM_BASE_DOMAIN: z.ZodDefault<z.ZodString>;
    /** T-2302 D1: the API's public origin; T-2303 uses it for absolute image URLs in email. */
    API_PUBLIC_URL: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    NODE_ENV: "development" | "test" | "production";
    PORT: number;
    API_LOG_LEVEL: "debug" | "info" | "warn" | "error";
    DATABASE_URL: string;
    REDIS_URL: string;
    JWT_SECRET: string;
    JWT_REFRESH_SECRET: string;
    FILE_STORAGE_PATH: string;
    PARSER_SERVICE_URL: string;
    DEFAULT_BRAND: string;
    RATE_LIMIT_MAX: number;
    INVITE_TTL_HOURS: number;
    MAIL_TRANSPORT: "file";
    MAIL_FROM: string;
    WEB_APP_URL: string;
    PLATFORM_BASE_DOMAIN: string;
    DATABASE_MIGRATION_URL?: string | undefined;
    API_PUBLIC_URL?: string | undefined;
}, {
    DATABASE_URL: string;
    REDIS_URL: string;
    JWT_SECRET: string;
    JWT_REFRESH_SECRET: string;
    FILE_STORAGE_PATH: string;
    PARSER_SERVICE_URL: string;
    DEFAULT_BRAND: string;
    MAIL_FROM: string;
    WEB_APP_URL: string;
    NODE_ENV?: "development" | "test" | "production" | undefined;
    PORT?: number | undefined;
    API_LOG_LEVEL?: "debug" | "info" | "warn" | "error" | undefined;
    DATABASE_MIGRATION_URL?: string | undefined;
    RATE_LIMIT_MAX?: number | undefined;
    INVITE_TTL_HOURS?: number | undefined;
    MAIL_TRANSPORT?: "file" | undefined;
    PLATFORM_BASE_DOMAIN?: string | undefined;
    API_PUBLIC_URL?: string | undefined;
}>;
export type Env = z.infer<typeof envSchema>;
/**
 * Validates a raw environment (defaults to `process.env`) and returns a typed,
 * safe-to-use config object. Throws a single readable error listing every
 * missing/invalid variable — fail fast rather than crash later on `undefined`.
 */
export declare function loadEnv(source?: Record<string, string | undefined>): Env;
/**
 * The app's live environment, validated once at import time. Importing this
 * module with required variables missing crashes the process immediately —
 * that is the intended fail-fast behaviour, not a bug.
 */
export declare const env: {
    NODE_ENV: "development" | "test" | "production";
    PORT: number;
    API_LOG_LEVEL: "debug" | "info" | "warn" | "error";
    DATABASE_URL: string;
    REDIS_URL: string;
    JWT_SECRET: string;
    JWT_REFRESH_SECRET: string;
    FILE_STORAGE_PATH: string;
    PARSER_SERVICE_URL: string;
    DEFAULT_BRAND: string;
    RATE_LIMIT_MAX: number;
    INVITE_TTL_HOURS: number;
    MAIL_TRANSPORT: "file";
    MAIL_FROM: string;
    WEB_APP_URL: string;
    PLATFORM_BASE_DOMAIN: string;
    DATABASE_MIGRATION_URL?: string | undefined;
    API_PUBLIC_URL?: string | undefined;
};
/**
 * Absolute directory both services read uploaded files from (M2-D12). A
 * relative FILE_STORAGE_PATH resolves against the REPO ROOT — the same anchor
 * as the `.env` lookup above — never against the process working directory,
 * which differs between `pnpm --filter` scripts, the worker and tests.
 * Backend/parser resolves it the same way (`Path(__file__).resolve().parents[3]`).
 */
export declare const FILE_STORAGE_ROOT: string;
/** T-2302 D1: the API's public origin (no trailing slash). */
export declare const API_PUBLIC_URL: string;
export {};
