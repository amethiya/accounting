import {
  type AssignTxnsBody,
  type BulkTxnResult,
  type ListStatementTxnsQuery,
  type Paginated,
  type StatementSummaryResponse,
  type StatementTxnFilter,
  type StatementTxnListResponse,
  type StatementTxnResponse,
  type TxnSelection,
  type UnassignTxnsBody,
  type UpdateStatementTxnBody,
} from '@books/shared';
import { Decimal } from 'decimal.js';
import type { PoolClient } from 'pg';

import * as partiesRepo from './statement.parties.repository.js';
import { ensureMastersLink, lockRegister } from './statement.parties.service.js';
import { rememberRule } from './statement.rules.service.js';
import * as txnsRepo from './statement.txns.repository.js';
import type { Actor } from './statement.types.js';
import * as uploadsRepo from './statement.uploads.repository.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { STATEMENT_LOW_CONFIDENCE } from '../../config/constants.js';
import * as accountingService from '../accounting/accounting.service.js';
import { recordOn } from '../audit/audit.service.js';

/**
 * Transaction reads, "Add against party", unassign, side override and
 * duplicate clearing (T-0403). Business rules only; SQL lives in the
 * repositories. Every read and write goes through the one visible-txn
 * predicate (`VISIBLE_TXNS`): rows of discarded, failed or in-flight uploads
 * are invisible and unassignable.
 */

/** A hard cap on a filter selection, one past the largest `expectedCount` the schema allows. */
const FILTER_SELECTION_CAP = 10_001;

const TXN_SORT: Record<string, 'txn_date' | 'amount' | 'confidence'> = {
  txnDate: 'txn_date',
  amount: 'amount',
  confidence: 'confidence',
};

const ZERO = new Decimal(0);

export function checkDateRange(filter: StatementTxnFilter, prefix: string): void {
  if (filter.dateFrom !== undefined && filter.dateTo !== undefined && filter.dateFrom > filter.dateTo) {
    throw new AppError('STATEMENT_DATE_RANGE_INVALID', undefined, {
      fieldIssues: {
        [`${prefix}dateFrom`]: [{ code: 'DATE_RANGE_INVALID' }],
        [`${prefix}dateTo`]: [{ code: 'DATE_RANGE_INVALID' }],
      },
    });
  }
}

type VoucherRefs = Map<string, accountingService.VoucherRef>;

async function loadVoucherRefs(client: PoolClient, companyId: string, rows: txnsRepo.TxnRow[]): Promise<VoucherRefs> {
  const ids = rows.map((r) => r.voucherId).filter((id): id is string => id !== null);
  const refs = await accountingService.getVoucherRefs(client, companyId, ids);
  return new Map(refs.map((r) => [r.id, r]));
}

function voucherOf(row: txnsRepo.TxnRow, refs: VoucherRefs): StatementTxnResponse['voucher'] {
  if (row.voucherId === null) return null;
  const ref = refs.get(row.voucherId);
  if (!ref || ref.number === null || (ref.type !== 'payment' && ref.type !== 'receipt' && ref.type !== 'contra')) return null;
  return { id: ref.id, number: ref.number, type: ref.type };
}

function toTxnResponse(row: txnsRepo.TxnRow, refs: VoucherRefs): StatementTxnResponse {
  return {
    id: row.id,
    uploadId: row.uploadId,
    bankAccountId: row.bankAccountId,
    bankAccountName: row.bankAccountName,
    seq: row.seq,
    page: row.page,
    txnDate: row.txnDate,
    narration: row.narration,
    reference: row.reference,
    debit: row.debit,
    credit: row.credit,
    runningBalance: row.runningBalance,
    direction: row.debit !== null ? 'debit' : 'credit',
    confidence: row.confidence,
    lowConfidence: new Decimal(row.confidence).lt(STATEMENT_LOW_CONFIDENCE),
    balanceMismatch: row.balanceMismatch,
    channel: row.channel as StatementTxnResponse['channel'],
    detectedPartyRaw: row.detectedPartyRaw,
    detectedParty: row.detectedPartyId !== null && row.detectedPartyName !== null ? { id: row.detectedPartyId, name: row.detectedPartyName } : null,
    assignedParty: row.assignedPartyId !== null && row.assignedPartyName !== null ? { id: row.assignedPartyId, name: row.assignedPartyName } : null,
    assignedBy: row.assignedById !== null && row.assignedByName !== null ? { id: row.assignedById, name: row.assignedByName } : null,
    assignedAt: row.assignedAt,
    filledByRule: row.assignedRuleId !== null && row.assignedRuleText !== null ? { id: row.assignedRuleId, matchText: row.assignedRuleText } : null,
    side: row.side,
    sideSource: row.sideSource,
    duplicateOf: row.duplicateOfTxnId !== null && row.duplicateOfUploadId !== null ? { txnId: row.duplicateOfTxnId, uploadId: row.duplicateOfUploadId } : null,
    voucher: voucherOf(row, refs),
    postedAt: row.postedAt,
    createdAt: row.createdAt,
  };
}

