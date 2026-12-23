import * as repo from './sales.documents.repository.js';
import * as core from './sales.documents.service.js';
import * as invoices from './sales.invoices.service.js';
import * as salesReview from './sales.review.js';
import type { SalesCtx } from './sales.types.js';
import { AppError } from '../../common/errors.js';
import * as accountingService from '../accounting/accounting.service.js';
import * as numberingService from '../numbering/numbering.service.js';
import * as reviewService from '../review/review.service.js';

/**
 * K3: invoices that were made outside the app and come in from a sheet, with the number already printed on them. They are
 * ordinary invoices from then on. The caller has checked `sales.create`, and `sales.approve` with the direct-post gate
 * when `post` is set.
 */
export interface ImportedInvoice {
  body: core.SalesBody;
  /** The invoice's own number and its place in the series it came from; null = the app gives the next number. */
  numbered: { number: string; series: { key: string; seq: number } } | null;
}

/** Makes the invoice and, with `post`, enters it in the books; one that needs an approval first stays a draft. */
export async function importInvoice(ctx: SalesCtx, input: ImportedInvoice, opts: { post: boolean }): Promise<{ id: string; posted: boolean }> {
  const { id } = await core.createDraft(ctx, invoices.INVOICE_SPEC, input.body);
  let version = 1;
  if (input.numbered) {
    const { number, series } = input.numbered;
    const { financialYear: fy } = await accountingService.assertDocumentDate(ctx, input.body.date);
    const own = await numberingService.claim(ctx.client, { companyId: ctx.companyId, financialYearId: fy.id, fyToken: fy.token, seriesKey: invoices.INVOICE_SPEC.seriesKey, number });
    version = await repo.markNumbered(ctx.client, ctx.companyId, id, {
      number, seriesKey: own?.seriesKey ?? series.key, seriesSeq: own?.seq ?? series.seq, financialYearId: fy.id, updatedBy: ctx.actor.userId,
    });
  }
  if (!opts.post || (await needsApproval(ctx, id))) return { id, posted: false };
  await invoices.post(ctx, id, { expectedVersion: version });
  return { id, posted: true };
}

async function needsApproval(ctx: SalesCtx, id: string): Promise<boolean> {
  try {
    await reviewService.assertNoApprovalRule({ client: ctx.client, companyId: ctx.companyId, via: ctx.via }, 'sales_invoice', id);
    return false;
  } catch (error) {
    if (error instanceof AppError && error.reason === 'APPROVAL_RULE_REQUIRES_REVIEW') return true;
    throw error;
  }
}

/**
 * Takes an imported invoice back when its import is undone: cancelled in the books, and its number free again, because it
 * was never issued from here. False when the person had already cancelled it.
 */
export async function withdrawInvoice(ctx: SalesCtx, id: string, reason: string): Promise<boolean> {
  const header = await core.lockDocument(ctx, invoices.INVOICE_SPEC, id);
  if (header.status === 'posted') {
    await invoices.voidInvoice(ctx, id, { expectedVersion: header.version, reason }, { withdraw: true });
    return true;
  }
  if (header.status !== 'draft') return false;
  await salesReview.assertNotUnderReview(ctx, invoices.INVOICE_SPEC, id);
  if (header.number === null) {
    await core.discardDraft(ctx, invoices.INVOICE_SPEC, id, header.version);
    return true;
  }
  await repo.markWithdrawn(ctx.client, ctx.companyId, id, ctx.actor.userId, reason);
  await core.audit(ctx, 'voided', header, (await repo.listLines(ctx.client, ctx.companyId, id)).length, { reason });
  return true;
}

/** The invoices and credit notes that already carry one of these numbers, in any year. */
export async function listNumbersInUse(ctx: Pick<SalesCtx, 'client' | 'companyId'>, numbers: string[]): Promise<repo.NumberInUse[]> {
  return numbers.length === 0 ? [] : repo.findNumbersInUse(ctx.client, ctx.companyId, numbers);
}

/** Ids among these that still count: posted, or waiting as a draft. */
export async function listLive(ctx: Pick<SalesCtx, 'client' | 'companyId'>, ids: string[]): Promise<Set<string>> {
  return repo.findLiveIds(ctx.client, ctx.companyId, ids);
}
