import { type Paginated, type SalesDefaultsView, type SalesDocumentDetail, type SalesDocumentListQuery, type SalesDocumentSummary, type SalesHeaderInput, type SalesIssues, type VoucherPreview } from '@books/shared';
import * as repo from './sales.documents.repository.js';
import { lockSourceDocuments } from './sales.links.js';
import { type SalesVoucherLedgers } from './sales.posting.js';
import type { SalesCtx, SalesExtraHeader, SalesTypeSpec } from './sales.types.js';
import * as settingsService from '../settings/settings.service.js';
/**
 * T-1302 D1: the generic sales document core. For any `doc_type` it implements save (create and
 * update, which resolve, snapshot and compute), discard, list, detail, validate, number allocation
 * and the row lock. Posting, voiding and copying are the invoice service's (T-1302), issuing the
 * order/challan service's (T-1304). Nothing here writes a voucher or a stock movement.
 *
 * Every function runs in the CALLER's transaction through `ctx.client` and never begins, commits
 * or rolls back. The service takes no permission decisions: the controller does.
 */
export type SalesBody = SalesHeaderInput & SalesExtraHeader;
interface Environment {
    defaults: Awaited<ReturnType<typeof settingsService.getDocumentDefaults>>;
    company: {
        gstin: string | null;
        stateCode: string | null;
    };
    inventoryEnabled: boolean;
    multiGodown: boolean;
    today: string;
}
export declare function loadEnvironment(ctx: SalesCtx): Promise<Environment>;
export interface Prepared {
    header: repo.HeaderWrite;
    lines: repo.LineWrite[];
}
/**
 * D2: resolve (customer, items, tax rates, godowns, ledger), snapshot, fill defaults (D3) and
 * compute. The body carries inputs only; every amount stored here is the server's.
 */
export declare function prepare(ctx: SalesCtx, spec: SalesTypeSpec, body: SalesBody, env: Environment): Promise<Prepared>;
type AuditStep = 'created' | 'updated' | 'issued' | 'posted' | 'discarded' | 'voided' | 'closed' | 'reopened' | 'outcome_set';
/** Summaries carry type, number, date, customer id, totals and line count: never line detail, notes or addresses. */
export declare function audit(ctx: SalesCtx, step: AuditStep, header: Pick<repo.HeaderRow, 'id' | 'docType' | 'number' | 'date' | 'customerId' | 'grandTotal'>, lineCount: number, extra?: Record<string, unknown>): Promise<void>;
/** `FOR UPDATE` on the header; a missing document, or one of another type, is not found. */
export declare function lockDocument(ctx: SalesCtx, spec: SalesTypeSpec, id: string): Promise<repo.HeaderRow>;
export declare function assertState(header: repo.HeaderRow, allowed: repo.HeaderRow['status'], action: string, expectedVersion?: number): void;
/**
 * Creates a draft. `idempotency` makes the call replay-safe: the same key and body returns the
 * earlier document (`replayed: true`), the same key with other content is
 * `SALES_IDEMPOTENCY_MISMATCH`.
 */
export declare function createDraft(ctx: SalesCtx, spec: SalesTypeSpec, body: SalesBody, opts?: {
    idempotency?: {
        key: string;
        hash: string;
    } | undefined;
    copiedFromId?: string | undefined;
    recurring?: {
        profileId: string;
        occurrence: string;
    } | undefined;
}): Promise<{
    id: string;
    replayed: boolean;
}>;
/** Replaces every line (D1). Only a draft, and only at the version the caller saw. */
export declare function updateDraft(ctx: SalesCtx, spec: SalesTypeSpec, id: string, body: SalesBody, expectedVersion: number): Promise<void>;
/** Discards an unnumbered draft. A numbered document is voided, never discarded. */
export declare function discardDraft(ctx: SalesCtx, spec: SalesTypeSpec, id: string, expectedVersion: number): Promise<void>;
/** Allocates the number from the type's series in the financial year of the date, unless the document already has one. */
export declare function allocateNumber(ctx: SalesCtx, spec: SalesTypeSpec, header: repo.HeaderRow, fy: {
    id: string;
    token: string;
}): Promise<{
    number: string;
    seriesKey: string;
    seq: number;
}>;
/** The movement lines a posting would write (D7): goods lines not taken from a challan, from the line's godown or the header's. */
export declare function stockLinesOf(ctx: SalesCtx, spec: SalesTypeSpec, header: repo.HeaderRow, lines: repo.LineRow[]): Promise<Array<{
    itemId: string;
    godownId: string;
    direction: 'in' | 'out';
    kind: 'sale_out' | 'challan_out' | 'sales_return_in';
    quantity: string;
    sourceLineId: string;
}>>;
/**
 * D4: the one validation (read-only), reused by the detail, by post, issue and submit. `mode:
 * 'post'` makes an over-conversion blocking; on a draft it is a warning. Warnings never block
 * (Q-INV-05 A, Q-ACC-08 A).
 */
export declare function validate(ctx: SalesCtx, spec: SalesTypeSpec, header: repo.HeaderRow, lines: repo.LineRow[], mode: 'draft' | 'post', env?: Environment): Promise<SalesIssues>;
/** Rethrows the first blocking issue as its typed error (post, issue and submit refuse with the reason). */
export declare function throwFirstBlocking(issues: SalesIssues): void;
export interface LedgerSet {
    ledgers: SalesVoucherLedgers;
    names: Map<string, {
        name: string;
        groupName: string;
    }>;
}
/** The ledgers a posting of this document uses (D6). Resolves the logical defaults, provisioning a missing one in the caller's transaction. */
export declare function ledgersFor(ctx: SalesCtx, header: repo.HeaderRow, env: Environment): Promise<SalesVoucherLedgers>;
export declare function voucherFor(header: repo.HeaderRow, ledgers: SalesVoucherLedgers, direction: 'sale' | 'return'): Pick<import("../accounting/accounting.types.ts").VoucherInput, "type" | "date" | "lines">;
export declare function previewOf(ctx: SalesCtx, spec: SalesTypeSpec, header: repo.HeaderRow, env: Environment): Promise<VoucherPreview | null>;
export declare function list(ctx: SalesCtx, spec: SalesTypeSpec, query: SalesDocumentListQuery & {
    derivedStatus?: string | undefined;
    dueFrom?: string | undefined;
    dueTo?: string | undefined;
    overdue?: boolean | undefined;
    recurringProfileId?: string | undefined;
    kind?: 'return' | 'adjustment' | undefined;
    invoiceId?: string | undefined;
}): Promise<Paginated<SalesDocumentSummary>>;
/**
 * The full detail (D12): no cost, purchase rate or margin is ever read into it. `voucherPreview` is
 * only for a caller holding `<module>.approve` and only while the document is a draft.
 */
export declare function getDetail(ctx: SalesCtx, spec: SalesTypeSpec, id: string, opts?: {
    issues?: SalesIssues;
}): Promise<SalesDocumentDetail>;
export { lockSourceDocuments };
/** `GET /sales/defaults` (T-1302 #1): what the new-document form needs. Provisions the `sales` ledger default on first use. */
export declare function getDefaults(ctx: SalesCtx): Promise<SalesDefaultsView>;