// -------------------------------------------------------------------- reads

export async function listTxns(client: PoolClient, companyId: string, query: ListStatementTxnsQuery): Promise<StatementTxnListResponse> {
  const { page, pageSize, sort, ...filter } = query;
  checkDateRange(filter, '');

  let sortKey: 'txn_date' | 'amount' | 'confidence' = 'txn_date';
  let sortDir: 'asc' | 'desc' = 'asc';
  if (sort) {
    const [field, dir] = sort.split(':');
    const key = field ? TXN_SORT[field] : undefined;
    if (!key || (dir !== 'asc' && dir !== 'desc')) {
      throw new AppError(
        'REQUEST_SORT_FIELD_INVALID',
        { field: sort, allowed: Object.keys(TXN_SORT).join(', ') },
        { fieldIssues: { sort: [{ code: 'OPTION_INVALID' }] } },
      );
    }
    sortKey = key;
    sortDir = dir;
  }

  const { rows, summary } = await txnsRepo.listTxns(client, { companyId, filter, page, pageSize, sort: sortKey, sortDir });
  const refs = await loadVoucherRefs(client, companyId, rows);
  const paged: Paginated<StatementTxnResponse> = {
    data: rows.map((row) => toTxnResponse(row, refs)),
    page,
    pageSize,
    total: summary.count,
    totalPages: Math.max(1, Math.ceil(summary.count / pageSize)),
  };
  return { ...paged, summary };
}

export async function getTxn(client: PoolClient, companyId: string, id: string): Promise<StatementTxnResponse> {
  const row = await txnsRepo.findVisibleTxn(client, companyId, id);
  if (!row) throw new AppError('STATEMENT_TXN_NOT_FOUND');
  return toTxnResponse(row, await loadVoucherRefs(client, companyId, [row]));
}

export async function getSummary(client: PoolClient, companyId: string, bankAccountId: string | undefined): Promise<StatementSummaryResponse> {
  const counts = await txnsRepo.summaryCounts(client, companyId, bankAccountId);
  const uploads = await uploadsRepo.uploadStateCounts(client, companyId, bankAccountId);
  return { ...counts, uploadsInFlight: uploads.inFlight, uploadsFailed: uploads.failed, uploadsNeedingMapping: uploads.needingMapping };
}

// ------------------------------------------------------- bulk selection

interface Resolved {
  ids: string[];
  mode: 'ids' | 'filter';
  /** The filter actually applied (after the server forced its constraints), for the audit row. */
  effectiveFilter?: StatementTxnFilter;
}

/**
 * Resolves a selection to LOCKED rows, all or nothing. `requireAssignedTo`
 * turns it into an unassign selection. Row locks are taken in id order, so a
 * concurrent bulk action waits, then re-evaluates and finds the rows changed.
 */
