import { ITR_PACK_SECTIONS, isItrPackSection, type ItrPackExportBody, type ItrPackInfo, type ItrPackSection } from '@books/shared';
import type { TFunction } from 'i18next';
import { createHash, randomUUID } from 'node:crypto';

import { ensureDefinitionsLoaded } from './reports.definitions.js';
import { localeOf, sheetModel, XLSX_TYPE, type ExportFile } from './reports.export.service.js';
import { isInterestOrChargeLedger, listProfitLedgers } from './reports.interest-ledgers.js';
import * as repo from './reports.itr-pack.repository.js';
import { buildSection, coverTable, PACK_SECTIONS, type PackCtx, type SectionResult } from './reports.itr-pack.sections.js';
import { istStamp } from './reports.table.js';
import type { ReportCaller, ReportCtx } from './reports.types.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import type { TenancyContext } from '../../common/context.js';
import { AppError } from '../../common/errors.js';
import { translatorFor } from '../../i18n/index.js';
import { writeWorkbook, type ReportSheetModel } from '../../lib/excel.js';
import * as yearEnd from '../accounting/accounting.year-end.service.js';
import { recordOn } from '../audit/audit.service.js';
import { getUserBasics } from '../auth/auth.service.js';
import * as profileService from '../tenancy/tenancy.profile.service.js';

/**
 * T-2005: the income-tax working papers of one financial year as one Excel workbook, for the accountant to prepare the
 * return from. The product files nothing (Q-ITR-01 A). An open year can be exported; it says PROVISIONAL everywhere.
 */
const LAST_EXPORTS = 5;
type DataSection = Exclude<ItrPackSection, 'cover'>;
const DATA_SECTIONS = ITR_PACK_SECTIONS.filter((s): s is DataSection => s !== 'cover');

/** FY 2025-26 is assessed in 2026-27: the year after the one the financial year ends in. */
export function assessmentYearOf(fyEnd: string): string {
  const y = Number(fyEnd.slice(0, 4));
  return `${y}-${String((y + 1) % 100).padStart(2, '0')}`;
}

/** D5: the route declares `reports.export`; the figures are profit figures, so `accounting.view` too (Q-RPT-01 A). */
function requireKeys(caller: ReportCaller): void {
  for (const key of ['reports.export', 'accounting.view'] as const) {
    if (!caller.permissions.has(key)) throw new AppError('RBAC_PERMISSION_MISSING', { permission: key });
  }
}

async function loadPack(
  ctx: ReportCtx,
  caller: ReportCaller,
  tenancy: TenancyContext,
  input: { financialYearId: string; t: TFunction; interestLedgerIds: string[] | undefined },
): Promise<PackCtx> {
  requireKeys(caller);
  ensureDefinitionsLoaded();
  let overview;
  try {
    overview = await yearEnd.getOverview({ client: ctx.client, companyId: ctx.companyId, actor: ctx.actor }, input.financialYearId, { showProfit: true, practiceControlled: false });
  } catch (err) {
    if (err instanceof AppError && err.reason === 'YEAR_END_FY_NOT_FOUND') throw new AppError('ITR_PACK_FY_NOT_FOUND');
    throw err;
  }
  return {
    ctx,
    caller,
    t: input.t,
    overview,
    assessmentYear: assessmentYearOf(overview.financialYear.endDate),
    profile: await profileService.getProfile(ctx.client, tenancy, ctx.companyId),
    interestLedgerIds: input.interestLedgerIds,
  };
}

type Built = { key: DataSection; result: SectionResult } | { key: DataSection; result: null; reason: 'no_access' | 'no_data' };

async function build(pack: PackCtx, keys: DataSection[]): Promise<Built[]> {
  const out: Built[] = [];
  for (const key of keys) {
    const needs = PACK_SECTIONS[key].needs;
    if (needs && !pack.caller.permissions.has(needs)) {
      out.push({ key, result: null, reason: 'no_access' });
      continue;
    }
    const result = await buildSection(pack, key);
    out.push(result ? { key, result } : { key, result: null, reason: 'no_data' });
  }
  return out;
}

