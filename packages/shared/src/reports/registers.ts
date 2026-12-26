import { z } from 'zod';

import { reportMeta } from './common.js';
import { VALIDATION_CODES } from '../validation-codes.js';

/**
 * T-1706 - sales registers (sales register, sales returns register, item-wise sales, customer summary and
 * quotation register). T-1707 extends this file with the purchase and expense registers. Money is a NUMERIC
 * decimal string, quantities a decimal string; totals cover the whole filtered range, never just the page.
 */

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, VALIDATION_CODES.DATE_INVALID);
/** A query string flag. Also accepts an already-parsed boolean, so the runner can parse the route's output again. */
const boolString = z
  .union([z.boolean(), z.enum(['true', 'false'])])
  .default(false)
  .transform((v) => v === true || v === 'true');

/** D7: the longest range a register may cover. */
export const REGISTER_MAX_DAYS = 366;
export const REGISTER_MAX_PAGE_SIZE = 200;

/** Common range + paging query every register extends. */
export const registerRangeQuery = z.object({
  dateFrom: isoDate,
  dateTo: isoDate,
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(REGISTER_MAX_PAGE_SIZE).default(50),
});

const money = z.string();
const uuid = z.string().uuid();

const registerPage = <T extends z.ZodTypeAny, Tot extends z.ZodTypeAny>(row: T, totals: Tot) =>
  z.object({
    data: z.array(row),
    page: z.number().int(),
    pageSize: z.number().int(),
    total: z.number().int(),
    totalPages: z.number().int(),
    totals,
    meta: reportMeta,
  });

export const docStatusView = z.enum(['posted', 'voided']);
export type RegisterDocStatus = z.infer<typeof docStatusView>;
export const taxRegimeView = z.enum(['intra', 'inter']);

// ----------------------------------------------------------- sales register

export const SALES_REGISTER_GROUPS = ['none', 'month', 'customer'] as const;

export const salesRegisterQuery = registerRangeQuery.extend({
  customerId: uuid.optional(),
  includeVoided: boolString,
  groupBy: z.enum(SALES_REGISTER_GROUPS).default('none'),
});
export type SalesRegisterQuery = z.infer<typeof salesRegisterQuery>;

export const gstTotals = z.object({ taxable: money, cgst: money, sgst: money, igst: money, cess: money });
export type GstTotals = z.infer<typeof gstTotals>;

export const salesRegisterRow = z.object({
  id: uuid,
  number: z.string().nullable(),
  date: z.string(),
  dueDate: z.string().nullable(),
  customerId: uuid,
  customerName: z.string(),
  customerGstin: z.string().nullable(),
  taxRegime: taxRegimeView,
  taxable: money,
  cgst: money,
  sgst: money,
  igst: money,
  cess: money,
  roundOff: money,
  /** T-6707: TCS collected on the invoice, inside its total. */
  tcs: money,
  total: money,
  status: docStatusView,
  voucherId: uuid.nullable(),
});
export type SalesRegisterRow = z.infer<typeof salesRegisterRow>;

export const salesRegisterTotals = gstTotals.extend({ roundOff: money, tcs: money, total: money });
export type SalesRegisterTotals = z.infer<typeof salesRegisterTotals>;

export const salesRegisterGroup = z.object({ key: z.string(), label: z.string(), totals: salesRegisterTotals });
export type SalesRegisterGroup = z.infer<typeof salesRegisterGroup>;

export const salesRegisterResponse = registerPage(salesRegisterRow, salesRegisterTotals).extend({
  groups: z.array(salesRegisterGroup),
});
export type SalesRegisterResponse = z.infer<typeof salesRegisterResponse>;

// ---------------------------------------------------- sales returns register

export const CREDIT_NOTE_KINDS_VIEW = ['return', 'adjustment'] as const;

export const salesReturnsRegisterQuery = registerRangeQuery.extend({
  customerId: uuid.optional(),
  kind: z.enum(CREDIT_NOTE_KINDS_VIEW).optional(),
  includeVoided: boolString,
});
export type SalesReturnsRegisterQuery = z.infer<typeof salesReturnsRegisterQuery>;

