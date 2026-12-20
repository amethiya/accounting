import { type AddGstRuleBody, type GstRulesAsOfResponse, type GstRulesResponse, type GstUqcCode } from '@books/shared';
import type { PoolClient } from 'pg';
import type { GstPlatformCtx } from './gst.types.js';
/**
 * T-1901 D1/D2/D9 (Q-GST-18 A): effective-dated statutory values. A rule resolves AS OF a date (the row with the
 * greatest `effective_from <= asOf`), so an old period keeps the value that applied then. Rows are append-only.
 */
/** Today's date in IST, `YYYY-MM-DD`. */
export declare function todayIst(now?: number): string;
/** The value of one rule in force on `asOf`. Null only if no row has started by then (not the case for seeded keys). */
export declare function getRule(client: PoolClient, key: string, asOf: string): Promise<string | null>;
export declare function getRulesAsOf(client: PoolClient, asOf: string | undefined): Promise<GstRulesAsOfResponse>;
export declare function listUqcCodes(client: PoolClient): Promise<GstUqcCode[]>;
export declare function listRules(client: PoolClient): Promise<GstRulesResponse>;
export declare function addRule(ctx: GstPlatformCtx, body: AddGstRuleBody): Promise<GstRulesResponse>;
