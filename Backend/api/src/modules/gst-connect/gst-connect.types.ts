import type { EwayVehicleReason, GovernmentCancelReason, GstConnectProblem } from '@books/shared';

import type { IrpInvoice } from '../einvoices/einvoices.payload.js';
import type { PortalBill } from '../eway-bills/eway-bills.file.js';

/**
 * What the app asks of a GST company. Each company is one file that turns these into its own calls, so choosing another
 * one is a new file and a line in `providerOf`, and nothing else in the app changes.
 */
export interface GstProvider {
  makeEinvoice(gstin: string, invoice: IrpInvoice): Promise<EinvoiceMade>;
  cancelEinvoice(gstin: string, c: { irn: string; reasonCode: GovernmentCancelReason; reason: string }): Promise<{ cancelledAt: Date }>;
  /** `irn` is null for a challan or an invoice that needs no e-invoice. */
  makeEwayBill(gstin: string, bill: PortalBill, irn: string | null): Promise<EwayBillMade>;
  cancelEwayBill(gstin: string, c: { number: string; reasonCode: GovernmentCancelReason; reason: string }): Promise<void>;
  changeVehicle(gstin: string, c: VehicleChange): Promise<{ validUntil: string | null }>;
  /** Throws when the account does not work. Sends no company's data. */
  tryAccount(): Promise<void>;
}

export interface EinvoiceMade {
  irn: string;
  ackNumber: string;
  ackAt: Date;
  signedQr: string;
}
/** Dates are `YYYY-MM-DD` in India. No end date while no vehicle is named. */
export interface EwayBillMade {
  number: string;
  date: string;
  validUntil: string | null;
}
export interface VehicleChange {
  number: string;
  mode: PortalBill['transMode'];
  vehicleNumber: string;
  overDimensional: boolean;
  fromPlace: string;
  fromStateCode: string;
  reason: EwayVehicleReason;
  remark: string;
  /** The date as `DD/MM/YYYY`. */
  document: { number: string; type: 'INV' | 'CHL'; date: string };
}

export class GstConnectError extends Error {
  constructor(
    readonly problem: GstConnectProblem,
    /** The government's own words, for `refused`. */
    readonly says = '',
  ) {
    super(`The GST company did not do it: ${problem}.`);
  }
}
