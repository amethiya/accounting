import type { PoolClient } from 'pg';
import type { OverrideRow, SettingsRow, ToggleRow } from './settings.types.js';
/** `forUpdate` locks the row for the rest of the transaction (the write path). */
export declare function findSettings(client: PoolClient, companyId: string, forUpdate?: boolean): Promise<SettingsRow | null>;
/** Idempotent: a company that already has a row is left alone. */
export declare function insertSettingsIfAbsent(client: PoolClient, companyId: string, roundOffLedgerId: string | null): Promise<void>;
export declare function updateGeneral(client: PoolClient, companyId: string, userId: string, defaultLocale: string): Promise<void>;
export declare function updateDocumentDefaults(client: PoolClient, companyId: string, userId: string, v: {
    taxInclusivePricing: boolean;
    roundOffEnabled: boolean;
    roundOffLedgerId: string | null;
    defaultPaymentTermsDays: number;
}): Promise<void>;
export declare function updatePrint(client: PoolClient, companyId: string, userId: string, v: {
    paperSize: string;
    showLogo: boolean;
    showBankDetails: boolean;
    bankAccountId: string | null;
    showSignature: boolean;
    signatoryLabel: string | null;
    terms: string | null;
    footer: string | null;
    watermarkPendingReview: boolean;
}): Promise<void>;
export declare function updateReviewPolicy(client: PoolClient, companyId: string, userId: string, policy: string): Promise<void>;
/** A feature change touches only the child table; the section's `version` still moves by one. */
export declare function bumpVersion(client: PoolClient, companyId: string, userId: string): Promise<void>;
export declare function listOverrides(client: PoolClient, companyId: string): Promise<OverrideRow[]>;
/** Replaces the whole list: types not in `overrides` are deleted (= inherit). */
export declare function replaceOverrides(client: PoolClient, companyId: string, userId: string, overrides: OverrideRow[]): Promise<void>;
export declare function listToggles(client: PoolClient, companyId: string): Promise<ToggleRow[]>;
export declare function upsertToggle(client: PoolClient, companyId: string, userId: string, featureKey: string, enabled: boolean): Promise<void>;
