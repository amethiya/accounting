import { z } from 'zod';
/**
 * Shared request fragments for all eight masters resources (T-0301).
 * Per-resource request/response bodies live in `masters.<resource>.schema.ts`.
 *
 * T-0311/WP-A/D5: the fragments themselves now live in
 * `@books/shared/masters` (`packages/shared/src/masters/common.ts`), so
 * `Frontend/web`'s forms derive from the exact same schemas this API
 * validates with. This file re-exports them verbatim — no import path at
 * any other backend call site changes. `idParams` is the one exception:
 * it's a pure HTTP path-param shape with no frontend form use, so it stays
 * defined locally rather than moving.
 */
export { masterStatusValue, masterListQuery, statusBody, moneyString, rateString, masterBaseFields, type MasterStatusValue, type MasterListQuery, type StatusBody, } from '@books/shared';
/** Path param shared by every `GET/PATCH /masters/<r>/:id` route. */
export declare const idParams: z.ZodObject<{
    id: z.ZodString;
}, "strip", z.ZodTypeAny, {
    id: string;
}, {
    id: string;
}>;
export type IdParams = z.infer<typeof idParams>;
