import type {
  AllocationTargetType,
  CancelSmallBalanceBody,
  SmallBalancesQuery,
  SmallBalancesResponse,
  SmallBalanceSide,
  SmallBalanceWriteOff,
  WriteOffSmallBalancesBody,
  WriteOffSmallBalancesResult,
} from '@books/shared';
import { Decimal } from 'decimal.js';
import { randomUUID } from 'node:crypto';

import * as journal from './banking.journal.service.js';
import * as onAccount from './banking.on-account.service.js';
import { listPartlyPaid, type TargetState } from './banking.settlement.service.js';
import * as repo from './banking.small-balances.repository.js';
import type { BankingCtx } from './banking.types.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import * as accountingService from '../accounting/accounting.service.js';
import { registerVoucherChangeGuard } from '../accounting/accounting.service.js';
import type { AccountingCtx } from '../accounting/accounting.types.js';
import { recordOn } from '../audit/audit.service.js';
import * as mastersService from '../masters/masters.service.js';

/**
 * T-5503 - clears many small balances in one go. Each customer or supplier gets one journal against a discount account,
 * set against the documents it clears. Only leftovers count: something must already have been paid on the document.
 * GST does not change, because the price of the sale or purchase did not.
 */

const TARGETS: Record<SmallBalanceSide, readonly AllocationTargetType[]> = { customers: ['sales_invoice'], suppliers: ['purchase_bill', 'expense'] };
const LEDGER_KEY = { customers: 'discount_allowed', suppliers: 'discount_received' } as const;
const MATCH_AS = { customers: 'receipt', suppliers: 'payment' } as const;
const RECENT = 50;

const keyOf = (t: { targetType: string; targetId: string }): string => `${t.targetType}:${t.targetId}`;
const sum = (values: readonly string[]): string => values.reduce((a, v) => a.plus(v), new Decimal(0)).toFixed(2);
const acctOf = (ctx: BankingCtx): AccountingCtx => ({ client: ctx.client, companyId: ctx.companyId, actor: ctx.actor });

const audit = (ctx: BankingCtx, action: (typeof AUDIT_ACTIONS)[keyof typeof AUDIT_ACTIONS], id: string, summary: Record<string, unknown>): Promise<void> =>
  recordOn(ctx.client, { action, scopeType: 'company', scopeId: ctx.companyId, companyId: ctx.companyId, entityType: 'small_balance_write_off', entityId: id, summary }, ctx.actor);

interface Loaded {
  row: repo.WriteOffRow;
  view: SmallBalanceWriteOff;
  voucher: { id: string; status: string; version: number };
}

async function load(ctx: BankingCtx, filter: Parameters<typeof repo.list>[2]): Promise<Loaded[]> {
  const rows = await repo.list(ctx.client, ctx.companyId, filter);
  const ids = rows.map((r) => r.voucherId);
  const refs = new Map((await accountingService.getVoucherRefs(ctx.client, ctx.companyId, ids)).map((r) => [r.id, r]));
  const matched = await onAccount.matchedByVoucher(ctx, ids);
  const ledgers = new Map((await mastersService.getPostingLedgers(ctx.client, ctx.companyId, [...new Set(rows.map((r) => r.ledgerId))])).map((l) => [l.id, l.name]));
  return rows.map((row) => {
    const v = refs.get(row.voucherId)!;
    const state = v.status === 'draft' ? 'draft' : v.status !== 'posted' ? 'cancelled' : matched.has(v.id) ? 'done' : 'waiting';
    return {
      row,
      voucher: { id: v.id, status: v.status, version: v.version },
      view: {
        id: row.id,
        side: row.side,
        partyName: row.partyName,
        date: row.date,
        amount: row.amount,
        ledgerName: ledgers.get(row.ledgerId) ?? '',
        documents: row.items.map((i) => i.number),
        state,
        voucherId: v.id,
        voucherNumber: v.number,
      },
    };
  });
}

