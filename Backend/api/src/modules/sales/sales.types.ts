import type { SalesDocType, SalesIssue } from '@books/shared';

import type { ReviewCtx } from '../review/review.types.js';

/**
 * T-1301: every sales service function runs in the CALLER's transaction through
 * `ctx.client` (already carrying the company session variables) and never begins,
 * commits or rolls back. The context is the review engine's (`ReviewCtx`): the
 * client, the company, the actor, how the caller was admitted and the admitting
 * assignment's permission set, so a sales call can hand it straight to the
 * review engine and to the accounting and inventory services.
 */
export type SalesCtx = ReviewCtx;

/**
 * T-1302 D1: what differs between document types. The generic core in
 * `sales.documents.service.ts` takes one of these; T-1304 and T-1305 supply theirs.
 */
export interface SalesTypeSpec {
  docType: SalesDocType;
  /** Number-series key (`SALES_SERIES_KEY`). */
  seriesKey: string;
  /** Company feature that must be on, or null (invoices and credit notes are always on). */
  feature: string | null;
  /** GST document: the company needs a GSTIN and a state code to issue it (Q-SAL-01 A). */
  requiresGstin: boolean;
  /** Which header-only fields this type takes. */
  headerFields: { dueDate: boolean; salesLedger: boolean; validUntil: boolean };
  /** The total must be above zero (invoices and credit notes). */
  requiresPositiveTotal: boolean;
  /** Voucher direction for a posting type (D6); null for a type that posts nothing. */
  direction: 'sale' | 'return' | null;
  /** The stock movement a posting or issue writes (D7), or null. */
  stock: { kind: 'sale_out' | 'challan_out' | 'sales_return_in'; direction: 'in' | 'out' } | null;
  /** Whether the credit-limit warning applies (D10). */
  creditLimit: boolean;
  /** The review-engine document type, also the key of the stock and voucher source. */
  reviewType: string;
  /** Type-specific validation; adds to the shared one. */
  validate?: (ctx: SalesCtx, header: unknown, mode: 'draft' | 'post') => Promise<{ blocking: SalesIssue[]; warnings: SalesIssue[] }>;
}

/** Extra header values a type's body carries on top of `salesHeaderInput`. */
export interface SalesExtraHeader {
  dueDate?: string | null | undefined;
  salesLedgerId?: string | null | undefined;
  validUntil?: string | null | undefined;
  tcsSectionCode?: string | null | undefined;
  /** Set by an import, whose total is already printed on the invoice; else the company's own setting. */
  roundOffEnabled?: boolean | undefined;
}
