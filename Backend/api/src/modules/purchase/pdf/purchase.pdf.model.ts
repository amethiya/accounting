import { INDIAN_STATES, type CompanyProfile, type PrintView, type PurchaseDocumentDetail } from '@books/shared';
import { Decimal } from 'decimal.js';
import type { TFunction } from 'i18next';

import { amountInWords } from '../../../lib/amount-in-words.js';
import { formatAmount, formatDate, formatPercent, formatQuantity, formatRate, formatRupees } from '../../../lib/format.js';
import type { DocumentBrand } from '../../branding/branding.service.js';
import { signatureBlock, type SignatureBlock, type SignatureLook } from '../../printing/printing.signature.js';

/**
 * T-1407 D3: the print model of a purchase order or debit note. A pure function of what the service gathered
 * (document detail, company profile, print settings, logo, brand): no database, no HTTP. Values are formatted
 * here (lakh/crore grouping, DD-MM-YYYY) and labels resolved through the `documents` translator. ITC
 * eligibility is internal and never part of the model.
 */
export interface PurchasePdfModelInput {
  t: TFunction;
  detail: PurchaseDocumentDetail;
  profile: CompanyProfile;
  print: PrintView;
  logoDataUri: string | null;
  brand: DocumentBrand;
  locale: string;
  /** T-6510: the company's signature, if it has one. */
  signing?: SignatureLook;
}

export interface PdfParty {
  name: string;
  addressLines: string[];
  gstin: string | null;
  stateText: string | null;
  pan: string | null;
  phone: string | null;
  email: string | null;
}

export interface PdfLine {
  serial: string;
  item: string;
  description: string | null;
  hsn: string;
  quantity: string;
  free: string | null;
  unit: string;
  holds: string | null;
  rate: string;
  discount: string;
  taxable: string;
  gstRate: string;
  first: { amount: string; rate: string };
  half: { amount: string; rate: string } | null;
  cess: string;
  reverseCharge: boolean;
  total: string;
}

export interface PurchasePdfModel {
  t: TFunction;
  locale: string;
  brand: DocumentBrand;
  title: string;
  watermark: string | null;
  paper: 'A4' | 'A5';
  logoDataUri: string | null;
  from: PdfParty;
  to: PdfParty;
  meta: Array<{ label: string; value: string }>;
  regime: 'intra' | 'inter';
  firstTaxLabel: string;
  halfTaxLabel: string;
  showCess: boolean;
  showReverseCharge: boolean;
  lines: PdfLine[];
  totals: Array<{ label: string; value: string; strong: boolean; note: boolean }>;
  amountInWords: string;
  notes: string | null;
  terms: string | null;
  signature: SignatureBlock | null;
  /** Numbered and neither a draft, with the reviewer nor cancelled. */
  issued: boolean;
  footer: string | null;
}

const isZero = (amount: string): boolean => !/[1-9]/.test(amount);

/** "Maharashtra (27)"; a code outside the list prints as the bare code. */
function stateText(code: string | null | undefined): string | null {
  if (!code) return null;
  const state = INDIAN_STATES.find((s) => s.code === code);
  return state ? `${state.name} (${code})` : code;
}

const splitLines = (text: string | null | undefined): string[] =>
  (text ?? '').split(/\r?\n/).map((l) => l.trim()).filter((l) => l !== '');

function companyParty(profile: CompanyProfile, detail: PurchaseDocumentDetail): PdfParty {
  const cityLine = [profile.city, profile.pincode].filter((x): x is string => !!x).join(' ');
  return {
    name: profile.legalName ?? profile.name,
    addressLines: [profile.addressLine1, profile.addressLine2, cityLine].filter((x): x is string => !!x && x !== ''),
    gstin: detail.recipient.gstin ?? profile.gstin,
    stateText: stateText(detail.recipient.stateCode ?? profile.stateCode),
    pan: profile.pan,
    phone: profile.phone,
    email: profile.email,
  };
}

function watermarkOf(input: PurchasePdfModelInput): string | null {
  const { detail, print, t } = input;
  if (detail.status === 'voided') return t('watermark.cancelled');
  if (detail.number === null) return t('watermark.draft');
  const state = detail.review?.state;
  if (print.watermarkPendingReview && (state === 'submitted' || state === 'returned')) return t('watermark.pendingReview');
  return null;
}

function metaOf(input: PurchasePdfModelInput): PurchasePdfModel['meta'] {
  const { detail, t } = input;
  const rows: PurchasePdfModel['meta'] = [];
  const add = (label: string, value: string | null | undefined): void => {
    if (value) rows.push({ label, value });
  };
  const isOrder = detail.docType === 'purchase_order';
  if (detail.docType === 'purchase_bill') {
    add(t('label.supplierBillNumber'), detail.supplierBillNumber);
    add(t('label.supplierBillDate'), detail.supplierBillDate && formatDate(detail.supplierBillDate));
    add(t('label.billNumber'), detail.number);
    add(t('label.dueDate'), detail.dueDate && formatDate(detail.dueDate));
  } else add(t(isOrder ? 'label.purchaseOrderNumber' : 'label.debitNoteNumber'), detail.number);
  add(t('label.date'), formatDate(detail.date));
  if (isOrder && detail.expectedDate) add(t('label.expectedDelivery'), formatDate(detail.expectedDate));
  add(t('label.placeOfSupply'), stateText(detail.placeOfSupply));
  add(t('label.supplierReference'), detail.supplierReference);
  if (!isOrder && detail.originalBill) {
    add(t('label.originalBill'), detail.originalBill.number);
    add(t('label.supplierBillNumber'), detail.originalBill.supplierBillNumber);
    add(t('label.supplierBillDate'), formatDate(detail.originalBill.date));
    add(t('label.reason'), detail.reason);
  }
  return rows;
}

