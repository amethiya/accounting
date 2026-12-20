import { type CustomerSummaryQuery, type CustomerSummaryResponse, type ItemWiseSalesQuery, type ItemWiseSalesResponse, type QuotationRegisterQuery, type QuotationRegisterResponse, type SalesRegisterQuery, type SettlementBase, type SalesRegisterResponse, type SalesReturnsRegisterQuery, type SalesReturnsRegisterResponse } from '@books/shared';
import type { PoolClient } from 'pg';
/**
 * T-1706 D8 - the sales registers' read service. The reports module calls only these five functions. Each is
 * company-filtered, reads POSTED documents only (D1), and takes every total from SQL `SUM` over NUMERIC. This
 * service takes no permission decisions: the reports module does (T-1701 D3).
 */
export interface SalesReportCtx {
    client: PoolClient;
    companyId: string;
}
/** Both dates real, `dateFrom <= dateTo`, and at most `REGISTER_MAX_DAYS` days inclusive (D7). */
export declare function assertRegisterRange(dateFrom: string, dateTo: string): void;
export declare function salesRegister(ctx: SalesReportCtx, q: SalesRegisterQuery): Promise<SalesRegisterResponse>;
export declare function salesReturnsRegister(ctx: SalesReportCtx, q: SalesReturnsRegisterQuery): Promise<SalesReturnsRegisterResponse>;
export declare function itemWiseSales(ctx: SalesReportCtx, q: ItemWiseSalesQuery): Promise<ItemWiseSalesResponse>;
export declare function customerSummary(ctx: SalesReportCtx, q: CustomerSummaryQuery): Promise<CustomerSummaryResponse>;
export declare function quotationRegister(ctx: SalesReportCtx, q: QuotationRegisterQuery): Promise<QuotationRegisterResponse>;
/**
 * T-1710 D2: the invoices that may be open as at `asOf` (posted, dated on or before it) with the credit notes
 * dated on or before it, uncapped: read in keyset pages of 5,000 and returned together. The reports module
 * combines these with banking's as-at allocation sums; sales takes no part in that arithmetic.
 */
export declare function listInvoicesForAgeing(ctx: SalesReportCtx, args: {
    asOf: string;
    partyIds?: string[] | undefined;
}): Promise<SettlementBase[]>;
