import {
  DEFAULT_PRINT_DESIGN,
  SALES_SERIES_KEY,
  SALES_TYPE_FEATURE,
  type PaperSize,
  type PrintPreviewBody,
  type PrintView,
  type SalesDocType,
  type SalesDocumentDetail,
} from '@books/shared';

import { packingListHtml } from './sales.packing.template.js';
import { buildPdfModel, type CopyKind, type PdfBankDetails, type PdfModel } from './sales.pdf.model.js';
import { sampleInvoice } from './sales.pdf.sample.js';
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
import * as packing from '../sales.packing.service.js';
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

/** The account chosen in Settings, or the first active one when none is chosen (what the setting says it does). */
async function bankOf(ctx: SalesCtx, id: string | undefined): Promise<PdfBankDetails | null> {
  const account = id
    ? await mastersService.getBankAccount(ctx.client, ctx.companyId, id)
    : (await mastersService.listBankAccounts(ctx.client, ctx.companyId, { status: 'active', page: 1, pageSize: 1, sort: 'createdAt:asc' })).data[0];
  if (!account) return null;
  return { name: account.name, bankName: account.bankName, accountNumber: account.accountNumber, ifsc: account.ifsc, branch: account.branch };
}

/** The company's side of every printed page: its details, logo, language, colours and print settings. */
async function letterhead(ctx: SalesCtx, tenancy: TenancyContext, print: PrintView) {
  const profile = await profileService.getProfile(ctx.client, tenancy, ctx.companyId);
  const { t, locale } = translatorFor(await settingsService.getDefaultLocale(ctx.client, ctx.companyId), 'documents');
  return {
    t,
    locale,
    profile,
    print,
    brand: await brandingService.getDocumentBrand(ctx.client, ctx.companyId),
    logoDataUri: print.showLogo ? await logoDataUri(ctx, tenancy, profile.logo !== null) : null,
    payeeName: profile.legalName ?? profile.name,
  };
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

  const print = await settingsService.getPrintSettings(ctx.client, ctx.companyId);
  const head = await letterhead(ctx, tenancy, print);
  const scanToPay =
    print.upiId && docType === 'sales_invoice'
      ? await scanToPayOf({ upiId: print.upiId, payeeName: head.payeeName, amount: await amountDueOf(ctx, detail), number: detail.number })
      : null;
  const model = buildPdfModel({ ...head, detail, bank: print.showBankDetails ? await bankOf(ctx, print.bankAccount?.id) : null, scanToPay, copy: opts.copy });
  return { docType, model, filename: filenameOf(detail) };
}

type RenderLog = { debug: (obj: object, msg: string) => void };

async function draw(page: Pick<PdfModel, 'paper' | 'brand' | 'locale' | 't'>, html: string, docType: string, log: RenderLog): Promise<Buffer> {
  const margin = page.paper === 'A5' ? '8mm' : '12mm';
  const { pdf, blockedRequests } = await renderPdf(html, {
    format: page.paper,
    margin: { top: margin, right: margin, bottom: '16mm', left: margin },
    footerTemplate: salesPdfFooter(page),
  });
  log.debug({ docType, blockedRequests, bytes: pdf.length }, 'sales pdf rendered');
  return pdf;
}

export async function drawSalesDocument({ model, docType, filename }: PreparedSalesPdf, log: RenderLog): Promise<SalesPdfResult> {
  return { pdf: await draw(model, salesPdfHtml(model), docType, log), filename };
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

/** The packing list of a document, in the company's own invoice design. */
export async function renderPackingList(ctx: SalesCtx, tenancy: TenancyContext, id: string, log: RenderLog): Promise<SalesPdfResult> {
  const list = await packing.get(ctx, id);
  if (list.version === 0) throw new AppError('SALES_PACKING_EMPTY');
  const detail = await core.getDetail(ctx, viewSpec(list.document.docType), id, { issues: { blocking: [], warnings: [] } });
  const head = await letterhead(ctx, tenancy, await settingsService.getPrintSettings(ctx.client, ctx.companyId));
  const model = buildPdfModel({ ...head, detail, bank: null, scanToPay: null, copy: 'original' });
  return { pdf: await draw(model, packingListHtml(model, list), 'packing_list', log), filename: `packing-list-${filenameOf(detail)}` };
}

/** The invoice designer's preview: a made-up invoice with the company's real details and the choices not saved yet. */
export async function previewPrint(ctx: SalesCtx, tenancy: TenancyContext, body: PrintPreviewBody): Promise<{ html: string; paperSize: PaperSize }> {
  const { bankAccountId, upiId = null, design = DEFAULT_PRINT_DESIGN, ...rest } = body;
  const head = await letterhead(ctx, tenancy, { ...rest, upiId, design, bankAccount: null });
  const detail = sampleInvoice(head.t, head.profile);
  const model = buildPdfModel({
    ...head,
    detail,
    bank: body.showBankDetails ? await bankOf(ctx, bankAccountId ?? undefined) : null,
    scanToPay: await scanToPayOf({ upiId, payeeName: head.payeeName, amount: detail.totals.grandTotal, number: detail.number }),
    copy: 'original',
  });
  return { html: salesPdfHtml(model), paperSize: body.paperSize };
}