export function buildPurchasePdfModel(input: PurchasePdfModelInput): PurchasePdfModel {
  const { t, detail, print, brand } = input;
  const intra = detail.taxRegime === 'intra';
  const showCess = detail.lines.some((l) => !isZero(l.cessAmount)) || !isZero(detail.totals.cessTotal);
  const showReverseCharge = detail.lines.some((l) => l.reverseCharge);

  const lines: PdfLine[] = detail.lines.map((l, i) => {
    const isQuantity = l.lineKind === 'quantity';
    const tax = new Decimal(l.cgstAmount).plus(l.sgstAmount).plus(l.igstAmount).plus(l.cessAmount);
    // A reverse-charge line's tax is payable by the recipient: the supplier's line total is the taxable value.
    const payable = new Decimal(l.taxableAmount).plus(l.reverseCharge ? 0 : tax);
    return {
      serial: String(i + 1),
      item: l.item.name,
      description: l.description,
      hsn: l.hsnCode ?? '',
      quantity: isQuantity && l.quantity !== null ? formatQuantity(l.quantity) : '',
      free: isZero(l.freeQuantity ?? '0') ? null : t('table.free', { quantity: formatQuantity(l.freeQuantity ?? '0') }),
      unit: isQuantity ? l.item.unit : '',
      // What one of a second unit holds, so the reader can count the pieces.
      holds: isQuantity && l.stockUnit && l.stockUnit !== l.item.unit ? `${formatQuantity(l.unitFactor ?? '1')} ${l.stockUnit}` : null,
      rate: isQuantity && l.rate !== null ? formatRate(l.rate) : '',
      discount: isZero(l.discountAmount) ? '' : formatAmount(l.discountAmount),
      taxable: formatAmount(l.taxableAmount),
      gstRate: formatPercent(l.taxRate.appliedRate),
      first: intra ? { amount: formatAmount(l.cgstAmount), rate: formatPercent(l.cgstRate) } : { amount: formatAmount(l.igstAmount), rate: formatPercent(l.igstRate) },
      half: intra ? { amount: formatAmount(l.sgstAmount), rate: formatPercent(l.sgstRate) } : null,
      cess: formatAmount(l.cessAmount),
      reverseCharge: l.reverseCharge,
      total: formatAmount(payable.toFixed(2)),
    };
  });

  // Tax totals include reverse-charge lines; the printed tax lines are the ones the supplier is paid.
  const net = (total: string, rcm: string): string => new Decimal(total).minus(rcm).toFixed(2);
  const totals: PurchasePdfModel['totals'] = [];
  const row = (label: string, value: string, strong = false, note = false): void => {
    totals.push({ label, value, strong, note });
  };
  const tt = detail.totals;
  if (!isZero(tt.discountTotal)) row(t('totals.discount'), formatRupees(tt.discountTotal));
  row(t('totals.taxable'), formatRupees(tt.taxableTotal));
  if (intra) {
    row(t('totals.cgst'), formatRupees(net(tt.cgstTotal, tt.rcmCgst)));
    row(detail.stateHalfLabel === 'UTGST' ? t('totals.utgst') : t('totals.sgst'), formatRupees(net(tt.sgstTotal, tt.rcmSgst)));
  } else {
    row(t('totals.igst'), formatRupees(net(tt.igstTotal, tt.rcmIgst)));
  }
  if (showCess) row(t('totals.cess'), formatRupees(net(tt.cessTotal, tt.rcmCess)));
  if (!isZero(tt.roundOff)) row(t('totals.roundOff'), formatRupees(tt.roundOff));
  row(t('totals.grandTotal'), formatRupees(tt.grandTotal), true);
  if (!isZero(tt.rcmTaxTotal)) row(t('totals.rcmPayable'), formatRupees(tt.rcmTaxTotal), false, true);

  // A bill is the supplier's document to us; an order or debit note is ours to them.
  const isBill = detail.docType === 'purchase_bill';
  const watermark = watermarkOf(input);
  // With the reviewer it is not final either, whether or not the company prints a mark for that.
  const issued = detail.number !== null && detail.status !== 'voided' && detail.review?.state !== 'submitted' && detail.review?.state !== 'returned';
  const company = companyParty(input.profile, detail);
  const supplier: PdfParty = {
    name: detail.supplierSnapshot.name,
    addressLines: splitLines(detail.supplierSnapshot.address),
    gstin: detail.supplierSnapshot.gstin,
    stateText: stateText(detail.supplierSnapshot.stateCode),
    pan: null,
    phone: null,
    email: null,
  };

  return {
    t,
    locale: input.locale,
    brand,
    title: t(isBill ? 'title.purchaseBill' : detail.docType === 'purchase_order' ? 'title.purchaseOrder' : 'title.debitNote'),
    watermark,
    paper: print.paperSize === 'a5' ? 'A5' : 'A4',
    logoDataUri: print.showLogo && !isBill ? input.logoDataUri : null,
    from: isBill ? supplier : company,
    to: isBill ? company : supplier,
    meta: metaOf(input),
    regime: detail.taxRegime,
    firstTaxLabel: intra ? t('table.cgst') : t('table.igst'),
    halfTaxLabel: detail.stateHalfLabel === 'UTGST' ? t('table.utgst') : t('table.sgst'),
    showCess,
    showReverseCharge,
    lines,
    totals,
    amountInWords: amountInWords(tt.grandTotal),
    notes: detail.notes,
    terms: isBill ? null : (detail.terms ?? print.terms),
    signature:
      print.showSignature && !isBill
        ? signatureBlock({ t, company: input.profile.legalName ?? input.profile.name, label: print.signatoryLabel, signing: input.signing, issued })
        : null,
    issued,
    footer: isBill ? null : print.footer,
  };
}
