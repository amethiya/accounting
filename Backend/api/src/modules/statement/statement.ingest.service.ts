import {
  bankRuleMatcher,
  columnMapping as columnMappingSchema,
  ERROR_CODES,
  type ColumnMapping,
  type ExtractStatementResponse,
  type StatementMappingOrigin,
  type StatementWarning,
} from '@books/shared';
import { UnrecoverableError, type Job } from 'bullmq';
import { Decimal } from 'decimal.js';
import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';

import { checkRunningBalance } from './statement.balance.js';
import { MastersNameIndex, PartyResolver } from './statement.detection.js';
import { failureMessageFor } from './statement.messages.js';
import * as partiesRepo from './statement.parties.repository.js';
import { loadUsableRules } from './statement.rules.service.js';
import * as txnsRepo from './statement.txns.repository.js';
import { sourceKindFor, STATEMENT_UPLOAD_ENTITY, UploadNotVisibleError, type ParseStatementJobData } from './statement.types.js';
import * as uploadsRepo from './statement.uploads.repository.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { STATEMENT_LOW_CONFIDENCE } from '../../config/constants.js';
import { pool } from '../../db/client.js';
import { ParserRejectedError, extractStatement } from '../../lib/parser-client.js';
import { READ_BY_AI, readScannedStatement } from '../ai/ai.statement.js';
import { recordOn } from '../audit/audit.service.js';
import * as mastersService from '../masters/masters.service.js';
import { countStatementPages } from '../subscriptions/subscriptions.entitlements.js';
import { setSessionVars } from '../tenancy/tenancy.session.js';

/**
 * The statement ingest pipeline — called by the BullMQ worker ONLY (T-0402
 * *Worker*, HANDOFF §6.4, §9.15). Three phases: claim (Tx1), extract (no
 * transaction open — the parser call can take minutes), ingest (Tx2, one
 * transaction). The worker always runs in COMPANY scope, never platform scope.
 */

const CHUNK_LOG_PREFIX = '[parse-statement]';

