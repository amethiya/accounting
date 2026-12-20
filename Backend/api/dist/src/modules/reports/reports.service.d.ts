import { type ReportCatalogResponse, type ReportKey } from '@books/shared';
import type { ReportCaller, ReportCtx } from './reports.types.js';
/**
 * Catalogue and favourites (T-1701). The reports module owns no accounting data: running a report calls the
 * owning module's service through the registry. Layering: routes -> controller -> this -> repository.
 */
/** D5: registered definitions the caller can VIEW, grouped, in catalogue order. */
export declare function catalog(ctx: ReportCtx, caller: ReportCaller): Promise<ReportCatalogResponse>;
/** D6: favouriting needs view access to that report; idempotent. */
export declare function addFavourite(ctx: ReportCtx, caller: ReportCaller, key: string): Promise<void>;
/** Idempotent, also for a key that is not favourited. No view check: removing never reveals anything. */
export declare function removeFavourite(ctx: ReportCtx, caller: ReportCaller, key: string): Promise<void>;
/**
 * A report's JSON for the web (T-1703 onward). Access is the one table in `reports.access.ts`; the typed data is
 * whatever the owning module's service returns, so the JSON and the export cannot drift.
 */
export declare function runReport(ctx: ReportCtx, caller: ReportCaller, key: ReportKey, params: unknown): Promise<unknown>;
