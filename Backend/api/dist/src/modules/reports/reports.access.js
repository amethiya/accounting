import { PROFIT_FIGURE_KEYS } from '../../db/seeds/permission-matrix.js';
const rule = (source) => ({
    view: ['reports.view', source],
    export: ['reports.export', source],
    print: ['reports.print', source],
});
const accounting = rule('accounting.view');
const sales = rule('sales.view');
const purchase = rule('purchase.view');
const expenses = rule('expenses.view');
const banking = rule('banking.view');
/**
 * Q-RPT-01 A (T-1701 fix): the profit-bearing reports additionally need `reports.export`. Data-Entry Operator and
 * Article/Intern hold `reports.view` but not `reports.export`, so they never see profit figures (HANDOFF 5.3).
 * The `/accounting/trial-balance` and ledger routes apply the same pair, so the two paths stay consistent.
 */
const profit = {
    view: ['reports.view', ...PROFIT_FIGURE_KEYS],
    export: ['reports.export', 'accounting.view'],
    print: ['reports.print', ...PROFIT_FIGURE_KEYS],
};
const stock = { view: ['inventory.view'], export: ['inventory.export'], print: ['inventory.print'] };
const stockValuation = {
    view: ['inventory.view', 'accounting.view'],
    export: ['inventory.export', 'accounting.view'],
    print: ['inventory.print', 'accounting.view'],
};
/** `due_dates` is side-dependent: the base set is only the reports key; the side key is added per request. */
const dueDates = { view: ['reports.view'], export: ['reports.export'], print: ['reports.print'] };
export const REPORT_ACCESS = {
    day_book: accounting,
    journal_register: accounting,
    cash_book: accounting,
    bank_book: accounting,
    ledger_statement: profit,
    ledger_balances: profit,
    trial_balance: profit,
    profit_and_loss: profit,
    balance_sheet: profit,
    cash_flow: profit,
    party_statement: profit,
    balance_confirmation: profit,
    sales_register: sales,
    sales_returns_register: sales,
    item_wise_sales: sales,
    customer_summary: sales,
    quotation_register: sales,
    receivables: sales,
    purchase_register: purchase,
    purchase_returns_register: purchase,
    item_wise_purchases: purchase,
    supplier_summary: purchase,
    payables: purchase,
    expense_register: expenses,
    expense_category_summary: expenses,
    due_dates: dueDates,
    stock_summary: stock,
    godown_stock: stock,
    stock_movement: stock,
    low_stock: stock,
    stock_valuation: stockValuation,
    brs: banking,
    cheque_register: banking,
};
const DUE_DATES_SIDE_KEY = { receivable: 'sales.view', payable: 'purchase.view' };
/** The per-request extra key of a side-dependent report (`due_dates` with `side`), else nothing. */
function extraKeys(key, params) {
    if (key !== 'due_dates')
        return [];
    const side = params?.side;
    return side === 'receivable' || side === 'payable' ? [DUE_DATES_SIDE_KEY[side]] : [];
}
/** Fail-closed: an unknown key or an empty held set has no row to satisfy, so the answer is false. */
export function missingKey(caller, key, action, params) {
    const row = REPORT_ACCESS[key];
    if (!row)
        return 'reports.view';
    for (const needed of [...row[action], ...extraKeys(key, params)]) {
        if (!caller.permissions.has(needed))
            return needed;
    }
    // Without a side, `due_dates` needs at least one side's key.
    if (key === 'due_dates' && !params?.side && !caller.permissions.has('sales.view') && !caller.permissions.has('purchase.view')) {
        return 'sales.view';
    }
    return null;
}
/** The only check helper (D3). */
export function canAccess(caller, key, action, params) {
    return missingKey(caller, key, action, params) === null;
}
//# sourceMappingURL=reports.access.js.map