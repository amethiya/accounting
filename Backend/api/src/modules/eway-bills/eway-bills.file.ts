import type { EwayPlace, EwayTransporter } from '@books/shared';
import { Decimal } from 'decimal.js';

import type { BillRow } from './eway-bills.repository.js';
import type { GoodsMovement, MovementLine } from '../sales/sales.movements.service.js';

/**
 * T-6706 - the portal's bulk-generation file. Pure: every amount is the invoice's own, only laid out the portal's way.
 * Field names and codes follow the portal's published bulk format; the spelling `TotNonAdvolVal`, `OthValue` is theirs.
 */
export const FILE_VERSION = '1.0.0621';

const SUB_SUPPLY = { supply: 1, job_work: 4, own_use: 5, others: 8, line_sales: 10, recipient_unknown: 11, exhibition: 12 } as const;
const MODE = { road: 1, rail: 2, air: 3, ship: 4 } as const;
/** An unregistered buyer. */
const NO_GSTIN = 'URP';

const day = (iso: string | null): string => (iso ? iso.split('-').reverse().join('/') : '');
const cut = (text: string | null, max: number): string => (text ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
/** An address goes in two boxes of 120 characters, split at a word where there is one. */
export function splitAddress(address: string): [string, string] {
  const text = cut(address, 240);
  if (text.length <= 120) return [text, ''];
  const at = text.lastIndexOf(' ', 120);
  return at > 0 ? [text.slice(0, at), cut(text.slice(at), 120)] : [text.slice(0, 120), cut(text.slice(120), 120)];
}

export interface FileInput {
  company: { gstin: string; stateCode: string; name: string };
  document: GoodsMovement;
  lines: MovementLine[];
  bill: BillRow;
  place: EwayPlace;
  transporter: EwayTransporter | null;
  uqcOf: (unit: string) => string;
}

/** 1 regular, 2 billed to one place and shipped to another, 3 dispatched from another place, 4 both. */
export function transactionType(shippedElsewhere: boolean, dispatchedElsewhere: boolean): 1 | 2 | 3 | 4 {
  if (shippedElsewhere) return dispatchedElsewhere ? 4 : 2;
  return dispatchedElsewhere ? 3 : 1;
}

export function shipsElsewhere(d: Pick<GoodsMovement, 'shipToAddress' | 'billingAddress' | 'customerStateCode'>, toStateCode: string): boolean {
  return toStateCode !== d.customerStateCode || (!!d.shipToAddress && d.shipToAddress !== d.billingAddress);
}

export function toPortalBill({ company, document: d, lines, bill, place, transporter, uqcOf }: FileInput) {
  const sum = (pick: (l: MovementLine) => string): Decimal => lines.reduce((s, l) => s.plus(pick(l)), new Decimal(0));
  const taxable = sum((l) => l.taxableAmount);
  const tax = { cgst: sum((l) => l.cgst), sgst: sum((l) => l.sgst), igst: sum((l) => l.igst), cess: sum((l) => l.cess) };
  const taxed = tax.cgst.plus(tax.sgst).plus(tax.igst).plus(tax.cess);
  const total = new Decimal(d.grandTotal);
  const main = lines.reduce((a, b) => (new Decimal(b.taxableAmount).gt(a.taxableAmount) ? b : a));
  const [from1, from2] = splitAddress(place.address);
  const [to1, to2] = splitAddress(bill.toAddress);
  const challan = d.docType === 'delivery_challan';
  return {
    userGstin: company.gstin,
    supplyType: 'O',
    subSupplyType: SUB_SUPPLY[challan ? (bill.reason ?? 'others') : 'supply'],
    subSupplyDesc: challan && bill.reason === 'others' ? (bill.reasonText ?? '') : '',
    // Goods with no tax at all go on a bill of supply.
    docType: challan ? 'CHL' : taxed.isZero() ? 'BIL' : 'INV',
    docNo: d.number ?? '',
    docDate: day(d.date),
    transType: transactionType(shipsElsewhere(d, bill.toStateCode), !place.registered),
    fromGstin: company.gstin,
    fromTrdName: cut(company.name, 100),
    fromAddr1: from1,
    fromAddr2: from2,
    fromPlace: place.place,
    fromPincode: Number(place.pincode),
    fromStateCode: Number(company.stateCode),
    actualFromStateCode: Number(place.stateCode),
    toGstin: d.customerGstin ?? NO_GSTIN,
    toTrdName: cut(d.customerName, 100),
    toAddr1: to1,
    toAddr2: to2,
    toPlace: bill.toPlace,
    toPincode: Number(bill.toPincode),
    toStateCode: Number(d.customerStateCode),
    actualToStateCode: Number(bill.toStateCode),
    totalValue: taxable.toNumber(),
    cgstValue: tax.cgst.toNumber(),
    sgstValue: tax.sgst.toNumber(),
    igstValue: tax.igst.toNumber(),
    cessValue: tax.cess.toNumber(),
    TotNonAdvolVal: 0,
    // Services on the same invoice, tax collected at source and round-off.
    OthValue: total.minus(taxable).minus(taxed).toNumber(),
    totInvValue: total.toNumber(),
    transMode: MODE[bill.mode],
    transDistance: bill.distanceKm,
    transporterName: cut(transporter?.name ?? null, 100),
    transporterId: transporter?.transporterId ?? '',
    transDocNo: bill.transportDocNumber ?? '',
    transDocDate: day(bill.transportDocDate),
    vehicleNo: bill.vehicleNumber ?? '',
    vehicleType: bill.overDimensional ? 'O' : 'R',
    mainHsnCode: Number(main.hsnCode),
    itemList: lines.map((l, i) => ({
      itemNo: i + 1,
      productName: cut(l.itemName, 100),
      productDesc: cut(l.itemName, 100),
      hsnCode: Number(l.hsnCode),
      quantity: new Decimal(l.quantity ?? 0).toDecimalPlaces(3).toNumber(),
      qtyUnit: uqcOf(l.unit),
      taxableAmount: Number(l.taxableAmount),
      sgstRate: Number(l.sgstRate),
      cgstRate: Number(l.cgstRate),
      igstRate: Number(l.igstRate),
      cessRate: Number(l.cessRate),
      cessNonAdvol: 0,
    })),
  };
}
export type PortalBill = ReturnType<typeof toPortalBill>;

export const portalFile = (bills: PortalBill[]): string => JSON.stringify({ version: FILE_VERSION, billLists: bills });
