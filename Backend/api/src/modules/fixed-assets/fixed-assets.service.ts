import type {
  AssetBody,
  AssetCategoryBody,
  AssetCategoryUpdateBody,
  AssetCategoryView,
  AssetDetail,
  AssetDisposeBody,
  AssetListQuery,
  AssetUpdateBody,
  DepreciationPreview,
  DepreciationRunBody,
  DepreciationRunView,
  ReasonBody,
  TaxBlockReport,
  TaxBlockRow,
  TaxOpeningBody,
} from '@books/shared';
import { Decimal } from 'decimal.js';

import { depreciationDue, taxBlock } from './fixed-assets.compute.js';
import * as repo from './fixed-assets.repository.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { assertMayPost, assertMayVoid, assertRecordVersion, assertState, auditModule, found, money, nextCode, uniqueName, voucherLines, type ModuleCtx } from '../../common/module-kit.js';
import { addDays, financialYearOf } from '../accounting/accounting.rules.js';
import * as accounting from '../accounting/accounting.service.js';
import * as masters from '../masters/masters.service.js';

/**
 * Fixed assets. The register holds each asset's own facts; the cost itself reaches the books through the purchase bill
 * or a journal, so entering an asset posts nothing. Three things post, each as one journal through accounting: a
 * depreciation run, a disposal, and undoing either (a void of that journal).
 */
const MODULE = 'fixedassets';
const RUN_SOURCE = 'depreciation_run';
const DISPOSAL_SOURCE = 'asset_disposal';
accounting.registerVoucherSource(RUN_SOURCE, { ownerModule: MODULE });
accounting.registerVoucherSource(DISPOSAL_SOURCE, { ownerModule: MODULE });

export const summary = (ctx: ModuleCtx) => repo.summary(ctx);
export async function templates(ctx: ModuleCtx) {
  const { today } = await accounting.resolveReadDate(ctx, undefined);
  return { data: await repo.listTemplates(ctx.client, today) };
}

// ------------------------------------------------------------------ categories

export const listCategories = async (ctx: ModuleCtx) => ({ data: await repo.listCategories(ctx) });

export async function createCategory(ctx: ModuleCtx, body: AssetCategoryBody): Promise<AssetCategoryView> {
  let ledgerId = body.assetLedgerId;
  if (ledgerId === null) {
    const groups = await masters.listSystemGroupIds(ctx.client, ctx.companyId);
    const groupId = groups.fixed_assets;
    if (!groupId) throw new AppError('MASTERS_SYSTEM_GROUP_MISSING', { name: 'fixed_assets' });
    const existing = await masters.findLedgerByName(ctx.client, ctx.companyId, body.name);
    ledgerId = existing?.groupId === groupId && existing.status === 'active' ? existing.id : (await masters.createLedger(ctx.client, ctx.companyId, { name: body.name, groupId }, ctx.actor)).id;
  } else {
    await masters.getLedger(ctx.client, ctx.companyId, ledgerId);
  }
  const assetLedgerId = ledgerId;
  const id = await uniqueName(body.name, () => repo.insertCategory(ctx, { ...body, assetLedgerId }, ctx.actor.userId));
  await auditModule(ctx, AUDIT_ACTIONS.ASSET_CATEGORY_SAVED, 'asset_category', id, { name: body.name });
  return found(await repo.findCategory(ctx, id));
}

export async function updateCategory(ctx: ModuleCtx, id: string, body: AssetCategoryUpdateBody): Promise<AssetCategoryView> {
  const current = found(await repo.findCategory(ctx, id));
  assertRecordVersion(current.version, body.version);
  await uniqueName(body.name, () => repo.updateCategory(ctx, id, body, ctx.actor.userId));
  await auditModule(ctx, AUDIT_ACTIONS.ASSET_CATEGORY_SAVED, 'asset_category', id, { name: body.name });
  return found(await repo.findCategory(ctx, id));
}

// ------------------------------------------------------------------ register

export const listAssets = (ctx: ModuleCtx, query: AssetListQuery) => repo.listAssets(ctx, query);

export async function getAsset(ctx: ModuleCtx, id: string): Promise<AssetDetail> {
  const { assetLedgerId: _ledger, entryCount, disposedOn, saleAmount, gainOrLoss, disposalReason, disposalVoucherId, ...asset } = found(await repo.findAsset(ctx, id));
  return {
    ...asset,
    locked: entryCount > 0 || asset.status === 'disposed',
    entries: await repo.listEntries(ctx, id),
    disposal: disposedOn === null ? null : { date: disposedOn, saleAmount: saleAmount ?? '0.00', gainOrLoss: gainOrLoss ?? '0.00', reason: disposalReason, voucherId: disposalVoucherId },
  };
}

