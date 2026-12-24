import { REPORT_GROUP_OF, REPORT_TABLE_ROWS, toFieldIssue, type FieldIssue, type ReportKey, type ReportTable, type ReportTableView } from '@books/shared';
import type { TFunction } from 'i18next';

import { missingKey } from './reports.access.js';
import { ensureDefinitionsLoaded } from './reports.definitions.js';
import { assertKnownKey, notAvailable } from './reports.errors.js';
import { getReport } from './reports.registry.js';
import { assertExportSize, cellText, dataRowCount, fileBaseName, istStamp, preambleText, subtitleLines } from './reports.table.js';
import type { ReportAction, ReportCaller, ReportCtx } from './reports.types.js';
import { reportPdfFooter, reportPdfHtml, type ReportPdfModel } from './templates/report-pdf.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import type { TenancyContext } from '../../common/context.js';
import { AppError } from '../../common/errors.js';
import { translatorFor } from '../../i18n/index.js';
import { writeReportWorkbook, type ReportSheetModel } from '../../lib/excel.js';
import { renderPdf } from '../../lib/pdf.js';
import { recordOn } from '../audit/audit.service.js';
import { getUserBasics } from '../auth/auth.service.js';
import * as brandingService from '../branding/branding.service.js';
import * as settingsService from '../settings/settings.service.js';
import * as profileService from '../tenancy/tenancy.profile.service.js';

/**
 * T-1702 - one confirmed, audited export/print path for every registered report. A report's typed data becomes
 * the neutral table (`toTable`), which one writer turns into .xlsx and one template into a branded PDF. The
 * service never decides who may export: it asks `reports.access.ts` (D9), the one place that does.
 */
export type ExportFamily = 'reports' | 'stock';
export type ExportAction = 'export' | 'print';

export interface ExportRequest {
  family: ExportFamily;
  action: ExportAction;
  key: string;
  format: 'xlsx' | 'pdf';
  params: Record<string, unknown>;
  /** Only meaningful for `export`. */
  confirmed: boolean | undefined;
  /** The raw `Accept-Language` header. */
  acceptLanguage: string | undefined;
  tenancy: TenancyContext;
}

export interface ExportFile {
  body: Buffer;
  contentType: string;
  filename: string;
  disposition: 'attachment' | 'inline';
}

export const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Query strings reach a definition as strings; a JSON body may carry booleans and numbers for the same fields. */
function normalise(params: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(params).map(([k, v]) => [k, typeof v === 'boolean' || typeof v === 'number' ? String(v) : v]));
}

/** The requester's UI locale (`Accept-Language`), else the company default, else `en`. */
export async function localeOf(ctx: ReportCtx, header: string | undefined): Promise<string> {
  for (const part of (header ?? '').split(',')) {
    const primary = part.split(';')[0]?.trim().toLowerCase().split('-')[0];
    if (primary === 'en' || primary === 'hi') return primary;
  }
  return settingsService.getDefaultLocale(ctx.client, ctx.companyId).catch(() => 'en');
}

export function sheetModel(table: ReportTable, t: TFunction, headerLines: string[]): ReportSheetModel {
  return {
    headerLines,
    sheetName: t('header.sheetName'),
    sideHeader: t('col.side'),
    columns: table.columns.map((c) => ({ key: c.key, label: t(c.labelKey), kind: c.kind, ...(c.align ? { align: c.align } : {}) })),
    rows: table.rows.map((r) => ({
      kind: r.kind,
      depth: r.depth,
      cells: Object.fromEntries(
        table.columns.map((c) => {
          const cell = r.cells[c.key] ?? null;
          if (cell !== null && typeof cell === 'object') {
            return [c.key, 'labelKey' in cell ? t(cell.labelKey) : { amount: cell.amount, side: t(`side.${cell.side}`) }];
          }
          return [c.key, cell];
        }),
      ),
    })),
    footnotes: (table.footnoteKeys ?? []).map((k) => t(k)),
    textAmountNote: t('header.textAmountNote'),
  };
}

