import type { ImportPurpose, ImportVoucherType, StockMovementKind } from '@books/shared';
import { UnrecoverableError, type Job } from 'bullmq';
import { Decimal } from 'decimal.js';
import type { Pool, PoolClient } from 'pg';

import { removeFiles } from './imports.books.service.js';
import type { AccountPayload, EntryPayload, GroupPayload, GroupRef, ItemPayload } from './imports.books.types.js';
import { documentSteps } from './imports.documents.run.js';
import { importFileUnreadable, importNothingFound, importOutOfDate } from './imports.errors.js';
import { buildPlan, type Plan, type PlanContext } from './imports.plan.js';
import * as repo from './imports.repository.js';
import { readSheetFiles, SheetInvalidError, type SheetFile } from './imports.sheets.js';
import { shopSteps } from './imports.shops.run.js';
import { audit, onRow, progressOf, reasonOf, withCompanyTx, type PurposeSteps } from './imports.steps.js';
import { readTallyFiles } from './imports.tally.js';
import { XmlInvalidError } from './imports.xml.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { pool } from '../../db/client.js';
import { enqueueBookImport, type BookImportJobData } from '../../jobs/queues.js';
import { resolveStorageKey } from '../../lib/file-storage.js';
import * as accountingService from '../accounting/accounting.service.js';
import type { AccountingCtx } from '../accounting/accounting.types.js';
import * as inventoryService from '../inventory/inventory.service.js';
import * as mastersService from '../masters/masters.service.js';
import * as settingsService from '../settings/settings.service.js';
import * as tenancyService from '../tenancy/tenancy.service.js';

/**
 * T-2101: the worker side of a book import, called by `jobs/workers/book-import.worker.ts` ONLY. Three steps, each
 * claimed first so a repeated job does nothing:
 *   read  - files to plan, no change to the books;
 *   apply - the whole plan in ONE transaction: either every row reaches the books or none does;
 *   undo  - voids what the import posted and puts opening balances back, again in one transaction.
 * Logs carry ids, steps, error codes and timings only, never names or amounts.
 */
const LOG = '[book-import]';
const STALE_MINUTES = 60;
const SOURCE = { module: 'imports', type: 'book_import_entry' } as const;
export const IMPORT_NUMBER_PREFIX = 'IMP/';

/** Kinds of import with steps of their own; old books are read and entered right here. */
const STEPS: Record<ImportPurpose, PurposeSteps | null> = { books: null, documents: documentSteps, shops: shopSteps };

// An imported entry can be corrected or voided like any other: imports does not own the voucher, it only keeps the stock in step.
inventoryService.registerStockSource(SOURCE.type, { ownerModule: SOURCE.module, documentNumbers: repo.findEntryNumbers });
accountingService.registerVoucherVoidGuard(SOURCE.type, async (ctx, sourceId) => {
  await inventoryService.voidMovements(ctx, { ...SOURCE, id: sourceId }, 'Imported entry voided');
});

// ---------------------------------------------------------------- read

async function loadContext(client: PoolClient, companyId: string): Promise<PlanContext> {
  const ctx: AccountingCtx = { client, companyId, actor: { userId: '' } };
  const company = await tenancyService.getCompanyTaxProfile(client, companyId);
  const settings = await accountingService.getSettings(ctx);
  const state = await accountingService.getImportState(ctx, IMPORT_NUMBER_PREFIX);
  const years = await accountingService.listFinancialYears(ctx);
  const systemGroups = await mastersService.listSystemGroupIds(client, companyId);
  const keyOf = new Map(Object.entries(systemGroups).map(([key, id]) => [id, key]));
  const groups = await mastersService.listReportGroups(client, companyId);
  const ledgers = await mastersService.listReportLedgers(client, companyId);
  const items = await mastersService.listAllItems(client, companyId);
  const { rows: today } = await client.query<{ today: string }>(`SELECT (now() AT TIME ZONE 'Asia/Kolkata')::date::text AS today`);
  return {
    companyName: company.name,
    companyStateCode: company.stateCode,
    today: today[0]!.today,
    fyStartMonth: await accountingService.getFyStartMonth(ctx),
    booksStart: settings.booksStartDate,
    lockedThrough: settings.lockedThrough,
    closedYears: years.filter((y) => y.status === 'closed'),
    hasVouchers: state.hasVouchers,
    groups: groups.map((g) => ({ ...g, systemKey: keyOf.get(g.id) ?? null })),
    ledgers: ledgers.map((l) => ({ id: l.id, name: l.name, groupId: l.groupId, active: l.status === 'active', opening: signedOpening(l) })),
    items: items.map((i) => ({ id: i.id, name: i.name, isService: i.itemType === 'service', active: i.status === 'active', openingStock: i.openingStock })),
    taxRates: await mastersService.listActiveTaxRates(client, companyId),
    inventoryEnabled: await settingsService.isFeatureEnabled(client, companyId, 'inventory'),
    importedKeys: await importedKeys(client, companyId),
    usedNumbers: new Set(state.usedNumbers),
  };
}

