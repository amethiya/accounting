import {
  GSTIN_SHAPE_RE,
  GST_2B_SECTIONS,
  gst2bRowKey,
  isPeriodAllowed,
  normaliseDocNumber,
  type Gst2bImportErrorCode,
  type Gst2bSummary,
  type Gstr2bExtractedRow,
} from '@books/shared';
import { UnrecoverableError, type Job } from 'bullmq';
import { Decimal } from 'decimal.js';
import { readFile } from 'node:fs/promises';
import type { Pool, PoolClient } from 'pg';

import { Gst2bJsonInvalidError, readGstr2bJson, type JsonRow } from './gst.gstr2b.json-reader.js';
import * as repo from './gst.gstr2b.uploads.repository.js';
import { todayIst } from './gst.rules.service.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { pool } from '../../db/client.js';
import { enqueueGst2bImport, type Gst2bImportJobData } from '../../jobs/queues.js';
import { resolveStorageKey } from '../../lib/file-storage.js';
import { ParserRejectedError, extractGstr2b } from '../../lib/parser-client.js';
import { recordOn } from '../audit/audit.service.js';
import * as tenancyService from '../tenancy/tenancy.service.js';
import { setSessionVars } from '../tenancy/tenancy.session.js';

/**
 * T-1905 D2-D5: the GSTR-2B import pipeline, called by `jobs/workers/gst-2b-import.worker.ts` ONLY (HANDOFF 9.15).
 * Phases: claim (company-scoped transaction), read (NO transaction open: JSON in Node, Excel through the parser),
 * store (company-scoped transaction: checks, rows, single-active switch, audit). Logs carry ids, status, error codes
 * and timings only, never supplier names or document numbers.
 */

const LOG = '[gst-2b-import]';
const STALE_PROCESSING_MINUTES = 10;