function pdfModel(
  table: ReportTable,
  t: TFunction,
  base: Pick<ReportPdfModel, 'brand' | 'locale' | 'company' | 'footerLeft'>,
): ReportPdfModel {
  const { period, filters } = subtitleLines(table, t);
  const preamble = preambleText(table, t);
  return {
    ...base,
    preamble,
    orientation: table.orientation,
    title: t(table.titleKey),
    period,
    filters,
    columns: table.columns.map((c) => ({ key: c.key, label: t(c.labelKey), align: c.align ?? (c.kind === 'text' || c.kind === 'date' ? 'left' : 'right'), ...(c.nowrap || c.kind === 'date' ? { nowrap: true } : {}) })),
    rows: table.rows.map((r) => ({
      kind: r.kind,
      depth: r.depth,
      cells: Object.fromEntries(table.columns.map((c) => [c.key, cellText(c.kind, r.cells[c.key] ?? null, t)])),
    })),
    footnotes: (table.footnoteKeys ?? []).map((k) => t(k)),
    pageLabel: t('page.page'),
    ofLabel: t('page.of'),
  };
}

/** Checks the key, the caller's access and the parameters, then runs the report into its neutral table. Every row is in it. */
async function buildTable(
  ctx: ReportCtx,
  caller: ReportCaller,
  req: { family: ExportFamily; action: ReportAction; key: string; params: Record<string, unknown> },
): Promise<{ key: ReportKey; table: ReportTable; params: unknown }> {
  assertKnownKey(req.key);
  const key: ReportKey = req.key;
  // D9: two route families because route keys are literal; each accepts only its own keys.
  if ((REPORT_GROUP_OF[key] === 'inventory') !== (req.family === 'stock')) throw new AppError('REPORTS_UNKNOWN', { key });

  ensureDefinitionsLoaded();
  const def = getReport(key);
  if (!def || !def.toTable) throw notAvailable(key);

  const rawParams = normalise(req.params);
  const missing = missingKey(caller, key, req.action, typeof rawParams.side === 'string' ? { side: rawParams.side } : undefined);
  if (missing) throw new AppError('RBAC_PERMISSION_MISSING', { permission: missing });

  const parsed = def.params.safeParse(rawParams);
  if (!parsed.success) {
    const fieldIssues: Record<string, FieldIssue[]> = {};
    for (const issue of parsed.error.issues) {
      const path = issue.path.join('.') || 'params';
      fieldIssues[path] = [...(fieldIssues[path] ?? []), toFieldIssue(issue)];
    }
    throw new AppError('REPORTS_PARAMS_INVALID', undefined, { fieldIssues });
  }
  const params = parsed.data as unknown;

  const data = await def.run(ctx, params, caller, { export: true });
  const table = await def.toTable(ctx, data, params);
  assertExportSize(dataRowCount(table));
  return { key, table, params };
}

/**
 * T-5903: the same table as the PDF, worded in the reader's language, for a client that has no screen of its own for each
 * report (the phone app). A long report is cut after `REPORT_TABLE_ROWS` rows, but its grand total always comes along.
 */
export async function viewReport(
  ctx: ReportCtx,
  caller: ReportCaller,
  req: { family: ExportFamily; key: string; params: Record<string, unknown>; acceptLanguage: string | undefined },
): Promise<ReportTableView> {
  const { key, table } = await buildTable(ctx, caller, { ...req, action: 'view' });
  const { t } = translatorFor(await localeOf(ctx, req.acceptLanguage), 'reports');
  const { period, filters } = subtitleLines(table, t);
  const cut = table.rows.length > REPORT_TABLE_ROWS;
  const shown = cut ? [...table.rows.slice(0, REPORT_TABLE_ROWS), ...table.rows.slice(REPORT_TABLE_ROWS).filter((r) => r.kind === 'total')] : table.rows;
  return {
    key,
    title: t(table.titleKey),
    period,
    filters,
    columns: table.columns.map((c) => ({ key: c.key, label: t(c.labelKey), kind: c.kind })),
    rows: shown.map((r) => ({ kind: r.kind, depth: r.depth, cells: Object.fromEntries(table.columns.map((c) => [c.key, cellText(c.kind, r.cells[c.key] ?? null, t)])) })),
    footnotes: (table.footnoteKeys ?? []).map((k) => t(k)),
    cut,
  };
}