const signedOpening = (l: { openingBalance: string; openingDrCr: 'dr' | 'cr' }): string => (l.openingDrCr === 'cr' ? new Decimal(l.openingBalance).negated() : new Decimal(l.openingBalance)).toFixed(2);

/** Source keys of imported entries that still count: one the person has voided may come in again. */
async function importedKeys(client: PoolClient, companyId: string): Promise<Set<string>> {
  const rows = await repo.listImportedEntries(client, companyId);
  const keys = new Set<string>();
  for (let from = 0; from < rows.length; from += 1000) {
    const part = rows.slice(from, from + 1000);
    const refs = await accountingService.getVoucherRefs(client, companyId, part.map((r) => r.targetId));
    const live = new Set(refs.filter((v) => v.status === 'posted').map((v) => v.id));
    for (const r of part) if (live.has(r.targetId) || r.targetId === r.rowId) keys.add(r.sourceKey);
  }
  return keys;
}

async function read(data: BookImportJobData): Promise<string> {
  const { companyId, importId } = data;
  const claimed = await claim(data, ['queued', 'reading'], 'reading');
  if (!claimed) return 'nothing to do';

  const files = claimed.files.map((f): SheetFile => ({ name: f.name, path: resolveStorageKey(f.storageKey), extension: f.extension === 'csv' ? 'csv' : 'xlsx' }));
  let plan: (client: PoolClient, row: repo.ImportRecord) => Promise<Plan>;
  try {
    const steps = STEPS[claimed.purpose];
    if (steps) plan = await steps.read(files, claimed);
    else if (claimed.source === 'tally_xml') {
      const books = await readTallyFiles(files.map((f) => f.path));
      if (books.groups.length + books.accounts.length + books.items.length + books.entries.length === 0) throw importNothingFound();
      plan = async (client, row) => buildPlan(books, row.mapping, await loadContext(client, companyId));
    } else {
      const { books, sheets } = await readSheetFiles(files, claimed.mapping.sheets);
      if (sheets.length === 0) throw importNothingFound();
      plan = async (client, row) => buildPlan(books, row.mapping, await loadContext(client, companyId), sheets);
    }
  } catch (error) {
    if (error instanceof XmlInvalidError || error instanceof SheetInvalidError) throw importFileUnreadable();
    throw error;
  }

  return withCompanyTx(companyId, async (client) => {
    const row = await repo.findImport(client, companyId, importId, true);
    if (row?.status !== 'reading') return 'discarded meanwhile';
    const { rows, analysis } = await plan(client, row);
    await repo.replaceRows(client, companyId, importId, rows);
    // An error from a failed import stays, next to the new preview.
    await repo.patchImport(client, companyId, importId, { status: 'ready', analysis, bump: true });
    return `ready, ${rows.length} row(s)`;
  });
}

// --------------------------------------------------------------- apply

const NO_COST = new Set<StockMovementKind>(['sales_return_in']);