async function assertAssetRefs(ctx: ModuleCtx, body: Pick<AssetBody, 'categoryId' | 'supplierId'>): Promise<void> {
  if (!(await repo.findCategory(ctx, body.categoryId))) throw new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues: { categoryId: [{ code: 'NOT_FOUND' }] } });
  if (body.supplierId) await masters.getParty(ctx.client, ctx.companyId, body.supplierId);
}

export async function createAsset(ctx: ModuleCtx, body: AssetBody): Promise<AssetDetail> {
  await assertAssetRefs(ctx, body);
  const code = await nextCode(ctx, 'FA');
  const id = await repo.insertAsset(ctx, code, body, ctx.actor.userId);
  await auditModule(ctx, AUDIT_ACTIONS.ASSET_SAVED, 'fixed_asset', id, { code, name: body.name, cost: money(body.cost) });
  return getAsset(ctx, id);
}

/** What depreciation is worked out from; fixed once any depreciation is posted. */
const FIGURES = ['cost', 'residualValue', 'method', 'lifeYears', 'wdvRate', 'purchaseDate', 'putToUseDate', 'openingAccumulated', 'openingAsOf', 'categoryId'] as const;
const same = (a: string | null, b: string | null): boolean => a === b || (a !== null && b !== null && /^[\d.]+$/.test(a) && /^[\d.]+$/.test(b) && new Decimal(a).eq(b));

export async function updateAsset(ctx: ModuleCtx, id: string, { version, ...body }: AssetUpdateBody): Promise<AssetDetail> {
  await repo.lockRegister(ctx);
  const current = found(await repo.findAsset(ctx, id));
  assertRecordVersion(current.version, version);
  const before = { ...current, categoryId: current.category.id };
  if ((current.entryCount > 0 || current.status === 'disposed') && FIGURES.some((key) => !same(before[key], body[key]))) throw new AppError('ASSET_FIGURES_LOCKED');
  await assertAssetRefs(ctx, body);
  await repo.updateAsset(ctx, id, body, ctx.actor.userId);
  await auditModule(ctx, AUDIT_ACTIONS.ASSET_SAVED, 'fixed_asset', id, { code: current.code, name: body.name, cost: money(body.cost) });
  return getAsset(ctx, id);
}

// ------------------------------------------------------------------ depreciation

interface Due {
  asset: repo.AssetRecord;
  from: string;
  to: string;
  amount: Decimal;
}

async function dueFor(ctx: ModuleCtx, assets: repo.AssetRecord[], to: string): Promise<Due[]> {
  const startMonth = await accounting.getFyStartMonth(ctx);
  const nextDay = (a: repo.AssetRecord) => (a.depreciatedUpTo ? addDays(a.depreciatedUpTo, 1) : a.putToUseDate);
  const before = await repo.chargedBefore(ctx, assets.map((a) => ({ assetId: a.id, before: financialYearOf(nextDay(a), startMonth).startDate })));
  return assets.flatMap((asset) => {
    const due = depreciationDue(
      {
        ...asset,
        chargedUpTo: asset.depreciatedUpTo,
        // The opening figure always counts as before the year: it is entered as at a year end.
        accumulatedBeforeYear: new Decimal(asset.openingAccumulated).plus(before.get(asset.id) ?? 0).toFixed(2),
      },
      to,
      startMonth,
    );
    return due ? [{ asset, ...due }] : [];
  });
}

export async function preview(ctx: ModuleCtx, to: string): Promise<DepreciationPreview> {
  const due = await dueFor(ctx, await repo.listActiveRecords(ctx), to);
  return {
    to,
    total: money(due.reduce((sum, d) => sum.plus(d.amount), new Decimal(0))),
    rows: due.map((d) => ({
      id: d.asset.id,
      code: d.asset.code,
      name: d.asset.name,
      categoryName: d.asset.category.name,
      fromDate: d.from,
      toDate: d.to,
      bookValueBefore: money(d.asset.bookValue),
      amount: money(d.amount),
      bookValueAfter: money(new Decimal(d.asset.bookValue).minus(d.amount)),
    })),
  };
}

export const listRuns = async (ctx: ModuleCtx) => ({ data: await repo.listRuns(ctx) });