/** Runs `fn` inside one company-scoped transaction on its own connection. */
async function withCompanyTx<T>(data: ParseStatementJobData, fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await setSessionVars(client, {
      userId: data.uploadedBy,
      scopeType: 'company',
      companyId: data.companyId,
      partnerId: null,
      caFirmId: null,
    });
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

function auditWorker(
  client: PoolClient,
  data: ParseStatementJobData,
  job: Job<ParseStatementJobData>,
  action: string,
  summary: Record<string, unknown>,
): Promise<void> {
  return recordOn(
    client,
    {
      action,
      scopeType: 'company',
      scopeId: data.companyId,
      companyId: data.companyId,
      entityType: STATEMENT_UPLOAD_ENTITY,
      entityId: data.uploadId,
      summary: { ...summary, via: 'worker' },
    },
    { userId: data.uploadedBy, ...(job.id !== undefined ? { requestId: job.id } : {}) },
  );
}

interface Claim {
  skip: boolean;
  bankAccountId: string;
  columnMapping: ColumnMapping | undefined;
  mappingOrigin: Exclude<StatementMappingOrigin, 'auto'> | undefined;
  rememberedMappingId: string | null;
  rememberedIgnored: boolean;
  /** T-0606: the remembered mapping was rejected and auto-detect succeeded without it. */
  rememberedMappingSkipped?: boolean;
}

/** Tx1: lock, verify the status, mark `processing`, and look up any remembered mapping. */
async function claim(job: Job<ParseStatementJobData>): Promise<Claim> {
  const data = job.data;
  return withCompanyTx(data, async (client) => {
    const upload = await uploadsRepo.lockUpload(client, data.companyId, data.uploadId);
    // Open question #31: the job is enqueued inside the upload request's own
    // transaction, so it can be picked up before that commits. T-0604 moved the
    // COMMIT ahead of the response, which narrows the gap but does not close it.
    // BullMQ's backoff (2s, 4s, 8s, ...) outlasts what is left, so "not visible"
    // stays retryable.
    if (!upload) {
      if (isLastAttempt(job)) {
        // Every attempt failed to see the row, so the upload request must have rolled back: nothing to write.
        console.error(`${CHUNK_LOG_PREFIX} upload ${data.uploadId} never became visible after ${job.attemptsMade + 1} attempts; giving up with nothing written.`);
      }
      throw new UploadNotVisibleError(data.uploadId);
    }
    if (upload.status !== 'queued' && upload.status !== 'processing') {
      return { skip: true, bankAccountId: upload.bankAccountId, columnMapping: undefined, mappingOrigin: undefined, rememberedMappingId: null, rememberedIgnored: false };
    }
    await uploadsRepo.markProcessing(client, data.companyId, data.uploadId);

    let columnMapping = data.columnMapping;
    let mappingOrigin = data.mappingOrigin;
    let rememberedMappingId: string | null = null;
    let rememberedIgnored = false;
    const kind = sourceKindFor(data.fileType);
    if (kind !== null && columnMapping === undefined) {
      const stored = await uploadsRepo.findColumnMapping(client, data.companyId, upload.bankAccountId, kind);
      if (stored) {
        // Validated on READ with the shared schema: a stored row that no
        // longer parses is ignored, with a warning (never trusted blindly).
        const parsed = columnMappingSchema.safeParse(stored.mapping);
        if (parsed.success) {
          columnMapping = parsed.data;
          mappingOrigin = 'remembered';
          rememberedMappingId = stored.id;
        } else {
          rememberedIgnored = true;
          console.warn(`${CHUNK_LOG_PREFIX} stored column mapping ${stored.id} failed validation and was ignored.`);
        }
      }
    }
    return { skip: false, bankAccountId: upload.bankAccountId, columnMapping, mappingOrigin, rememberedMappingId, rememberedIgnored };
  });
}

function isLastAttempt(job: Job<ParseStatementJobData>): boolean {
  return job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
}

export async function processUpload(job: Job<ParseStatementJobData>): Promise<void> {
  const data = job.data;

  const claimed = await claim(job);
  if (claimed.skip) return; // idempotent redelivery

  // ---- Extract: no transaction open.
  const extractWith = (columnMapping: ColumnMapping | undefined): Promise<ExtractStatementResponse> =>
    extractStatement({
      filePath: data.fileKey,
      fileType: data.fileType,
      ...(data.bankHint ? { bankHint: data.bankHint } : {}),
      ...(data.password !== undefined ? { password: data.password } : {}),
      ...(columnMapping !== undefined ? { columnMapping } : {}),
    });

  let extracted: ExtractStatementResponse;
  let ingestClaim: Claim = claimed;
  let rememberedMappingTried = false;
  try {
    try {
      extracted = await extractWith(claimed.columnMapping);
    } catch (first) {
      // T-0606: a remembered mapping the parser rejects is tried-then-dropped:
      // run once more with no mapping so auto-detect gets its chance. A mapping
      // the user just submitted (origin 'user') is never retried.
      if (
        first instanceof ParserRejectedError &&
        first.code === 'COLUMN_MAPPING_INVALID' &&
        claimed.mappingOrigin === 'remembered'
      ) {
        rememberedMappingTried = true;
        extracted = await extractWith(undefined);
        // Auto-detect won: ingest as 'auto' and leave the remembered row untouched.
        ingestClaim = {
          ...claimed,
          columnMapping: undefined,
          mappingOrigin: undefined,
          rememberedMappingId: null,
          rememberedMappingSkipped: true,
        };
      } else {
        // M57: a scan has no text to read. Where the customer agreed to AI, that reads it; otherwise the scan fails as before.
        const scanned = first instanceof ParserRejectedError && first.code === 'SCANNED_PDF_UNSUPPORTED' && data.password === undefined;
        const byAi = scanned ? await readScannedStatement(pool, { companyId: data.companyId, uploadId: data.uploadId, userId: data.uploadedBy, fileKey: data.fileKey }) : null;
        if (!byAi) throw first;
        extracted = byAi;
      }
    }
  } catch (error) {
    if (error instanceof ParserRejectedError) {
      if (error.code === 'COLUMN_MAPPING_REQUIRED' || error.code === 'COLUMN_MAPPING_INVALID') {
        // A remembered mapping that no longer fits is its own code, so the UI can tell the two meanings apart (T-0502 D8).
        // The message comes from the code, never from the parser's own English.
        // After the fallback, the failure is the second attempt's: it describes the headers actually found.
        const failureCode =
          rememberedMappingTried || (error.code === 'COLUMN_MAPPING_INVALID' && claimed.mappingOrigin === 'remembered')
            ? 'COLUMN_MAPPING_CHANGED'
            : error.code;
        await withCompanyTx(data, async (client) => {
          const updated = await uploadsRepo.markNeedsMapping(
            client,
            data.companyId,
            data.uploadId,
            failureCode,
            failureMessageFor(failureCode),
            error.details ?? null,
          );
          if (!updated) return; // no longer processing: a redelivery must not rewrite the upload
          await auditWorker(client, data, job, AUDIT_ACTIONS.STATEMENT_MAPPING_REQUIRED, {
            failureCode,
            sheets: error.details?.sheets.length ?? 0,
            ...(rememberedMappingTried ? { rememberedMappingTried: true } : {}),
          });
        });
        throw new UnrecoverableError(`Column mapping needed (${error.code}).`);
      }
      await failUpload(job, error.code);
      throw new UnrecoverableError(`Parser rejected the file (${error.code}).`);
    }
    if (error instanceof AppError && error.code === ERROR_CODES.PARSER_UNAVAILABLE) {
      if (isLastAttempt(job)) {
        await failUpload(job, 'PARSER_UNAVAILABLE');
      }
      throw error; // BullMQ retries, or finishes the job
    }
    // Anything else (an unexpected client error, not the parser's answer): retry,
    // and on the last attempt stop leaving the upload stuck in `processing`.
    if (isLastAttempt(job)) {
      await failUpload(job, 'INTERNAL');
    }
    throw error;
  }

  // ---- Ingest: one transaction.
  try {
    await withCompanyTx(data, (client) => ingest(client, job, extracted, ingestClaim));
  } catch (error) {
    console.error(`${CHUNK_LOG_PREFIX} ingest failed for upload ${data.uploadId}:`, error instanceof Error ? error.message : error);
    await failUpload(job, 'INTERNAL').catch((failError: unknown) => {
      console.error(`${CHUNK_LOG_PREFIX} could not mark upload ${data.uploadId} failed:`, failError);
    });
    throw new UnrecoverableError('Ingest failed.');
  }
}

/** Tx: `failed` + audit. Never carries the password. */
async function failUpload(job: Job<ParseStatementJobData>, failureCode: string): Promise<void> {
  const data = job.data;
  await withCompanyTx(data, async (client) => {
    const attempts = await uploadsRepo.markFailed(client, data.companyId, data.uploadId, failureCode, failureMessageFor(failureCode));
    if (attempts === null) return; // no longer processing (already parsed or discarded): leave it alone
    await auditWorker(client, data, job, AUDIT_ACTIONS.STATEMENT_PARSE_FAILED, { failureCode, attempts });
  });
}

function collapseWhitespace(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

/** Money is normalised to exactly two decimals so "100" and "100.00" fingerprint identically across file types. */
function money2(value: string | null): string | null {
  return value === null ? null : new Decimal(value).toFixed(2);
}

/** M2-D10b — includes the running balance, so it exists only when the balance is present. */
export function computeFingerprint(input: {
  bankAccountId: string;
  txnDate: string;
  debit: string | null;
  credit: string | null;
  runningBalance: string | null;
  narration: string;
  reference: string | null;
}): string | null {
  if (input.runningBalance === null) return null;
  const parts = [
    input.bankAccountId,
    input.txnDate,
    money2(input.debit) ?? '',
    money2(input.credit) ?? '',
    money2(input.runningBalance) ?? '',
    collapseWhitespace(input.narration).toUpperCase(),
    input.reference ?? '',
  ];
  return createHash('sha256').update(parts.join('|')).digest('hex');
}

function lastFourDigits(value: string | null): string | null {
  if (value === null) return null;
  const digits = value.replace(/\D/g, '');
  return digits.length >= 4 ? digits.slice(-4) : null;
}

async function ingest(
  client: PoolClient,
  job: Job<ParseStatementJobData>,
  extracted: ExtractStatementResponse,
  claimed: Claim,
): Promise<void> {
  const data = job.data;
  const { companyId, uploadId } = data;

  const locked = await uploadsRepo.lockUpload(client, companyId, uploadId);
  if (!locked || locked.status !== 'processing') {
    // Idempotent redelivery: another run already finished this upload. Not an error.
    return;
  }

  // One ingest at a time per company: the register (parties, aliases, links)
  // and the duplicate lookup are loaded once per job, so two concurrent jobs
  // for the same company must not interleave.
  await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`statement_ingest:${companyId}`]);

  const { rows, meta } = extracted;
  const bankAccountId = claimed.bankAccountId;

  // Running-balance check (flag, never correct).
  const balance = checkRunningBalance(
    rows.map((row) => ({ debit: row.debit, credit: row.credit, balance: row.balance })),
    meta.openingBalance,
    meta.closingBalance,
  );

  // Fingerprints and duplicate links.
  const fingerprints = rows.map((row) =>
    computeFingerprint({
      bankAccountId,
      txnDate: row.date,
      debit: row.debit,
      credit: row.credit,
      runningBalance: row.balance,
      narration: row.narration,
      reference: row.reference,
    }),
  );
  const duplicateOf = await txnsRepo.findDuplicateCandidates(
    client,
    companyId,
    bankAccountId,
    uploadId,
    [...new Set(fingerprints.filter((fp): fp is string => fp !== null))],
  );

  // Party detection: the register is loaded once per job.
  // Sequential on purpose: one pg client cannot run queries concurrently.
  const registerParties = await partiesRepo.listActiveRegisterParties(client, companyId);
  const registerAliases = await partiesRepo.listActiveAliases(client, companyId);
  const mastersParties = await mastersService.listPartyNamesForMatching(client, companyId);
  const resolver = new PartyResolver(registerParties, registerAliases);
  const mastersIndex = new MastersNameIndex(mastersParties);
  const linkedMastersIds = new Set(registerParties.map((party) => party.partyId).filter((id): id is string => id !== null));

  // T-5501: bank rules add matching lines against their party. Nothing is posted; a person still checks and posts.
  const ruleFor = bankRuleMatcher(await loadUsableRules(client, companyId));

  let newParties = 0;
  let autoLinked = 0;
  let duplicates = 0;
  let lowConfidence = 0;
  let filledByRule = 0;
  const lowThreshold = new Decimal(STATEMENT_LOW_CONFIDENCE);

  const txns: txnsRepo.NewTxn[] = [];
  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index]!;
    const resolution = resolver.resolve(row.counterpartyName, row.counterpartyVpa);

    let detectedPartyId: string | null = null;
    let detectionScore: string | null = null;
    if (resolution.kind === 'match') {
      detectedPartyId = resolution.statementPartyId;
      detectionScore = new Decimal(resolution.score).toFixed(4);
      if (resolution.newAlias) {
        await partiesRepo.insertAlias(client, {
          companyId,
          statementPartyId: resolution.statementPartyId,
          aliasKey: resolution.aliasKey,
          sampleRaw: resolution.sampleRaw,
          origin: 'detected',
        });
        resolver.addAlias(resolution.aliasKey, resolution.statementPartyId);
      }
    } else if (resolution.kind === 'create') {
      // Auto-link a NEW party only, and only on an exact normalised Masters
      // match that is unique and not already linked. VPA keys never link.
      let mastersId: string | null = null;
      if (!resolution.aliasKey.startsWith('vpa:')) {
        const candidate = mastersIndex.uniqueMatch(resolution.aliasKey);
        if (candidate !== null && !linkedMastersIds.has(candidate)) mastersId = candidate;
      }
      const id = await partiesRepo.insertRegisterParty(client, {
        companyId,
        name: resolution.displayName,
        nameKey: resolution.aliasKey,
        partyId: mastersId,
        origin: 'detected',
      });
      await partiesRepo.insertAlias(client, {
        companyId,
        statementPartyId: id,
        aliasKey: resolution.aliasKey,
        sampleRaw: resolution.sampleRaw,
        origin: 'detected',
      });
      resolver.addParty({ id, nameKey: resolution.aliasKey, partyId: mastersId });
      newParties += 1;
      if (mastersId !== null) {
        linkedMastersIds.add(mastersId);
        autoLinked += 1;
      }
      detectedPartyId = id;
      detectionScore = '1.0000';
    }

    const fingerprint = fingerprints[index]!;
    const duplicateOfTxnId = fingerprint === null ? null : (duplicateOf.get(fingerprint) ?? null);
    if (duplicateOfTxnId !== null) duplicates += 1;

    const partyRaw = row.counterpartyName ?? row.counterpartyVpa;
    const rule =
      duplicateOfTxnId === null
        ? ruleFor({ bankAccountId, narration: row.narration, reference: row.reference, partyRaw, debit: row.debit, credit: row.credit })
        : null;
    if (rule) filledByRule += 1;

    const confidence = new Decimal(row.confidence);
    if (confidence.lt(lowThreshold)) lowConfidence += 1;

    txns.push({
      uploadId,
      bankAccountId,
      seq: index + 1,
      page: row.page,
      sourceRow: row.sourceRow,
      txnDate: row.date,
      narration: row.narration,
      reference: row.reference,
      debit: row.debit,
      credit: row.credit,
      runningBalance: row.balance,
      confidence: confidence.toFixed(4),
      balanceMismatch: balance.mismatches[index] ?? false,
      channel: row.channel,
      detectedPartyRaw: partyRaw,
      detectedPartyVpa: row.counterpartyVpa,
      detectedPartyId,
      detectionScore,
      // Debit (money out) = purchase side; credit (money in) = sales side (PO-3).
      side: row.debit !== null ? 'purchase' : 'sales',
      duplicateOfTxnId,
      fingerprint,
      filledBy: rule ? { ruleId: rule.id, statementPartyId: rule.statementPartyId, userId: data.uploadedBy } : null,
    });
  }

  await txnsRepo.insertTxns(client, companyId, txns);

  // Warnings: the parser's, then the engine's.
  const warnings: StatementWarning[] = meta.warnings.map((message) => ({ source: 'parser', message }));
  const bankAccount = await mastersService.getBankAccount(client, companyId, bankAccountId);
  const detectedLast4 = lastFourDigits(meta.accountNumber);
  const accountLast4 = lastFourDigits(bankAccount.accountNumber);
  if (detectedLast4 !== null && accountLast4 !== null && detectedLast4 !== accountLast4) {
    warnings.push({
      source: 'engine',
      code: 'ACCOUNT_NUMBER_MISMATCH',
      params: { detectedLast4, accountLast4 },
      message: `The statement's account number ends in ${detectedLast4}, but the selected bank account ends in ${accountLast4}.`,
    });
  }
  if (meta.parserUsed === READ_BY_AI) {
    warnings.push({ source: 'engine', code: 'READ_BY_AI', message: 'This scan was read by AI. Compare the lines with the paper before you use them.' });
  }
  if (claimed.rememberedIgnored) {
    warnings.push({
      source: 'engine',
      code: 'REMEMBERED_MAPPING_IGNORED',
      message: 'A remembered column mapping could not be used and was ignored.',
    });
  }

  const dates = rows.map((row) => row.date).sort();
  const sourceKind = sourceKindFor(data.fileType);
  const appliedMapping = meta.appliedMapping;
  const mappingOrigin: StatementMappingOrigin | null =
    sourceKind === null ? null : (claimed.mappingOrigin ?? 'auto');

  // Reading the same file again with other columns is not billed twice against the plan.
  if (!(await uploadsRepo.wasReadBefore(client, companyId, uploadId))) await countStatementPages(client, companyId, meta.pageCount);

  await uploadsRepo.markParsed(client, companyId, uploadId, {
    parserUsed: meta.parserUsed,
    bankDetected: meta.bankDetected,
    accountNumberDetected: meta.accountNumber,
    pageCount: meta.pageCount,
    periodFrom: meta.periodFrom ?? dates[0] ?? null,
    periodTo: meta.periodTo ?? dates[dates.length - 1] ?? null,
    openingBalance: meta.openingBalance,
    closingBalance: meta.closingBalance,
    warnings,
    balanceCheck: balance.check,
    rowCount: rows.length,
    balanceMismatchCount: balance.mismatchCount,
    lowConfidenceCount: lowConfidence,
    duplicateCount: duplicates,
    columnMapping: sourceKind === null ? null : appliedMapping,
    columnMappingOrigin: mappingOrigin,
  });

  if (claimed.rememberedMappingId !== null) {
    await uploadsRepo.touchColumnMappingUsed(client, companyId, claimed.rememberedMappingId);
  }

  await auditWorker(client, data, job, AUDIT_ACTIONS.STATEMENT_PARSE_COMPLETED, {
    rowCount: rows.length,
    newParties,
    autoLinked,
    duplicates,
    lowConfidence,
    filledByRule,
    balanceCheck: balance.check,
    balanceMismatches: balance.mismatchCount,
    ...(claimed.rememberedMappingSkipped ? { rememberedMappingSkipped: true } : {}),
  });
}