export const salesReturnsRegisterRow = z.object({
  id: uuid,
  number: z.string().nullable(),
  date: z.string(),
  customerId: uuid,
  customerName: z.string(),
  customerGstin: z.string().nullable(),
  kind: z.enum(CREDIT_NOTE_KINDS_VIEW),
  originalInvoiceId: uuid.nullable(),
  originalInvoiceNumber: z.string().nullable(),
  reason: z.string().nullable(),
  taxable: money,
  cgst: money,
  sgst: money,
  igst: money,
  cess: money,
  total: money,
  status: docStatusView,
});
export type SalesReturnsRegisterRow = z.infer<typeof salesReturnsRegisterRow>;

export const salesReturnsRegisterTotals = gstTotals.extend({ total: money });
export const salesReturnsRegisterResponse = registerPage(salesReturnsRegisterRow, salesReturnsRegisterTotals);
export type SalesReturnsRegisterResponse = z.infer<typeof salesReturnsRegisterResponse>;

// ------------------------------------------------------------ item-wise sales

export const ITEM_WISE_SALES_SORTS = ['netTaxable', 'name'] as const;

export const itemWiseSalesQuery = registerRangeQuery.extend({
  customerId: uuid.optional(),
  sort: z.enum(ITEM_WISE_SALES_SORTS).default('netTaxable'),
});
export type ItemWiseSalesQuery = z.infer<typeof itemWiseSalesQuery>;

export const itemWiseSalesRow = z.object({
  itemId: uuid,
  itemName: z.string(),
  hsnCode: z.string().nullable(),
  unit: z.string(),
  salesQty: z.string(),
  salesTaxable: money,
  returnQty: z.string(),
  returnTaxable: money,
  netQty: z.string(),
  netTaxable: money,
  tax: money,
  invoiceCount: z.number().int(),
});
export type ItemWiseSalesRow = z.infer<typeof itemWiseSalesRow>;

export const itemWiseSalesTotals = z.object({
  salesQty: z.string(),
  salesTaxable: money,
  returnQty: z.string(),
  returnTaxable: money,
  netQty: z.string(),
  netTaxable: money,
  tax: money,
});
export const itemWiseSalesResponse = registerPage(itemWiseSalesRow, itemWiseSalesTotals);
export type ItemWiseSalesResponse = z.infer<typeof itemWiseSalesResponse>;

// ---------------------------------------------------------- customer summary

export const CUSTOMER_SUMMARY_SORTS = ['netTotal', 'name'] as const;

export const customerSummaryQuery = registerRangeQuery.extend({
  sort: z.enum(CUSTOMER_SUMMARY_SORTS).default('netTotal'),
});
export type CustomerSummaryQuery = z.infer<typeof customerSummaryQuery>;

export const customerSummaryRow = z.object({
  customerId: uuid,
  name: z.string(),
  gstin: z.string().nullable(),
  invoiceCount: z.number().int(),
  taxable: money,
  tax: money,
  total: money,
  returnsTotal: money,
  netTotal: money,
});
export type CustomerSummaryRow = z.infer<typeof customerSummaryRow>;

export const customerSummaryTotals = z.object({
  invoiceCount: z.number().int(),
  taxable: money,
  tax: money,
  total: money,
  returnsTotal: money,
  netTotal: money,
});
export const customerSummaryResponse = registerPage(customerSummaryRow, customerSummaryTotals);
export type CustomerSummaryResponse = z.infer<typeof customerSummaryResponse>;

// ------------------------------------------------------- quotation register

export const QUOTATION_OUTCOMES_VIEW = ['open', 'accepted', 'declined'] as const;

export const quotationRegisterQuery = registerRangeQuery.extend({
  customerId: uuid.optional(),
  outcome: z.enum(QUOTATION_OUTCOMES_VIEW).optional(),
});
export type QuotationRegisterQuery = z.infer<typeof quotationRegisterQuery>;

export const quotationConvertedTo = z.object({
  type: z.enum(['proforma_invoice', 'sales_order', 'delivery_challan', 'sales_invoice']),
  id: uuid,
  number: z.string(),
});

export const quotationRegisterRow = z.object({
  id: uuid,
  number: z.string().nullable(),
  date: z.string(),
  validUntil: z.string().nullable(),
  customerId: uuid,
  customerName: z.string(),
  total: money,
  outcome: z.enum(QUOTATION_OUTCOMES_VIEW),
  expired: z.boolean(),
  convertedTo: z.array(quotationConvertedTo),
});
export type QuotationRegisterRow = z.infer<typeof quotationRegisterRow>;

