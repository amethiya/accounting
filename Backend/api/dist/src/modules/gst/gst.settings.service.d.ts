import { type GstRateClassificationRow, type GstSettingsView, type GstUnitMappingRow, type SetRateClassificationsBody, type SetUnitMappingsBody, type UpdateGstSettingsBody } from '@books/shared';
import type { GstCtx } from './gst.types.js';
/** D7: a GSTIN and a state code must be on the company before any return is prepared (Q-GST-08 A, Q-SAL-01 A). */
export declare function assertGstRegistered(ctx: Pick<GstCtx, 'client' | 'companyId'>): Promise<{
    gstin: string;
    stateCode: string;
    name: string;
}>;
/** D6: a period must start no earlier than July 2017 and end no later than the current month (IST). */
export declare function assertValidPeriod(period: string): void;
export declare function getSettings(ctx: GstCtx): Promise<GstSettingsView>;
/** The settings as the return logic reads them (T-1902+). */
export declare function readSettings(ctx: GstCtx): Promise<GstSettingsView>;
export declare function updateSettings(ctx: GstCtx, body: UpdateGstSettingsBody): Promise<GstSettingsView>;
export declare function listRateClassifications(ctx: GstCtx): Promise<{
    items: GstRateClassificationRow[];
}>;
export declare function setRateClassifications(ctx: GstCtx, body: SetRateClassificationsBody): Promise<{
    items: GstRateClassificationRow[];
}>;
export declare function listUnitMappings(ctx: GstCtx): Promise<{
    items: GstUnitMappingRow[];
}>;
export declare function setUnitMappings(ctx: GstCtx, body: SetUnitMappingsBody): Promise<{
    items: GstUnitMappingRow[];
}>;
