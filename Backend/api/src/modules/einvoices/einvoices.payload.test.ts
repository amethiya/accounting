import { describe, expect, it } from 'vitest';

import { addressBoxes, problemsOf, shipsElsewhere, toIrpInvoice, type InvoiceDetails, type PayloadInput } from './einvoices.payload.js';
import type { ReportableDocument, ReportableLine } from '../sales/sales.reportable.service.js';

const document: ReportableDocument = {
  id: 'd', docType: 'sales_invoice', number: 'INV/26-27/0042', date: '2026-12-05', customerId: 'c', customerName: 'Surat Pumps', customerGstin: '24AAACS1234F1Z5', customerStateCode: '24',
  billingAddress: 'Plot 5', shipToName: null, shipToAddress: null, shipToStateCode: null, placeOfSupply: '24', taxRegime: 'inter', pricesIncludeTax: false, roundOff: '0.20', tcsAmount: '10.00',
  grandTotal: '11220.00', originalNumber: null, originalDate: null, taxed: true, hsnCodes: ['730791', '998311'],
};
const line = (over: Partial<ReportableLine>): ReportableLine => ({
  documentId: 'd', itemName: 'Flange', isService: false, hsnCode: '730791', unit: 'NOS', quantity: '10.0000', freeQuantity: '0.0000', rate: '1000.0000', grossAmount: '10000.00', discountAmount: '1000.00', taxableAmount: '9000.00',
  taxRate: '18.0000', cessRate: '0.0000', cgst: '0.00', sgst: '0.00', igst: '1620.00', cess: '0.00', lineTotal: '10620.00', ...over,
});
const details: InvoiceDetails = { supply: 'regular', buyerAddress: 'Plot 5, Ring Road', buyerPlace: 'Surat', buyerPincode: '395003', shipPlace: null, shipPincode: null, countryCode: null, portCode: null, shippingBillNumber: null, shippingBillDate: null };
const input: PayloadInput = {
  seller: { gstin: '27AAPFU0939F1ZV', stateCode: '27', name: 'Pumps', legalName: 'Pumps Pvt Ltd', address: 'Gat 118', city: 'Pune', pincode: '410501' },
  document,
  lines: [line({}), line({ itemName: 'Fitting', hsnCode: '998311', isService: true, quantity: null, rate: null, grossAmount: '500.00', discountAmount: '0.00', taxableAmount: '500.00', igst: '89.80', lineTotal: '589.80' })],
  details,
  uqcOf: (u) => u,
};
const about = { sellerComplete: true, hsnDigits: 6, tooOld: false, sameStateTax: false };