export const quotationRegisterTotals = z.object({ total: money });
export const quotationRegisterResponse = registerPage(quotationRegisterRow, quotationRegisterTotals);
export type QuotationRegisterResponse = z.infer<typeof quotationRegisterResponse>;

// --------------------------------------------------- agents: summary and bill by bill

/**
 * Sales by agent. Sales and returns are before GST; a return counts against the agent of the invoice it returns.
 * Commission uses the rate kept with each invoice.
 */
export const agentSummaryQuery = registerRangeQuery;
export type AgentSummaryQuery = z.infer<typeof agentSummaryQuery>;

const agentFigures = { invoiceCount: z.number().int(), sales: money, returns: money, netSales: money, commission: money };
/** `agentId` null gathers the sales no agent brought. */
export const agentSummaryRow = z.object({ agentId: uuid.nullable(), name: z.string().nullable(), ...agentFigures });
export type AgentSummaryRow = z.infer<typeof agentSummaryRow>;
export const agentSummaryResponse = registerPage(agentSummaryRow, z.object(agentFigures));
export type AgentSummaryResponse = z.infer<typeof agentSummaryResponse>;

export const agentSalesQuery = registerRangeQuery.extend({ agentId: uuid.optional() });
export type AgentSalesQuery = z.infer<typeof agentSalesQuery>;

export const agentSalesRow = z.object({
  id: uuid,
  docType: z.enum(['sales_invoice', 'credit_note']),
  number: z.string().nullable(),
  date: z.string(),
  customerName: z.string(),
  agentId: uuid,
  agentName: z.string(),
  /** Before GST; negative for a credit note. */
  taxable: money,
  commissionPercent: z.string(),
  commission: money,
});
export type AgentSalesRow = z.infer<typeof agentSalesRow>;
export const agentSalesResponse = registerPage(agentSalesRow, z.object({ taxable: money, commission: money }));
export type AgentSalesResponse = z.infer<typeof agentSalesResponse>;

// ======================================================================
// T-1707 - purchase and expense registers (same conventions as above).
// ======================================================================

// -------------------------------------------------------- purchase register

export const PURCHASE_REGISTER_GROUPS = ['none', 'month', 'supplier'] as const;

export const purchaseRegisterQuery = registerRangeQuery.extend({
  supplierId: uuid.optional(),
  includeVoided: boolString,
  groupBy: z.enum(PURCHASE_REGISTER_GROUPS).default('none'),
});
export type PurchaseRegisterQuery = z.infer<typeof purchaseRegisterQuery>;

/** The amount columns a purchase or expense bill carries, as stored (T-1401 / T-1501). */
export const purchaseTaxTotals = gstTotals.extend({ rcmTax: money, itc: money });

export const purchaseRegisterRow = z.object({
  id: uuid,
  number: z.string().nullable(),
  date: z.string(),
  supplierId: uuid,
  supplierName: z.string(),
  supplierGstin: z.string().nullable(),
  supplierBillNumber: z.string().nullable(),
  supplierBillDate: z.string().nullable(),
  taxRegime: taxRegimeView,
  reverseCharge: z.boolean(),
  taxable: money,
  cgst: money,
  sgst: money,
  igst: money,
  cess: money,
  rcmTax: money,
  itc: money,
  costTax: money,
  roundOff: money,
  total: money,
  status: docStatusView,
  voucherId: uuid.nullable(),
});
export type PurchaseRegisterRow = z.infer<typeof purchaseRegisterRow>;

export const purchaseRegisterTotals = purchaseTaxTotals.extend({ costTax: money, roundOff: money, total: money });
export type PurchaseRegisterTotals = z.infer<typeof purchaseRegisterTotals>;

export const purchaseRegisterGroup = z.object({ key: z.string(), label: z.string(), totals: purchaseRegisterTotals });
export type PurchaseRegisterGroup = z.infer<typeof purchaseRegisterGroup>;

export const purchaseRegisterResponse = registerPage(purchaseRegisterRow, purchaseRegisterTotals).extend({
  groups: z.array(purchaseRegisterGroup),
});
export type PurchaseRegisterResponse = z.infer<typeof purchaseRegisterResponse>;