async function withCompanyTx<T>(companyId: string, fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await setSessionVars(client, { userId: null, scopeType: 'company', companyId, partnerId: null, caFirmId: null });
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export type ImportRow = Omit<Gstr2bExtractedRow, 'sheetRow'>;

export interface RawImport {
  gstin: string | null;
  /** `MMYYYY` or null. */
  returnPeriod: string | null;
  rows: ImportRow[];
  skipped: Array<{ section: string; count: number }>;
  warnings: Array<{ code: string; detail: string }>;
}

/** An import that stops for a reason the file itself causes: never retried. */
export class ImportRefusal extends Error {
  constructor(readonly code: Gst2bImportErrorCode) {
    super(code);
    this.name = 'ImportRefusal';
  }
}

/** `MMYYYY` to `YYYY-MM`. */
const toMonth = (mmyyyy: string): string => `${mmyyyy.slice(2)}-${mmyyyy.slice(0, 2)}`;

const SECTION_RANK: Record<string, number> = { b2b: 0, cdnr: 0, b2ba: 1, cdnra: 1 };

/**
 * D5: bad supplier GSTINs dropped with a warning; rows with the same key within a file are summed and warned, except
 * that an amendment section row (b2ba/cdnra) replaces an original-section row of the same document (summing an
 * amendment onto its original would double the amounts).
 */
export function finaliseRows(rows: ImportRow[]): { rows: Array<{ row: ImportRow; rowKey: string; docNumberKey: string }>; warnings: Array<{ code: string; detail: string }> } {
  const warnings: Array<{ code: string; detail: string }> = [];
  const byKey = new Map<string, { row: ImportRow; rowKey: string; docNumberKey: string }>();
  let dropped = 0;
  let summed = 0;
  let replaced = 0;
  for (const original of rows) {
    const supplierGstin = original.supplierGstin.trim().toUpperCase();
    if (!GSTIN_SHAPE_RE.test(supplierGstin)) {
      dropped += 1;
      continue;
    }
    const row: ImportRow = { ...original, supplierGstin };
    const docNumberKey = normaliseDocNumber(row.docNumber);
    if (docNumberKey === '') {
      dropped += 1;
      continue;
    }
    const rowKey = gst2bRowKey(row);
    const existing = byKey.get(rowKey);
    if (!existing) {
      byKey.set(rowKey, { row, rowKey, docNumberKey });
      continue;
    }
    const a = SECTION_RANK[existing.row.section] ?? 0;
    const b = SECTION_RANK[row.section] ?? 0;
    if (a !== b) {
      replaced += 1;
      if (b > a) byKey.set(rowKey, { row, rowKey, docNumberKey });
      continue;
    }
    summed += 1;
    const add = (x: string, y: string): string => new Decimal(x).plus(y).toFixed(2);
    existing.row = {
      ...existing.row,
      invoiceValue: add(existing.row.invoiceValue, row.invoiceValue),
      taxable: add(existing.row.taxable, row.taxable),
      igst: add(existing.row.igst, row.igst),
      cgst: add(existing.row.cgst, row.cgst),
      sgst: add(existing.row.sgst, row.sgst),
      cess: add(existing.row.cess, row.cess),
    };
  }
  if (dropped > 0) warnings.push({ code: 'ROWS_DROPPED', detail: `${dropped} row(s) dropped: supplier GSTIN or document number not valid.` });
  if (summed > 0) warnings.push({ code: 'DUPLICATE_DOC_SUMMED', detail: `${summed} repeated document row(s) were added together.` });
  if (replaced > 0) warnings.push({ code: 'AMENDMENT_REPLACED_ORIGINAL', detail: `${replaced} document(s) appear as both original and amendment; the amendment is kept.` });
  return { rows: [...byKey.values()], warnings };
}

export function buildSummary(
  rows: Array<{ row: ImportRow }>,
  skipped: Array<{ section: string; count: number }>,
  warnings: Array<{ code: string; detail: string }>,
): Gst2bSummary {
  const bySection = GST_2B_SECTIONS.map((section) => {
    const own = rows.filter((r) => r.row.section === section);
    const sum = (pick: (r: ImportRow) => string): string => own.reduce((acc, r) => acc.plus(pick(r.row)), new Decimal(0)).toFixed(2);
    return { section, count: own.length, taxable: sum((r) => r.taxable), igst: sum((r) => r.igst), cgst: sum((r) => r.cgst), sgst: sum((r) => r.sgst), cess: sum((r) => r.cess) };
  }).filter((s) => s.count > 0);
  return { bySection, skipped, warnings };
}

// -------------------------------------------------------------------- reading

async function readUpload(upload: repo.UploadRow): Promise<RawImport> {
  if (upload.sourceFormat === 'json') {
    let text: string;
    try {
      text = await readFile(resolveStorageKey(upload.storageKey), 'utf8');
      if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    } catch (error) {
      // A file missing from storage is not the user's mistake and not retryable.
      console.error(`${LOG} upload ${upload.id}: file unreadable: ${error instanceof Error ? error.name : 'error'}`);
      throw new ImportRefusal('GST_2B_JSON_INVALID');
    }
    try {
      const read = readGstr2bJson(text);
      return { gstin: read.gstin, returnPeriod: read.returnPeriod, rows: read.rows as JsonRow[], skipped: read.skipped, warnings: read.warnings };
    } catch (error) {
      if (error instanceof Gst2bJsonInvalidError) throw new ImportRefusal('GST_2B_JSON_INVALID');
      throw error;
    }
  }
  const response = await extractGstr2b({ filePath: upload.storageKey, fileType: 'xlsx' });
  return {
    gstin: response.meta.gstin ? response.meta.gstin.toUpperCase() : null,
    returnPeriod: response.meta.returnPeriod,
    rows: response.rows.map(({ sheetRow: _sheetRow, ...rest }) => rest),
    skipped: [],
    // Skipped sheets (Read me, summary, ISD) are normal in a portal workbook and not worth a warning.
    warnings: response.meta.warnings.map((w) => ({ code: `PARSER_${w.code}`, detail: `${w.sheet}${w.row ? ` row ${w.row}` : ''}` })),
  };
}

// ------------------------------------------------------------------- pipeline

const isLastAttempt = (job: Job<Gst2bImportJobData>): boolean => job.attemptsMade + 1 >= (job.opts.attempts ?? 1);

async function fail(data: Gst2bImportJobData, code: Gst2bImportErrorCode, warnings: Array<{ code: string; detail: string }> = []): Promise<void> {
  await withCompanyTx(data.companyId, async (client) => {
    const upload = await repo.findUpload(client, data.companyId, data.uploadId, true);
    if (!upload || upload.discardedAt !== null) return;
    await repo.markFailed(client, data.companyId, data.uploadId, code, { bySection: [], skipped: [], warnings });
    await auditImport(client, data.companyId, upload.uploadedBy, data.uploadId, { period: upload.period, rowCount: 0, status: 'failed', errorCode: code });
  });
}

async function auditImport(client: PoolClient, companyId: string, userId: string, uploadId: string, summary: Record<string, unknown>): Promise<void> {
  await recordOn(
    client,
    { action: AUDIT_ACTIONS.GST_2B_IMPORTED, scopeType: 'company', scopeId: companyId, companyId, entityType: 'gst_2b_upload', entityId: uploadId, summary },
    { userId },
  );
}

/** Store phase: checks (D3), rows, single-active switch (D4), audit (D7), one transaction. */
async function store(data: Gst2bImportJobData, raw: RawImport): Promise<'stored' | 'skipped'> {
  return withCompanyTx(data.companyId, async (client) => {
    const upload = await repo.findUpload(client, data.companyId, data.uploadId, true);
    if (!upload || upload.discardedAt !== null || upload.status !== 'processing') return 'skipped';

    const profile = await tenancyService.getCompanyTaxProfile(client, data.companyId);
    if (!raw.gstin || !profile.gstin || raw.gstin.trim().toUpperCase() !== profile.gstin.trim().toUpperCase()) throw new ImportRefusal('GST_2B_GSTIN_MISMATCH');
    if (!raw.returnPeriod) throw new ImportRefusal('GST_2B_PERIOD_MISSING');
    const period = toMonth(raw.returnPeriod);
    if (!isPeriodAllowed(period, todayIst())) throw new ImportRefusal('GST_2B_PERIOD_INVALID');

    const { rows, warnings } = finaliseRows(raw.rows);
    const allWarnings = [...raw.warnings, ...warnings];
    const suppliers = new Set(rows.map((r) => r.row.supplierGstin));

    await repo.lockPeriod(client, data.companyId, period);
    await repo.supersedeActive(client, data.companyId, period, data.uploadId);
    await repo.insertRows(
      client,
      data.companyId,
      data.uploadId,
      rows.map(({ row, rowKey, docNumberKey }) => ({
        rowKey,
        section: row.section,
        docType: row.docType,
        supplierGstin: row.supplierGstin,
        supplierName: row.supplierName,
        docNumber: row.docNumber,
        docNumberKey,
        docDate: row.docDate,
        originalDocNumber: row.originalDocNumber,
        originalDocDate: row.originalDocDate,
        placeOfSupply: row.placeOfSupply,
        reverseCharge: row.reverseCharge,
        itcAvailable: row.itcAvailable,
        itcUnavailableReason: row.itcUnavailableReason,
        invoiceType: row.invoiceType,
        invoiceValue: row.invoiceValue,
        taxable: row.taxable,
        igst: row.igst,
        cgst: row.cgst,
        sgst: row.sgst,
        cess: row.cess,
        supplierPeriod: row.supplierPeriod,
        supplierFilingDate: row.supplierFilingDate,
      })),
    );
    await repo.markReady(client, data.companyId, data.uploadId, {
      period,
      rowCount: rows.length,
      supplierCount: suppliers.size,
      summary: buildSummary(rows, raw.skipped, allWarnings),
    });
    await auditImport(client, data.companyId, upload.uploadedBy, data.uploadId, { period, rowCount: rows.length, status: 'ready' });
    return 'stored';
  });
}

export async function processUpload(job: Job<Gst2bImportJobData>): Promise<void> {
  const data = job.data;
  const started = Date.now();

  // 1. Claim.
  const claimed = await withCompanyTx(data.companyId, async (client) => {
    const row = await repo.findUpload(client, data.companyId, data.uploadId, true);
    if (!row || row.discardedAt !== null || (row.status !== 'queued' && row.status !== 'processing')) return null;
    await repo.markProcessing(client, data.companyId, data.uploadId);
    return row;
  });
  if (!claimed) {
    console.warn(`${LOG} upload ${data.uploadId}: nothing to do (discarded or already finished).`);
    return;
  }

  // 2. Read: no transaction open.
  let raw: RawImport;
  try {
    raw = await readUpload(claimed);
  } catch (error) {
    if (error instanceof ImportRefusal) {
      await fail(data, error.code);
      console.warn(`${LOG} upload ${data.uploadId}: failed ${error.code} after ${Date.now() - started} ms.`);
      throw new UnrecoverableError(error.code);
    }
    if (error instanceof ParserRejectedError) {
      await fail(data, 'GST_2B_PARSER_FAILED', [{ code: `PARSER_${error.code}`, detail: '' }]);
      console.warn(`${LOG} upload ${data.uploadId}: failed GST_2B_PARSER_FAILED (parser ${error.code}) after ${Date.now() - started} ms.`);
      throw new UnrecoverableError(`Parser rejected the file (${error.code}).`);
    }
    if (isLastAttempt(job)) {
      const detail = error instanceof AppError ? error.reason : 'PARSER_UNAVAILABLE';
      await fail(data, 'GST_2B_PARSER_FAILED', [{ code: detail, detail: '' }]).catch((e: unknown) =>
        console.error(`${LOG} upload ${data.uploadId}: could not mark failed: ${e instanceof Error ? e.name : 'error'}`),
      );
      console.warn(`${LOG} upload ${data.uploadId}: failed GST_2B_PARSER_FAILED after the last attempt.`);
    }
    // Parser unreachable or unexpected: retried by the queue.
    throw error instanceof AppError ? new Error(`Parser unavailable (${error.reason}).`) : error;
  }

  // 3. Store.
  try {
    const outcome = await store(data, raw);
    console.warn(`${LOG} upload ${data.uploadId}: ${outcome === 'stored' ? 'imported' : 'skipped (discarded meanwhile)'} in ${Date.now() - started} ms.`);
  } catch (error) {
    if (error instanceof ImportRefusal) {
      await fail(data, error.code);
      console.warn(`${LOG} upload ${data.uploadId}: failed ${error.code} after ${Date.now() - started} ms.`);
      throw new UnrecoverableError(error.code);
    }
    console.error(`${LOG} upload ${data.uploadId}: could not store the rows: ${error instanceof Error ? error.name : 'error'}`);
    if (isLastAttempt(job)) await fail(data, claimed.sourceFormat === 'xlsx' ? 'GST_2B_PARSER_FAILED' : 'GST_2B_JSON_INVALID').catch(() => undefined);
    throw error;
  }
}

/**
 * At worker start-up, queue every live upload that is `queued`, or `processing` for more than 10 minutes. A
 * platform-scope read of ids only; each job then runs company-scoped. The job id makes a repeat enqueue a no-op.
 */
export async function sweepPending(db: Pool = pool): Promise<number> {
  const client = await db.connect();
  let pending: Awaited<ReturnType<typeof repo.listPending>>;
  try {
    await client.query('BEGIN');
    await tenancyService.openJobPlatformSession(client);
    pending = await repo.listPending(client, STALE_PROCESSING_MINUTES);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
  for (const p of pending) await enqueueGst2bImport({ companyId: p.companyId, uploadId: p.id }, p.attempts);
  return pending.length;
}
