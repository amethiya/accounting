import { INDIAN_STATES, type CompanyProfile, type LotPickView, type PrintDesign, type PrintLayout, type PrintTextSize, type PrintView, type SalesDocType, type SalesDocumentDetail } from '@books/shared';
import { withThemeColor } from '@books/theme/core';
import { Decimal } from 'decimal.js';
import type { TFunction } from 'i18next';

import { amountInWords } from '../../../lib/amount-in-words.js';
import { formatAmount, formatDate, formatPercent, formatQuantity, formatRate, formatRupees } from '../../../lib/format.js';
import type { DocumentBrand } from '../../branding/branding.service.js';
import { signatureBlock, type SignatureBlock, type SignatureLook } from '../../printing/printing.signature.js';
import type { EinvoiceStamp } from '../sales.reportable.service.js';
import type { ScanToPay } from '../sales.scan-to-pay.js';

/**
 * T-1307 D7: the print model of a sales document. A pure function of what the service gathered (the document
 * detail, the company profile, the print settings, the bank account, the logo, the brand): no database, no
 * HTTP. Values are already formatted (D10: lakh/crore grouping, Latin digits, DD-MM-YYYY) and labels are
 * resolved through the `documents` translator, so the template only lays them out.
 */
export type CopyKind = 'original' | 'duplicate' | 'triplicate';

export interface PdfBankDetails {
  name: string;
  bankName: string | null;
  accountNumber: string;
  ifsc: string;
  branch: string | null;
}

export interface PdfModelInput {
  t: TFunction;
  detail: SalesDocumentDetail;
  profile: CompanyProfile;
  print: PrintView;
  bank: PdfBankDetails | null;
  /** M22: the payment code of an invoice with something still due, or null. */
  scanToPay: ScanToPay | null;
  /** A `data:` URI of the company's logo, or null. */
  logoDataUri: string | null;
  brand: DocumentBrand;
  locale: string;
  copy: CopyKind;
  /** T-6510: the company's signature, if it has one. */
  signing?: SignatureLook;
  /** T-7102: the e-invoice number and code of this document, if it has them. */
  einvoice?: EinvoiceStamp | null;
}

export interface PdfParty {
  name: string;
  addressLines: string[];
  gstin: string | null;
  pan: string | null;
  stateText: string | null;
  phone: string | null;
  email: string | null;
}

export interface PdfLine {
  serial: string;
  item: string;
  description: string | null;
  /** "Batch B12, exp 03-2027" or "Serial no. A1, A2", printed under the item. Null when the item has none. */
  lotsText?: string | null;
  hsn: string;
  quantity: string;
  free: string | null;
  unit: string;
  holds: string | null;
  rate: string;
  discount: string;
  taxable: string;
  gstRate: string;
  /** CGST (or IGST) cell; for an intra-state document `half` is the SGST/UTGST cell. */
  first: { amount: string; rate: string };
  half: { amount: string; rate: string } | null;
  cess: string;
  total: string;
}

export interface PdfBreakupRow {
  rate: string;
  taxable: string;
  first: string;
  half: string | null;
  cess: string;
  totalTax: string;
}

export interface PdfModel {
  t: TFunction;
  locale: string;
  brand: DocumentBrand;
  docType: SalesDocType;
  title: string;
  layout: PrintLayout;
  textSize: PrintTextSize;
  /** A line under the title, such as what a proforma is not. */
  titleNote: string | null;
  copyLabel: string | null;
  watermark: string | null;
  paper: 'A4' | 'A5';
  logoDataUri: string | null;
  supplier: PdfParty;
  customer: PdfParty;
  shipTo: { name: string | null; addressLines: string[]; stateText: string | null } | null;
  meta: Array<{ label: string; value: string }>;
  regime: 'intra' | 'inter';
  firstTaxLabel: string;
  halfTaxLabel: string;
  showCess: boolean;
  showDiscount: boolean;
  lines: PdfLine[];
  totals: Array<{ label: string; value: string; strong: boolean }>;
  /** Null when the design leaves the tax summary out. */
  breakup: PdfBreakupRow[] | null;
  amountInWords: string | null;
  notes: string | null;
  terms: string | null;
  bank: Array<{ label: string; value: string }> | null;
  scanToPay: { qr: string; amount: string; upiId: string } | null;
  einvoice: { qr: string | null; note: string | null; rows: Array<{ label: string; value: string }> } | null;
  signature: SignatureBlock | null;
  /** Numbered and neither a draft, with the reviewer nor cancelled. */
  issued: boolean;
  footer: string | null;
}

