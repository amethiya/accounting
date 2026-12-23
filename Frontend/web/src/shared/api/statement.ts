import {
  applyBankRulesResult,
  bankRuleResponse,
  bankRulesResponse,
  bulkTxnResult,
  paginated,
  postPreview,
  postResult,
  previewBankRuleResult,
  saveBankRuleResult,
  statementPartyResponse,
  statementSummaryResponse,
  statementTxnListResponse,
  statementTxnResponse,
  statementUploadAccepted,
  statementUploadResponse,
  unpostResult,
} from '@books/shared';
import type {
  ApplyBankRulesResult,
  AssignTxnsBody,
  BankRuleResponse,
  BulkTxnResult,
  CreateMastersPartyBody,
  CreateStatementPartyBody,
  ListStatementPartiesQuery,
  ListStatementTxnsQuery,
  ListStatementUploadsQuery,
  MergeStatementPartyBody,
  Paginated,
  PostPreview,
  PostPreviewBody,
  PostResult,
  PostTxnsBody,
  PreviewBankRuleBody,
  PreviewBankRuleResult,
  RetryStatementUploadBody,
  SaveBankRuleBody,
  SaveBankRuleResult,
  StatementPartyResponse,
  StatementSide,
  StatementSummaryResponse,
  StatementTxnListResponse,
  StatementTxnResponse,
  StatementUploadAccepted,
  StatementUploadResponse,
  SubmitColumnMappingBody,
  UnassignTxnsBody,
  UnpostResult,
  UnpostTxnsBody,
  UpdateStatementPartyBody,
} from '@books/shared';
import type { z } from 'zod';

import { apiFetch } from './client.js';
import { companyKeyFor } from './masters.js';

/**
 * Typed calls for the Statement Engine (T-0402 ingest + T-0403 review). Shapes
 * are the shared Zod schemas' inferred types — the frontend never redeclares
 * one. Responses are contract-checked against those schemas in dev and test
 * builds only (the same convention as `masters.ts`).
 *
 * Money in every response is a decimal STRING and stays one: nothing here (or
 * anywhere downstream) turns it into a number.
 */

const CONTRACT_CHECK_ENABLED = import.meta.env.DEV;

function assertShape(path: string, schema: z.ZodTypeAny, data: unknown): void {
  if (!CONTRACT_CHECK_ENABLED) {
    return;
  }
  const result = schema.safeParse(data);
  if (!result.success) {
    throw new Error(`shared/api/statement.ts: response for ${path} did not match the shared schema — ${result.error.message}`);
  }
}

/** Booleans go out as the literal strings 'true' / 'false', which is what the server's query schemas accept. */
function buildQueryString(query: object): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') {
      continue;
    }
    params.set(key, String(value));
  }
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

async function get<T>(path: string, schema: z.ZodTypeAny): Promise<T> {
  const data = await apiFetch<T>(path);
  assertShape(`GET ${path}`, schema, data);
  return data;
}

async function send<T>(
  method: 'POST' | 'PATCH' | 'PUT' | 'DELETE',
  path: string,
  body: unknown,
  schema: z.ZodTypeAny,
  headers?: Record<string, string>,
): Promise<T> {
  const data = await apiFetch<T>(path, { method, body, ...(headers ? { headers } : {}) });
  assertShape(`${method} ${path}`, schema, data);
  return data;
}

// ------------------------------------------------------------------ uploads

export type StatementUploadsQuery = Partial<ListStatementUploadsQuery>;

export function listStatementUploads(query: StatementUploadsQuery = {}): Promise<Paginated<StatementUploadResponse>> {
  return get(`/statement/uploads${buildQueryString(query)}`, paginated(statementUploadResponse));
}

export function getStatementUpload(id: string): Promise<StatementUploadResponse> {
  return get(`/statement/uploads/${id}`, statementUploadResponse);
}

export interface UploadStatementInput {
  bankAccountId: string;
  /** PDF only. Sent once in the request body; never put in a URL or stored. */
  password?: string | undefined;
  file: File;
  /** Upload into this company instead of the open one: a firm sends files for many clients in one go (T-2622). */
  companyId?: string | undefined;
}