export async function postRun(ctx: ModuleCtx, body: DepreciationRunBody): Promise<DepreciationRunView> {
  await assertMayPost(ctx);
  await repo.lockRegister(ctx);
  const due = await dueFor(ctx, await repo.listActiveRecords(ctx), body.to);
  if (due.length === 0) throw new AppError('ASSET_NOTHING_DUE');
  const total = due.reduce((sum, d) => sum.plus(d.amount), new Decimal(0));
  const runId = await repo.insertRun(ctx, body.to, money(total), ctx.actor.userId);
  for (const d of due) {
    await repo.insertEntry(ctx, { assetId: d.asset.id, runId, from: d.from, to: d.to, amount: money(d.amount), bookValueAfter: money(new Decimal(d.asset.bookValue).minus(d.amount)) });
  }
  const ledgers = await accounting.resolveLedgerDefaults(ctx, ['depreciation', 'accumulated_depreciation']);
  const voucher = await accounting.postVoucher(ctx, {
    type: 'journal',
    date: body.to,
    narration: body.narration ?? `Depreciation up to ${body.to} on ${due.length} asset(s)`,
    lines: voucherLines([
      { ledgerId: ledgers.depreciation.id, amount: total },
      { ledgerId: ledgers.accumulated_depreciation.id, amount: total.neg() },
    ]),
    source: { module: MODULE, type: RUN_SOURCE, id: runId },
  });
  await repo.setRunVoucher(ctx, runId, voucher.id);
  await auditModule(ctx, AUDIT_ACTIONS.DEPRECIATION_POSTED, 'depreciation_run', runId, { to: body.to, assets: due.length, amount: money(total) });
  return found(await repo.findRun(ctx, runId));
}

async function voidOwnVoucher(ctx: ModuleCtx, voucherId: string | null, reason: string): Promise<void> {
  if (!voucherId) return;
  const voucher = await accounting.getVoucher(ctx, voucherId);
  await accounting.voidVoucher(ctx, voucherId, { expectedVersion: voucher.version, reason, viaSourceModule: MODULE });
}

export async function undoRun(ctx: ModuleCtx, id: string, body: ReasonBody): Promise<DepreciationRunView> {
  await assertMayVoid(ctx);
  await repo.lockRegister(ctx);
  const run = found(await repo.findRun(ctx, id));
  assertRecordVersion(run.version, body.version);
  assertState(run.status === 'posted');
  if (!run.canUndo) throw new AppError('ASSET_RUN_NOT_LATEST');
  await voidOwnVoucher(ctx, run.voucherId, body.reason);
  await repo.voidRun(ctx, id, body.reason);
  await auditModule(ctx, AUDIT_ACTIONS.DEPRECIATION_UNDONE, 'depreciation_run', id, { to: run.toDate, amount: run.total, reason: body.reason });
  return found(await repo.findRun(ctx, id));
}

// ------------------------------------------------------------------ disposal

/**
 * One journal: depreciation up to the disposal day, the asset's cost and accumulated depreciation taken out, the sale
 * money in, and the difference as profit or loss.
 */
export async function dispose(ctx: ModuleCtx, id: string, body: AssetDisposeBody): Promise<AssetDetail> {
  await assertMayPost(ctx);
  await repo.lockRegister(ctx);
  const asset = found(await repo.findAsset(ctx, id));
  assertRecordVersion(asset.version, body.version);
  assertState(asset.status === 'active');
  if (asset.depreciatedUpTo && body.date <= asset.depreciatedUpTo) throw new AppError('ASSET_DISPOSAL_DATE_INVALID', { after: asset.depreciatedUpTo });
  if (body.date < asset.purchaseDate) throw new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues: { date: [{ code: 'DATE_RANGE_INVALID' }] } });
  const [due] = await dueFor(ctx, [asset], body.date);
  const catchUp = due?.amount ?? new Decimal(0);
  const accumulated = new Decimal(asset.accumulated).plus(catchUp);
  const bookValue = new Decimal(asset.cost).minus(accumulated);
  const gain = new Decimal(body.saleAmount).minus(bookValue);

  const ledgers = await accounting.resolveLedgerDefaults(ctx, ['depreciation', 'accumulated_depreciation', 'asset_sale_gain', 'asset_sale_loss']);
  const proceeds = body.proceedsLedgerId ? [{ ledgerId: body.proceedsLedgerId, amount: body.saleAmount }] : [];
  const voucher = await accounting.postVoucher(ctx, {
    type: 'journal',
    date: body.date,
    narration: `Disposal of ${asset.code} ${asset.name}${body.reason ? `: ${body.reason}` : ''}`,
    lines: voucherLines([
      { ledgerId: ledgers.depreciation.id, amount: catchUp, narration: 'Depreciation up to the disposal date' },
      ...proceeds,
      // The catch-up is charged and removed in the same entry, so only the earlier depreciation is taken out here.
      { ledgerId: ledgers.accumulated_depreciation.id, amount: asset.accumulated },
      { ledgerId: asset.assetLedgerId, amount: new Decimal(asset.cost).neg() },
      { ledgerId: gain.gte(0) ? ledgers.asset_sale_gain.id : ledgers.asset_sale_loss.id, amount: gain.neg() },
    ]),
    source: { module: MODULE, type: DISPOSAL_SOURCE, id },
  });
  if (due) await repo.insertEntry(ctx, { assetId: id, runId: null, from: due.from, to: due.to, amount: money(catchUp), bookValueAfter: money(bookValue) });
  await repo.markDisposed(ctx, id, { date: body.date, saleAmount: money(body.saleAmount), gainOrLoss: money(gain), reason: body.reason, voucherId: voucher.id }, ctx.actor.userId);
  await auditModule(ctx, AUDIT_ACTIONS.ASSET_DISPOSED, 'fixed_asset', id, { code: asset.code, date: body.date, saleAmount: money(body.saleAmount), gainOrLoss: money(gain) });
  return getAsset(ctx, id);
}