export async function exportReport(ctx: ReportCtx, caller: ReportCaller, req: ExportRequest): Promise<ExportFile> {
  // D2 / HANDOFF 9.4: no data is read before the user's explicit confirmation.
  if (req.action === 'export' && req.confirmed !== true) throw new AppError('REPORTS_EXPORT_NOT_CONFIRMED');

  const { key, table, params } = await buildTable(ctx, caller, req);
  const locale = await localeOf(ctx, req.acceptLanguage);
  const { t, locale: chosen } = translatorFor(locale, 'reports');
  const profile = await profileService.getProfile(ctx.client, req.tenancy, ctx.companyId);
  const now = new Date();
  const when = istStamp(now);
  const [user] = await getUserBasics([ctx.actor.userId]);
  const generated = user?.fullName ? t('header.generatedBy', { user: user.fullName, when }) : t('header.generatedOn', { when });

  const base = fileBaseName(key, table);
  let file: ExportFile;
  if (req.action === 'export' && req.format === 'xlsx') {
    const { period, filters } = subtitleLines(table, t);
    const periodLine = [period, ...filters].filter((x): x is string => Boolean(x)).join('   |   ');
    const pre = preambleText(table, t);
    const buffer = await writeReportWorkbook(sheetModel(table, t, [profile.name, t(table.titleKey), periodLine, ...pre.lines, ...pre.paragraphs, generated]));
    file = { body: buffer, contentType: XLSX_TYPE, filename: `${base}.xlsx`, disposition: 'attachment' };
  } else {
    const brand = await brandingService.getDocumentBrand(ctx.client, ctx.companyId);
    const model = pdfModel(table, t, {
      brand,
      locale: chosen,
      company: {
        name: profile.name,
        addressLines: [profile.addressLine1, profile.addressLine2, [profile.city, profile.pincode].filter(Boolean).join(' ')].filter((x): x is string => Boolean(x)),
        gstinLine: profile.gstin ? `${t('header.gstin')}: ${profile.gstin}` : null,
      },
      footerLeft: generated,
    });
    const { pdf } = await renderPdf(reportPdfHtml(model), {
      format: 'A4',
      landscape: table.orientation === 'landscape',
      margin: { top: '12mm', right: '10mm', bottom: '16mm', left: '10mm' },
      footerTemplate: reportPdfFooter(model),
      unavailableReason: 'REPORTS_PDF_UNAVAILABLE',
    });
    file = { body: pdf, contentType: 'application/pdf', filename: `${base}.pdf`, disposition: req.action === 'print' ? 'inline' : 'attachment' };
  }

  // D7: who exported what. Params and counts only, never report data. Inside the request transaction.
  await recordOn(
    ctx.client,
    {
      action: req.action === 'export' ? AUDIT_ACTIONS.REPORT_EXPORTED : AUDIT_ACTIONS.REPORT_PRINTED,
      scopeType: 'company',
      scopeId: ctx.companyId,
      companyId: ctx.companyId,
      entityType: 'report',
      entityId: key,
      summary: { key, format: req.action === 'print' ? 'pdf' : req.format, params, rows: dataRowCount(table) },
    },
    { userId: ctx.actor.userId, ip: ctx.actor.ip, requestId: ctx.actor.requestId },
  );
  return file;
}
