export const CASH_FLOW_CLASSIFICATION = {
    // Cash and cash equivalents. OD / CC is a credit balance, so it counts as negative cash.
    cash_in_hand: 'cash',
    bank_accounts: 'cash',
    bank_od_cc: 'cash',
    // Operating (working capital).
    stock_in_hand: 'operating',
    sundry_debtors: 'operating',
    current_assets: 'operating',
    loans_advances_asset: 'operating',
    deposits_asset: 'operating',
    sundry_creditors: 'operating',
    duties_taxes: 'operating',
    current_liabilities: 'operating',
    provisions: 'operating',
    suspense: 'operating',
    // Investing.
    fixed_assets: 'investing',
    investments: 'investing',
    // Financing.
    capital_account: 'financing',
    reserves_surplus: 'financing',
    loans_liability: 'financing',
    secured_loans: 'financing',
    unsecured_loans: 'financing',
    // Inside net profit.
    sales_accounts: 'profit_and_loss',
    direct_income: 'profit_and_loss',
    indirect_income: 'profit_and_loss',
    purchase_accounts: 'profit_and_loss',
    direct_expenses: 'profit_and_loss',
    indirect_expenses: 'profit_and_loss',
};
/** A ledger whose group chain has no system key (a user-created primary group) falls back by nature (D3). */
export const CASH_FLOW_USER_GROUP_FALLBACK = {
    asset: 'operating',
    liability: 'operating',
};
export const CASH_FLOW_CLASSIFICATION_VERSION = 'Q-RPT-03-A';
/** Display position of a system group inside its section (declaration order above). */
export const CASH_FLOW_GROUP_ORDER = Object.keys(CASH_FLOW_CLASSIFICATION);
//# sourceMappingURL=accounting.cash-flow.classification.js.map