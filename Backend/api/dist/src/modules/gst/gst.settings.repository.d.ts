import type { PoolClient } from 'pg';
import type { SettingsRow } from './gst.types.js';
export declare function insertSettingsIfAbsent(client: PoolClient, companyId: string): Promise<void>;
export declare function findSettings(client: PoolClient, companyId: string, forUpdate?: boolean): Promise<SettingsRow | null>;
export declare function updateSettings(client: PoolClient, companyId: string, userId: string, v: {
    returnFrequency: string;
    itcBasis: string;
    aatoBand: string;
}): Promise<void>;
export declare function listClassifications(client: PoolClient, companyId: string): Promise<{
    taxRateId: string;
    category: string;
}[]>;
export declare function upsertClassification(client: PoolClient, companyId: string, taxRateId: string, category: string, userId: string): Promise<void>;
export declare function deleteClassification(client: PoolClient, companyId: string, taxRateId: string): Promise<void>;
export declare function listUnitMappings(client: PoolClient, companyId: string): Promise<{
    unit: string;
    uqc: string;
}[]>;
export declare function upsertUnitMapping(client: PoolClient, companyId: string, unit: string, uqc: string, userId: string): Promise<void>;
export declare function deleteUnitMapping(client: PoolClient, companyId: string, unit: string): Promise<void>;
