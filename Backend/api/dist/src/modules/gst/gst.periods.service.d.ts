import { type GstDriftView, type GstReturnListQuery, type GstReturnListResponse, type GstReturnPeriodView, type GstReturnType, type TransitionGstReturnBody } from '@books/shared';
import type { GstCtx } from './gst.types.js';
export declare function parseType(raw: string): GstReturnType;
/** Reading a period only needs a well-formed one on or after July 2017 (the list also shows future periods). */
export declare function assertKnownPeriod(period: string): void;
export type DueDays = Record<string, number>;
export declare function loadDueDays(ctx: Pick<GstCtx, 'client'>, asOf: string): Promise<DueDays>;
/** D6: the due date and whether it has passed (an unfiled return only). */
export declare function dueOf(returnType: GstReturnType, period: string, status: string, days: DueDays, today: string): {
    date: string;
    overdue: boolean;
};
export declare function getDrift(ctx: GstCtx, typeRaw: string, period: string): Promise<GstDriftView>;
export declare function getPeriod(ctx: GstCtx, typeRaw: string, period: string): Promise<GstReturnPeriodView>;
export declare function listForFy(ctx: GstCtx, q: GstReturnListQuery): Promise<GstReturnListResponse>;
type Action = 'prepare' | 'unprepare' | 'file' | 'reopen';
export declare function transition(ctx: GstCtx, action: Action, typeRaw: string, period: string, body: TransitionGstReturnBody): Promise<GstReturnPeriodView>;
export {};
