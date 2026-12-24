import type { AllocationTargetType } from '@books/shared';

import * as repo from './banking.allocations.repository.js';
import * as onAccountRepo from './banking.on-account.repository.js';
import * as reconRepo from './banking.reconciliation.repository.js';
import { lockTargets, targetNumberOf } from './banking.settlement.service.js';
import type { BankingCtx } from './banking.types.js';
import { AppError } from '../../common/errors.js';
import * as accountingService from '../accounting/accounting.service.js';
import { registerVoucherChangeGuard, registerVoucherVoidGuard } from '../accounting/accounting.service.js';
import * as expensesService from '../expenses/expenses.documents.service.js';
import * as purchaseBills from '../purchase/purchase.bills.service.js';
import * as salesInvoices from '../sales/sales.invoices.service.js';
import { registerTxnPostingGuard } from '../statement/statement.posting.service.js';

/**
 * T-1602 D6: the void guards. A posted invoice, bill or payable expense that a posted receipt or payment is
 * allocated to cannot be voided: the user voids or reallocates the receipt or payment first. Draft allocations do
 * not block (they fail at their own posting). Registered at module load through accounting's registry, which runs
 * the guard inside `voidVoucher`, in the voiding transaction. The target is locked first (D5) so a receipt posting
 * at the same moment either is seen here or fails its own check after the void commits.
 */
const GUARDED_SOURCES: Readonly<Record<string, AllocationTargetType>> = {
  sales_invoice: 'sales_invoice',
  purchase_bill: 'purchase_bill',
  expense: 'expense',
};

for (const [sourceType, targetType] of Object.entries(GUARDED_SOURCES)) {
  registerVoucherVoidGuard(sourceType, async (ctx, sourceId) => {
    await lockTargets(ctx, [{ targetType, targetId: sourceId }]);
    const { count, firstNumber } = await repo.countPostedAllocations(ctx.client, ctx.companyId, targetType, sourceId);
    // T-4203 D7: matches of on-account vouchers block the void too. `number` is the target's, `sourceNumber` the receipt, payment or voucher.
    const matched = await onAccountRepo.countLiveByTarget(ctx.client, ctx.companyId, targetType, sourceId);
    if (count + matched.count === 0) return;
    let sourceNumber = firstNumber ?? '';
    if (!sourceNumber && matched.firstVoucherId) {
      sourceNumber = (await accountingService.getVoucherForSettlement(ctx, matched.firstVoucherId))?.number ?? '';
    }
    const number = await targetNumberOf(ctx as unknown as BankingCtx, targetType, sourceId);
    throw new AppError('BANKING_TARGET_HAS_ALLOCATIONS', { count: count + matched.count, number, sourceNumber });
  });
}

/**
 * T-1607 D8: the statement posting guard. Banking tells the statement engine which lines already reconcile against a
 * receipt, payment or contra entered in banking (a live explicit match), so the engine skips them as `reconciled` and
 * the same money never enters the books twice. Registered at module load through the statement module's registry; it
 * runs inside the engine's request transaction.
 */
registerTxnPostingGuard(async (client, companyId, txnIds) => new Set(await reconRepo.listLiveMatchedTxnIds(client, companyId, txnIds)));

/**
 * T-4202 D4: the settled-voucher guard. A voucher whose money is matched to invoices, bills or expenses
 * (live `voucher_settlements` rows) cannot be voided, reversed, edited or unposted until the matches are removed
 * (Q-FU-09 A). Registered at module load through accounting's generic change guard; statement unposting reaches it
 * through `voidVoucher`, so the row fails with this error and nothing else changes.
 */
registerVoucherChangeGuard(async (ctx, voucherId) => {
  const targets = await repo.listLiveVoucherSettlementTargets(ctx.client, ctx.companyId, voucherId);
  if (targets.length === 0) return;
  // Target numbers come from the owning modules' public reads (the name is for the message only; failures never mask the refusal).
  const numbers: string[] = [];
  const owners = {
    sales_invoice: (c: BankingCtx, ids: string[]) => salesInvoices.listInvoicesForSettlement(c, { ids }),
    purchase_bill: (c: BankingCtx, ids: string[]) => purchaseBills.listBillsForSettlement(c, { ids }),
    expense: (c: BankingCtx, ids: string[]) => expensesService.listPayablesForSettlement(c, { ids }),
  } as const;
  for (const type of ['sales_invoice', 'purchase_bill', 'expense'] as const) {
    const ids = targets.filter((t) => t.targetType === type).map((t) => t.targetId);
    if (ids.length === 0) continue;
    try {
      for (const base of await owners[type](ctx as unknown as BankingCtx, ids)) if (base.number) numbers.push(base.number);
    } catch {
      /* the count is enough */
    }
  }
  throw new AppError('BANKING_VOUCHER_SETTLED', { count: targets.length, numbers: numbers.sort().slice(0, 5) });
});