/** Leftovers up to a limit, without those a write-off that is not finished yet already covers. */
async function leftovers(ctx: BankingCtx, side: SmallBalanceSide, upTo: string): Promise<TargetState[]> {
  const found: TargetState[] = [];
  for (const type of TARGETS[side]) found.push(...(await listPartlyPaid(ctx, type, upTo)));
  if (found.length === 0) return found;
  const open = (await load(ctx, { side, targetIds: found.map((t) => t.id) })).filter((w) => w.view.state === 'draft' || w.view.state === 'waiting');
  const covered = new Set(open.flatMap((w) => w.row.items.map(keyOf)));
  return found.filter((t) => !covered.has(keyOf({ targetType: t.targetType, targetId: t.id })));
}

export async function getSmallBalances(ctx: BankingCtx, query: SmallBalancesQuery): Promise<SmallBalancesResponse> {
  const items = (await leftovers(ctx, query.side, query.upTo))
    .map((t) => ({
      targetType: t.targetType,
      targetId: t.id,
      number: t.number ?? '',
      date: t.date,
      partyId: t.partyId,
      partyName: t.partyName,
      total: t.partyAmount,
      balance: t.balance,
    }))
    .sort((a, b) => a.partyName.localeCompare(b.partyName, 'en') || a.date.localeCompare(b.date) || a.number.localeCompare(b.number, 'en', { numeric: true }));
  return {
    items,
    total: sum(items.map((i) => i.balance)),
    recent: (await load(ctx, { side: query.side, limit: RECENT })).map((w) => w.view),
    canPost: await journal.canPostDirect(ctx),
  };
}

async function ledgerFor(ctx: BankingCtx, side: SmallBalanceSide, ledgerId: string | undefined): Promise<string> {
  if (ledgerId === undefined) return (await accountingService.resolveLedgerDefaults(acctOf(ctx), [LEDGER_KEY[side]]))[LEDGER_KEY[side]].id;
  const [ledger] = await mastersService.getPostingLedgers(ctx.client, ctx.companyId, [ledgerId]);
  if (!ledger || ledger.status !== 'active' || ledger.groupStatus !== 'active' || (ledger.nature !== 'income' && ledger.nature !== 'expense')) {
    throw new AppError('SMALL_BALANCE_LEDGER_INVALID', undefined, { fieldIssues: { ledgerId: [{ code: 'NOT_ALLOWED' }] } });
  }
  return ledger.id;
}

const matchOf = (ctx: BankingCtx, w: Loaded): Promise<boolean> => journal.matchVoucher(ctx, w.voucher, MATCH_AS[w.row.side], w.row.items);