async function resolveSelection(
  client: PoolClient,
  companyId: string,
  selection: TxnSelection,
  kind: { type: 'assign' } | { type: 'unassign'; fromPartyId: string },
): Promise<Resolved> {
  if (selection.mode === 'ids') {
    const ids = [...new Set(selection.ids)];
    const locked = await txnsRepo.lockVisibleTxnsByIds(client, companyId, ids);
    if (locked.length < ids.length) {
      throw new AppError('STATEMENT_TXNS_MISSING', { count: ids.length - locked.length });
    }
    // D7: a posted row is frozen. Checked before the assign/unassign rules so the cause is named.
    if (locked.some((row) => row.isPosted)) throw new AppError('STATEMENT_TXN_POSTED');
    if (kind.type === 'assign') {
      const bad = locked.filter((row) => row.assignedPartyId !== null || row.isDuplicate).length;
      if (bad > 0) {
        throw new AppError('STATEMENT_TXNS_ALREADY_ASSIGNED', { count: bad });
      }
    } else {
      const bad = locked.filter((row) => row.assignedPartyId !== kind.fromPartyId).length;
      if (bad > 0) {
        throw new AppError('STATEMENT_TXNS_NOT_ASSIGNED_TO_PARTY', { count: bad });
      }
    }
    return { ids: locked.map((row) => row.id), mode: 'ids' };
  }

  if (selection.filter.flags === 'duplicate') {
    throw new AppError('STATEMENT_TXNS_DUPLICATE_SELECTED', undefined, { fieldIssues: { 'filter.flags': [{ code: 'NOT_ALLOWED' }] } });
  }
  checkDateRange(selection.filter, 'filter.');
  // The server forces its own constraints, whatever the client sent.
  const effectiveFilter: StatementTxnFilter =
    kind.type === 'assign'
      ? { ...selection.filter, assignment: 'unassigned', posting: 'unposted' }
      : { ...selection.filter, assignment: 'assigned', assignedPartyId: kind.fromPartyId, posting: 'unposted' };
  const locked = await txnsRepo.lockVisibleTxnsByFilter(client, companyId, effectiveFilter, FILTER_SELECTION_CAP);
  if (locked.length !== selection.expectedCount) {
    // Over the cap the exact count is unknown: a separate reason, so `params` stay numbers and no English travels in them (T-0502 D6).
    if (locked.length >= FILTER_SELECTION_CAP) {
      throw new AppError('STATEMENT_SELECTION_CHANGED_OVER_CAP', { expected: selection.expectedCount, max: FILTER_SELECTION_CAP - 1 });
    }
    throw new AppError('STATEMENT_SELECTION_CHANGED', { expected: selection.expectedCount, found: locked.length });
  }
  return { ids: locked.map((row) => row.id), mode: 'filter', effectiveFilter };
}

function totals(moved: txnsRepo.MovedTxn[]): { totalDebit: string; totalCredit: string } {
  let debit = ZERO;
  let credit = ZERO;
  for (const row of moved) {
    if (row.debit !== null) debit = debit.plus(row.debit);
    if (row.credit !== null) credit = credit.plus(row.credit);
  }
  return { totalDebit: debit.toFixed(2), totalCredit: credit.toFixed(2) };
}

// ------------------------------------------------------------ assign/unassign

/** "Add against party". One transaction (the request's), all or nothing. */
export async function assignTxns(
  client: PoolClient,
  companyId: string,
  actor: Actor,
  body: AssignTxnsBody,
): Promise<BulkTxnResult> {
  if (!actor.userId) throw new AppError('STATEMENT_CALLER_NOT_FOUND');

  // The register lock always comes before any row lock (see `lockRegister`).
  if (body.remember) await lockRegister(client, companyId);

  // 1. The target must be an active statement party.
  const target = await partiesRepo.findRegisterPartyById(client, companyId, body.partyId, true);
  if (!target) throw new AppError('STATEMENT_PARTY_NOT_FOUND', undefined, { fieldIssues: { partyId: [{ code: 'NOT_FOUND' }] } });
  if (target.status === 'merged') throw new AppError('STATEMENT_PARTY_MERGED', undefined, { fieldIssues: { partyId: [{ code: 'ALREADY_MERGED' }] } });

  // 2. Resolve (and lock) the selection.
  const resolved = await resolveSelection(client, companyId, body.selection, { type: 'assign' });

  // 4. Masters party (M2-D16): before the UPDATE, same transaction.
  const mastersParty = await ensureMastersLink(client, companyId, actor, target, body.link ?? body.mastersParty, 'assign');

  // 3. The write, guarded; a concurrent writer that got there first shows as a short count.
  const moved = await txnsRepo.assignTxns(client, companyId, resolved.ids, target.id, actor.userId);
  if (moved.length !== resolved.ids.length) {
    throw new AppError('STATEMENT_TXNS_CHANGED_ASSIGN');
  }

  if (body.remember) await rememberRule(client, companyId, actor, target.id, body.remember);

  // 5. One audit row, then the result.
  const sums = totals(moved);
  await recordOn(
    client,
    {
      action: AUDIT_ACTIONS.STATEMENT_TXNS_ASSIGNED,
      scopeType: 'company',
      scopeId: companyId,
      companyId,
      entityType: 'statement_party',
      entityId: target.id,
      summary: {
        count: moved.length,
        ...sums,
        mode: resolved.mode,
        ...(resolved.effectiveFilter ? { filter: resolved.effectiveFilter } : {}),
        txnIds: moved.map((row) => row.id),
        ...(mastersParty ? { mastersParty } : {}),
      },
    },
    actor,
  );
  return { count: moved.length, ...sums, partyId: target.id };
}