// --------------------------------------------------- purchase returns register

export const DEBIT_NOTE_KINDS_VIEW = ['return', 'adjustment'] as const;

export const purchaseReturnsRegisterQuery = registerRangeQuery.extend({
  supplierId: uuid.optional(),
  kind: z.enum(DEBIT_NOTE_KINDS_VIEW).optional(),
  includeVoided: boolString,
});
export type PurchaseReturnsRegisterQuery = z.infer<typeof purchaseReturnsRegisterQuery>;

export const purchaseReturnsRegisterRow = z.object({
  id: uuid,
  number: z.string().nullable(),
  date: z.string(),
  supplierId: uuid,
  supplierName: z.string(),
  supplierGstin: z.string().nullable(),
  kind: z.enum(DEBIT_NOTE_KINDS_VIEW),
  originalBillId: uuid.nullable(),
  originalBillNumber: z.string().nullable(),
  reason: z.string().nullable(),
  taxable: money,
  cgst: money,
  sgst: money,
  igst: money,
  cess: money,
  /** The ITC the note carries, as stored on the debit note. */
  itcReversed: money,
  total: money,
  status: docStatusView,
});
export type PurchaseReturnsRegisterRow = z.infer<typeof purchaseReturnsRegisterRow>;

export const purchaseReturnsRegisterTotals = gstTotals.extend({ itcReversed: money, total: money });
export const purchaseReturnsRegisterResponse = registerPage(purchaseReturnsRegisterRow, purchaseReturnsRegisterTotals);
export type PurchaseReturnsRegisterResponse = z.infer<typeof purchaseReturnsRegisterResponse>;

// ---------------------------------------------------------- item-wise purchases

export const ITEM_WISE_PURCHASES_SORTS = ['netTaxable', 'name'] as const;

export const itemWisePurchasesQuery = registerRangeQuery.extend({
  supplierId: uuid.optional(),
  sort: z.enum(ITEM_WISE_PURCHASES_SORTS).default('netTaxable'),
});
export type ItemWisePurchasesQuery = z.infer<typeof itemWisePurchasesQuery>;

export const itemWisePurchasesRow = z.object({
  itemId: uuid,
  itemName: z.string(),
  hsnCode: z.string().nullable(),
  unit: z.string(),
  purchaseQty: z.string(),
  purchaseTaxable: money,
  returnQty: z.string(),
  returnTaxable: money,
  netQty: z.string(),
  netTaxable: money,
  tax: money,
  billCount: z.number().int(),
  /** netTaxable / netQty to 4 dp; null when netQty is zero. A fact from the documents, not a costing rule. */
  averageRate: z.string().nullable(),
});
export type ItemWisePurchasesRow = z.infer<typeof itemWisePurchasesRow>;

export const itemWisePurchasesTotals = z.object({
  purchaseQty: z.string(),
  purchaseTaxable: money,
  returnQty: z.string(),
  returnTaxable: money,
  netQty: z.string(),
  netTaxable: money,
  tax: money,
});
export const itemWisePurchasesResponse = registerPage(itemWisePurchasesRow, itemWisePurchasesTotals);
export type ItemWisePurchasesResponse = z.infer<typeof itemWisePurchasesResponse>;

// ----------------------------------------------------------- supplier summary

export const SUPPLIER_SUMMARY_SORTS = ['netTotal', 'name'] as const;

export const supplierSummaryQuery = registerRangeQuery.extend({
  sort: z.enum(SUPPLIER_SUMMARY_SORTS).default('netTotal'),
});
export type SupplierSummaryQuery = z.infer<typeof supplierSummaryQuery>;

export const supplierSummaryRow = z.object({
  supplierId: uuid,
  name: z.string(),
  gstin: z.string().nullable(),
  billCount: z.number().int(),
  taxable: money,
  tax: money,
  itc: money,
  total: money,
  returnsTotal: money,
  netTotal: money,
});
export type SupplierSummaryRow = z.infer<typeof supplierSummaryRow>;

export const supplierSummaryTotals = z.object({
  billCount: z.number().int(),
  taxable: money,
  tax: money,
  itc: money,
  total: money,
  returnsTotal: money,
  netTotal: money,
});
export const supplierSummaryResponse = registerPage(supplierSummaryRow, supplierSummaryTotals);
export type SupplierSummaryResponse = z.infer<typeof supplierSummaryResponse>;

