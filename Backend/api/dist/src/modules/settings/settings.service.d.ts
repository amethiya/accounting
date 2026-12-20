import { type DocumentDefaultsResponse, type DocumentDefaultsView, type FeatureView, type PrintView, type PutDocumentDefaultsBody, type PutFeaturesBody, type PutGeneralBody, type PutPrintBody, type PutReviewPolicyBody, type ReviewResolution, type SettingsView } from '@books/shared';
import type { PoolClient } from 'pg';
import type { SettingsCtx } from './settings.types.js';
/**
 * The review policy that applies to `documentType` right now (D3). Read-only and
 * transaction-safe: it runs in the caller's transaction and writes nothing, so
 * it is evaluated again at every call (ending an engagement flips `auto`).
 */
export declare function resolveReviewPolicy(client: PoolClient, companyId: string, documentType: string): Promise<ReviewResolution>;
/**
 * The company-level default policy, ignoring per-type overrides (T-1804 D2). An `auto` setting is resolved
 * through the managing firm as for a posting document type.
 */
export declare function resolveCompanyDefaultReviewPolicy(client: PoolClient, companyId: string): Promise<ReviewResolution>;
export declare function getDocumentDefaults(client: PoolClient, companyId: string): Promise<DocumentDefaultsView>;
export declare function getPrintSettings(client: PoolClient, companyId: string): Promise<PrintView>;
/** Available features with their effective value. */
export declare function getFeatures(client: PoolClient, companyId: string): Promise<FeatureView[]>;
/** Registry default when the company has no row; an unknown key is a programming error. */
export declare function isFeatureEnabled(client: PoolClient, companyId: string, key: string): Promise<boolean>;
export declare function getDefaultLocale(client: PoolClient, companyId: string): Promise<string>;
export declare function getSettings(ctx: SettingsCtx): Promise<SettingsView>;
export declare function getDocumentDefaultsView(ctx: SettingsCtx): Promise<DocumentDefaultsResponse>;
export declare function putGeneral(ctx: SettingsCtx, body: PutGeneralBody): Promise<SettingsView>;
export declare function putDocumentDefaults(ctx: SettingsCtx, body: PutDocumentDefaultsBody): Promise<SettingsView>;
export declare function putPrint(ctx: SettingsCtx, body: PutPrintBody): Promise<SettingsView>;
export declare function putReviewPolicy(ctx: SettingsCtx, body: PutReviewPolicyBody): Promise<SettingsView>;
export declare function putFeatures(ctx: SettingsCtx, body: PutFeaturesBody): Promise<SettingsView>;