export async function unassignTxns(
  client: PoolClient,
  companyId: string,
  actor: Actor,
  body: UnassignTxnsBody,
): Promise<BulkTxnResult> {
  const from = await partiesRepo.findRegisterPartyById(client, companyId, body.fromPartyId, true);
  if (!from) throw new AppError('STATEMENT_PARTY_NOT_FOUND', undefined, { fieldIssues: { fromPartyId: [{ code: 'NOT_FOUND' }] } });

  const resolved = await resolveSelection(client, companyId, body.selection, { type: 'unassign', fromPartyId: from.id });
  const moved = await txnsRepo.unassignTxns(client, companyId, resolved.ids, from.id);
  if (moved.length !== resolved.ids.length) {
    throw new AppError('STATEMENT_TXNS_CHANGED_UNASSIGN');
  }

  const sums = totals(moved);
  await recordOn(
    client,
    {
      action: AUDIT_ACTIONS.STATEMENT_TXNS_UNASSIGNED,
      scopeType: 'company',
      scopeId: companyId,
      companyId,
      entityType: 'statement_party',
      entityId: from.id,
      summary: {
        count: moved.length,
        ...sums,
        mode: resolved.mode,
        ...(resolved.effectiveFilter ? { filter: resolved.effectiveFilter } : {}),
        txnIds: moved.map((row) => row.id),
      },
    },
    actor,
  );
  return { count: moved.length, ...sums, partyId: from.id };
}

// ------------------------------------------------------- single-row changes

/** PO-3: debit → purchase, credit → sales, overridable per row. */
export async function updateTxnSide(
  client: PoolClient,
  companyId: string,
  actor: Actor,
  id: string,
  body: UpdateStatementTxnBody,
): Promise<StatementTxnResponse> {
  const row = await txnsRepo.lockVisibleTxn(client, companyId, id);
  if (!row) throw new AppError('STATEMENT_TXN_NOT_FOUND');
  if (row.isPosted) throw new AppError('STATEMENT_TXN_POSTED');
  if (row.duplicateOfTxnId !== null) throw new AppError('STATEMENT_TXN_IS_DUPLICATE');

  if (row.side !== body.side) {
    const directionDefault = row.isDebit ? 'purchase' : 'sales';
    // Setting a row back to its direction default undoes the override.
    const sideSource = body.side === directionDefault ? 'auto' : 'user';
    await txnsRepo.setTxnSide(client, companyId, id, body.side, sideSource);
    await recordOn(
      client,
      {
        action: AUDIT_ACTIONS.STATEMENT_TXN_SIDE_CHANGED,
        scopeType: 'company',
        scopeId: companyId,
        companyId,
        entityType: 'statement_txn',
        entityId: id,
        summary: { from: row.side, to: body.side, sideSource },
      },
      actor,
    );
  }
  return getTxn(client, companyId, id);
}

export async function clearDuplicate(client: PoolClient, companyId: string, actor: Actor, id: string): Promise<StatementTxnResponse> {
  const row = await txnsRepo.lockVisibleTxn(client, companyId, id);
  if (!row) throw new AppError('STATEMENT_TXN_NOT_FOUND');
  if (row.isPosted) throw new AppError('STATEMENT_TXN_POSTED');
  if (row.duplicateOfTxnId === null) throw new AppError('STATEMENT_TXN_NOT_DUPLICATE');

  await txnsRepo.clearTxnDuplicate(client, companyId, id);
  await recordOn(
    client,
    {
      action: AUDIT_ACTIONS.STATEMENT_TXN_DUPLICATE_CLEARED,
      scopeType: 'company',
      scopeId: companyId,
      companyId,
      entityType: 'statement_txn',
      entityId: id,
      summary: { wasDuplicateOf: row.duplicateOfTxnId },
    },
    actor,
  );
  return getTxn(client, companyId, id);
}
