import { describe, expect, it } from 'vitest';

import { splitAddress, toPortalBill, transactionType, type FileInput } from './eway-bills.file.js';

const input: FileInput = {
  company: { gstin: '27AAACH1234C1ZF', stateCode: '27', name: 'Demo Works' },
  document: {
    id: 'd', docType: 'sales_invoice', number: 'INV/26-27/0042', date: '2026-12-05', customerId: 'p', customerName: 'Pump House', customerGstin: null, customerStateCode: '24',
    billingAddress: 'Plot 5, Surat', shipToName: null, shipToAddress: null, shipToStateCode: null, placeOfSupply: '24', supplierStateCode: '27', grandTotal: '71001.00', value: '70800.00', hsnMissing: false,
  },
  lines: [
    { documentId: 'd', itemName: 'Flange', hsnCode: '73079190', unit: 'NOS', quantity: '40.0000', taxableAmount: '50000.00', cgstRate: '0.0000', sgstRate: '0.0000', igstRate: '18.0000', cessRate: '0.0000', cgst: '0.00', sgst: '0.00', igst: '9000.00', cess: '0.00' },
    { documentId: 'd', itemName: 'Crate', hsnCode: '4415', unit: 'PCS', quantity: '2.5000', taxableAmount: '10000.00', cgstRate: '0.0000', sgstRate: '0.0000', igstRate: '18.0000', cessRate: '0.0000', cgst: '0.00', sgst: '0.00', igst: '1800.00', cess: '0.00' },
  ],
  bill: {
    id: 'b', documentId: 'd', placeId: 'w', placeName: 'Godown', toAddress: 'Plot 5, Surat', toPlace: 'Surat', toPincode: '395003', toStateCode: '24', reason: null, reasonText: null, mode: 'road', distanceKm: 280,
    transporterId: null, transporterName: null, transportDocNumber: null, transportDocDate: null, vehicleNumber: 'MH12AB1234', overDimensional: false, number: null, source: 'typed', practice: false, date: null, validUntil: null, fileMadeAt: null,
    cancelledAt: null, cancelReason: null, version: 1,
  },
  place: { id: 'w', name: 'Godown', address: 'Gat 118, Chakan', place: 'Pune', pincode: '410501', stateCode: '27', registered: false, isDefault: true, status: 'active', version: 1 },
  transporter: null,
  uqcOf: (u) => u,
};

describe('the e-way bill file', () => {
  it('writes one invoice the way the portal reads it, and the parts add up', () => {
    const b = toPortalBill(input);
    expect(b).toMatchObject({
      supplyType: 'O', subSupplyType: 1, docType: 'INV', docDate: '05/12/2026', transType: 3, toGstin: 'URP', fromPincode: 410501, toStateCode: 24, transMode: 1, transDistance: 280,
      vehicleNo: 'MH12AB1234', vehicleType: 'R', mainHsnCode: 73079190, totalValue: 60000, igstValue: 10800, OthValue: 201, totInvValue: 71001,
    });
    expect(b.totalValue + b.igstValue + b.OthValue).toBe(b.totInvValue);
    expect(b.itemList[1]).toMatchObject({ itemNo: 2, hsnCode: 4415, quantity: 2.5, qtyUnit: 'PCS', igstRate: 18 });
  });

  it('names the reason on a challan, and a bill of supply when there is no tax', () => {
    const challan = toPortalBill({ ...input, document: { ...input.document, docType: 'delivery_challan' }, bill: { ...input.bill, reason: 'others', reasonText: 'Repair' } });
    expect(challan).toMatchObject({ docType: 'CHL', subSupplyType: 8, subSupplyDesc: 'Repair' });
    const exempt = toPortalBill({ ...input, lines: input.lines.map((l) => ({ ...l, igst: '0.00' })) });
    expect(exempt.docType).toBe('BIL');
  });

  it('knows the four kinds of movement', () => {
    expect([transactionType(false, false), transactionType(true, false), transactionType(false, true), transactionType(true, true)]).toEqual([1, 2, 3, 4]);
  });

  it('splits a long address at a word', () => {
    const [a, b] = splitAddress(`${'word '.repeat(30)}end`);
    expect(a.length).toBeLessThanOrEqual(120);
    expect(`${a} ${b}`).toBe(`${'word '.repeat(30)}end`);
  });
});
