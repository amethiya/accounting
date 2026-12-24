import type { ImportGroupKey, ImportVoucherType, LedgerNature } from '@books/shared';

/** M15: a company's books for a period, ready to be written in another software's format. Amounts are signed, debit positive. */
export interface ExportBooks {
  companyName: string;
  from: string;
  to: string;
  groups: Array<{ name: string; parent: string | null; systemKey: ImportGroupKey | null; nature: LedgerNature }>;
  accounts: Array<{
    name: string;
    group: string;
    /** The app's own group the account's group sits under. */
    mainGroup: string;
    opening: string;
    gstin: string | null;
    state: string | null;
    pan: string | null;
    phone: string | null;
    email: string | null;
    address: string[];
    city: string | null;
    pincode: string | null;
    creditDays: number | null;
    bank: { accountNumber: string; ifsc: string; bankName: string | null } | null;
  }>;
  items: Array<{ name: string; unit: string; isService: boolean; hsn: string | null; gstRate: string | null; openingQty: string; openingValue: string; saleRate: string; purchaseRate: string }>;
  entries: Array<{ id: string; type: ImportVoucherType; date: string; number: string; reference: string | null; narration: string | null; lines: Array<{ account: string; amount: string }> }>;
  /** Profit (credit, negative) or loss of the years before the period, not yet moved to an account. */
  earlierProfit: string;
}

export const PROFIT_AND_LOSS = 'Profit & Loss A/c';
