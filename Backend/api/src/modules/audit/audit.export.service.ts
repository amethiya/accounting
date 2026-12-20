import type { AuditExportRequest } from '@books/shared';
import type { PoolClient } from 'pg';

import { diffOf } from './audit.diff.js';
import * as repo from './audit.repository.js';
import { actorsById, assertDateOrder, companyNamesFor, recordOn, scopedFilter } from './audit.service.js';
import { visibleSummary } from './audit.visibility.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import type { TenancyContext } from '../../common/context.js';
import { AppError } from '../../common/errors.js';
import { translatorFor } from '../../i18n/index.js';
import { CSV_BOM, csvCell, csvRow } from '../../lib/csv.js';
import { writeReportWorkbook, type ReportSheetModel } from '../../lib/excel.js';

/**
 * T-4702: the audit log as a CSV or Excel file. Not a registered report (D2): it reuses the report engine's
 * writers only, because the registry is company-scoped and the audit log is also read in platform, partner and
 * CA-firm scope. Rows pass through the same scope filter, RLS and `visibleSummary` as the list (D7).
 */

export const AUDIT_EXPORT_ROW_LIMIT = 50_000;
const PAGE = 2_000;
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export interface AuditExportFile {
  body: Buffer | string;
  contentType: string;
  filename: string;
  rows: number;
}

export interface AuditExportActor {
  userId: string;
  ip: string | undefined;
  requestId: string | undefined;
}

/** `dd-MM-yyyy HH:mm:ss` in Asia/Kolkata. */
function istStamp(date: Date): string {
  const iso = new Date(date.getTime() + IST_OFFSET_MS).toISOString();
  return `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)} ${iso.slice(11, 19)}`;
}

function localeOf(header: string | undefined): string {
  for (const part of (header ?? '').split(',')) {
    const primary = part.split(';')[0]?.trim().toLowerCase().split('-')[0];
    if (primary === 'en' || primary === 'hi') return primary;
  }
  return 'en';
}

function slug(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

const COLUMN_KEYS = ['occurredAt', 'userName', 'userEmail', 'action', 'entityType', 'entityId', 'company', 'scope', 'ip', 'requestId', 'changes'] as const;
type ColumnKey = (typeof COLUMN_KEYS)[number];

export async function exportAudit(
  client: PoolClient,
  tenancy: TenancyContext,
  actor: AuditExportActor,
  request: AuditExportRequest,
  acceptLanguage: string | undefined,
): Promise<AuditExportFile> {
  if (request.confirmed !== true) throw new AppError('AUDIT_EXPORT_NOT_CONFIRMED');
  assertDateOrder(request.filters.fromDate, request.filters.toDate);

  const filter = scopedFilter(request.filters, tenancy);
  const total = await repo.countAudit(client, filter);
  if (total > AUDIT_EXPORT_ROW_LIMIT) throw new AppError('AUDIT_EXPORT_TOO_LARGE', { rows: total, limit: AUDIT_EXPORT_ROW_LIMIT });

  const platform = tenancy.scopeType === 'platform';
  const { t } = translatorFor(localeOf(acceptLanguage), 'audit');
  const columns = COLUMN_KEYS.filter((key) => key !== 'company' || platform);

  const lines: Array<Record<ColumnKey, string>> = [];
  for (let offset = 0; offset < total; offset += PAGE) {
    const rows = await repo.fetchAuditPage(client, { ...filter, limit: PAGE, offset });
    if (rows.length === 0) break;
    const [actors, companyNames] = await Promise.all([actorsById(rows.map((r) => r.actorUserId)), companyNamesFor(client, tenancy, rows)]);
    for (const row of rows) {
      const { summary, detailsHidden } = visibleSummary(row, tenancy);
      const changeLines = diffOf(summary).map((d) =>
        d.valuesWithheld ? `${d.field}: ${t('changes.changed')}` : `${d.field}: ${d.from ?? ''} → ${d.to ?? ''}`,
      );
      if (detailsHidden) changeLines.unshift(t('changes.hidden'));
      const user = row.actorUserId ? actors.get(row.actorUserId) : undefined;
      lines.push({
        occurredAt: istStamp(row.occurredAt),
        userName: user?.name ?? '',
        userEmail: user?.email ?? '',
        action: row.action,
        entityType: row.entityType ?? '',
        entityId: row.entityId ?? '',
        company: row.companyId ? (companyNames.get(row.companyId) ?? row.companyId) : '',
        scope: row.scopeType,
        ip: row.actorIp ?? '',
        requestId: row.requestId ?? '',
        changes: changeLines.join('\n'),
      });
    }
  }

  const now = new Date();
  const range = `${request.filters.fromDate ?? 'all-dates'}_${request.filters.toDate ?? 'all-dates'}`;
  const scopeLabel = slug(tenancy.scopeType === 'company' && tenancy.companyId ? `company-${tenancy.companyId.slice(0, 8)}` : tenancy.scopeType);
  const stamp = istStamp(now).replace(/[^0-9]/g, '').replace(/^(\d{2})(\d{2})(\d{4})(\d{6})$/, '$3$2$1-$4');
  const base = `audit-log_${scopeLabel}_${range}_${stamp}`;

  let file: AuditExportFile;
  if (request.format === 'csv') {
    const body =
      CSV_BOM +
      csvRow(columns.map((c) => csvCell(t(`col.${c}`), { kind: 'text' }))) +
      lines.map((line) => csvRow(columns.map((c) => csvCell(line[c], { kind: 'text' })))).join('');
    file = { body, contentType: 'text/csv; charset=utf-8', filename: `${base}.csv`, rows: lines.length };
  } else {
    const applied = Object.entries(request.filters)
      .filter(([, v]) => v !== undefined)
      .map(([k, v]) => `${k}=${String(v)}`)
      .join(', ');
    const model: ReportSheetModel = {
      headerLines: [t('export.title'), t('export.filters', { filters: applied || t('export.noFilters') }), t('export.generatedAt', { at: istStamp(now) })],
      sheetName: t('export.sheetName'),
      sideHeader: '',
      columns: columns.map((c) => ({ key: c, label: t(`col.${c}`), kind: 'text' as const })),
      rows: lines.map((line) => ({ kind: 'data' as const, depth: 0, cells: line })),
      footnotes: [],
      textAmountNote: '',
    };
    file = { body: await writeReportWorkbook(model), contentType: XLSX_TYPE, filename: `${base}.xlsx`, rows: lines.length };
  }

  await recordOn(
    client,
    {
      action: AUDIT_ACTIONS.AUDIT_EXPORTED,
      scopeType: tenancy.scopeType,
      scopeId: tenancy.scopeId,
      companyId: tenancy.companyId,
      entityType: 'audit_log',
      summary: { format: request.format, rows: file.rows, filters: request.filters },
    },
    { userId: actor.userId, ip: actor.ip, requestId: actor.requestId },
  );
  return file;
}
