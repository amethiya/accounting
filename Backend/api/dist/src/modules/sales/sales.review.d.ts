import * as core from './sales.documents.service.js';
import './sales.orders.review.js';
import type { SalesCtx, SalesTypeSpec } from './sales.types.js';
/** A document that has a review item is approved, issued or discarded through `/review/items/:id/*`, never directly. */
export declare function assertNotUnderReview(ctx: SalesCtx, spec: SalesTypeSpec, id: string): Promise<void>;
/**
 * Edit a DRAFT. Without a review item (never submitted) this is the T-1302 behaviour. With one, the
 * engine decides who may edit in which state (author in draft/returned, reviewer in submitted) and
 * the edit is recorded with before and after snapshots. Saving re-resolves the customer from the
 * master, so a reviewer edit that changes the customer refreshes the customer snapshot.
 */
export declare function updateDraft(ctx: SalesCtx, spec: SalesTypeSpec, id: string, body: core.SalesBody, expectedVersion: number): Promise<void>;
