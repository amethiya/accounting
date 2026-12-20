import type { ItemWisePurchasesQuery, ItemWisePurchasesResponse, PurchaseRegisterQuery, PurchaseRegisterResponse, PurchaseReturnsRegisterQuery, PurchaseReturnsRegisterResponse, SettlementBase, SupplierSummaryQuery, SupplierSummaryResponse } from '@books/shared';
import type { PoolClient } from 'pg';
/**
 * T-1707 - the purchase registers' read service. The reports module calls only these four functions. Each is
 * company-filtered, reads POSTED documents only (T-1706 D1), and takes every total from SQL `SUM` over NUMERIC.
 * This service takes no permission decisions: the reports module does (T-1701 D3).
 */
export interface PurchaseReportCtx {
    client: PoolClient;
    companyId: string;
}
export declare function purchaseRegister(ctx: PurchaseReportCtx, q: PurchaseRegisterQuery): Promise<PurchaseRegisterResponse>;
export declare function purchaseReturnsRegister(ctx: PurchaseReportCtx, q: PurchaseReturnsRegisterQuery): Promise<PurchaseReturnsRegisterResponse>;
export declare function itemWisePurchases(ctx: PurchaseReportCtx, q: ItemWisePurchasesQuery): Promise<ItemWisePurchasesResponse>;
export declare function supplierSummary(ctx: PurchaseReportCtx, q: SupplierSummaryQuery): Promise<SupplierSummaryResponse>;
/** T-1710 D2: the bills that may be open as at `asOf`, with debit notes dated on or before it; keyset pages of 5,000, uncapped. */
export declare function listBillsForAgeing(ctx: PurchaseReportCtx, args: {
    asOf: string;
    partyIds?: string[] | undefined;
}): Promise<SettlementBase[]>;
