import type { BankingCounterpartyKind, BankingDocStatus, BankingDocType, ChequeListQuery, ChequeRegisterStatus } from '@books/shared';
import type { PoolClient } from 'pg';
export interface ChequeRow {
    id: string;
    docType: BankingDocType;
    number: string | null;
    status: BankingDocStatus;
    cashBankLedgerId: string;
    contraToLedgerId: string | null;
    counterpartyKind: BankingCounterpartyKind | null;
    partyId: string | null;
    counterpartyLedgerId: string | null;
    counterpartyName: string | null;
    amount: string;
    date: string;
    chequeNumber: string;
    chequeDate: string;
    chequeBank: string | null;
    presentedOn: string | null;
    bouncedOn: string | null;
    bounceReason: string | null;
    bounceCharges: string | null;
    bounceVoucherId: string | null;
    version: number;
    registerStatus: ChequeRegisterStatus;
    clearedMatchId: string | null;
    clearedOn: string | null;
}
export declare function listCheques(client: PoolClient, companyId: string, today: string, staleMatchIds: string[], q: ChequeListQuery): Promise<{
    rows: ChequeRow[];
    total: number;
    counts: Record<string, number>;
}>;
/** One register row (a cheque document), or null. */
export declare function findCheque(client: PoolClient, companyId: string, today: string, staleMatchIds: string[], id: string): Promise<ChequeRow | null>;
/** Sets or clears `presented_on` and bumps the version. The caller holds the row lock. */
export declare function setPresentedOn(client: PoolClient, companyId: string, id: string, presentedOn: string | null, userId: string): Promise<void>;
