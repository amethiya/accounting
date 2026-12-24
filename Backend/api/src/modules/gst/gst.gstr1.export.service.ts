import { isGstr1ExportFormat, periodRange, type Gstr1ExportFormat, type Gstr1ExportQuery } from '@books/shared';

import { toOfflineSheets } from './gst.gstr1.offline-excel.js';
import { toOfflineJson } from './gst.gstr1.offline-json.js';
import { buildWorkingPaperSheets } from './gst.gstr1.working-paper.js';
import { buildGstr1Working } from './gst.gstr1.working.js';
import { computeChecks } from './gst.readiness.service.js';
import { todayIst } from './gst.rules.service.js';
import { assertGstRegistered, assertValidPeriod } from './gst.settings.service.js';
import type { GstCtx } from './gst.types.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { writeTemplateWorkbook } from '../../lib/excel.js';
import { recordOn } from '../audit/audit.service.js';
import * as brandingService from '../branding/branding.service.js';

/**
 * T-1903 - GSTR-1 file exports. One `buildGstr1Working` pass feeds all three formats. The guard order is fixed so that no
 * data is read before the user's explicit confirmation (HANDOFF section 9.4). Readiness errors never block an export;
 * their count travels in a header. Exactly one audit row per file produced, written in the request transaction.
 */

export interface Gstr1ExportFile {
  body: Buffer | string;
  contentType: string;
  filename: string;
  readinessErrors: number;
}

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const TEXT_AMOUNT_NOTE = "Some amounts exceed Excel's exact-number range and are shown as text.";

/** `MMYYYY` for a month, `YYYY-Qn` for a quarter (D6). */
function periodToken(period: string): string {
  const range = periodRange(period);
  return range.kind === 'month' ? range.fp : period;
}

/** `05-09-2026 14:30` in IST. */
function istStamp(date: Date): string {
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(date);
  const get = (t: string): string => p.find((x) => x.type === t)?.value ?? '';
  return `${get('day')}-${get('month')}-${get('year')} ${get('hour')}:${get('minute')}`;
}

export async function exportGstr1(ctx: GstCtx, query: Gstr1ExportQuery): Promise<Gstr1ExportFile> {
  if (query.confirmed !== 'true') throw new AppError('GST_EXPORT_NOT_CONFIRMED');
  if (!isGstr1ExportFormat(query.format)) throw new AppError('GST_EXPORT_FORMAT_UNKNOWN');
  const format: Gstr1ExportFormat = query.format;
  assertValidPeriod(query.period);
  const company = await assertGstRegistered(ctx);

  const { source, working } = await buildGstr1Working(ctx, query.period);
  const checks = computeChecks(source, working);
  const readinessErrors = checks.filter((c) => c.severity === 'error').reduce((n, c) => n + c.count, 0);
  const { input, settings } = source;
  const token = periodToken(query.period);

  let file: Omit<Gstr1ExportFile, 'readinessErrors'>;
  if (format === 'json') {
    // The version is the offline-tool version in force when the file is made, not at the period end.
    const schemaVersion = input.ruleAsOf('gstr1_offline_schema_version', todayIst());
    file = {
      body: toOfflineJson(working, { gstin: company.gstin, schemaVersion, hsnSplit: working.hsnSplit }),
      contentType: 'application/json; charset=utf-8',
      filename: `GSTR1_${company.gstin}_${token}.json`,
    };
  } else if (format === 'offline_xlsx') {
    file = {
      body: await writeTemplateWorkbook(toOfflineSheets(working), { textAmountNote: TEXT_AMOUNT_NOTE }),
      contentType: XLSX_TYPE,
      filename: `GSTR1_${company.gstin}_${token}.xlsx`,
    };
  } else {
    const brand = await brandingService.getDocumentBrand(ctx.client, ctx.companyId);
    const asOf = input.range.to;
    const minKey = settings.aatoBand === 'above_5cr' ? 'hsn_min_digits_above_5cr' : 'hsn_min_digits_upto_5cr';
    const sheets = buildWorkingPaperSheets({
      working,
      checks,
      company: { name: company.name, gstin: company.gstin },
      brandName: brand.name,
      generatedAtIst: istStamp(new Date()),
      settings,
      rules: {
        b2clThreshold: input.ruleAsOf('b2cl_invoice_threshold', asOf),
        creditNoteDeadline: input.ruleAsOf('credit_note_deadline', asOf),
        hsnMinDigits: Number(input.ruleAsOf(minKey, asOf)),
        schemaVersion: input.ruleAsOf('gstr1_offline_schema_version', todayIst()),
      },
    });
    file = { body: await writeTemplateWorkbook(sheets, { textAmountNote: TEXT_AMOUNT_NOTE }), contentType: XLSX_TYPE, filename: `GSTR1_working_${company.gstin}_${token}.xlsx` };
  }

  const documentCount = working.sections.filter((s) => ['b2b', 'b2cl', 'b2cs', 'cdnr', 'cdnur', 'exp'].includes(s.section)).reduce((n, s) => n + s.documentCount, 0);
  await recordOn(
    ctx.client,
    {
      action: AUDIT_ACTIONS.GST_RETURN_EXPORTED,
      scopeType: 'company',
      scopeId: ctx.companyId,
      companyId: ctx.companyId,
      entityType: 'gst_return',
      entityId: ctx.companyId,
      summary: { returnType: 'gstr1', period: query.period, format, documentCount, errorChecks: readinessErrors },
    },
    ctx.actor,
  );

  return { ...file, readinessErrors };
}