// ----------------------------------------------------------- expense register

export const EXPENSE_REGISTER_GROUPS = ['none', 'month', 'category'] as const;
export const EXPENSE_PAYMENT_MODES_VIEW = ['paid', 'payable'] as const;
/** D5: a row names at most this many categories; `categoryCount` carries the true count. */
export const EXPENSE_ROW_CATEGORIES_MAX = 3;

export const expenseRegisterQuery = registerRangeQuery.extend({
  categoryId: uuid.optional(),
  paymentMode: z.enum(EXPENSE_PAYMENT_MODES_VIEW).optional(),
  supplierId: uuid.optional(),
  includeVoided: boolString,
  groupBy: z.enum(EXPENSE_REGISTER_GROUPS).default('none'),
});
export type ExpenseRegisterQuery = z.infer<typeof expenseRegisterQuery>;

export const expenseRegisterRow = z.object({
  id: uuid,
  number: z.string().nullable(),
  date: z.string(),
  paymentMode: z.enum(EXPENSE_PAYMENT_MODES_VIEW),
  supplierId: uuid.nullable(),
  vendorName: z.string().nullable(),
  vendorGstin: z.string().nullable(),
  vendorBillNumber: z.string().nullable(),
  categories: z.array(z.string()),
  categoryCount: z.number().int(),
  taxable: money,
  cgst: money,
  sgst: money,
  igst: money,
  cess: money,
  rcmTax: money,
  itc: money,
  total: money,
  status: docStatusView,
  voucherId: uuid.nullable(),
});
export type ExpenseRegisterRow = z.infer<typeof expenseRegisterRow>;

export const expenseRegisterTotals = purchaseTaxTotals.extend({ total: money });
export type ExpenseRegisterTotals = z.infer<typeof expenseRegisterTotals>;

/**
 * `groupBy=month` sums whole expenses. `groupBy=category` sums each LINE into its own category (a two-category
 * expense contributes each line's amount to its category), so group totals use line totals and a category group's
 * `total` excludes any round-off.
 */
export const expenseRegisterGroup = z.object({ key: z.string(), label: z.string(), totals: expenseRegisterTotals });
export type ExpenseRegisterGroup = z.infer<typeof expenseRegisterGroup>;

export const expenseRegisterResponse = registerPage(expenseRegisterRow, expenseRegisterTotals).extend({
  groups: z.array(expenseRegisterGroup),
});
export type ExpenseRegisterResponse = z.infer<typeof expenseRegisterResponse>;

// ------------------------------------------------------ expense category summary

export const EXPENSE_CATEGORY_SORTS = ['total', 'name'] as const;
/** D6: at most this many month columns. */
export const EXPENSE_MONTHLY_MAX = 12;

export const expenseCategorySummaryQuery = registerRangeQuery.extend({
  sort: z.enum(EXPENSE_CATEGORY_SORTS).default('total'),
  columns: z.enum(['monthly']).optional(),
});
export type ExpenseCategorySummaryQuery = z.infer<typeof expenseCategorySummaryQuery>;

export const expenseCategorySummaryRow = z.object({
  categoryId: uuid,
  name: z.string(),
  ledgerName: z.string().nullable(),
  expenseCount: z.number().int(),
  taxable: money,
  tax: money,
  itc: money,
  total: money,
  /** Present with `columns=monthly`: one total per month in `months`, same order. */
  monthly: z.array(money).optional(),
});
export type ExpenseCategorySummaryRow = z.infer<typeof expenseCategorySummaryRow>;

export const expenseCategorySummaryTotals = z.object({
  expenseCount: z.number().int(),
  taxable: money,
  tax: money,
  itc: money,
  total: money,
  monthly: z.array(money).optional(),
});
export const expenseCategorySummaryResponse = registerPage(expenseCategorySummaryRow, expenseCategorySummaryTotals).extend({
  /** `YYYY-MM` of each month column (empty without `columns=monthly`). */
  months: z.array(z.string()),
});
export type ExpenseCategorySummaryResponse = z.infer<typeof expenseCategorySummaryResponse>;
