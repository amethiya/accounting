import * as core from './expenses.documents.service.js';
import type { ExpensesCtx } from './expenses.types.js';
/** An expense that has a review item is approved or discarded through `/review/items/:id/*`, never directly. */
export declare function assertNotUnderReview(ctx: ExpensesCtx, id: string): Promise<void>;
/** Edit a draft; with a review item the engine decides who may edit and the edit is recorded with a diff. */
export declare function updateDraft(ctx: ExpensesCtx, id: string, body: core.ExpenseSaveBody, expectedVersion: number): Promise<void>;
