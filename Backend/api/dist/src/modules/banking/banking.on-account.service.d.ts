import type { OnAccountListQuery, OnAccountListResponse, PutVoucherSettlementsBody, VoucherSettlementDetail } from '@books/shared';
import type { BankingCtx } from './banking.types.js';
/** The banking document type a voucher side behaves as (D2): money received is a receipt, money paid a payment. */
export declare const docTypeOfSide: (side: "credit" | "debit") => "receipt" | "payment";
/** For the controller's posted-change gate: which document type this voucher's matching behaves as. Throws as the detail does. */
export declare function settlementDocType(ctx: BankingCtx, voucherId: string): Promise<'receipt' | 'payment'>;
/**
 * Whether a posted change on this side is the managing firm's and the caller is not acting through it (practice control, D5).
 * The same check the PUT gate runs, as a fact instead of an error, so every `banking.view` user can read it.
 */
export declare function postedChangeBlocked(ctx: BankingCtx, docType: 'receipt' | 'payment'): Promise<boolean>;
export declare function listOnAccount(ctx: BankingCtx, query: OnAccountListQuery): Promise<OnAccountListResponse>;
export declare function getVoucherSettlements(ctx: BankingCtx, voucherId: string): Promise<VoucherSettlementDetail>;
/**
 * D4: replaces the live set of matches. Locks the voucher, then the targets in sorted order; checks the token; rows
 * not in the new set are released `reallocated`, changed amounts release the old row and insert a new one,
 * unchanged rows stay. The new rows are validated through the same validator receipts and payments use (D2) in post
 * mode, after the released rows no longer count. An identical set changes and audits nothing. The caller checked
 * `banking.edit` and the posted-change gate (D5). The period lock does not apply: the books do not change.
 */
export declare function putVoucherSettlements(ctx: BankingCtx, voucherId: string, body: PutVoucherSettlementsBody): Promise<VoucherSettlementDetail>;
