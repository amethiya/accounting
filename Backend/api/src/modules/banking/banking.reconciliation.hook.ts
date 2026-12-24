import { Decimal } from 'decimal.js';

import * as repo from './banking.reconciliation.repository.js';
import type { BankingCtx } from './banking.types.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import * as accountingService from '../accounting/accounting.service.js';
import { recordOn } from '../audit/audit.service.js';
import * as mastersService from '../masters/masters.service.js';
import * as statementService from '../statement/statement.service.js';

/**
 * T-1607 D9: the post hook. A banking document created from a statement line (`statement_txn_id`) reconciles itself in
 * the transaction that posts it: one `auto` match of its voucher and that line. Called by `post` in
 * `banking.documents.service.ts` (also reached by review approval) right after the voucher is posted; any failure here
 * rolls the whole posting back.
 *
 *   - the line is locked (`FOR UPDATE`), which serialises with the statement engine's own posting;
 *   - gone, hidden or duplicate               -> 422 BANKING_RECON_ENTRY_INVALID { reason: 'not_found' }
 *   - already posted by the statement engine  -> 422 BANKING_RECON_ENTRY_INVALID { reason: 'statement_posted' }
 *   - on another bank account than the ledger -> 422 BANKING_RECON_ENTRY_INVALID { reason: 'other_account' }
 *   - already in a live match                 -> 409 BANKING_RECON_ALREADY_MATCHED
 *   - amount no longer equals the line        -> 422 BANKING_RECON_UNBALANCED (the draft was edited; fix the amount)
 */
export async function matchDocumentToStatementLine(
  ctx: BankingCtx,
  doc: { id: string; docType: string; number: string | null; cashBankLedgerId: string; statementTxnId: string },
  voucherId: string,
): Promise<void> {
  const invalid = (reason: string): AppError => new AppError('BANKING_RECON_ENTRY_INVALID', { reason, id: doc.statementTxnId });

  const line = await statementService.getTxnForReconciliation(ctx.client, ctx.companyId, doc.statementTxnId, true);
  if (!line) throw invalid('not_found');
  await repo.lockAccount(ctx.client, ctx.companyId, line.bankAccountId);
  if (line.voucherId !== null) throw invalid('statement_posted');
  const [target] = await mastersService.getBankAccountPostingTargets(ctx.client, ctx.companyId, [line.bankAccountId]);
  if (!target || target.ledgerId !== doc.cashBankLedgerId) throw invalid('other_account');
  const [held] = await repo.listLiveMatchedTxnIds(ctx.client, ctx.companyId, [line.txnId]);
  if (held) {
    const live = (await repo.listLiveEntries(ctx.client, ctx.companyId, line.bankAccountId)).find((e) => e.txnId === line.txnId);
    throw new AppError('BANKING_RECON_ALREADY_MATCHED', { id: live?.matchId ?? line.txnId });
  }

  const [net] = await accountingService.listLedgerVoucherNets(ctx, doc.cashBankLedgerId, { voucherIds: [voucherId] });
  if (!net) throw new Error(`banking document ${doc.id}: the posted voucher has no net on its bank ledger.`);
  if (!new Decimal(net.amount).eq(line.amount)) {
    throw new AppError('BANKING_RECON_UNBALANCED', { bookTotal: new Decimal(net.amount).toFixed(2), statementTotal: line.amount });
  }

  const matchId = await repo.insertMatch(
    ctx.client,
    ctx.companyId,
    { bankAccountId: line.bankAccountId, method: 'auto', clearedOn: line.date, bookTotal: line.amount, statementTotal: line.amount, createdBy: ctx.actor.userId },
    [
      { kind: 'book', voucherId, txnId: null, amount: new Decimal(net.amount).toFixed(2) },
      { kind: 'statement', voucherId: null, txnId: line.txnId, amount: line.amount },
    ],
  );
  await recordOn(
    ctx.client,
    {
      action: AUDIT_ACTIONS.BANKING_RECON_MATCHED,
      scopeType: 'company',
      scopeId: ctx.companyId,
      companyId: ctx.companyId,
      entityType: 'bank_recon_match',
      entityId: matchId,
      summary: { method: 'auto', via: 'statement_line_entry', bankAccountId: line.bankAccountId, documentId: doc.id, docType: doc.docType, number: doc.number, voucherId, txnId: line.txnId, amount: line.amount, clearedOn: line.date },
    },
    { userId: ctx.actor.userId, ...(ctx.actor.ip ? { ip: ctx.actor.ip } : {}), ...(ctx.actor.requestId ? { requestId: ctx.actor.requestId } : {}) },
  );
}
