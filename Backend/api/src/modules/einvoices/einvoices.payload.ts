import { FOREIGN_STATE_CODE, type EinvoiceProblem, type EinvoiceSupply } from '@books/shared';
import { Decimal } from 'decimal.js';

import type { ReportableDocument, ReportableLine } from '../sales/sales.reportable.service.js';

/**
 * T-7102 - the government's own e-invoice layout (schema 1.1). Pure: every amount is the document's own, only laid out
 * their way. The upload file is a list of these; a direct connection sends one at a time.
 */
export const SCHEMA_VERSION = '1.1';
const NO_GSTIN = 'URP';
const ABROAD_PIN = 999999;
/** What their site takes as a document number. */
const DOC_NUMBER = /^[1-9A-Za-z][0-9A-Za-z/-]{0,15}$/;
const HSN = /^(\d{4}|\d{6}|\d{8})$/;
const SERVICE = /^99/;
/** The shortest name of a place they accept. */
const PLACE_MIN = 3;

export interface Seller {
  gstin: string;
  stateCode: string;
  name: string;
  legalName: string;
  address: string;
  city: string;
  pincode: string;
}
/** What the document itself does not say, saved by the user or taken from the customer's record. */
export interface InvoiceDetails {
  supply: EinvoiceSupply;
  buyerAddress: string;
  buyerPlace: string;
  buyerPincode: string | null;
  shipPlace: string | null;
  shipPincode: string | null;
  countryCode: string | null;
  portCode: string | null;
  shippingBillNumber: string | null;
  shippingBillDate: string | null;
}

export const isExport = (d: Pick<ReportableDocument, 'placeOfSupply'>): boolean => d.placeOfSupply === FOREIGN_STATE_CODE;
const shipState = (d: ReportableDocument): string => d.shipToStateCode ?? d.customerStateCode;
/** Goods that go to an address other than the buyer's. An export's own destination abroad is not one. */
export function shipsElsewhere(d: ReportableDocument): boolean {
  if (isExport(d) && shipState(d) === FOREIGN_STATE_CODE) return false;
  return !!d.shipToAddress && (d.shipToAddress !== d.billingAddress || shipState(d) !== d.customerStateCode);
}

const long = (place: string | null | undefined): boolean => (place ?? '').trim().length >= PLACE_MIN;
export const sellerComplete = (s: Pick<Seller, 'address' | 'city' | 'pincode'>): boolean => !!s.address && long(s.city) && /^[1-9]\d{5}$/.test(s.pincode);

export function problemsOf(d: ReportableDocument, x: InvoiceDetails, about: { sellerComplete: boolean; hsnDigits: number; tooOld: boolean; sameStateTax: boolean }): EinvoiceProblem[] {
  const out: EinvoiceProblem[] = [];
  if (!about.sellerComplete) out.push('company_address');
  if (d.hsnCodes.some((code) => !HSN.test(code) || code.length < about.hsnDigits)) out.push('hsn');
  if (!DOC_NUMBER.test(d.number ?? '')) out.push('number');
  if (!x.buyerAddress || !long(x.buyerPlace) || (!isExport(d) && !x.buyerPincode)) out.push('buyer_address');
  if (shipsElsewhere(d) && (!long(x.shipPlace) || (shipState(d) !== FOREIGN_STATE_CODE && !x.shipPincode))) out.push('ship_address');
  if (isExport(d) && !x.countryCode) out.push('country');
  if (x.supply === 'sez' && about.sameStateTax) out.push('sez_tax');
  if (about.tooOld) out.push('too_old');
  return out;
}

const day = (iso: string): string => iso.split('-').reverse().join('/');
const cut = (text: string | null, max: number): string => (text ?? '').replace(/\s+/g, ' ').trim().slice(0, max).trim();
/** Two boxes of 100 characters, split at a word where there is one. The second is left out below three characters. */
export function addressBoxes(address: string): { Addr1: string; Addr2?: string } {
  const text = cut(address, 200);
  if (text.length <= 100) return { Addr1: text };
  const at = text.lastIndexOf(' ', 100);
  const first = at > 0 ? text.slice(0, at) : text.slice(0, 100);
  const second = cut(text.slice(first.length), 100);
  return second.length >= 3 ? { Addr1: first, Addr2: second } : { Addr1: first };
}

/** TotAmt, Discount and UnitPrice that add up to the taxable amount, whether or not prices carried the tax. */
function priceOf(l: ReportableLine, pricesIncludeTax: boolean) {
  const taxable = new Decimal(l.taxableAmount);
  const gross = new Decimal(l.grossAmount);
  const asBilled = !pricesIncludeTax && gross.gte(taxable);
  const total = asBilled ? gross : taxable;
  const quantity = new Decimal(l.quantity ?? 0);
  const unit = quantity.isZero() ? total : asBilled && l.rate !== null ? new Decimal(l.rate) : total.div(quantity);
  return { total, discount: total.minus(taxable), unit, quantity };
}
const money = (v: Decimal): number => v.toDecimalPlaces(2).toNumber();
const three = (v: Decimal.Value): number => new Decimal(v).toDecimalPlaces(3).toNumber();