describe('the e-invoice layout', () => {
  it('lays an invoice out the way the government site reads it, and the parts add up', () => {
    const b = toIrpInvoice(input);
    expect(b).toMatchObject({
      Version: '1.1',
      TranDtls: { TaxSch: 'GST', SupTyp: 'B2B', RegRev: 'N', IgstOnIntra: 'N' },
      DocDtls: { Typ: 'INV', No: 'INV/26-27/0042', Dt: '05/12/2026' },
      SellerDtls: { Gstin: '27AAPFU0939F1ZV', LglNm: 'Pumps Pvt Ltd', Pin: 410501, Stcd: '27' },
      BuyerDtls: { Gstin: '24AAACS1234F1Z5', Pos: '24', Loc: 'Surat', Pin: 395003, Stcd: '24' },
      ValDtls: { AssVal: 9500, IgstVal: 1709.8, OthChrg: 10, RndOffAmt: 0.2, TotInvVal: 11220 },
    });
    expect(b.ItemList[0]).toMatchObject({ SlNo: '1', IsServc: 'N', Qty: 10, UnitPrice: 1000, TotAmt: 10000, Discount: 1000, AssAmt: 9000, GstRt: 18, TotItemVal: 10620 });
    expect(b.ItemList[1]).toMatchObject({ SlNo: '2', IsServc: 'Y', Qty: 0, UnitPrice: 500, TotAmt: 500, Discount: 0 });
    const v = b.ValDtls;
    expect(Math.round((v.AssVal + v.IgstVal + v.CgstVal + v.SgstVal + v.CesVal + v.OthChrg + v.RndOffAmt) * 100)).toBe(v.TotInvVal * 100);
    expect(b).not.toHaveProperty('ShipDtls');
    expect(b).not.toHaveProperty('ExpDtls');
  });

  it('takes the tax out of a price that carried it', () => {
    const b = toIrpInvoice({ ...input, document: { ...document, pricesIncludeTax: true }, lines: [line({ quantity: '4.0000', rate: '118.0000', grossAmount: '472.00', discountAmount: '0.00', taxableAmount: '400.00', igst: '72.00', lineTotal: '472.00' })] });
    expect(b.ItemList[0]).toMatchObject({ UnitPrice: 100, TotAmt: 400, Discount: 0, AssAmt: 400, TotItemVal: 472 });
  });

  it('names the invoice a credit note belongs to', () => {
    const b = toIrpInvoice({ ...input, document: { ...document, docType: 'credit_note', originalNumber: 'INV/26-27/0040', originalDate: '2026-11-30' } });
    expect(b).toMatchObject({ DocDtls: { Typ: 'CRN' }, RefDtls: { PrecDocDtls: [{ InvNo: 'INV/26-27/0040', InvDt: '30/11/2026' }] } });
  });

  it('knows an export, a special economic zone and a deemed export', () => {
    const abroad = { ...document, placeOfSupply: '96', customerStateCode: '96', customerGstin: null };
    const paid = toIrpInvoice({ ...input, document: abroad, details: { ...details, buyerPincode: null, countryCode: 'US', portCode: 'INBOM4' } });
    expect(paid).toMatchObject({ TranDtls: { SupTyp: 'EXPWP' }, BuyerDtls: { Gstin: 'URP', Pos: '96', Pin: 999999, Stcd: '96' }, ExpDtls: { CntCode: 'US', Port: 'INBOM4' } });
    const untaxed = input.lines.map((l) => ({ ...l, igst: '0.00' }));
    expect(toIrpInvoice({ ...input, document: abroad, lines: untaxed }).TranDtls.SupTyp).toBe('EXPWOP');
    expect(toIrpInvoice({ ...input, details: { ...details, supply: 'sez' } }).TranDtls.SupTyp).toBe('SEZWP');
    expect(toIrpInvoice({ ...input, lines: untaxed, details: { ...details, supply: 'sez' } }).TranDtls.SupTyp).toBe('SEZWOP');
    expect(toIrpInvoice({ ...input, details: { ...details, supply: 'deemed_export' } }).TranDtls.SupTyp).toBe('DEXP');
  });

  it('adds the other address when goods go elsewhere', () => {
    const d = { ...document, shipToName: 'Site', shipToAddress: 'Shed 9', shipToStateCode: '08' };
    expect(shipsElsewhere(d)).toBe(true);
    expect(problemsOf(d, details, about)).toEqual(['ship_address']);
    const b = toIrpInvoice({ ...input, document: d, details: { ...details, shipPlace: 'Jaipur', shipPincode: '302001' } });
    expect(b).toMatchObject({ ShipDtls: { LglNm: 'Site', Addr1: 'Shed 9', Loc: 'Jaipur', Pin: 302001, Stcd: '08' } });
  });

  it('says what the government site would refuse', () => {
    expect(problemsOf(document, details, about)).toEqual([]);
    const bad = { ...document, number: '0/1', hsnCodes: ['7307', ''] };
    expect(problemsOf(bad, { ...details, buyerPlace: 'X', supply: 'sez' }, { sellerComplete: false, hsnDigits: 6, tooOld: true, sameStateTax: true })).toEqual(['company_address', 'hsn', 'number', 'buyer_address', 'sez_tax', 'too_old']);
    expect(problemsOf({ ...document, number: 'INVOICE/2026-27/0001' }, details, about)).toEqual(['number']);
    expect(problemsOf({ ...document, placeOfSupply: '96', customerStateCode: '96' }, { ...details, buyerPincode: null }, about)).toEqual(['country']);
  });

  it('splits a long address at a word', () => {
    const { Addr1, Addr2 } = addressBoxes(`${'Long lane '.repeat(12)}end`);
    expect(Addr1.length).toBeLessThanOrEqual(100);
    expect(`${Addr1} ${Addr2}`).toBe(`${'Long lane '.repeat(12)}end`);
  });
});