export function movementKind(type: ImportVoucherType, direction: 'in' | 'out'): StockMovementKind {
  if (direction === 'out') return type === 'sales' ? 'sale_out' : type === 'purchase' || type === 'debit_note' ? 'purchase_return_out' : 'adjustment_out';
  return type === 'purchase' ? 'purchase_in' : type === 'sales' || type === 'credit_note' ? 'sales_return_in' : 'adjustment_in';
}

const sideOf = (signed: string): { openingBalance: string; openingDrCr: 'dr' | 'cr' } => {
  const v = new Decimal(signed);
  return { openingBalance: v.abs().toFixed(2), openingDrCr: v.isNegative() ? 'cr' : 'dr' };
};
const lower = (s: string): string => s.trim().toLowerCase();

async function apply(data: BookImportJobData): Promise<string> {
  const { companyId, importId } = data;
  const claimed = await claim(data, ['import_queued', 'importing'], 'importing');
  if (!claimed?.confirmedBy || !claimed.analysis) return 'nothing to do';
  const userId = claimed.confirmedBy;
  const analysis = claimed.analysis;
  const progress = progressOf(data);
  const steps = STEPS[claimed.purpose];

  const outcome = await withCompanyTx(companyId, async (client) => {
    await repo.lockCompanyImports(client, companyId);
    if ((await repo.findImport(client, companyId, importId))?.status !== 'importing') return 'already handled';
    if (steps) {
      const { result, handled } = await steps.apply(client, claimed, userId, progress);
      await repo.patchImport(client, companyId, importId, { status: 'completed', result, progressDone: handled, completed: true, error: null, bump: true });
      await audit(client, companyId, userId, AUDIT_ACTIONS.BOOK_IMPORT_COMPLETED, importId, { purpose: claimed.purpose, ...result });
      return `completed, ${handled} row(s)`;
    }
    const ctx: AccountingCtx = { client, companyId, actor: { userId } };
    const actor = { userId };

    if (analysis.openingDate && (await accountingService.getSettings(ctx)).booksStartDate !== analysis.openingDate) await accountingService.setBooksStart(ctx, analysis.openingDate);

    const systemGroups = await mastersService.listSystemGroupIds(client, companyId);
    const groupIds = new Map((await mastersService.listReportGroups(client, companyId)).map((g) => [lower(g.name), g.id]));
    const ledgers = new Map((await mastersService.listReportLedgers(client, companyId)).map((l) => [lower(l.name), { id: l.id, opening: signedOpening(l) }]));
    const items = new Map((await mastersService.listAllItems(client, companyId)).map((i) => [lower(i.name), { id: i.id, opening: i.openingStock, rate: i.openingStockRate }]));
    const done = await importedKeys(client, companyId);
    const godown = await inventoryService.getDefaultGodown(ctx);
    const result: repo.ImportResult = { groups: 0, accounts: 0, items: 0, entries: 0, leftOut: (await repo.countRows(client, companyId, importId)).errors };

    const groupId = (ref: GroupRef): string => {
      const id = 'key' in ref ? systemGroups[ref.key] : groupIds.get(lower(ref.name));
      if (!id) throw importOutOfDate();
      return id;
    };

    const addGroup = async (p: GroupPayload): Promise<string> => {
      const g = await mastersService.createLedgerGroup(client, companyId, { name: p.name, nature: p.nature, parentId: p.parent ? groupId(p.parent) : null }, actor);
      groupIds.set(lower(p.name), g.id);
      result.groups += 1;
      return g.id;
    };

    const addAccount = async (p: AccountPayload): Promise<string> => {
      const opening = sideOf(p.opening ?? '0');
      let id: string | null;
      if (p.party) {
        id = (await mastersService.createParty(client, companyId, { name: p.name, ...p.party, ...opening }, actor)).ledgerId;
        if (id && !('key' in p.group)) await mastersService.updateLedger(client, companyId, id, { groupId: groupId(p.group) }, actor);
      } else if (p.bank) {
        id = (await mastersService.createBankAccount(client, companyId, { name: p.name, ...p.bank }, actor)).ledgerId;
        if (id && p.opening !== null) await mastersService.updateLedger(client, companyId, id, opening, actor);
      } else id = (await mastersService.createLedger(client, companyId, { name: p.name, groupId: groupId(p.group), ...opening }, actor)).id;
      if (!id) throw importOutOfDate();
      ledgers.set(lower(p.name), { id, opening: p.opening ?? '0.00' });
      result.accounts += 1;
      return id;
    };

    const addItem = async (p: ItemPayload): Promise<string> => {
      const item = await mastersService.createItem(
        client,
        companyId,
        {
          name: p.name, itemType: p.itemType, unit: p.unit, saleRate: p.saleRate, purchaseRate: p.purchaseRate,
          ...(p.hsn ? { hsnCode: p.hsn } : {}),
          ...(p.taxRateId ? { taxRateId: p.taxRateId } : {}),
          ...(p.opening ? { openingStock: p.opening.quantity, openingStockRate: p.opening.rate } : {}),
        },
        actor,
        { allowMissingHsn: true },
      );
      items.set(lower(p.name), { id: item.id, opening: item.openingStock, rate: item.openingStockRate });
      result.items += 1;
      return item.id;
    };

    const addEntry = async (rowId: string, sourceKey: string | null, p: EntryPayload, seq: number): Promise<string> => {
      // The same file confirmed twice, or an entry another import brought in since the preview.
      if (sourceKey && done.has(sourceKey)) throw importOutOfDate();
      const ledgerId = (name: string): string => {
        const l = ledgers.get(lower(name));
        if (!l) throw importOutOfDate();
        return l.id;
      };
      let target = rowId;
      if (p.lines.length > 0) {
        const voucher = await accountingService.postVoucher(
          ctx,
          {
            type: p.type,
            date: p.date,
            narration: p.narration,
            reference: p.reference ?? p.originalNumber?.slice(0, 100) ?? null,
            referenceDate: p.referenceDate,
            lines: p.lines.map((l) => ({ ledgerId: ledgerId(l.account), debit: l.debit, credit: l.credit })),
            source: { ...SOURCE, id: rowId, groupId: importId },
            numbering: { assigned: { number: p.number, seriesKey: `import.${p.type}`, seq } },
          },
          { approvedBy: userId },
        );
        target = voucher.id;
      }
      if (p.stock.length > 0) {
        if (!godown) throw importOutOfDate();
        await inventoryService.recordMovements(
          ctx,
          { ...SOURCE, id: rowId },
          {
            date: p.date,
            lines: p.stock.map((s) => {
              const item = items.get(lower(s.item));
              if (!item) throw importOutOfDate();
              const kind = movementKind(p.type, s.direction);
              const cost = s.direction === 'in' && !NO_COST.has(kind) ? new Decimal(s.value).div(s.quantity).toFixed(4) : null;
              return { itemId: item.id, godownId: godown.id, direction: s.direction, kind, quantity: s.quantity, unitCost: cost };
            }),
          },
        );
      }
      result.entries += 1;
      return target;
    };

    let handled = 0;
    let entrySeq = 0;
    for (let after = 0; ; ) {
      const rows = await repo.pageGoodRows(client, companyId, importId, after, 500);
      if (rows.length === 0) break;
      const targets: Parameters<typeof repo.setTargets>[2] = [];
      for (const row of rows) {
        const p = row.payload;
        await onRow(row.title, async () => {
          if (row.action === 'create') {
            const id =
              p.kind === 'group' ? await addGroup(p) : p.kind === 'account' ? await addAccount(p) : p.kind === 'item' ? await addItem(p) : p.kind === 'entry' ? await addEntry(row.id, row.sourceKey, p, (entrySeq += 1)) : null;
            if (id === null) throw importOutOfDate();
            targets.push({ id: row.id, targetId: id });
          } else if (row.action === 'match' && row.targetId && p.kind === 'account' && p.opening !== null) {
            const current = ledgers.get(lower(p.name));
            if (current?.id !== row.targetId) throw importOutOfDate();
            await mastersService.updateLedger(client, companyId, row.targetId, sideOf(p.opening), actor);
            targets.push({ id: row.id, targetId: row.targetId, before: { opening: current.opening, set: { opening: p.opening } } });
          } else if (row.action === 'match' && row.targetId && p.kind === 'item' && p.opening !== null) {
            const current = items.get(lower(p.name));
            if (current?.id !== row.targetId) throw importOutOfDate();
            await mastersService.updateItem(client, companyId, row.targetId, { openingStock: p.opening.quantity, openingStockRate: p.opening.rate }, actor, { allowMissingHsn: true });
            targets.push({ id: row.id, targetId: row.targetId, before: { opening: current.opening, rate: current.rate, set: { opening: p.opening.quantity, rate: p.opening.rate } } });
          }
        });
        after = row.seq;
        handled += 1;
        if (handled % 100 === 0) await progress(handled);
      }
      await repo.setTargets(client, companyId, targets);
    }

    await repo.patchImport(client, companyId, importId, { status: 'completed', result, progressDone: handled, completed: true, error: null, bump: true });
    await audit(client, companyId, userId, AUDIT_ACTIONS.BOOK_IMPORT_COMPLETED, importId, { ...result, booksStart: analysis.openingDate });
    return `completed, ${handled} row(s)`;
  });
  // The books now hold everything the files did: no reason to keep a copy of them.
  if (outcome.startsWith('completed')) await removeFiles(claimed.files, (m) => console.warn(m));
  return outcome;
}