export async function getInfo(ctx: ReportCtx, caller: ReportCaller, tenancy: TenancyContext, financialYearId: string): Promise<ItrPackInfo> {
  const { t } = translatorFor('en', 'reports');
  const pack = await loadPack(ctx, caller, tenancy, { financialYearId, t, interestLedgerIds: undefined });
  const built = await build(pack, DATA_SECTIONS);
  return {
    financialYear: pack.overview.financialYear,
    assessmentYear: pack.assessmentYear,
    provisional: pack.overview.status === 'open',
    company: { name: pack.profile.legalName ?? pack.profile.name, pan: pack.profile.pan, gstin: pack.profile.gstin },
    sections: [
      { key: 'cover', available: true, reason: null, rows: 0 },
      ...built.map((b) =>
        b.result
          ? { key: b.key, available: true, reason: b.result.tooLarge ? ('too_large' as const) : null, rows: b.result.rows }
          : { key: b.key, available: false, reason: b.reason, rows: 0 },
      ),
    ],
    interestLedgers: (await listProfitLedgers(ctx)).map((l) => ({ id: l.id, name: l.name, groupName: l.groupName, selected: isInterestOrChargeLedger(l.name) })),
    exports: await repo.listExports(ctx.client, ctx.companyId, financialYearId, LAST_EXPORTS),
  };
}

/** The file name holds ASCII letters, digits and dashes only, whatever the company is called. */
function companySlug(name: string): string {
  return name.normalize('NFKD').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'company';
}

export async function exportPack(ctx: ReportCtx, caller: ReportCaller, tenancy: TenancyContext, body: ItrPackExportBody, acceptLanguage: string | undefined): Promise<ExportFile> {
  requireKeys(caller);
  // HANDOFF 9.4: no data is read before the user's explicit confirmation.
  if (body.confirmed !== true) throw new AppError('REPORTS_EXPORT_NOT_CONFIRMED');
  for (const key of body.sections ?? []) if (!isItrPackSection(key)) throw new AppError('ITR_PACK_SECTION_UNKNOWN', { key });

  const { t } = translatorFor(await localeOf(ctx, acceptLanguage), 'reports');
  const pack = await loadPack(ctx, caller, tenancy, { financialYearId: body.financialYearId, t, interestLedgerIds: body.interestLedgerIds });
  const wanted = body.sections ? new Set(body.sections) : null;
  const built = await build(pack, DATA_SECTIONS.filter((k) => !wanted || wanted.has(k)));
  const present = built.flatMap((b) => (b.result ? [{ key: b.key, result: b.result }] : []));
  if (present.length === 0) throw new AppError('ITR_PACK_NOTHING_TO_EXPORT');

  const provisional = pack.overview.status === 'open';
  const [user] = await getUserBasics([ctx.actor.userId]);
  const generated = t('header.generatedBy', { user: user?.fullName ?? '', when: istStamp(new Date()) });
  const sections: ItrPackSection[] = ['cover', ...present.map((b) => b.key)];
  const yearLine = [
    ...(pack.profile.pan ? [`${t('itr.col.pan')}: ${pack.profile.pan}`] : []),
    `${t('filter.financialYear')}: ${pack.overview.financialYear.label}`,
    `${t('itr.cover.assessmentYear')}: ${pack.assessmentYear}`,
  ].join('   |   ');
  const sheet = (key: ItrPackSection, table: SectionResult['table']): ReportSheetModel => ({
    ...sheetModel(table, t, [
      pack.profile.legalName ?? pack.profile.name,
      t(`itr.section.${key}`),
      yearLine,
      ...(table.preamble?.lines ?? []).map((l) => (l.labelKey ? `${t(l.labelKey)}: ${l.value}` : l.value)),
      ...(provisional ? [t('itr.cover.provisional')] : []),
    ]),
    sheetName: t(`itr.sheet.${key}`),
  });
  const cover = coverTable(pack, {
    included: sections,
    omitted: built.flatMap((b) => (b.result ? [] : [{ key: b.key, reason: b.reason }])),
    generated,
  });
  const buffer = await writeWorkbook([sheet('cover', cover), ...present.map((b) => sheet(b.key, b.result.table))]);

  const id = randomUUID();
  const sha256 = createHash('sha256').update(buffer).digest('hex');
  await repo.insertExport(ctx.client, {
    id, companyId: ctx.companyId, financialYearId: body.financialYearId, provisional, sections, sha256, bytes: buffer.length, userId: ctx.actor.userId,
  });
  await recordOn(
    ctx.client,
    {
      action: AUDIT_ACTIONS.REPORT_ITR_PACK_EXPORTED,
      scopeType: 'company',
      scopeId: ctx.companyId,
      companyId: ctx.companyId,
      entityType: 'itr_pack',
      entityId: id,
      summary: { fy: pack.overview.financialYear.label, provisional, sections, sha256, bytes: buffer.length },
    },
    { userId: ctx.actor.userId, ip: ctx.actor.ip, requestId: ctx.actor.requestId },
  );
  return {
    body: buffer,
    contentType: XLSX_TYPE,
    filename: `ITR-working-papers_${companySlug(pack.profile.name)}_FY${pack.overview.financialYear.label}${provisional ? '-PROVISIONAL' : ''}.xlsx`,
    disposition: 'attachment',
  };
}
