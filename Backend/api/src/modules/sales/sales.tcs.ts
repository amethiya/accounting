import type { SalesTcsOption } from '@books/shared';

import type { SalesCtx } from './sales.types.js';
import { AppError } from '../../common/errors.js';

/**
 * T-6707: TCS on the invoice. The tds module owns the sections, the rates and the register of collected tax, and reads
 * sales; so it registers itself here (a hook, because sales -> tds -> sales would be a cycle).
 */
export interface InvoiceTcs {
  sectionCode: string;
  rate: string;
  base: string;
  amount: string;
}

export interface PostedTcsInvoice extends InvoiceTcs {
  id: string;
  number: string;
  date: string;
  customerId: string;
  voucherId: string;
}

export interface InvoiceTcsProvider {
  /** The kinds of sale that carry TCS on a date, with this customer's rate. */
  options(ctx: SalesCtx, at: { customerId: string; date: string }): Promise<SalesTcsOption[]>;
  /** The tax on a total that already holds GST. */
  work(ctx: SalesCtx, at: { customerId: string; date: string; sectionCode: string; base: string }): Promise<InvoiceTcs>;
  /** Puts a posted invoice's TCS in the register, on the invoice's own voucher. */
  record(ctx: SalesCtx, invoice: PostedTcsInvoice): Promise<void>;
}

let provider: InvoiceTcsProvider | null = null;
export function registerInvoiceTcs(p: InvoiceTcsProvider): void {
  provider = p;
}
export function invoiceTcs(): InvoiceTcsProvider {
  if (!provider) throw new AppError('TDS_SECTION_INVALID');
  return provider;
}
