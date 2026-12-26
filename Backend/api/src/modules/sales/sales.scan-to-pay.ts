import { buildUpiUri, type InvoicePaymentCode, type SalesDocumentDetail } from '@books/shared';
import { Decimal } from 'decimal.js';
import QRCode from 'qrcode';

import * as documents from './sales.documents.repository.js';
import type { SalesCtx } from './sales.types.js';
import type { TenancyContext } from '../../common/context.js';
import { AppError } from '../../common/errors.js';
import * as bankingSettlement from '../banking/banking.settlement.service.js';
import * as settingsService from '../settings/settings.service.js';
import * as profileService from '../tenancy/tenancy.profile.service.js';

/**
 * M22 scan to pay: what is still due on an invoice, and the UPI code that asks for exactly that. The code is a plain UPI
 * link drawn as a QR image; no payment provider is called and nothing here records a payment.
 */

export interface ScanToPay {
  upiId: string;
  /** Decimal string: the amount the customer's app fills in. */
  amount: string;
  uri: string;
  /** A `data:` URI (SVG). */
  qr: string;
}

type InvoiceForPay = Pick<SalesDocumentDetail, 'id' | 'docType' | 'status' | 'number'> & { totals: Pick<SalesDocumentDetail['totals'], 'grandTotal'> };

/**
 * What the customer still has to pay, as a decimal string: the settlement balance of a posted invoice (receipts and credit
 * notes taken off), the full total of a numbered invoice still in review, and `0.00` for anything else.
 */
export async function amountDueOf(ctx: SalesCtx, doc: InvoiceForPay): Promise<string> {
  if (doc.docType !== 'sales_invoice' || doc.number === null) return '0.00';
  if (doc.status === 'draft') return new Decimal(doc.totals.grandTotal).toFixed(2);
  if (doc.status !== 'posted') return '0.00';
  const [settlement] = await bankingSettlement.getSettlements(ctx, 'sales_invoice', [doc.id]);
  return Decimal.max(settlement?.balance ?? '0', 0).toFixed(2);
}

/** The payment code for `amount`, or null when the company has no UPI ID or nothing is due. */
export async function scanToPayOf(input: { upiId: string | null; payeeName: string; amount: string; number: string | null }): Promise<ScanToPay | null> {
  if (!input.upiId || input.number === null) return null;
  const uri = buildUpiUri({ upiId: input.upiId, payeeName: input.payeeName, amount: input.amount, invoiceNumber: input.number });
  if (!uri) return null;
  // Level M survives a creased or poorly printed page; the four-module margin is the quiet zone scanners need.
  const svg = await QRCode.toString(uri, { type: 'svg', errorCorrectionLevel: 'M', margin: 4 });
  return { upiId: input.upiId, amount: input.amount, uri, qr: `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}` };
}

/** The same code for a phone's screen, as a PNG: a phone does not draw SVG images. */
export async function paymentCode(ctx: SalesCtx, tenancy: TenancyContext, id: string): Promise<InvoicePaymentCode> {
  const header = await documents.findHeader(ctx.client, ctx.companyId, id);
  if (!header || header.docType !== 'sales_invoice') throw new AppError('SALES_DOCUMENT_NOT_FOUND');
  const amountDue = await amountDueOf(ctx, { id, docType: header.docType, status: header.status, number: header.number, totals: { grandTotal: header.grandTotal } });
  const { upiId } = await settingsService.getPrintSettings(ctx.client, ctx.companyId);
  const profile = await profileService.getProfile(ctx.client, tenancy, ctx.companyId);
  const uri = upiId && header.number !== null ? buildUpiUri({ upiId, payeeName: profile.legalName ?? profile.name, amount: amountDue, invoiceNumber: header.number }) : null;
  return {
    amountDue,
    hasUpiId: upiId !== null,
    code: upiId && uri ? { upiId, image: await QRCode.toDataURL(uri, { errorCorrectionLevel: 'M', margin: 4, width: 640 }) } : null,
  };
}