const TITLE_KEY = {
  sales_invoice: 'title.taxInvoice',
  credit_note: 'title.creditNote',
  quotation: 'title.quotation',
  proforma_invoice: 'title.proformaInvoice',
  sales_order: 'title.salesOrder',
  delivery_challan: 'title.deliveryChallan',
} as const satisfies Record<SalesDocType, string>;

const NUMBER_LABEL_KEY = {
  sales_invoice: 'label.invoiceNumber',
  credit_note: 'label.creditNoteNumber',
  quotation: 'label.quotationNumber',
  proforma_invoice: 'label.proformaNumber',
  sales_order: 'label.salesOrderNumber',
  delivery_challan: 'label.challanNumber',
} as const satisfies Record<SalesDocType, string>;

/** Types that carry a copy label (Q-SAL-18 A, Rule 48 practice for goods). */
const COPY_TYPES: readonly SalesDocType[] = ['sales_invoice', 'delivery_challan'];
/** GST documents: they state whether reverse charge applies. */
const GST_TYPES: readonly SalesDocType[] = ['sales_invoice', 'credit_note'];

const isZero = (amount: string): boolean => !/[1-9]/.test(amount);

/** "Maharashtra (27)"; a code outside the list prints as the bare code. */
export function stateText(code: string | null | undefined): string | null {
  if (!code) return null;
  const state = INDIAN_STATES.find((s) => s.code === code);
  return state ? `${state.name} (${code})` : code;
}

const splitLines = (text: string | null | undefined): string[] =>
  (text ?? '').split(/\r?\n/).map((l) => l.trim()).filter((l) => l !== '');

/** The brand's palette, or the same palette worked out from the colour chosen in the invoice designer. */
export function designedBrand(brand: DocumentBrand, design: PrintDesign): DocumentBrand {
  if (!design.color) return brand;
  return { ...brand, colors: withThemeColor({ colors: brand.colors, darkColors: brand.colors }, design.color).colors };
}

/** The company as printed at the top of a document. */
export function supplierOf(profile: CompanyProfile, supplier: { gstin: string | null; stateCode: string | null }, design: PrintDesign): PdfParty {
  const cityLine = [profile.city, profile.pincode].filter((x): x is string => !!x).join(' ');
  return {
    name: profile.legalName ?? profile.name,
    addressLines: [profile.addressLine1, profile.addressLine2, cityLine].filter((x): x is string => !!x && x !== ''),
    gstin: supplier.gstin ?? profile.gstin,
    pan: design.parts.companyPan ? profile.pan : null,
    stateText: stateText(supplier.stateCode ?? profile.stateCode),
    phone: design.parts.companyContact ? profile.phone : null,
    email: design.parts.companyContact ? profile.email : null,
  };
}

function watermarkOf(input: PdfModelInput): string | null {
  const { detail, print, t } = input;
  if (detail.status === 'voided') return t('watermark.cancelled');
  if (detail.number === null) return t('watermark.draft');
  const state = detail.review?.state;
  // Q-REV-04 A: a submitted invoice prints with no marking unless the company switched the watermark on.
  if (print.watermarkPendingReview && (state === 'submitted' || state === 'returned')) return t('watermark.pendingReview');
  return null;
}

function metaOf(input: PdfModelInput): PdfModel['meta'] {
  const { detail, t } = input;
  const rows: PdfModel['meta'] = [];
  const add = (label: string, value: string | null | undefined): void => {
    if (value) rows.push({ label, value });
  };
  add(t(NUMBER_LABEL_KEY[detail.docType]), detail.number);
  add(t('label.date'), formatDate(detail.date));
  if (detail.docType === 'sales_invoice') add(t('label.dueDate'), formatDate(detail.dueDate));
  if (detail.docType === 'quotation' || detail.docType === 'proforma_invoice') add(t('label.validUntil'), formatDate(detail.validUntil));
  add(t('label.placeOfSupply'), stateText(detail.placeOfSupply));
  if (input.print.design.parts.customerReference) {
    add(t('label.customerReference'), detail.customerReference);
    add(t('label.customerReferenceDate'), formatDate(detail.customerReferenceDate));
  }
  if (detail.docType === 'credit_note' && detail.originalInvoice) {
    add(t('label.originalInvoice'), detail.originalInvoice.number);
    add(t('label.originalInvoiceDate'), formatDate(detail.originalInvoice.date));
    add(t('label.reason'), detail.reason);
  }
  if (GST_TYPES.includes(detail.docType)) add(t('label.reverseCharge'), t('label.no'));
  return rows;
}