/** Multipart: the text fields are appended BEFORE the file, as the server reads the stream in order. */
export async function uploadStatement(input: UploadStatementInput): Promise<StatementUploadAccepted> {
  const form = new FormData();
  form.append('bankAccountId', input.bankAccountId);
  if (input.password) {
    form.append('password', input.password);
  }
  form.append('file', input.file);
  const accepted = await apiFetch<StatementUploadAccepted>('/statement/uploads', { method: 'POST', body: form, companyId: input.companyId });
  assertShape('POST /statement/uploads', statementUploadAccepted, accepted);
  return accepted;
}

export function submitStatementMapping(id: string, body: SubmitColumnMappingBody): Promise<StatementUploadAccepted> {
  return send('POST', `/statement/uploads/${id}/mapping`, body, statementUploadAccepted);
}

export function retryStatementUpload(id: string, body: RetryStatementUploadBody): Promise<StatementUploadAccepted> {
  return send('POST', `/statement/uploads/${id}/retry`, body, statementUploadAccepted);
}

export function discardStatementUpload(id: string): Promise<StatementUploadResponse> {
  return send('POST', `/statement/uploads/${id}/discard`, undefined, statementUploadResponse);
}

// ------------------------------------------------------------------ summary

export function getStatementSummary(bankAccountId?: string): Promise<StatementSummaryResponse> {
  return get(`/statement/summary${buildQueryString({ bankAccountId })}`, statementSummaryResponse);
}

// ---------------------------------------------------------------- txns

export type StatementTxnsQuery = Partial<ListStatementTxnsQuery>;

export function listStatementTxns(query: StatementTxnsQuery = {}): Promise<StatementTxnListResponse> {
  return get(`/statement/txns${buildQueryString(query)}`, statementTxnListResponse);
}

export function getStatementTxn(id: string): Promise<StatementTxnResponse> {
  return get(`/statement/txns/${id}`, statementTxnResponse);
}

export function assignStatementTxns(body: AssignTxnsBody): Promise<BulkTxnResult> {
  return send('POST', '/statement/txns/assign', body, bulkTxnResult);
}

export function unassignStatementTxns(body: UnassignTxnsBody): Promise<BulkTxnResult> {
  return send('POST', '/statement/txns/unassign', body, bulkTxnResult);
}

export function updateStatementTxnSide(id: string, side: StatementSide): Promise<StatementTxnResponse> {
  return send('PATCH', `/statement/txns/${id}`, { side }, statementTxnResponse);
}

export function clearStatementTxnDuplicate(id: string): Promise<StatementTxnResponse> {
  return send('POST', `/statement/txns/${id}/clear-duplicate`, undefined, statementTxnResponse);
}

// ---------------------------------------------------------------- posting (T-0803)

/** What posting this selection would do (`statement.approve`). Writes nothing. */
export function previewStatementPost(body: PostPreviewBody): Promise<PostPreview> {
  return send('POST', '/statement/txns/post/preview', body, postPreview);
}

/**
 * Posts the previewed selection. `body.expected` must be the preview's numbers and `selectionToken`
 * (HANDOFF §9.4); the same `idempotencyKey` is reused for a retry of one dialog's post.
 */
export function postStatementTxns(body: PostTxnsBody, idempotencyKey: string): Promise<PostResult> {
  return send('POST', '/statement/txns/post', body, postResult, { 'Idempotency-Key': idempotencyKey });
}

/** Voids the vouchers of posted rows (they keep their numbers) and makes the rows postable again. */
export function unpostStatementTxns(body: UnpostTxnsBody): Promise<UnpostResult> {
  return send('POST', '/statement/txns/unpost', body, unpostResult);
}

// ---------------------------------------------------------------- parties

export type StatementPartiesQuery = Partial<ListStatementPartiesQuery>;

export function listStatementParties(query: StatementPartiesQuery = {}): Promise<Paginated<StatementPartyResponse>> {
  return get(`/statement/parties${buildQueryString(query)}`, paginated(statementPartyResponse));
}

export function getStatementParty(id: string): Promise<StatementPartyResponse> {
  return get(`/statement/parties/${id}`, statementPartyResponse);
}

export function createStatementParty(body: CreateStatementPartyBody): Promise<StatementPartyResponse> {
  return send('POST', '/statement/parties', body, statementPartyResponse);
}

export function updateStatementParty(id: string, body: UpdateStatementPartyBody): Promise<StatementPartyResponse> {
  return send('PATCH', `/statement/parties/${id}`, body, statementPartyResponse);
}

