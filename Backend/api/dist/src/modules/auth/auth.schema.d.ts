import { z } from 'zod';
export declare const loginBody: z.ZodObject<{
    email: z.ZodString;
    password: z.ZodString;
    /** Present only when the account has MFA enabled; otherwise omitted. */
    mfaCode: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    email: string;
    password: string;
    mfaCode?: string | undefined;
}, {
    email: string;
    password: string;
    mfaCode?: string | undefined;
}>;
export type LoginBody = z.infer<typeof loginBody>;
export declare const scopeTypeSchema: z.ZodEnum<["platform", "partner", "ca_firm", "company"]>;
export declare const loginResponse: z.ZodObject<{
    accessToken: z.ZodString;
    accessTokenExpiresInSeconds: z.ZodNumber;
    refreshToken: z.ZodString;
    refreshTokenExpiresInSeconds: z.ZodNumber;
    user: z.ZodObject<{
        id: z.ZodString;
        email: z.ZodString;
        fullName: z.ZodString;
        mfaEnabled: z.ZodBoolean;
    }, "strip", z.ZodTypeAny, {
        email: string;
        id: string;
        fullName: string;
        mfaEnabled: boolean;
    }, {
        email: string;
        id: string;
        fullName: string;
        mfaEnabled: boolean;
    }>;
    /**
     * Set only when the user holds exactly one role assignment (the common
     * case for a fresh demo/company user) — see auth.service.ts's
     * `resolveDefaultScope` for why a multi-scope user gets `null` here and
     * must pick a scope explicitly (via `X-Company-Id` or the equivalent for
     * a non-company scope) before permissions can be resolved.
     */
    defaultScope: z.ZodNullable<z.ZodObject<{
        scopeType: z.ZodEnum<["platform", "partner", "ca_firm", "company"]>;
        scopeId: z.ZodNullable<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        scopeType: "company" | "partner" | "platform" | "ca_firm";
        scopeId: string | null;
    }, {
        scopeType: "company" | "partner" | "platform" | "ca_firm";
        scopeId: string | null;
    }>>;
    /** Effective permission keys for `defaultScope`; empty when it is null. */
    permissions: z.ZodArray<z.ZodString, "many">;
}, "strip", z.ZodTypeAny, {
    permissions: string[];
    user: {
        email: string;
        id: string;
        fullName: string;
        mfaEnabled: boolean;
    };
    refreshToken: string;
    defaultScope: {
        scopeType: "company" | "partner" | "platform" | "ca_firm";
        scopeId: string | null;
    } | null;
    accessToken: string;
    accessTokenExpiresInSeconds: number;
    refreshTokenExpiresInSeconds: number;
}, {
    permissions: string[];
    user: {
        email: string;
        id: string;
        fullName: string;
        mfaEnabled: boolean;
    };
    refreshToken: string;
    defaultScope: {
        scopeType: "company" | "partner" | "platform" | "ca_firm";
        scopeId: string | null;
    } | null;
    accessToken: string;
    accessTokenExpiresInSeconds: number;
    refreshTokenExpiresInSeconds: number;
}>;
export type LoginResponse = z.infer<typeof loginResponse>;
/** MFA was required and the caller must resubmit with `mfaCode` — no tokens are issued yet. */
export declare const mfaRequiredResponse: z.ZodObject<{
    mfaRequired: z.ZodLiteral<true>;
}, "strip", z.ZodTypeAny, {
    mfaRequired: true;
}, {
    mfaRequired: true;
}>;
export declare const refreshBody: z.ZodObject<{
    refreshToken: z.ZodString;
}, "strip", z.ZodTypeAny, {
    refreshToken: string;
}, {
    refreshToken: string;
}>;
export type RefreshBody = z.infer<typeof refreshBody>;
export declare const refreshResponse: z.ZodObject<{
    accessToken: z.ZodString;
    accessTokenExpiresInSeconds: z.ZodNumber;
    refreshToken: z.ZodString;
    refreshTokenExpiresInSeconds: z.ZodNumber;
}, "strip", z.ZodTypeAny, {
    refreshToken: string;
    accessToken: string;
    accessTokenExpiresInSeconds: number;
    refreshTokenExpiresInSeconds: number;
}, {
    refreshToken: string;
    accessToken: string;
    accessTokenExpiresInSeconds: number;
    refreshTokenExpiresInSeconds: number;
}>;
export type RefreshResponse = z.infer<typeof refreshResponse>;
export declare const changePasswordBody: z.ZodObject<{
    currentPassword: z.ZodString;
    newPassword: z.ZodString;
}, "strip", z.ZodTypeAny, {
    currentPassword: string;
    newPassword: string;
}, {
    currentPassword: string;
    newPassword: string;
}>;
export type ChangePasswordBody = z.infer<typeof changePasswordBody>;
export declare const mfaEnrollResponse: z.ZodObject<{
    /** otpauth:// URI — the frontend renders this as a QR code. Never logged (HANDOFF security bar). */
    otpauthUrl: z.ZodString;
    /** Shown once, alongside the QR code, for manual entry. */
    secret: z.ZodString;
}, "strip", z.ZodTypeAny, {
    otpauthUrl: string;
    secret: string;
}, {
    otpauthUrl: string;
    secret: string;
}>;
export declare const mfaVerifyBody: z.ZodObject<{
    code: z.ZodString;
}, "strip", z.ZodTypeAny, {
    code: string;
}, {
    code: string;
}>;
export type MfaVerifyBody = z.infer<typeof mfaVerifyBody>;
export declare const mfaVerifyResponse: z.ZodObject<{
    /** Shown exactly once — store them safely, they cannot be retrieved again. */
    recoveryCodes: z.ZodArray<z.ZodString, "many">;
}, "strip", z.ZodTypeAny, {
    recoveryCodes: string[];
}, {
    recoveryCodes: string[];
}>;
export declare const mfaDisableBody: z.ZodObject<{
    password: z.ZodString;
}, "strip", z.ZodTypeAny, {
    password: string;
}, {
    password: string;
}>;
export type MfaDisableBody = z.infer<typeof mfaDisableBody>;
export declare const meResponse: z.ZodObject<{
    id: z.ZodString;
    email: z.ZodString;
    fullName: z.ZodString;
    mfaEnabled: z.ZodBoolean;
    /** T-0702: null = follow the company or brand default. */
    locale: z.ZodNullable<z.ZodEnum<["en", "hi"]>>;
}, "strip", z.ZodTypeAny, {
    email: string;
    id: string;
    fullName: string;
    locale: "en" | "hi" | null;
    mfaEnabled: boolean;
}, {
    email: string;
    id: string;
    fullName: string;
    locale: "en" | "hi" | null;
    mfaEnabled: boolean;
}>;
export declare const sessionResponse: z.ZodObject<{
    id: z.ZodString;
    deviceLabel: z.ZodNullable<z.ZodString>;
    userAgent: z.ZodNullable<z.ZodString>;
    ipAddress: z.ZodNullable<z.ZodString>;
    createdAt: z.ZodDate;
    lastSeenAt: z.ZodDate;
}, "strip", z.ZodTypeAny, {
    id: string;
    createdAt: Date;
    deviceLabel: string | null;
    userAgent: string | null;
    ipAddress: string | null;
    lastSeenAt: Date;
}, {
    id: string;
    createdAt: Date;
    deviceLabel: string | null;
    userAgent: string | null;
    ipAddress: string | null;
    lastSeenAt: Date;
}>;
export declare const sessionListResponse: z.ZodArray<z.ZodObject<{
    id: z.ZodString;
    deviceLabel: z.ZodNullable<z.ZodString>;
    userAgent: z.ZodNullable<z.ZodString>;
    ipAddress: z.ZodNullable<z.ZodString>;
    createdAt: z.ZodDate;
    lastSeenAt: z.ZodDate;
}, "strip", z.ZodTypeAny, {
    id: string;
    createdAt: Date;
    deviceLabel: string | null;
    userAgent: string | null;
    ipAddress: string | null;
    lastSeenAt: Date;
}, {
    id: string;
    createdAt: Date;
    deviceLabel: string | null;
    userAgent: string | null;
    ipAddress: string | null;
    lastSeenAt: Date;
}>, "many">;
export declare const userIdParams: z.ZodObject<{
    userId: z.ZodString;
}, "strip", z.ZodTypeAny, {
    userId: string;
}, {
    userId: string;
}>;
export type UserIdParams = z.infer<typeof userIdParams>;
export declare const sessionIdParams: z.ZodObject<{
    userId: z.ZodString;
    sid: z.ZodString;
}, "strip", z.ZodTypeAny, {
    userId: string;
    sid: string;
}, {
    userId: string;
    sid: string;
}>;
export type SessionIdParams = z.infer<typeof sessionIdParams>;
