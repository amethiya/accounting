import { type PurchaseDocType, type PurchaseDocumentDetail } from '@books/shared';

import { buildPurchasePdfModel } from './purchase.pdf.model.js';
import { purchasePdfFooter, purchasePdfHtml } from './purchase.pdf.template.js';
import type { TenancyContext } from '../../../common/context.js';
import { AppError } from '../../../common/errors.js';
import { translatorFor } from '../../../i18n/index.js';
import { renderPdf } from '../../../lib/pdf.js';
import * as brandingService from '../../branding/branding.service.js';
import * as settingsService from '../../settings/settings.service.js';
import * as profileService from '../../tenancy/tenancy.profile.service.js';
import { DEBIT_NOTE_SPEC } from '../purchase.debit-notes.service.js';
import * as core from '../purchase.documents.service.js';
import { PURCHASE_ORDER_SPEC } from '../purchase.orders.service.js';
import type { PurchaseCtx } from '../purchase.types.js';

/**
 * T-1407: renders a purchase order or debit note to PDF. Gathers everything through the owning modules'
 * services, builds the print model, lays it out and hands the HTML to the local renderer (T-1307 lib).
 * Synchronous in the request. Bills do not print (Q-PUR-25 A).
 */
export interface PurchasePdfResult {
  pdf: Buffer;
  filename: string;
}

const LOGO_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

type PrintableType = Extract<PurchaseDocType, 'purchase_order' | 'debit_note'>;
const SPEC = { purchase_order: PURCHASE_ORDER_SPEC, debit_note: DEBIT_NOTE_SPEC } as const;

async function logoDataUri(ctx: PurchaseCtx, tenancy: TenancyContext, hasLogo: boolean): Promise<string | null> {
  if (!hasLogo) return null;
  try {
    const logo = await profileService.readLogo(ctx.client, tenancy, ctx.companyId);
    if (!LOGO_TYPES.has(logo.contentType)) return null;
    return `data:${logo.contentType};base64,${logo.bytes.toString('base64')}`;
  } catch (err) {
    if (err instanceof AppError && err.reason === 'COMPANY_LOGO_NOT_FOUND') return null;
    throw err;
  }
}

function filenameOf(detail: PurchaseDocumentDetail): string {
  if (detail.number) return `${detail.number.replace(/[/\\]/g, '-').replace(/[^\w.-]+/g, '_')}.pdf`;
  return `draft-${detail.id.slice(0, 8)}.pdf`;
}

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

  const profile = await profileService.getProfile(ctx.client, tenancy, ctx.companyId);
  const print = await settingsService.getPrintSettings(ctx.client, ctx.companyId);
  const locale = await settingsService.getDefaultLocale(ctx.client, ctx.companyId);
  const { t, locale: chosen } = translatorFor(locale, 'documents');
  const brand = await brandingService.getDocumentBrand(ctx.client, ctx.companyId);

  const model = buildPurchasePdfModel({
    t,
    detail,
    profile,
    print,
    logoDataUri: print.showLogo ? await logoDataUri(ctx, tenancy, profile.logo !== null) : null,
    brand,
    locale: chosen,
  });

  const margin = model.paper === 'A5' ? '8mm' : '12mm';
  const { pdf, blockedRequests } = await renderPdf(purchasePdfHtml(model), {
    format: model.paper,
    margin: { top: margin, right: margin, bottom: '16mm', left: margin },
    footerTemplate: purchasePdfFooter(model),
    unavailableReason: 'PURCHASE_PDF_UNAVAILABLE',
  });
  log.debug({ docType, blockedRequests, bytes: pdf.length }, 'purchase pdf rendered');
  return { pdf, filename: filenameOf(detail) };
}