/** Units that each stand for one read as serial numbers; anything else as batches, with the month they expire. */
function lotsText(t: TFunction, lots: readonly LotPickView[]): string | null {
  if (lots.length === 0) return null;
  const exp = (l: LotPickView): string => (l.expiryOn ? `, ${t('lots.expiry', { month: `${l.expiryOn.slice(5, 7)}-${l.expiryOn.slice(0, 4)}` })}` : '');
  if (lots.every((l) => new Decimal(l.quantity).eq(1) && !l.expiryOn)) return t('lots.serials', { list: lots.map((l) => l.code).join(', ') });
  const amount = (l: LotPickView): string => (lots.length > 1 ? ` × ${formatQuantity(l.quantity)}` : '');
  return t('lots.batches', { list: lots.map((l) => `${l.code}${exp(l)}${amount(l)}`).join('; ') });
}

export function buildPdfModel(input: PdfModelInput): PdfModel {
  const { t, detail, print, bank } = input;
  const { design } = print;
  const { parts } = design;
  const intra = detail.taxRegime === 'intra';
  const halfLabel = detail.stateHalfLabel === 'UTGST' ? t('table.utgst') : t('table.sgst');
  const showCess = detail.lines.some((l) => !isZero(l.cessAmount)) || !isZero(detail.totals.cessTotal);

  const lines: PdfLine[] = detail.lines.map((l, i) => {
    const isQuantity = l.lineKind === 'quantity';
    return {
      serial: String(i + 1),
      item: l.item.name,
      description: parts.itemDescription ? l.description : null,
      lotsText: lotsText(t, l.lots ?? []),
      hsn: l.hsnCode ?? '',
      quantity: isQuantity && l.quantity !== null ? formatQuantity(l.quantity) : '',
      free: isZero(l.freeQuantity ?? '0') ? null : t('table.free', { quantity: formatQuantity(l.freeQuantity ?? '0') }),
      unit: isQuantity ? l.item.unit : '',
      // What one of a second unit holds, so the reader can count the pieces.
      holds: isQuantity && l.stockUnit && l.stockUnit !== l.item.unit ? `${formatQuantity(l.unitFactor ?? '1')} ${l.stockUnit}` : null,
      rate: isQuantity && l.rate !== null ? formatRate(l.rate) : '',
      discount: isZero(l.discountAmount) ? '' : formatAmount(l.discountAmount),
      taxable: formatAmount(l.taxableAmount),
      gstRate: formatPercent(l.taxRate.rate),
      first: intra ? { amount: formatAmount(l.cgstAmount), rate: formatPercent(l.cgstRate) } : { amount: formatAmount(l.igstAmount), rate: formatPercent(l.igstRate) },
      half: intra ? { amount: formatAmount(l.sgstAmount), rate: formatPercent(l.sgstRate) } : null,
      cess: formatAmount(l.cessAmount),
      total: formatAmount(l.lineTotal),
    };
  });

  const totals: PdfModel['totals'] = [];
  const row = (label: string, value: string, strong = false): void => {
    totals.push({ label, value, strong });
  };
  if (!isZero(detail.totals.discountTotal)) row(t('totals.discount'), formatRupees(detail.totals.discountTotal));
  row(t('totals.taxable'), formatRupees(detail.totals.taxableTotal));
  if (intra) {
    row(t('totals.cgst'), formatRupees(detail.totals.cgstTotal));
    row(detail.stateHalfLabel === 'UTGST' ? t('totals.utgst') : t('totals.sgst'), formatRupees(detail.totals.sgstTotal));
  } else {
    row(t('totals.igst'), formatRupees(detail.totals.igstTotal));
  }
  if (showCess) row(t('totals.cess'), formatRupees(detail.totals.cessTotal));
  if (!isZero(detail.totals.roundOff)) row(t('totals.roundOff'), formatRupees(detail.totals.roundOff));
  if (detail.tcs) row(t('totals.tcs', { rate: formatPercent(detail.tcs.rate) }), formatRupees(detail.tcs.amount));
  row(t('totals.grandTotal'), formatRupees(detail.totals.grandTotal), true);

  const breakup: PdfBreakupRow[] = detail.breakup.map((b) => {
    const firstAmount = intra ? b.cgst : b.igst;
    const halfAmount = intra ? b.sgst : '0.00';
    const totalTax = [firstAmount, halfAmount, b.cess].reduce((s, v) => s.plus(v), new Decimal(0));
    return {
      rate: formatPercent(b.taxRate),
      taxable: formatAmount(b.taxable),
      first: formatAmount(firstAmount),
      half: intra ? formatAmount(halfAmount) : null,
      cess: formatAmount(b.cess),
      totalTax: formatAmount(totalTax.toFixed(2)),
    };
  });

  const shipTo = detail.shipTo
    ? { name: detail.shipTo.name, addressLines: splitLines(detail.shipTo.address), stateText: stateText(detail.shipTo.stateCode) }
    : null;

  const watermark = watermarkOf(input);
  // With the reviewer it is not final either, whether or not the company prints a mark for that.
  const issued = detail.number !== null && detail.status !== 'voided' && detail.review?.state !== 'submitted' && detail.review?.state !== 'returned';

  return {
    t,
    locale: input.locale,
    brand: designedBrand(input.brand, design),
    layout: design.layout,
    textSize: design.textSize,
    docType: detail.docType,
    title: t(TITLE_KEY[detail.docType]),
    titleNote: detail.docType === 'proforma_invoice' ? t('proformaNote') : null,
    copyLabel: COPY_TYPES.includes(detail.docType) ? t(`copy.${input.copy}`) : null,
    watermark,
    paper: print.paperSize === 'a5' ? 'A5' : 'A4',
    logoDataUri: print.showLogo ? input.logoDataUri : null,
    supplier: supplierOf(input.profile, detail.supplier, design),
    customer: {
      name: detail.customerSnapshot.name,
      addressLines: splitLines(detail.customerSnapshot.billingAddress),
      gstin: detail.customerSnapshot.gstin,
      pan: null,
      stateText: stateText(detail.customerSnapshot.stateCode),
      phone: null,
      email: null,
    },
    shipTo,
    meta: metaOf(input),
    regime: detail.taxRegime,
    firstTaxLabel: intra ? t('table.cgst') : t('table.igst'),
    halfTaxLabel: halfLabel,
    showCess,
    showDiscount: parts.emptyDiscount || lines.some((l) => l.discount !== ''),
    lines,
    totals,
    breakup: parts.taxSummary ? breakup : null,
    amountInWords: parts.amountInWords ? amountInWords(detail.totals.grandTotal) : null,
    notes: parts.notes ? detail.notes : null,
    terms: parts.terms ? (detail.terms ?? print.terms) : null,
    bank:
      print.showBankDetails && bank
        ? [
            { label: t('bank.accountName'), value: bank.name },
            ...(bank.bankName ? [{ label: t('bank.bankName'), value: bank.bankName }] : []),
            { label: t('bank.accountNumber'), value: bank.accountNumber },
            { label: t('bank.ifsc'), value: bank.ifsc },
            ...(bank.branch ? [{ label: t('bank.branch'), value: bank.branch }] : []),
          ]
        : null,
    scanToPay: input.scanToPay ? { qr: input.scanToPay.qr, amount: formatRupees(input.scanToPay.amount), upiId: input.scanToPay.upiId } : null,
    einvoice: input.einvoice
      ? {
          qr: input.einvoice.qr,
          note: input.einvoice.practice ? t('einvoice.practice') : null,
          rows: [
            { label: t('einvoice.irn'), value: input.einvoice.irn },
            { label: t('einvoice.ackNumber'), value: input.einvoice.ackNumber },
            { label: t('einvoice.ackDate'), value: formatDate(input.einvoice.ackDate) ?? '' },
          ],
        }
      : null,
    signature: print.showSignature
      ? signatureBlock({ t, company: input.profile.legalName ?? input.profile.name, label: print.signatoryLabel, signing: input.signing, issued })
      : null,
    issued,
    footer: print.footer,
  };
}