export function mergeStatementParty(id: string, body: MergeStatementPartyBody): Promise<StatementPartyResponse> {
  return send('POST', `/statement/parties/${id}/merge`, body, statementPartyResponse);
}

export function createStatementMastersParty(id: string, body: CreateMastersPartyBody): Promise<StatementPartyResponse> {
  return send('POST', `/statement/parties/${id}/masters-party`, body, statementPartyResponse);
}

/** Settles a statement party to a ledger (Bank Charges, Cash); `null` unsettles it (T-0804 D5). */
export function settleStatementPartyLedger(id: string, ledgerId: string | null): Promise<StatementPartyResponse> {
  return send('PUT', `/statement/parties/${id}/ledger`, { ledgerId }, statementPartyResponse);
}

// ---------------------------------------------------------------- bank rules (T-5501)

export async function listBankRules(): Promise<BankRuleResponse[]> {
  return (await get<{ items: BankRuleResponse[] }>('/statement/rules', bankRulesResponse)).items;
}

/** Creates a rule, or changes the one named by `id`. */
export function saveBankRule(id: string | null, body: SaveBankRuleBody): Promise<SaveBankRuleResult> {
  return id === null ? send('POST', '/statement/rules', body, saveBankRuleResult) : send('PUT', `/statement/rules/${id}`, body, saveBankRuleResult);
}

/** Which waiting lines these words would catch. Writes nothing. */
export function previewBankRule(body: PreviewBankRuleBody): Promise<PreviewBankRuleResult> {
  return send('POST', '/statement/rules/preview', body, previewBankRuleResult);
}

export function applyBankRules(): Promise<ApplyBankRulesResult> {
  return send('POST', '/statement/rules/apply', undefined, applyBankRulesResult);
}

export function setBankRuleStatus(id: string, status: BankRuleResponse['status']): Promise<BankRuleResponse> {
  return send('PATCH', `/statement/rules/${id}`, { status }, bankRuleResponse);
}

export function removeBankRule(id: string): Promise<BankRuleResponse> {
  return send('DELETE', `/statement/rules/${id}`, undefined, bankRuleResponse);
}

// ------------------------------------------------------------------ keys

/**
 * Every key starts `['statement', companyKey]`. `QueryProvider` drops the whole
 * `['statement']` subtree on a company switch (HANDOFF §9.8), and the company
 * segment is defence in depth. Every statement mutation invalidates
 * `statementKeys.all` rather than a targeted list: one assign changes the
 * txn lists, party counts, upload counts and the summary at once.
 */
export const statementKeys = {
  all: (companyKey: string) => ['statement', companyKey] as const,
  uploads: (companyKey: string, query: StatementUploadsQuery) => ['statement', companyKey, 'uploads', query] as const,
  upload: (companyKey: string, id: string) => ['statement', companyKey, 'upload', id] as const,
  txns: (companyKey: string, query: StatementTxnsQuery) => ['statement', companyKey, 'txns', query] as const,
  txn: (companyKey: string, id: string) => ['statement', companyKey, 'txn', id] as const,
  parties: (companyKey: string, query: StatementPartiesQuery) => ['statement', companyKey, 'parties', query] as const,
  party: (companyKey: string, id: string) => ['statement', companyKey, 'party', id] as const,
  rules: (companyKey: string) => ['statement', companyKey, 'rules'] as const,
  rulePreview: (companyKey: string, body: PreviewBankRuleBody | null) => ['statement', companyKey, 'rule-preview', body] as const,
  postPreview: (companyKey: string, body: PostPreviewBody) => ['statement', companyKey, 'post-preview', body] as const,
  summary: (companyKey: string, bankAccountId?: string) =>
    ['statement', companyKey, 'summary', bankAccountId ?? 'all'] as const,
};

/**
 * `placeholderData` for paged statement lists: keeps the previous page on
 * screen while the next loads, but ONLY when it belongs to the same company.
 * Plain `keepPreviousData` would keep rendering the previous company's rows
 * after a switch (a mounted observer holds its last query even once
 * `QueryProvider` removes it from the cache) — HANDOFF §9.8, T-0411 AC 15.
 */
export function keepPreviousStatementData(companyKey: string) {
  return <T>(previousData: T | undefined, previousQuery: { queryKey: readonly unknown[] } | undefined): T | undefined =>
    previousQuery?.queryKey[1] === companyKey ? previousData : undefined;
}

export { companyKeyFor };
