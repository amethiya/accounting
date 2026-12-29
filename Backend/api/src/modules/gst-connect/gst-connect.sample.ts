import { createHash } from 'node:crypto';

import type { GstProvider } from './gst-connect.types.js';

/**
 * Practice without any account: answers like the government would and sends nothing anywhere. Its numbers cannot be taken
 * for real ones: they start with PRACTICE, and the QR code says so to whoever scans it.
 */
const mark = (text: string): string => createHash('sha256').update(text).digest('hex');
const digits = (text: string, n: number): string => (BigInt(`0x${mark(text)}`) % 10n ** BigInt(n)).toString().padStart(n, '0');
const day = (at: number): string => new Date(at + 5.5 * 3_600_000).toISOString().slice(0, 10);
/** One day for each 200 km, as the government counts an ordinary load. */
const KM_A_DAY = 200;

export const sampleProvider: GstProvider = {
  async makeEinvoice(gstin, invoice) {
    const what = `${gstin}|${invoice.DocDtls.Typ}|${invoice.DocDtls.No}|${Date.now()}`;
    const irn = `PRACTICE-${mark(what).slice(0, 55)}`;
    return { irn, ackNumber: `PRACTICE-${digits(what, 9)}`, ackAt: new Date(), signedQr: `PRACTICE ONLY. This is not a government e-invoice. ${invoice.DocDtls.No}, ${invoice.DocDtls.Dt}, Rs ${invoice.ValDtls.TotInvVal}. ${irn}` };
  },
  async cancelEinvoice() {
    return { cancelledAt: new Date() };
  },
  async makeEwayBill(gstin, bill) {
    const now = Date.now();
    const days = Math.max(1, Math.ceil(bill.transDistance / KM_A_DAY));
    return { number: `PRACTICE-${digits(`${gstin}|${bill.docNo}|${now}`, 6)}`, date: day(now), validUntil: bill.vehicleNo || bill.transMode !== 1 ? day(now + days * 86_400_000) : null };
  },
  async cancelEwayBill() {},
  async changeVehicle() {
    return { validUntil: day(Date.now() + 86_400_000) };
  },
  async tryAccount() {},
};