// ---------------------------------------------------------------- undo

async function undo(data: BookImportJobData): Promise<string> {
  const { companyId, importId } = data;
  const claimed = await claim(data, ['undo_queued', 'undoing'], 'undoing');
  if (!claimed?.undoneBy) return 'nothing to do';
  const userId = claimed.undoneBy;
  const reason = claimed.undoReason ?? 'Import undone';
  const progress = progressOf(data);
  const steps = STEPS[claimed.purpose];

  return withCompanyTx(companyId, async (client) => {
    await repo.lockCompanyImports(client, companyId);
    if ((await repo.findImport(client, companyId, importId))?.status !== 'undoing') return 'already handled';
    if (steps) {
      const { undone, handled } = await steps.undo(client, claimed, userId, reason, progress);
      await repo.patchImport(client, companyId, importId, { status: 'undone', progressDone: handled, undone: true, error: null, bump: true });
      await audit(client, companyId, userId, AUDIT_ACTIONS.BOOK_IMPORT_UNDONE, importId, { purpose: claimed.purpose, entries: undone, reason });
      return `undone, ${undone} document(s)`;
    }
    const ctx: AccountingCtx = { client, companyId, actor: { userId } };
    const actor = { userId };
    const ledgers = new Map((await mastersService.listReportLedgers(client, companyId)).map((l) => [l.id, signedOpening(l)]));
    const items = new Map((await mastersService.listAllItems(client, companyId)).map((i) => [i.id, i]));
    let handled = 0;
    let voided = 0;
    for (let after = 0; ; ) {
      const rows = await repo.pageGoodRows(client, companyId, importId, after, 500);
      if (rows.length === 0) break;
      const entries = rows.filter((r) => r.kind === 'entry' && r.targetId !== null);
      const refs = new Map((await accountingService.getVoucherRefs(client, companyId, entries.map((r) => r.targetId!))).map((v) => [v.id, v]));
      for (const row of rows) {
        const p = row.payload;
        await onRow(row.title, async () => {
          if (row.targetId === null) return;
          if (p.kind === 'entry') {
            const ref = refs.get(row.targetId);
            // The person may have voided some already; the void guard takes the stock back with the voucher.
            if (ref?.status === 'posted') await accountingService.voidVoucher(ctx, ref.id, { expectedVersion: ref.version, reason });
            else if (!ref) await inventoryService.voidMovements(ctx, { ...SOURCE, id: row.id }, reason);
            voided += 1;
          } else if (p.kind === 'account' && p.opening !== null) {
            // Only while the balance is still the one the import set: a later correction is kept.
            if (new Decimal(ledgers.get(row.targetId) ?? '0').equals(p.opening)) await mastersService.updateLedger(client, companyId, row.targetId, sideOf(row.before?.opening ?? '0'), actor);
          } else if (p.kind === 'item' && p.opening !== null) {
            const item = items.get(row.targetId);
            if (item && new Decimal(item.openingStock).equals(p.opening.quantity)) {
              await mastersService.updateItem(client, companyId, item.id, { openingStock: row.before?.opening ?? '0', openingStockRate: row.before?.rate ?? '0' }, actor, { allowMissingHsn: true });
            }
          }
        });
        after = row.seq;
        handled += 1;
        if (handled % 100 === 0) await progress(handled);
      }
    }
    await repo.patchImport(client, companyId, importId, { status: 'undone', progressDone: handled, undone: true, error: null, bump: true });
    await audit(client, companyId, userId, AUDIT_ACTIONS.BOOK_IMPORT_UNDONE, importId, { entries: voided, reason });
    return `undone, ${voided} entries`;
  });
}

