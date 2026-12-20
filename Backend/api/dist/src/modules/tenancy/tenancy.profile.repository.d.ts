import type { PoolClient } from 'pg';
import { type CompanyEntityTypeValue, type CompanyRow } from './tenancy.repository.js';
/**
 * T-0704 — profile reads and writes. Plain parameterised SQL on the request's
 * RLS-scoped client, like tenancy.repository.ts. No business logic here.
 */
/** The full profile column set a `PUT` replaces (omitted optionals arrive as null). */
export interface ProfileWrite {
    name: string;
    legalName: string | null;
    gstin: string | null;
    pan: string | null;
    addressLine1: string;
    addressLine2: string | null;
    city: string | null;
    stateCode: string;
    pincode: string;
    phone: string;
    email: string;
    financialYearStartMonth: number;
    entityType: CompanyEntityTypeValue | null;
}
export declare function replaceProfile(client: PoolClient, companyId: string, p: ProfileWrite): Promise<CompanyRow | null>;
export declare function setLogo(client: PoolClient, companyId: string, logo: {
    key: string;
    contentType: string;
    sha256: string;
}): Promise<CompanyRow | null>;
/** Clears the logo columns; the stored file is kept on purpose (T-0704 D7). */
export declare function clearLogo(client: PoolClient, companyId: string): Promise<CompanyRow | null>;
export declare function findLogo(client: PoolClient, companyId: string): Promise<{
    key: string;
    contentType: string;
    sha256: string;
} | null>;
