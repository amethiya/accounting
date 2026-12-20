import type { PoolClient } from 'pg';
export interface BankAccountRow {
    id: string;
    status: 'active' | 'inactive';
    isSystem: boolean;
    createdAt: string;
    updatedAt: string;
    name: string;
    bankName: string | null;
    accountNumber: string;
    ifsc: string;
    branch: string | null;
    ledgerId: string | null;
}
export interface ListBankAccountsFilter {
    companyId: string;
    status: 'active' | 'inactive' | 'all';
    search?: string;
    page: number;
    pageSize: number;
    sortColumn: 'name' | 'created_at';
    sortDir: 'asc' | 'desc';
}
export declare function listBankAccounts(client: PoolClient, filter: ListBankAccountsFilter): Promise<{
    rows: BankAccountRow[];
    total: number;
}>;
export declare function findBankAccountById(client: PoolClient, companyId: string, id: string): Promise<BankAccountRow | null>;
export interface InsertBankAccountInput {
    companyId: string;
    name: string;
    bankName: string | null;
    accountNumber: string;
    ifsc: string;
    branch: string | null;
    ledgerId: string;
}
export declare function insertBankAccount(client: PoolClient, input: InsertBankAccountInput): Promise<BankAccountRow>;
export interface UpdateBankAccountInput {
    name?: string;
    bankName?: string | null;
    accountNumber?: string;
    ifsc?: string;
    branch?: string | null;
}
export declare function updateBankAccount(client: PoolClient, companyId: string, id: string, patch: UpdateBankAccountInput): Promise<BankAccountRow | null>;
export declare function updateBankAccountStatus(client: PoolClient, companyId: string, id: string, status: 'active' | 'inactive'): Promise<BankAccountRow | null>;
/** What statement posting needs about a bank account: its ledger and whether it is usable (T-0803). */
export interface BankAccountPostingTargetRow {
    id: string;
    status: 'active' | 'inactive';
    ledgerId: string | null;
    ledgerActive: boolean;
}
export declare function findPostingTargets(client: PoolClient, companyId: string, ids: string[]): Promise<BankAccountPostingTargetRow[]>;