function supplyType(d: ReportableDocument, supply: EinvoiceSupply, igst: Decimal) {
  if (isExport(d)) return igst.isZero() ? 'EXPWOP' : 'EXPWP';
  if (supply === 'sez') return igst.isZero() ? 'SEZWOP' : 'SEZWP';
  return supply === 'deemed_export' ? 'DEXP' : 'B2B';
}

export interface PayloadInput {
  seller: Seller;
  document: ReportableDocument;
  lines: ReportableLine[];
  details: InvoiceDetails;
  uqcOf: (unit: string) => string;
}

export function toIrpInvoice({ seller, document: d, lines, details: x, uqcOf }: PayloadInput) {
  const sum = (pick: (l: ReportableLine) => Decimal.Value): Decimal => lines.reduce((s, l) => s.plus(pick(l)), new Decimal(0));
  const igst = sum((l) => l.igst);
  const abroad = isExport(d);
  const supTyp = supplyType(d, x.supply, igst);
  const buyerState = abroad ? FOREIGN_STATE_CODE : (d.customerGstin?.slice(0, 2) ?? d.customerStateCode);
  return {
    Version: SCHEMA_VERSION,
    TranDtls: { TaxSch: 'GST', SupTyp: supTyp, RegRev: 'N', IgstOnIntra: supTyp === 'B2B' && d.placeOfSupply === seller.stateCode && !igst.isZero() ? 'Y' : 'N' },
    DocDtls: { Typ: d.docType === 'credit_note' ? 'CRN' : 'INV', No: d.number ?? '', Dt: day(d.date) },
    SellerDtls: { Gstin: seller.gstin, LglNm: cut(seller.legalName, 100), TrdNm: cut(seller.name, 100), ...addressBoxes(seller.address), Loc: cut(seller.city, 50), Pin: Number(seller.pincode), Stcd: seller.stateCode },
    BuyerDtls: {
      Gstin: abroad ? NO_GSTIN : d.customerGstin!,
      LglNm: cut(d.customerName, 100),
      Pos: d.placeOfSupply,
      ...addressBoxes(x.buyerAddress),
      Loc: cut(x.buyerPlace, 100),
      Pin: abroad ? ABROAD_PIN : Number(x.buyerPincode),
      Stcd: buyerState,
    },
    ...(shipsElsewhere(d)
      ? {
          ShipDtls: {
            LglNm: cut(d.shipToName ?? d.customerName, 100),
            ...addressBoxes(d.shipToAddress!),
            Loc: cut(x.shipPlace, 100),
            Pin: shipState(d) === FOREIGN_STATE_CODE ? ABROAD_PIN : Number(x.shipPincode),
            Stcd: shipState(d),
          },
        }
      : {}),
    ItemList: lines.map((l, i) => {
      const { total, discount, unit, quantity } = priceOf(l, d.pricesIncludeTax);
      const service = SERVICE.test(l.hsnCode ?? '');
      return {
        SlNo: String(i + 1),
        PrdDesc: cut(l.itemName, 300),
        IsServc: service ? 'Y' : 'N',
        HsnCd: l.hsnCode ?? '',
        Qty: three(quantity),
        ...(new Decimal(l.freeQuantity).isZero() ? {} : { FreeQty: three(l.freeQuantity) }),
        Unit: uqcOf(l.unit),
        UnitPrice: three(unit),
        TotAmt: money(total),
        Discount: money(discount),
        AssAmt: Number(l.taxableAmount),
        GstRt: Number(l.taxRate),
        IgstAmt: Number(l.igst),
        CgstAmt: Number(l.cgst),
        SgstAmt: Number(l.sgst),
        CesRt: Number(l.cessRate),
        CesAmt: Number(l.cess),
        TotItemVal: Number(l.lineTotal),
      };
    }),
    ValDtls: {
      AssVal: money(sum((l) => l.taxableAmount)),
      CgstVal: money(sum((l) => l.cgst)),
      SgstVal: money(sum((l) => l.sgst)),
      IgstVal: money(igst),
      CesVal: money(sum((l) => l.cess)),
      // Tax collected at source.
      OthChrg: Number(d.tcsAmount),
      RndOffAmt: Number(d.roundOff),
      TotInvVal: Number(d.grandTotal),
    },
    ...(d.originalNumber && d.originalDate && DOC_NUMBER.test(d.originalNumber) ? { RefDtls: { PrecDocDtls: [{ InvNo: d.originalNumber, InvDt: day(d.originalDate) }] } } : {}),
    ...(abroad
      ? {
          ExpDtls: {
            ...(x.shippingBillNumber ? { ShipBNo: x.shippingBillNumber } : {}),
            ...(x.shippingBillDate ? { ShipBDt: day(x.shippingBillDate) } : {}),
            ...(x.portCode ? { Port: x.portCode } : {}),
            CntCode: x.countryCode,
          },
        }
      : {}),
  };
}
export type IrpInvoice = ReturnType<typeof toIrpInvoice>;