// ------------------------------------------------------------ job handling

async function claim(data: BookImportJobData, from: repo.ImportRecord['status'][], to: repo.ImportRecord['status']): Promise<repo.ImportRecord | null> {
  return withCompanyTx(data.companyId, async (client) => {
    const row = await repo.findImport(client, data.companyId, data.importId, true);
    if (!row || !from.includes(row.status)) return null;
    await repo.patchImport(client, data.companyId, data.importId, { status: to });
    return row;
  });
}

/** Where a failed step leaves the import: unreadable files, a fresh preview, or still completed. The books are untouched in all three. */
async function fail(data: BookImportJobData, error: { code: string; params: Record<string, string> }): Promise<void> {
  const status = data.step === 'read' ? 'failed' : data.step === 'apply' ? 'queued' : 'completed';
  const round = await withCompanyTx(data.companyId, async (client) => {
    const row = await repo.findImport(client, data.companyId, data.importId, true);
    if (!row || !['reading', 'importing', 'undoing'].includes(row.status)) return null;
    await repo.patchImport(client, data.companyId, data.importId, { status, error, bump: true });
    return row.round + 1;
  });
  // The books changed since the preview, or a row was refused: show the preview again as it is now.
  if (round !== null && data.step === 'apply') await enqueueBookImport({ ...data, step: 'read' }, round);
}