export async function writeOff(ctx: BankingCtx, body: WriteOffSmallBalancesBody): Promise<WriteOffSmallBalancesResult> {
  if (!ctx.permissions.has('accounting.create')) throw new AppError('SMALL_BALANCE_PERMISSION');
  if (body.post && !ctx.permissions.has('accounting.approve')) throw new AppError('RBAC_PERMISSION_MISSING', { permission: 'accounting.approve' });
  await repo.lockCompany(ctx.client, ctx.companyId);
  const resultOf = async (): Promise<WriteOffSmallBalancesResult> => {
    const writeOffs = (await load(ctx, { clientRef: body.clientRef })).map((w) => w.view);
    return { writeOffs, total: sum(writeOffs.map((w) => w.amount)), documents: writeOffs.reduce((n, w) => n + w.documents.length, 0) };
  };
  const again = await resultOf();
  if (again.writeOffs.length > 0) return again;

  // Read again under the lock: every ticked document must still have exactly the balance the person saw.
  const wanted = new Map(body.items.map((i) => [keyOf(i), i]));
  const upTo = body.items.reduce((a, i) => Decimal.max(a, i.balance), new Decimal(0)).toFixed(2);
  const now = new Map((await leftovers(ctx, body.side, upTo)).map((t) => [keyOf({ targetType: t.targetType, targetId: t.id }), t]));
  const byParty = new Map<string, TargetState[]>();
  for (const [key, item] of wanted) {
    const t = now.get(key);
    if (!t || !new Decimal(t.balance).eq(item.balance) || body.date < t.date) throw new AppError('SMALL_BALANCE_CHANGED', { number: t?.number ?? '' });
    byParty.set(t.partyId, [...(byParty.get(t.partyId) ?? []), t]);
  }

  const ledgerId = await ledgerFor(ctx, body.side, body.ledgerId);
  const parties = new Map((await mastersService.getPartyPostingTargets(ctx.client, ctx.companyId, [...byParty.keys()])).map((p) => [p.id, p]));
  for (const [partyId, targets] of byParty) {
    const partyLedgerId = parties.get(partyId)?.ledgerId;
    if (!partyLedgerId) throw new AppError('BANKING_PARTY_INVALID');
    const amount = sum(targets.map((t) => t.balance));
    const numbers = targets.map((t) => t.number ?? '').join(', ');
    const [debitLedgerId, creditLedgerId] = body.side === 'customers' ? [ledgerId, partyLedgerId] : [partyLedgerId, ledgerId];
    const voucherId = await journal.writeVoucher(
      ctx,
      {
        type: 'journal',
        date: body.date,
        narration: `Small balances cleared: ${numbers}`.slice(0, 480),
        reference: null,
        lines: [
          { ledgerId: debitLedgerId, debit: amount, credit: '0.00' },
          { ledgerId: creditLedgerId, debit: '0.00', credit: amount },
        ],
      },
      body.post,
    );
    const row: repo.WriteOffRow = {
      id: randomUUID(),
      side: body.side,
      partyName: targets[0]!.partyName,
      date: body.date,
      ledgerId,
      amount,
      voucherId,
      items: targets.map((t) => ({ targetType: t.targetType, targetId: t.id, number: t.number ?? '', amount: t.balance })),
    };
    await repo.insert(ctx.client, ctx.companyId, ctx.actor.userId, body.clientRef, partyId, row);
    await audit(ctx, AUDIT_ACTIONS.SMALL_BALANCES_WRITTEN_OFF, row.id, { side: body.side, partyId, amount, documents: targets.length, voucherId, posted: body.post });
    await matchOf(ctx, (await load(ctx, { id: row.id }))[0]!);
  }
  return resultOf();
}

async function loadOne(ctx: BankingCtx, id: string): Promise<Loaded> {
  const [w] = await load(ctx, { id });
  if (!w) throw new AppError('SMALL_BALANCE_NOT_FOUND');
  return w;
}

/** After somebody approved the voucher: sets it against its documents. */
export async function match(ctx: BankingCtx, id: string): Promise<{ writeOff: SmallBalanceWriteOff }> {
  await repo.lockCompany(ctx.client, ctx.companyId);
  const w = await loadOne(ctx, id);
  if (w.view.state !== 'waiting' && w.view.state !== 'done') throw new AppError('SMALL_BALANCE_STATE_INVALID');
  await matchOf(ctx, w);
  return { writeOff: (await loadOne(ctx, id)).view };
}

/** The balances come back on the documents; the journal stays in the books as voided. */
export async function cancel(ctx: BankingCtx, id: string, body: CancelSmallBalanceBody): Promise<{ writeOff: SmallBalanceWriteOff }> {
  await repo.lockCompany(ctx.client, ctx.companyId);
  const w = await loadOne(ctx, id);
  if (w.view.state === 'cancelled') throw new AppError('SMALL_BALANCE_STATE_INVALID');
  await journal.cancelVoucher(ctx, w.voucher, body.reason);
  await audit(ctx, AUDIT_ACTIONS.SMALL_BALANCE_CANCELLED, id, { amount: w.row.amount, voucherId: w.voucher.id, reason: body.reason });
  return { writeOff: (await loadOne(ctx, id)).view };
}

/** The voucher carries the same amounts as the record, so it is never edited or reversed on its own. */
registerVoucherChangeGuard(async (ctx, voucherId, action) => {
  if (action !== 'void' && (await repo.list(ctx.client, ctx.companyId, { voucherId })).length > 0) throw new AppError('SMALL_BALANCE_VOUCHER_LINKED');
});
