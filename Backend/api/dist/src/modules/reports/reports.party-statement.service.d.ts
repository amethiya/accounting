import { type BalanceConfirmationQuery, type BalanceConfirmationResponse, type PartyStatementQuery, type PartyStatementResponse, type ReportKey } from '@books/shared';
import type { ReportCtx } from './reports.types.js';
/** `GET /reports/party-statement` (D1-D3). */
export declare function partyStatement(ctx: ReportCtx, q: PartyStatementQuery, opts?: {
    key?: ReportKey;
    withOpenItems?: boolean;
}): Promise<PartyStatementResponse>;
/** `GET /reports/balance-confirmation` (Q-RPT-04 A): the balance as on the end date and the ledger extract. */
export declare function balanceConfirmation(ctx: ReportCtx, q: BalanceConfirmationQuery): Promise<BalanceConfirmationResponse>;
