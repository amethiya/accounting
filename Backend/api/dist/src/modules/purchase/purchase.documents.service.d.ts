import { type Paginated, type PurchaseDefaultsView, type PurchaseDocumentDetail, type PurchaseDocumentListQuery, type PurchaseDocumentSummary, type PurchaseHeaderInput, type PurchaseIssues, type VoucherPreview } from '@books/shared';
import * as repo from './purchase.documents.repository.js';
import { lockSourceDocuments } from './purchase.links.js';
import { type PurchaseDirection, type PurchaseVoucherLedgers } from './purchase.posting.js';
import type { PurchaseCtx, PurchaseExtraHeader, PurchaseTypeSpec } from './purchase.types.js';
import * as settingsService from '../settings/settings.service.js';
/**
 * T-1402 D1: the generic purchase document core. For any `doc_type` it implements save (create and
 * update, which resolve, snapshot and compute), discard, list, detail, validate, number allocation
 * and the row lock. Posting and voiding are the bill service's (this ticket), issuing the purchase
 * order's (T-1404), the debit note's (T-1405). Nothing here writes a voucher or a stock movement.
 *
 * Every function runs in the CALLER's transaction through `ctx.client` and never begins, commits
 * or rolls back. The service takes no permission decisions: the controller does.
 */
export type PurchaseBody = PurchaseHeaderInput & PurchaseExtraHeader;
export interface Environment {
    defaults: Awaited<ReturnType<typeof settingsService.getDocumentDefaults>>;
    company: {
        gstin: string | null;
        stateCode: string | null;
    };
    inventoryEnabled: boolean;
    multiGodown: boolean;
    today: string;
}
export declare function loadEnvironment(ctx: PurchaseCtx): Promise<Environment>;
/** The financial year row that contains `date`, or null when no row exists yet (T-1401 D2). */
export declare function financialYearIdOf(ctx: PurchaseCtx, date: string): Promise<string | null>;
export interface Prepared {
    header: repo.HeaderWrite;
    lines: repo.LineWrite[];
}
/**
 * D2: resolve (supplier, items, tax rates, godowns, ledger), snapshot, fill defaults (D3) and
 * compute. The body carries inputs only; every amount stored here is the server's.
 */
export declare function prepare(ctx: PurchaseCtx, spec: PurchaseTypeSpec, body: PurchaseBody, env: Environment): Promise<Prepared>;
type AuditStep = 'created' | 'updated' | 'issued' | 'posted' | 'discarded' | 'voided' | 'closed' | 'reopened';
/** Summaries carry type, number, date, supplier id, totals and line count: never line detail, notes or addresses. */
export declare function audit(ctx: PurchaseCtx, step: AuditStep, header: Pick<repo.HeaderRow, 'id' | 'docType' | 'number' | 'date' | 'supplierId' | 'grandTotal'>, lineCount: number, extra?: Record<string, unknown>): Promise<void>;
/** `FOR UPDATE` on the header; a missing document, or one of another type, is not found. */
export declare function lockDocument(ctx: PurchaseCtx, spec: PurchaseTypeSpec, id: string): Promise<repo.HeaderRow>;
export declare function assertState(header: repo.HeaderRow, allowed: repo.HeaderRow['status'], action: string, expectedVersion?: number): void;
/**
 * Creates a draft. `idempotency` makes the call replay-safe: the same key and body returns the
 * earlier document (`replayed: true`), the same key with other content is
 * `PURCHASE_IDEMPOTENCY_MISMATCH`.
 */
export declare function createDraft(ctx: PurchaseCtx, spec: PurchaseTypeSpec, body: PurchaseBody, opts?: {
    idempotency?: {
        key: string;
        hash: string;
    } | undefined;
}): Promise<{
    id: string;
    replayed: boolean;
}>;
/** Replaces every line (D1). Only a draft, and only at the version the caller saw. */
export declare function updateDraft(ctx: PurchaseCtx, spec: PurchaseTypeSpec, id: string, body: PurchaseBody, expectedVersion: number): Promise<void>;
/** Discards an unnumbered draft. A numbered document is voided, never discarded. */
export declare function discardDraft(ctx: PurchaseCtx, spec: PurchaseTypeSpec, id: string, expectedVersion: number): Promise<void>;
/** Allocates the number from the type's series in the financial year of the date, unless the document already has one. */
export declare function allocateNumber(ctx: PurchaseCtx, spec: PurchaseTypeSpec, header: repo.HeaderRow, fy: {
    id: string;
    token: string;
}): Promise<{
    number: string;
    seriesKey: string;
    seq: number;
}>;
/** D7: the movement lines a posting would write: goods quantity lines, from the line's godown or the header's. */
export declare function stockLinesOf(ctx: PurchaseCtx, spec: PurchaseTypeSpec, header: repo.HeaderRow, lines: repo.LineRow[]): Promise<Array<{
    itemId: string;
    godownId: string;
    direction: 'in' | 'out';
    kind: 'purchase_in' | 'purchase_return_out';
    quantity: string;
    unitCost?: string;
    sourceLineId: string;
}>>;
/**
 * D4: the one validation (read-only), reused by the detail, by post, issue and submit. `mode:
 * 'post'` makes an over-conversion and a posted duplicate supplier bill blocking; on a draft they
 * are warnings. Warnings never block (Q-INV-05 A, Q-ACC-08 A).
 */
export declare function validate(ctx: PurchaseCtx, spec: PurchaseTypeSpec, header: repo.HeaderRow, lines: repo.LineRow[], mode: 'draft' | 'post', env?: Environment): Promise<PurchaseIssues>;
/** Rethrows the first blocking issue as its typed error (post, issue and submit refuse with the reason). */
export declare function throwFirstBlocking(issues: PurchaseIssues): void;
/** The ledgers a posting of this document uses (D6). Resolves the logical defaults, provisioning a missing one in the caller's transaction. */
export declare function ledgersFor(ctx: PurchaseCtx, header: repo.HeaderRow, lines: repo.LineRow[], env: Environment): Promise<PurchaseVoucherLedgers>;
export declare function voucherFor(header: repo.HeaderRow, lines: repo.LineRow[], ledgers: PurchaseVoucherLedgers, direction: PurchaseDirection): Pick<import("../accounting/accounting.types.ts").VoucherInput, "type" | "date" | "lines">;
export declare function previewOf(ctx: PurchaseCtx, spec: PurchaseTypeSpec, header: repo.HeaderRow, lines: repo.LineRow[], env: Environment): Promise<VoucherPreview | null>;
export declare function list(ctx: PurchaseCtx, spec: PurchaseTypeSpec, query: PurchaseDocumentListQuery & {
    derivedStatus?: string | undefined;
    dueFrom?: string | undefined;
    dueTo?: string | undefined;
    overdue?: boolean | undefined;
    kind?: 'return' | 'adjustment' | undefined;
    billId?: string | undefined;
}): Promise<Paginated<PurchaseDocumentSummary>>;
/**
 * The full detail (D10): a purchase document shows its own rates and amounts, never the item's
 * sale rate, margin or stock valuation. `voucherPreview` is only for a caller holding
 * `purchase.approve` and only while the document is a draft.
 */
export declare function getDetail(ctx: PurchaseCtx, spec: PurchaseTypeSpec, id: string, opts?: {
    issues?: PurchaseIssues;
}): Promise<PurchaseDocumentDetail>;
export { lockSourceDocuments };
/** `GET /purchase/defaults` (T-1402 #1): what the new-document form needs. Provisions the `purchase` ledger default on first use. */
export declare function getDefaults(ctx: PurchaseCtx): Promise<PurchaseDefaultsView>;
