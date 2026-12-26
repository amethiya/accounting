import { useQuery } from '@tanstack/react-query';

import { keepPreviousAccountingData } from '../../../shared/api/accounting.js';
import {
  getAgentSales,
  getAgentSummary,
  getCustomerSummary,
  getExpenseCategorySummary,
  getExpenseRegister,
  getFundFlow,
  getGstPaymentRegister,
  getInterestChargesSummary,
  getItemWisePurchases,
  getItemWiseSales,
  getItcRegister,
  getLateInterest,
  getPurchaseRegister,
  getPurchaseReturnsRegister,
  getQuotationRegister,
  getRcmRegister,
  getSalesRegister,
  getSalesReturnsRegister,
  getStatementCategorySummary,
  getStockSpeed,
  getSupplierSummary,
  registerReportKeys,
} from '../../../shared/api/registerReports.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';

/**
 * One hook per register (T-1723). `enabled` is false while the chosen range is longer than the server allows,
 * so the page shows its own message instead of sending a request that is refused.
 */
function useRegister<P extends object, R>(report: string, params: P, fetcher: (p: P) => Promise<R>, enabled: boolean) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: registerReportKeys.list(companyKey, report, params),
    queryFn: () => fetcher(params),
    enabled,
    placeholderData: keepPreviousAccountingData(companyKey),
    retry: false,
  });
}

type P<F extends (p: never) => unknown> = Parameters<F>[0];

export const useSalesRegister = (p: P<typeof getSalesRegister>, enabled = true) => useRegister('sales-register', p, getSalesRegister, enabled);
export const useSalesReturnsRegister = (p: P<typeof getSalesReturnsRegister>, enabled = true) =>
  useRegister('sales-returns', p, getSalesReturnsRegister, enabled);
export const useItemWiseSales = (p: P<typeof getItemWiseSales>, enabled = true) => useRegister('item-wise-sales', p, getItemWiseSales, enabled);
export const useCustomerSummary = (p: P<typeof getCustomerSummary>, enabled = true) =>
  useRegister('customer-summary', p, getCustomerSummary, enabled);
export const useQuotationRegister = (p: P<typeof getQuotationRegister>, enabled = true) =>
  useRegister('quotation-register', p, getQuotationRegister, enabled);
export const usePurchaseRegister = (p: P<typeof getPurchaseRegister>, enabled = true) =>
  useRegister('purchase-register', p, getPurchaseRegister, enabled);
export const usePurchaseReturnsRegister = (p: P<typeof getPurchaseReturnsRegister>, enabled = true) =>
  useRegister('purchase-returns', p, getPurchaseReturnsRegister, enabled);
export const useItemWisePurchases = (p: P<typeof getItemWisePurchases>, enabled = true) =>
  useRegister('item-wise-purchases', p, getItemWisePurchases, enabled);
export const useSupplierSummary = (p: P<typeof getSupplierSummary>, enabled = true) =>
  useRegister('supplier-summary', p, getSupplierSummary, enabled);
export const useExpenseRegister = (p: P<typeof getExpenseRegister>, enabled = true) =>
  useRegister('expense-register', p, getExpenseRegister, enabled);
export const useExpenseCategorySummary = (p: P<typeof getExpenseCategorySummary>, enabled = true) =>
  useRegister('expense-category-summary', p, getExpenseCategorySummary, enabled);
export const useStatementCategorySummary = (p: P<typeof getStatementCategorySummary>, enabled = true) =>
  useRegister('statement-category-summary', p, getStatementCategorySummary, enabled);
export const useInterestChargesSummary = (p: P<typeof getInterestChargesSummary>, enabled = true) =>
  useRegister('interest-charges-summary', p, getInterestChargesSummary, enabled);
export const useAgentSummary = (p: P<typeof getAgentSummary>, enabled = true) => useRegister('agent-summary', p, getAgentSummary, enabled);
export const useAgentSales = (p: P<typeof getAgentSales>, enabled = true) => useRegister('agent-sales', p, getAgentSales, enabled);
export const useFundFlow = (p: P<typeof getFundFlow>, enabled = true) => useRegister('fund-flow', p, getFundFlow, enabled);
export const useLateInterest = (p: P<typeof getLateInterest>, enabled = true) => useRegister('late-payment-interest', p, getLateInterest, enabled);
export const useRcmRegister = (p: P<typeof getRcmRegister>, enabled = true) => useRegister('rcm-register', p, getRcmRegister, enabled);
export const useItcRegister = (p: P<typeof getItcRegister>, enabled = true) => useRegister('itc-register', p, getItcRegister, enabled);
export const useGstPaymentRegister = (p: P<typeof getGstPaymentRegister>, enabled = true) => useRegister('gst-payment-register', p, getGstPaymentRegister, enabled);
export const useStockSpeed = (p: P<typeof getStockSpeed>, enabled = true) => useRegister('stock-speed', p, getStockSpeed, enabled);