export async function processImport(job: Job<BookImportJobData>): Promise<void> {
  const data = job.data;
  const started = Date.now();
  try {
    const outcome = await { read, apply, undo }[data.step](data);
    console.warn(`${LOG} ${data.importId} ${data.step}: ${outcome} in ${Date.now() - started} ms.`);
  } catch (error) {
    const reason = reasonOf(error);
    const last = job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
    if (!reason && !last) throw error;
    await fail(data, reason ?? { code: 'IMPORT_FAILED', params: {} });
    console.warn(`${LOG} ${data.importId} ${data.step}: failed ${reason?.code ?? (error instanceof Error ? `${error.name}: ${error.message}` : 'error')} after ${Date.now() - started} ms.`);
    throw new UnrecoverableError(reason?.code ?? 'IMPORT_FAILED');
  }
}

const STEP_OF: Partial<Record<repo.ImportRecord['status'], BookImportJobData['step']>> = { queued: 'read', reading: 'read', import_queued: 'apply', importing: 'apply', undo_queued: 'undo', undoing: 'undo' };

/** At worker start-up: queue again what a restart left behind. A platform-scope read of ids; each job runs company-scoped. */
export async function sweepPending(db: Pool = pool): Promise<number> {
  const client = await db.connect();
  let pending: Awaited<ReturnType<typeof repo.listPending>>;
  try {
    await client.query('BEGIN');
    await tenancyService.openJobPlatformSession(client);
    pending = await repo.listPending(client, STALE_MINUTES);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
  for (const p of pending) {
    const step = STEP_OF[p.status];
    if (step) await enqueueBookImport({ companyId: p.companyId, importId: p.id, step }, p.round);
  }
  return pending.length;
}
