import type { PurchaseDocType } from '@books/shared';

import { buildPurchasePdfModel } from './purchase.pdf.model.js';
import { purchasePdfHtml } from './purchase.pdf.template.js';
import type { TenancyContext } from '../../../common/context.js';
import { AppError } from '../../../common/errors.js';
import { renderPdf } from '../../../lib/pdf.js';
import { pageOptions } from '../../printing/printing.layout.js';
import { letterhead, pdfFilename } from '../../printing/printing.service.js';
import { BILL_SPEC } from '../purchase.bills.service.js';
import { DEBIT_NOTE_SPEC } from '../purchase.debit-notes.service.js';
import * as core from '../purchase.documents.service.js';
import { PURCHASE_ORDER_SPEC } from '../purchase.orders.service.js';
import type { PurchaseCtx } from '../purchase.types.js';

/**
 * T-1407: renders a purchase order or debit note to PDF. Gathers everything through the owning modules'
 * services, builds the print model, lays it out and hands the HTML to the local renderer (T-1307 lib).
 * Synchronous in the request. A bill prints as our record of it (T-6508): from the supplier, unsigned.
 */
export interface PurchasePdfResult {
  pdf: Buffer;
  filename: string;
}

type PrintableType = Extract<PurchaseDocType, 'purchase_order' | 'purchase_bill' | 'debit_note'>;
const SPEC = { purchase_order: PURCHASE_ORDER_SPEC, purchase_bill: BILL_SPEC, debit_note: DEBIT_NOTE_SPEC } as const;

export async function renderPurchaseDocument(
  ctx: PurchaseCtx,
  tenancy: TenancyContext,
  docType: PrintableType,
  id: string,
  log: { debug: (obj: object, msg: string) => void },
): Promise<PurchasePdfResult> {
  // Ready-made empty issues: a draft prints as it is, without running the posting validation.
  const detail = await core.getDetail(ctx, SPEC[docType], id, { issues: { blocking: [], warnings: [] } });
  if (detail.status === 'discarded') throw new AppError('PURCHASE_DOCUMENT_STATE_INVALID', { status: 'discarded', action: 'printed' });

  const head = await letterhead(ctx, tenancy);
  const model = buildPurchasePdfModel({ ...head, detail });

  const { pdf, blockedRequests } = await renderPdf(purchasePdfHtml(model), { ...pageOptions(model), unavailableReason: 'PURCHASE_PDF_UNAVAILABLE' });
  log.debug({ docType, blockedRequests, bytes: pdf.length }, 'purchase pdf rendered');
  return { pdf: model.issued && docType !== 'purchase_bill' && head.signing.sign ? await head.signing.sign(pdf) : pdf, filename: pdfFilename(detail.number, detail.id) };
}
