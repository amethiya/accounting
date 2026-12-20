import * as core from './purchase.documents.service.js';
import type { PurchaseCtx, PurchaseTypeSpec } from './purchase.types.js';
/** A document that has a review item is approved, issued or discarded through `/review/items/:id/*`, never directly. */
export declare function assertNotUnderReview(ctx: PurchaseCtx, spec: PurchaseTypeSpec, id: string): Promise<void>;
/**
 * Edit a DRAFT. Without a review item (never submitted) this is the T-1402 behaviour. With one, the
 * engine decides who may edit in which state (author in draft/returned, reviewer in submitted) and
 * the edit is recorded with before and after snapshots. Saving re-resolves the supplier from the
 * master, so a reviewer edit that changes the supplier refreshes the supplier snapshot.
 */
export declare function updateDraft(ctx: PurchaseCtx, spec: PurchaseTypeSpec, id: string, body: core.PurchaseBody, expectedVersion: number): Promise<void>;
