import type { PoolClient } from 'pg';
export interface SeriesRow {
    id: string;
    prefix: string;
    nextValue: string;
    startValue: string;
    padWidth: number;
}
export interface SeriesRowFull extends SeriesRow {
    financialYearId: string;
    seriesKey: string;
}
export interface TemplateRow {
    seriesKey: string;
    prefix: string;
    padWidth: number;
}
/** A financial year, read-only (T-0902 D7: the series rows reference it by FK; importing accounting would be a cycle). */
export interface FinancialYearRow {
    id: string;
    label: string;
    startDate: string;
    endDate: string;
    status: 'open' | 'closed';
}
/**
 * Creates the FY's series row if absent, from the company template when there is
 * one, else from the given defaults (T-0902 D1). One statement, so the template
 * read and the insert cannot disagree.
 */
export declare function insertSeriesIfAbsent(client: PoolClient, companyId: string, financialYearId: string, seriesKey: string, defaults: {
    prefix: string;
    padWidth: number;
}): Promise<void>;
/** Row-locks the series until the caller's transaction ends: that lock is what makes numbering gapless. */
export declare function lockSeries(client: PoolClient, companyId: string, financialYearId: string, seriesKey: string): Promise<SeriesRow>;
export declare function advanceSeries(client: PoolClient, id: string): Promise<void>;
/** The edit: only called on a row the caller holds `FOR UPDATE` with nothing issued. `next_value` follows `start_value`. */
export declare function updateUnissuedSeries(client: PoolClient, id: string, v: {
    prefix: string;
    padWidth: number;
    startValue: string;
}, userId: string): Promise<void>;
export declare function listTemplates(client: PoolClient, companyId: string): Promise<TemplateRow[]>;
export declare function upsertTemplate(client: PoolClient, companyId: string, t: TemplateRow, userId: string): Promise<void>;
export declare function listFinancialYears(client: PoolClient, companyId: string): Promise<FinancialYearRow[]>;
export declare function findFinancialYear(client: PoolClient, companyId: string, id: string): Promise<FinancialYearRow | null>;
export declare function listSeriesRows(client: PoolClient, companyId: string, financialYearId?: string): Promise<SeriesRowFull[]>;
/**
 * Template-level clash with rows that already exist: another series' FY row with
 * this prefix in a FY where `seriesKey` has no row yet (it would be created from
 * this template and collide).
 */
export declare function templatePrefixClashesWithRows(client: PoolClient, companyId: string, seriesKey: string, prefix: string): Promise<boolean>;
