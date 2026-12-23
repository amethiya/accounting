import { SALES_SERIES_KEY, SALES_TYPE_FEATURE, type SalesDocType, type SalesDocumentDetail } from '@books/shared';

import { buildPdfModel, type CopyKind, type PdfBankDetails, type PdfModel } from './sales.pdf.model.js';
import { salesPdfFooter, salesPdfHtml } from './sales.pdf.template.js';
import type { TenancyContext } from '../../../common/context.js';
import { AppError } from '../../../common/errors.js';
import { translatorFor } from '../../../i18n/index.js';
import { renderPdf } from '../../../lib/pdf.js';
import * as brandingService from '../../branding/branding.service.js';
import * as mastersService from '../../masters/masters.service.js';
import * as settingsService from '../../settings/settings.service.js';
import * as profileService from '../../tenancy/tenancy.profile.service.js';
import * as core from '../sales.documents.service.js';
import { amountDueOf, scanToPayOf } from '../sales.scan-to-pay.js';
import type { SalesCtx, SalesTypeSpec } from '../sales.types.js';

/**
 * T-1307: renders a sales document to PDF. Gathers everything through the owning modules' services (the
 * document detail, the company profile and logo, print settings, language, bank account, brand), builds the
 * print model, lays it out, and hands the HTML to the local renderer. Synchronous in the request (D5): one
 * document takes about a second and bulk PDF is not in scope.
 */
export interface SalesPdfResult {
  pdf: Buffer;
  filename: string;
}

const LOGO_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

/**
 * A view-only type spec: reading a document for print needs only its type. The posting, stock and validation
 * fields belong to the issuing services (T-1302, T-1304, T-1305) and are never consulted by `getDetail` when it
 * is handed ready-made issues, so they are inert here.
 */
function viewSpec(docType: SalesDocType): SalesTypeSpec {
  return {
    docType,
    seriesKey: SALES_SERIES_KEY[docType],
    feature: SALES_TYPE_FEATURE[docType],
    requiresGstin: false,
    headerFields: { dueDate: false, salesLedger: false, validUntil: false },
    requiresPositiveTotal: false,
    direction: null,
    stock: null,
    creditLimit: false,
    reviewType: docType,
  };
}

async function logoDataUri(ctx: SalesCtx, tenancy: TenancyContext, hasLogo: boolean): Promise<string | null> {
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

async function bankOf(ctx: SalesCtx, id: string | undefined): Promise<PdfBankDetails | null> {
  if (!id) return null;
  const account = await mastersService.getBankAccount(ctx.client, ctx.companyId, id);
  return { name: account.name, bankName: account.bankName, accountNumber: account.accountNumber, ifsc: account.ifsc, branch: account.branch };
}

function filenameOf(detail: SalesDocumentDetail): string {
  if (detail.number) return `${detail.number.replace(/[/\\]/g, '-').replace(/[^\w.-]+/g, '_')}.pdf`;
  return `draft-${detail.id.slice(0, 8)}.pdf`;
}

/** Everything a PDF needs, read in the caller's transaction. Drawing it afterwards needs no database. */
export interface PreparedSalesPdf {
  docType: SalesDocType;
  model: PdfModel;
  filename: string;
}

export async function prepareSalesDocument(ctx: SalesCtx, tenancy: TenancyContext, docType: SalesDocType, id: string, opts: { copy: CopyKind }): Promise<PreparedSalesPdf> {
  // Ready-made empty issues: a draft is printed as it is, without running the posting validation.
  const detail = await core.getDetail(ctx, viewSpec(docType), id, { issues: { blocking: [], warnings: [] } });
  if (detail.status === 'discarded') throw new AppError('SALES_DOCUMENT_STATE_INVALID', { status: 'discarded', action: 'printed' });

  const profile = await profileService.getProfile(ctx.client, tenancy, ctx.companyId);
  const print = await settingsService.getPrintSettings(ctx.client, ctx.companyId);
  const locale = await settingsService.getDefaultLocale(ctx.client, ctx.companyId);
  const { t, locale: chosen } = translatorFor(locale, 'documents');
  const brand = await brandingService.getDocumentBrand(ctx.client, ctx.companyId);
  const scanToPay =
    print.upiId && docType === 'sales_invoice'
      ? await scanToPayOf({ upiId: print.upiId, payeeName: profile.legalName ?? profile.name, amount: await amountDueOf(ctx, detail), number: detail.number })
      : null;

  const model = buildPdfModel({
    t,
    detail,
    profile,
    print,
    bank: print.showBankDetails ? await bankOf(ctx, print.bankAccount?.id) : null,
    scanToPay,
    logoDataUri: print.showLogo ? await logoDataUri(ctx, tenancy, profile.logo !== null) : null,
    brand,
    locale: chosen,
    copy: opts.copy,
  });
  return { docType, model, filename: filenameOf(detail) };
}

export async function drawSalesDocument(prepared: PreparedSalesPdf, log: { debug: (obj: object, msg: string) => void }): Promise<SalesPdfResult> {
  const { model, docType, filename } = prepared;
  const margin = model.paper === 'A5' ? '8mm' : '12mm';
  const { pdf, blockedRequests } = await renderPdf(salesPdfHtml(model), {
    format: model.paper,
    margin: { top: margin, right: margin, bottom: '16mm', left: margin },
    footerTemplate: salesPdfFooter(model),
  });
  log.debug({ docType, blockedRequests, bytes: pdf.length }, 'sales pdf rendered');
  return { pdf, filename };
}

export async function renderSalesDocument(
  ctx: SalesCtx,
  tenancy: TenancyContext,
  docType: SalesDocType,
  id: string,
  opts: { copy: CopyKind },
  log: { debug: (obj: object, msg: string) => void },
): Promise<SalesPdfResult> {
  return drawSalesDocument(await prepareSalesDocument(ctx, tenancy, docType, id, opts), log);
}
