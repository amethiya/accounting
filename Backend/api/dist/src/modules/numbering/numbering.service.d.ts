import { type NumberSeriesSettingsView, type SetTemplateBody, type SetYearSeriesBody } from '@books/shared';
import type { PoolClient } from 'pg';
import { type SeriesDefaults } from './numbering.defaults.js';
/**
 * Gapless numbering (T-0801 D14, Q-NUM-01 A: `{PREFIX}/{FY}/{SEQ}`) and its
 * settings (T-0902).
 *
 * `allocate` runs in the CALLER's transaction and never opens its own: a
 * rollback gives the number back, and the `FOR UPDATE` row lock on the series
 * serialises concurrent allocations until the caller commits, so numbers are
 * consecutive with no gap. A voided document keeps its number. A settings edit
 * takes the same lock, so an edit and an allocation serialise too.
 */
export interface AllocateInput {
    companyId: string;
    financialYearId: string;
    /** Last two digits of the FY start and end years, e.g. `25-26` (a calendar-year FY is just `26`). */
    fyToken: string;
    seriesKey: string;
    /** Used only when the series row does not exist yet and the company has no template; falls back to the built-in default for the key. */
    defaults?: SeriesDefaults;
}
export interface AllocatedNumber {
    number: string;
    seriesKey: string;
    /** A counter, not money. */
    seq: number;
}
export declare function allocate(client: PoolClient, input: AllocateInput): Promise<AllocatedNumber>;
export interface NumberingCtx {
    client: PoolClient;
    companyId: string;
    actor: {
        userId: string;
        ip?: string;
        requestId?: string;
    };
}
export declare function listSeries(ctx: NumberingCtx): Promise<NumberSeriesSettingsView>;
export declare function setTemplate(ctx: NumberingCtx, seriesKey: string, body: SetTemplateBody): Promise<NumberSeriesSettingsView>;
export declare function setYearSeries(ctx: NumberingCtx, financialYearId: string, seriesKey: string, body: SetYearSeriesBody): Promise<NumberSeriesSettingsView>;