export async function undoDisposal(ctx: ModuleCtx, id: string, body: ReasonBody): Promise<AssetDetail> {
  await assertMayVoid(ctx);
  await repo.lockRegister(ctx);
  const asset = found(await repo.findAsset(ctx, id));
  assertRecordVersion(asset.version, body.version);
  assertState(asset.status === 'disposed');
  await voidOwnVoucher(ctx, asset.disposalVoucherId, body.reason);
  await repo.clearDisposal(ctx, id, ctx.actor.userId);
  await auditModule(ctx, AUDIT_ACTIONS.ASSET_DISPOSAL_UNDONE, 'fixed_asset', id, { code: asset.code, reason: body.reason });
  return getAsset(ctx, id);
}

// ------------------------------------------------------------------ income-tax working

/**
 * The block-wise income-tax working of one year. It is a calculation only and posts nothing. A block's opening value is
 * what the user typed for that year, else last year's closing value worked out the same way, starting from the first
 * year anything is known for the block.
 */
export async function taxBlocks(ctx: ModuleCtx, fyStart: string | undefined): Promise<TaxBlockReport> {
  const startMonth = await accounting.getFyStartMonth(ctx);
  const { date: today } = await accounting.resolveReadDate(ctx, undefined);
  const target = financialYearOf(fyStart ?? today, startMonth);
  const openings = await repo.taxOpenings(ctx);
  const assets = await repo.taxAssets(ctx);
  const rates = [...new Set([...openings.map((o) => o.rate), ...assets.map((a) => a.rate)])].sort((a, b) => new Decimal(a).cmp(b));
  const rows: TaxBlockRow[] = [];
  for (const rate of rates) {
    const own = assets.filter((a) => a.rate === rate);
    const typed = new Map(openings.filter((o) => o.rate === rate).map((o) => [o.fyStart, o.opening]));
    const first = [...typed.keys(), ...own.map((a) => financialYearOf(a.putToUseDate, startMonth).startDate)].sort()[0];
    if (!first || first > target.startDate) continue;
    let fy = financialYearOf(first, startMonth);
    let carried = new Decimal(0);
    while (fy.startDate <= target.startDate) {
      const entered = typed.get(fy.startDate);
      const opening = entered ?? carried.toFixed(2);
      const inYear = (d: string | null): boolean => d !== null && d >= fy.startDate && d <= fy.endDate;
      const proceeds = own.filter((a) => inYear(a.disposedOn)).reduce((s, a) => s.plus(a.saleAmount), new Decimal(0));
      const r = taxBlock({ opening, additions: own.filter((a) => inYear(a.putToUseDate)), saleProceeds: proceeds.toFixed(2), fyEnd: fy.endDate, rate });
      carried = r.closing;
      if (fy.startDate === target.startDate) {
        rows.push({
          rate,
          opening: money(opening),
          openingSource: entered === undefined ? 'carried' : 'entered',
          additionsFull: money(r.additionsFull),
          additionsHalf: money(r.additionsHalf),
          saleProceeds: money(proceeds),
          depreciation: money(r.depreciation),
          closing: money(r.closing),
          excess: money(r.excess),
        });
      }
      fy = financialYearOf(addDays(fy.endDate, 1), startMonth);
    }
  }
  return { fyStart: target.startDate, fyEnd: target.endDate, label: target.label, rows, totalDepreciation: money(rows.reduce((s, r) => s.plus(r.depreciation), new Decimal(0))) };
}

export async function setTaxOpening(ctx: ModuleCtx, body: TaxOpeningBody): Promise<TaxBlockReport> {
  const fy = financialYearOf(body.fyStart, await accounting.getFyStartMonth(ctx));
  await repo.upsertTaxOpening(ctx, { fyStart: fy.startDate, rate: body.rate, opening: money(body.opening) }, ctx.actor.userId);
  await auditModule(ctx, AUDIT_ACTIONS.ASSET_TAX_OPENING_SET, 'asset_category', ctx.companyId, { year: fy.label, rate: body.rate, opening: money(body.opening) });
  return taxBlocks(ctx, fy.startDate);
}

