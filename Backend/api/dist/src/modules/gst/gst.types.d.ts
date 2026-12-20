import type { PoolClient } from 'pg';
/** Request context for the company-scoped GST services. The company always comes from the session, never the client. */
export interface GstCtx {
    client: PoolClient;
    companyId: string;
    actor: {
        userId: string;
        ip: string;
        requestId: string;
    };
}
/** Platform-scope context (the GST rules admin). */
export interface GstPlatformCtx {
    client: PoolClient;
    actor: {
        userId: string;
        ip: string;
        requestId: string;
    };
}
export interface RuleRow {
    key: string;
    effectiveFrom: string;
    value: string;
    note: string;
    createdBy: {
        id: string;
        name: string;
    };
    createdAt: string;
}
export interface SettingsRow {
    returnFrequency: 'monthly' | 'quarterly';
    itcBasis: 'matched_2b' | 'books';
    aatoBand: 'upto_5cr' | 'above_5cr';
    version: number;
    updatedAt: string;
    updatedBy: {
        id: string;
        name: string;
    } | null;
}
