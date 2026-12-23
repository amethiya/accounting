import type { PoolClient } from 'pg';

import type { ApprovalStep, ReviewHead, ReviewItemRow } from './review.types.js';

/**
 * T-1001 — SQL only; no business rules (HANDOFF §3.1). Every statement is
 * scoped by `company_id` (HANDOFF §9.8) on top of RLS. Only the `review`
 * module touches these tables.
 */

export interface ItemDbRow {
  id: string;
  company_id: string;
  document_type: string;
  document_id: string;
  module: string;
  state: ReviewItemRow['state'];
  version: number;
  policy: ReviewItemRow['policy'];
  policy_source: ReviewItemRow['policySource'];
  route: ReviewItemRow['route'];
  ca_firm_id: string | null;
  route_fallback: boolean;
  submission_count: number;
  created_by: string;
  submitted_by: string | null;
  submitted_at: Date | null;
  review_started_at: Date | null;
  review_started_by: string | null;
  decided_by: string | null;
  decided_at: Date | null;
  state_changed_at: Date;
  description: string | null;
  counterparty_name: string | null;
  document_date: string;
  amount: string;
  document_number: string | null;
  voucher_id: string | null;
  voucher_number: string | null;
  warning_codes: string[];
  comment_count: number;
  internal_comment_count: number;
  approval_rule_name: string | null;
  approval_chain: ApprovalStep[];
  approvals_done: number;
  approval_user_ids: string[];
}

export const ITEM_COLUMNS = `id, company_id, document_type, document_id, module, state, version, policy, policy_source, route, ca_firm_id,
  route_fallback, submission_count, created_by, submitted_by, submitted_at, review_started_at, review_started_by, decided_by,
  decided_at, state_changed_at, description, counterparty_name, document_date::text AS document_date, amount::text AS amount,
  document_number, voucher_id, voucher_number, warning_codes, comment_count, internal_comment_count,
  approval_rule_name, approval_chain, approvals_done, approval_user_ids`;

const iso = (d: Date | null): string | null => (d ? d.toISOString() : null);

export function toItem(r: ItemDbRow): ReviewItemRow {
  return {
    id: r.id,
    companyId: r.company_id,
    documentType: r.document_type,
    documentId: r.document_id,
    module: r.module,
    state: r.state,
    version: r.version,
    policy: r.policy,
    policySource: r.policy_source,
    route: r.route,
    caFirmId: r.ca_firm_id,
    routeFallback: r.route_fallback,
    submissionCount: r.submission_count,
    createdBy: r.created_by,
    submittedBy: r.submitted_by,
    submittedAt: iso(r.submitted_at),
    reviewStartedAt: iso(r.review_started_at),
    reviewStartedBy: r.review_started_by,
    decidedBy: r.decided_by,
    decidedAt: iso(r.decided_at),
    stateChangedAt: r.state_changed_at.toISOString(),
    description: r.description,
    counterpartyName: r.counterparty_name,
    documentDate: r.document_date,
    amount: r.amount,
    documentNumber: r.document_number,
    voucherId: r.voucher_id,
    voucherNumber: r.voucher_number,
    warningCodes: r.warning_codes,
    commentCount: r.comment_count,
    internalCommentCount: r.internal_comment_count,
    approvalRuleName: r.approval_rule_name,
    approvalChain: r.approval_chain,
    approvalsDone: r.approvals_done,
    approvalUserIds: r.approval_user_ids,
  };
}

/** D11: the first lock in the order. Serialises two first submits of one document (no item row yet). */
export async function lockDocument(client: PoolClient, companyId: string, documentType: string, documentId: string): Promise<void> {
  await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`review:${companyId}:${documentType}:${documentId}`]);
}

export async function findById(client: PoolClient, companyId: string, id: string, lock = false): Promise<ReviewItemRow | null> {
  const { rows } = await client.query<ItemDbRow>(
    `SELECT ${ITEM_COLUMNS} FROM review_items WHERE company_id = $1 AND id = $2 ${lock ? 'FOR UPDATE' : ''}`,
    [companyId, id],
  );
  return rows[0] ? toItem(rows[0]) : null;
}

export async function findByDocument(
  client: PoolClient,
  companyId: string,
  documentType: string,
  documentId: string,
  lock = false,
): Promise<ReviewItemRow | null> {
  const { rows } = await client.query<ItemDbRow>(
    `SELECT ${ITEM_COLUMNS} FROM review_items WHERE company_id = $1 AND document_type = $2 AND document_id = $3 ${lock ? 'FOR UPDATE' : ''}`,
    [companyId, documentType, documentId],
  );
  return rows[0] ? toItem(rows[0]) : null;
}

/** One batched lookup for a page of documents (no N+1). Returns only documents that have an item. */
export async function findHeads(client: PoolClient, companyId: string, documentType: string, documentIds: string[]): Promise<Map<string, ReviewHead>> {
  const out = new Map<string, ReviewHead>();
  if (documentIds.length === 0) return out;
  const { rows } = await client.query<{ id: string; document_id: string; state: ReviewHead['state']; version: number }>(
    `SELECT id, document_id, state, version FROM review_items
      WHERE company_id = $1 AND document_type = $2 AND document_id = ANY($3::uuid[])`,
    [companyId, documentType, documentIds],
  );
  for (const r of rows) out.set(r.document_id, { itemId: r.id, state: r.state, version: r.version });
  return out;
}

/** T-1302: the ids of a type's documents whose review item is in `state` (a list filter for the owning module). */
export async function findDocumentIdsByState(client: PoolClient, companyId: string, documentType: string, state: string): Promise<string[]> {
  const { rows } = await client.query<{ document_id: string }>(
    `SELECT document_id FROM review_items WHERE company_id = $1 AND document_type = $2 AND state = $3`,
    [companyId, documentType, state],
  );
  return rows.map((r) => r.document_id);
}

export interface InsertItemInput {
  companyId: string;
  documentType: string;
  documentId: string;
  module: string;
  policy: ReviewItemRow['policy'];
  policySource: ReviewItemRow['policySource'];
  route: ReviewItemRow['route'];
  caFirmId: string | null;
  routeFallback: boolean;
  createdBy: string;
  submittedBy: string;
  description: string | null;
  counterpartyName: string | null;
  documentDate: string;
  amount: string;
  documentNumber: string | null;
  warningCodes: string[];
  approvalRuleName: string | null;
  approvalChain: ApprovalStep[];
}

export async function insertItem(client: PoolClient, i: InsertItemInput): Promise<ReviewItemRow> {
  const { rows } = await client.query<ItemDbRow>(
    `INSERT INTO review_items
       (company_id, document_type, document_id, module, state, version, policy, policy_source, route, ca_firm_id, route_fallback,
        submission_count, created_by, submitted_by, submitted_at, description, counterparty_name, document_date, amount,
        document_number, warning_codes, approval_rule_name, approval_chain)
     VALUES ($1,$2,$3,$4,'submitted',1,$5,$6,$7,$8,$9,1,$10,$11,now(),$12,$13,$14,$15,$16,$17,$18,$19)
     RETURNING ${ITEM_COLUMNS}`,
    [
      i.companyId,
      i.documentType,
      i.documentId,
      i.module,
      i.policy,
      i.policySource,
      i.route,
      i.caFirmId,
      i.routeFallback,
      i.createdBy,
      i.submittedBy,
      i.description,
      i.counterpartyName,
      i.documentDate,
      i.amount,
      i.documentNumber,
      i.warningCodes,
      i.approvalRuleName,
      JSON.stringify(i.approvalChain),
    ],
  );
  return toItem(rows[0]!);
}

/** A resubmit (from draft or returned): re-captures routing, clears review and decision, refreshes the summary. */
export async function resubmitItem(client: PoolClient, companyId: string, id: string, i: InsertItemInput): Promise<ReviewItemRow> {
  const { rows } = await client.query<ItemDbRow>(
    `UPDATE review_items SET
        state = 'submitted', version = version + 1, policy = $3, policy_source = $4, route = $5, ca_firm_id = $6, route_fallback = $7,
        submission_count = submission_count + 1, submitted_by = $8, submitted_at = now(),
        review_started_at = NULL, review_started_by = NULL, decided_by = NULL, decided_at = NULL,
        state_changed_at = now(), updated_at = now(), description = $9, counterparty_name = $10, document_date = $11, amount = $12,
        document_number = $13, warning_codes = $14,
        approval_rule_name = $15, approval_chain = $16, approvals_done = 0, approval_user_ids = '{}'
      WHERE company_id = $1 AND id = $2
      RETURNING ${ITEM_COLUMNS}`,
    [
      companyId,
      id,
      i.policy,
      i.policySource,
      i.route,
      i.caFirmId,
      i.routeFallback,
      i.submittedBy,
      i.description,
      i.counterpartyName,
      i.documentDate,
      i.amount,
      i.documentNumber,
      i.warningCodes,
      i.approvalRuleName,
      JSON.stringify(i.approvalChain),
    ],
  );
  return toItem(rows[0]!);
}

export interface ItemPatch {
  state?: ReviewItemRow['state'];
  bumpVersion?: boolean;
  /** Sets `review_started_*` when it is still null. */
  startReviewBy?: string;
  decidedBy?: string | null;
  decide?: boolean;
  voucherId?: string | null;
  voucherNumber?: string | null;
  documentNumber?: string | null;
  description?: string | null;
  counterpartyName?: string | null;
  documentDate?: string;
  amount?: string;
  warningCodes?: string[];
  addSharedComment?: boolean;
  /** M20: replaces the chain and restarts it (a reviewer changed the content). */
  restartChain?: { approvalRuleName: string | null; approvalChain: ApprovalStep[] };
  /** M20: one more level given by `userId`. */
  giveLevel?: { userId: string; approvalChain: ApprovalStep[] };
}

/** One UPDATE for a transition or an edit. Always bumps `updated_at`; `state_changed_at` moves with the state. */
export async function patchItem(client: PoolClient, companyId: string, id: string, p: ItemPatch): Promise<ReviewItemRow> {
  const sets: string[] = ['updated_at = now()'];
  const values: unknown[] = [companyId, id];
  const add = (column: string, value: unknown): void => {
    values.push(value);
    sets.push(`${column} = $${values.length}`);
  };
  if (p.state !== undefined) {
    add('state', p.state);
    sets.push('state_changed_at = now()');
  }
  if (p.bumpVersion) sets.push('version = version + 1');
  if (p.startReviewBy !== undefined) {
    values.push(p.startReviewBy);
    sets.push(`review_started_by = COALESCE(review_started_by, $${values.length})`);
    sets.push('review_started_at = COALESCE(review_started_at, now())');
  }
  if (p.decide) {
    add('decided_by', p.decidedBy ?? null);
    sets.push('decided_at = now()');
  }
  if (p.voucherId !== undefined) add('voucher_id', p.voucherId);
  if (p.voucherNumber !== undefined) add('voucher_number', p.voucherNumber);
  if (p.documentNumber !== undefined) add('document_number', p.documentNumber);
  if (p.description !== undefined) add('description', p.description);
  if (p.counterpartyName !== undefined) add('counterparty_name', p.counterpartyName);
  if (p.documentDate !== undefined) add('document_date', p.documentDate);
  if (p.amount !== undefined) add('amount', p.amount);
  if (p.warningCodes !== undefined) add('warning_codes', p.warningCodes);
  if (p.restartChain) {
    add('approval_rule_name', p.restartChain.approvalRuleName);
    add('approval_chain', JSON.stringify(p.restartChain.approvalChain));
    sets.push('approvals_done = 0', `approval_user_ids = '{}'`);
  }
  if (p.giveLevel) {
    add('approval_chain', JSON.stringify(p.giveLevel.approvalChain));
    values.push(p.giveLevel.userId);
    sets.push('approvals_done = approvals_done + 1', `approval_user_ids = approval_user_ids || $${values.length}::uuid`);
  }
  if (p.addSharedComment) sets.push('comment_count = comment_count + 1');
  const { rows } = await client.query<ItemDbRow>(
    `UPDATE review_items SET ${sets.join(', ')} WHERE company_id = $1 AND id = $2 RETURNING ${ITEM_COLUMNS}`,
    values,
  );
  return toItem(rows[0]!);
}

export async function nextSeq(client: PoolClient, companyId: string, itemId: string): Promise<number> {
  const { rows } = await client.query<{ seq: number }>(
    'SELECT COALESCE(max(seq), 0) + 1 AS seq FROM review_events WHERE company_id = $1 AND review_item_id = $2',
    [companyId, itemId],
  );
  return rows[0]!.seq;
}

export interface InsertEventInput {
  companyId: string;
  itemId: string;
  kind: string;
  fromState: string | null;
  toState: string;
  itemVersion: number;
  actorId: string;
  actorViaType: string;
  actorViaId: string | null;
  commentId?: string | null;
  snapshot?: unknown;
  beforeSnapshot?: unknown;
  details?: Record<string, unknown>;
}

export async function insertEvent(client: PoolClient, e: InsertEventInput): Promise<void> {
  const seq = await nextSeq(client, e.companyId, e.itemId);
  await client.query(
    `INSERT INTO review_events
       (company_id, review_item_id, seq, kind, from_state, to_state, item_version, actor_id, actor_via_type, actor_via_id,
        comment_id, snapshot, before_snapshot, details)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
    [
      e.companyId,
      e.itemId,
      seq,
      e.kind,
      e.fromState,
      e.toState,
      e.itemVersion,
      e.actorId,
      e.actorViaType,
      e.actorViaId,
      e.commentId ?? null,
      e.snapshot === undefined ? null : JSON.stringify(e.snapshot),
      e.beforeSnapshot === undefined ? null : JSON.stringify(e.beforeSnapshot),
      JSON.stringify(e.details ?? {}),
    ],
  );
}

export async function insertComment(
  client: PoolClient,
  c: { companyId: string; itemId: string; kind: 'comment' | 'rejection'; body: string; authorId: string; viaType: string; viaId: string | null },
): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO review_comments (company_id, review_item_id, kind, visibility, body, author_id, author_via_type, author_via_id)
     VALUES ($1,$2,$3,'shared',$4,$5,$6,$7) RETURNING id`,
    [c.companyId, c.itemId, c.kind, c.body, c.authorId, c.viaType, c.viaId],
  );
  return rows[0]!.id;
}

// ---------------------------------------------------------------- T-1003 reads

export interface ItemListFilter {
  modules: string[];
  /** T-1605 D6: document types readable as the caller's own (created or submitted by `ownUserId`), besides `modules`. */
  ownTypes?: string[];
  ownUserId?: string;
  states?: string[];
  documentTypes?: string[];
  submittedBy?: string;
  createdBy?: string;
  search?: string;
  dateFrom?: string;
  dateTo?: string;
  /** `awaiting=me`: SQL form of "canApprove would be true" for a submitted item. */
  awaiting?: { userId: string; approveModules: string[]; viaType: 'company' | 'ca_firm'; viaId: string | null; managingFirmId: string | null; roleIds: string[]; isOwner: boolean };
}

/**
 * M20: SQL form of `mayGive` (approvals service) over a `review_items` row or alias. An owner stands in for a level
 * unless a later level names a role they hold: that one is theirs, and nobody approves twice.
 */
export const levelIsMine = (t: string, isOwner: string, roleIds: string, userId: string): string =>
  `(${t}.approval_chain = '[]'::jsonb OR (NOT (${userId}::uuid = ANY(${t}.approval_user_ids)) AND (
     (${t}.approval_chain->(${t}.approvals_done::int)->>'roleId')::uuid = ANY(${roleIds}::uuid[])
     OR (${isOwner}::boolean AND NOT EXISTS (
       SELECT 1 FROM jsonb_array_elements(${t}.approval_chain) WITH ORDINALITY AS later(step, n)
        WHERE later.n > ${t}.approvals_done + 1 AND (later.step->>'roleId')::uuid = ANY(${roleIds}::uuid[]))))))`;

export type ItemSortColumn = 'submitted_at' | 'document_date' | 'amount' | 'state_changed_at';

function itemWhere(companyId: string, f: ItemListFilter): { sql: string; values: unknown[] } {
  const values: unknown[] = [companyId];
  const clauses: string[] = ['company_id = $1'];
  const add = (sql: (n: number) => string, value: unknown): void => {
    values.push(value);
    clauses.push(sql(values.length));
  };
  if (f.ownTypes?.length && f.ownUserId) {
    values.push(f.modules, f.ownTypes, f.ownUserId);
    const n = values.length;
    clauses.push(`(module = ANY($${n - 2}::text[]) OR (document_type = ANY($${n - 1}::text[]) AND (created_by = $${n} OR submitted_by = $${n})))`);
  } else {
    add((n) => `module = ANY($${n}::text[])`, f.modules);
  }
  if (f.states?.length) add((n) => `state = ANY($${n}::review_state[])`, f.states);
  if (f.documentTypes?.length) add((n) => `document_type = ANY($${n}::text[])`, f.documentTypes);
  if (f.submittedBy) add((n) => `submitted_by = $${n}`, f.submittedBy);
  if (f.createdBy) add((n) => `created_by = $${n}`, f.createdBy);
  if (f.dateFrom) add((n) => `document_date >= $${n}::date`, f.dateFrom);
  if (f.dateTo) add((n) => `document_date <= $${n}::date`, f.dateTo);
  if (f.search) {
    const needle = `%${f.search.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    add(
      (n) => `(description ILIKE $${n} OR counterparty_name ILIKE $${n} OR document_number ILIKE $${n} OR voucher_number ILIKE $${n})`,
      needle,
    );
  }
  const a = f.awaiting;
  if (a) {
    clauses.push(`state = 'submitted'`);
    add((n) => `module = ANY($${n}::text[])`, a.approveModules);
    add((n) => `submitted_by <> $${n}`, a.userId);
    add((n) => `created_by <> $${n}`, a.userId);
    // A practice item held by the company's managing firm is reviewed only by that firm (T-1001 D5); everything else is open.
    if (a.managingFirmId) {
      values.push(a.managingFirmId);
      const m = `$${values.length}`;
      if (a.viaType === 'ca_firm' && a.viaId) {
        values.push(a.viaId);
        clauses.push(`NOT (route = 'practice' AND ca_firm_id = ${m} AND ca_firm_id <> $${values.length})`);
      } else {
        clauses.push(`NOT (route = 'practice' AND ca_firm_id = ${m})`);
      }
    }
    // M20: the waiting level is mine to give. A practice chain lapses with the engagement (pendingStep in the approvals service).
    values.push(a.managingFirmId, a.isOwner, a.roleIds, a.userId);
    const n = values.length;
    clauses.push(`((route = 'practice' AND ca_firm_id IS DISTINCT FROM $${n - 3}::uuid) OR ${levelIsMine('review_items', `$${n - 2}`, `$${n - 1}`, `$${n}`)})`);
  }
  return { sql: clauses.join(' AND '), values };
}

export async function listItems(
  client: PoolClient,
  companyId: string,
  filter: ItemListFilter,
  sort: { column: ItemSortColumn; dir: 'asc' | 'desc' },
  page: number,
  pageSize: number,
): Promise<{ rows: ReviewItemRow[]; total: number }> {
  const { sql, values } = itemWhere(companyId, filter);
  const count = await client.query<{ n: string }>(`SELECT count(*)::text AS n FROM review_items WHERE ${sql}`, values);
  const total = Number(count.rows[0]!.n);
  const dir = sort.dir === 'asc' ? 'ASC' : 'DESC';
  const { rows } = await client.query<ItemDbRow>(
    `SELECT ${ITEM_COLUMNS} FROM review_items WHERE ${sql}
      ORDER BY review_items.${sort.column} ${dir} NULLS LAST, review_items.id ${dir}
      LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
    [...values, pageSize, (page - 1) * pageSize],
  );
  return { rows: rows.map(toItem), total };
}

export interface ActorVia {
  itemId: string;
  seq: number;
  kind: string;
  actorId: string;
  viaType: string;
  viaId: string | null;
}

/** The acting identity of the transitions that name a person on an item (no snapshots). */
export async function listActorEvents(client: PoolClient, companyId: string, itemIds: string[]): Promise<ActorVia[]> {
  if (itemIds.length === 0) return [];
  const { rows } = await client.query<{ review_item_id: string; seq: number; kind: string; actor_id: string; actor_via_type: string; actor_via_id: string | null }>(
    `SELECT review_item_id, seq, kind, actor_id, actor_via_type, actor_via_id FROM review_events
      WHERE company_id = $1 AND review_item_id = ANY($2::uuid[])
        AND kind IN ('submitted','review_started','reviewer_edited','approved','returned')
      ORDER BY review_item_id, seq`,
    [companyId, itemIds],
  );
  return rows.map((r) => ({ itemId: r.review_item_id, seq: r.seq, kind: r.kind, actorId: r.actor_id, viaType: r.actor_via_type, viaId: r.actor_via_id }));
}

export interface EventRow {
  seq: number;
  kind: string;
  fromState: string | null;
  toState: string;
  itemVersion: number;
  actorId: string;
  viaType: string;
  viaId: string | null;
  at: string;
  commentId: string | null;
  details: Record<string, unknown>;
  hasSnapshot: boolean;
}

interface EventDbRow {
  seq: number;
  kind: string;
  from_state: string | null;
  to_state: string;
  item_version: number;
  actor_id: string;
  actor_via_type: string;
  actor_via_id: string | null;
  created_at: Date;
  comment_id: string | null;
  details: Record<string, unknown>;
  has_snapshot: boolean;
}

/** The timeline without snapshots (D8). */
export async function listEvents(client: PoolClient, companyId: string, itemId: string): Promise<EventRow[]> {
  const { rows } = await client.query<EventDbRow>(
    `SELECT seq, kind, from_state, to_state, item_version, actor_id, actor_via_type, actor_via_id, created_at, comment_id, details,
            (snapshot IS NOT NULL OR before_snapshot IS NOT NULL) AS has_snapshot
       FROM review_events WHERE company_id = $1 AND review_item_id = $2 ORDER BY seq`,
    [companyId, itemId],
  );
  return rows.map((r) => ({
    seq: r.seq,
    kind: r.kind,
    fromState: r.from_state,
    toState: r.to_state,
    itemVersion: r.item_version,
    actorId: r.actor_id,
    viaType: r.actor_via_type,
    viaId: r.actor_via_id,
    at: r.created_at.toISOString(),
    commentId: r.comment_id,
    details: r.details,
    hasSnapshot: r.has_snapshot,
  }));
}

export async function findEventSnapshots(
  client: PoolClient,
  companyId: string,
  itemId: string,
  seq: number,
): Promise<{ snapshot: unknown; beforeSnapshot: unknown } | null> {
  const { rows } = await client.query<{ snapshot: unknown; before_snapshot: unknown }>(
    'SELECT snapshot, before_snapshot FROM review_events WHERE company_id = $1 AND review_item_id = $2 AND seq = $3',
    [companyId, itemId, seq],
  );
  return rows[0] ? { snapshot: rows[0].snapshot, beforeSnapshot: rows[0].before_snapshot } : null;
}

/** The newest `submitted` snapshots of an item, newest first (for the "since last submission" diff). */
export async function listSubmittedSnapshots(client: PoolClient, companyId: string, itemId: string, limit: number): Promise<unknown[]> {
  const { rows } = await client.query<{ snapshot: unknown }>(
    `SELECT snapshot FROM review_events WHERE company_id = $1 AND review_item_id = $2 AND kind = 'submitted' AND snapshot IS NOT NULL
      ORDER BY seq DESC LIMIT $3`,
    [companyId, itemId, limit],
  );
  return rows.map((r) => r.snapshot);
}

/** The newest snapshot of any kind, for an item whose document is gone (discarded draft). */
export async function findLatestSnapshot(client: PoolClient, companyId: string, itemId: string): Promise<unknown | null> {
  const { rows } = await client.query<{ snapshot: unknown }>(
    `SELECT snapshot FROM review_events WHERE company_id = $1 AND review_item_id = $2 AND snapshot IS NOT NULL ORDER BY seq DESC LIMIT 1`,
    [companyId, itemId],
  );
  return rows[0]?.snapshot ?? null;
}

export interface CommentRow {
  id: string;
  parentId: string | null;
  kind: 'comment' | 'rejection';
  visibility: 'shared' | 'internal';
  body: string;
  authorId: string;
  viaType: string;
  viaId: string | null;
  at: string;
}

interface CommentDbRow {
  id: string;
  parent_id: string | null;
  kind: 'comment' | 'rejection';
  visibility: 'shared' | 'internal';
  body: string;
  author_id: string;
  author_via_type: string;
  author_via_id: string | null;
  created_at: Date;
}

const COMMENT_COLUMNS = 'id, parent_id, kind, visibility, body, author_id, author_via_type, author_via_id, created_at';

const toComment = (r: CommentDbRow): CommentRow => ({
  id: r.id,
  parentId: r.parent_id,
  kind: r.kind,
  visibility: r.visibility,
  body: r.body,
  authorId: r.author_id,
  viaType: r.author_via_type,
  viaId: r.author_via_id,
  at: r.created_at.toISOString(),
});

/** Oldest first. `includeInternal` is decided by the service, never by the client. */
export async function listComments(client: PoolClient, companyId: string, itemId: string, includeInternal: boolean): Promise<CommentRow[]> {
  const { rows } = await client.query<CommentDbRow>(
    `SELECT ${COMMENT_COLUMNS} FROM review_comments
      WHERE company_id = $1 AND review_item_id = $2 ${includeInternal ? '' : `AND visibility = 'shared'`}
      ORDER BY created_at, id`,
    [companyId, itemId],
  );
  return rows.map(toComment);
}

export async function findComment(client: PoolClient, companyId: string, itemId: string, id: string): Promise<CommentRow | null> {
  const { rows } = await client.query<CommentDbRow>(
    `SELECT ${COMMENT_COLUMNS} FROM review_comments WHERE company_id = $1 AND review_item_id = $2 AND id = $3`,
    [companyId, itemId, id],
  );
  return rows[0] ? toComment(rows[0]) : null;
}

export async function insertUserComment(
  client: PoolClient,
  c: {
    companyId: string;
    itemId: string;
    parentId: string | null;
    visibility: 'shared' | 'internal';
    body: string;
    authorId: string;
    viaType: string;
    viaId: string | null;
  },
): Promise<CommentRow> {
  const { rows } = await client.query<CommentDbRow>(
    `INSERT INTO review_comments (company_id, review_item_id, parent_id, kind, visibility, body, author_id, author_via_type, author_via_id)
     VALUES ($1,$2,$3,'comment',$4,$5,$6,$7,$8) RETURNING ${COMMENT_COLUMNS}`,
    [c.companyId, c.itemId, c.parentId, c.visibility, c.body, c.authorId, c.viaType, c.viaId],
  );
  return toComment(rows[0]!);
}

/** Comments are not content: counters move, version and state do not. */
export async function bumpCommentCount(client: PoolClient, companyId: string, itemId: string, visibility: 'shared' | 'internal'): Promise<void> {
  const column = visibility === 'shared' ? 'comment_count' : 'internal_comment_count';
  await client.query(`UPDATE review_items SET ${column} = ${column} + 1, updated_at = now() WHERE company_id = $1 AND id = $2`, [companyId, itemId]);
}

// ------------------------------------------------------------ T-1004 bulk

export interface BulkProbeRow {
  id: string;
  documentType: string;
  documentId: string;
  amount: string;
}

/** The listed items that exist in this company, in ascending id order (the lock order, T-1001 D11). */
export async function findBulkProbes(client: PoolClient, companyId: string, ids: string[]): Promise<BulkProbeRow[]> {
  const { rows } = await client.query<{ id: string; document_type: string; document_id: string; amount: string }>(
    `SELECT id, document_type, document_id, amount::text AS amount FROM review_items
      WHERE company_id = $1 AND id = ANY($2::uuid[]) ORDER BY id`,
    [companyId, ids],
  );
  return rows.map((r) => ({ id: r.id, documentType: r.document_type, documentId: r.document_id, amount: r.amount }));
}

export interface BulkRunRow {
  id: string;
  requestHash: string;
  createdBy: string;
  result: unknown;
}

export async function findBulkRunByKey(client: PoolClient, companyId: string, key: string): Promise<BulkRunRow | null> {
  const { rows } = await client.query<{ id: string; request_hash: string; created_by: string; result: unknown }>(
    `SELECT id, request_hash, created_by, result FROM review_bulk_runs WHERE company_id = $1 AND idempotency_key = $2`,
    [companyId, key],
  );
  const r = rows[0];
  return r ? { id: r.id, requestHash: r.request_hash, createdBy: r.created_by, result: r.result } : null;
}

export async function insertBulkRun(
  client: PoolClient,
  i: { companyId: string; key: string; requestHash: string; itemCount: number; approvedCount: number; result: unknown; createdBy: string },
): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO review_bulk_runs (company_id, idempotency_key, request_hash, item_count, approved_count, result, created_by)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7) RETURNING id`,
    [i.companyId, i.key, i.requestHash, i.itemCount, i.approvedCount, JSON.stringify(i.result), i.createdBy],
  );
  return rows[0]!.id;
}

// ------------------------------------------------------------ T-1804 home reads

/** The items of `filter` that have at least one reviewer edit (batch lookup, never per row). */
export async function findReviewerEdited(client: PoolClient, companyId: string, itemIds: string[]): Promise<Set<string>> {
  if (itemIds.length === 0) return new Set();
  const { rows } = await client.query<{ review_item_id: string }>(
    `SELECT DISTINCT review_item_id FROM review_events
      WHERE company_id = $1 AND review_item_id = ANY($2::uuid[]) AND kind = 'reviewer_edited'`,
    [companyId, itemIds],
  );
  return new Set(rows.map((r) => r.review_item_id));
}

export interface SubmissionCounts {
  returned: number;
  waiting: number;
  postedLast30: number;
}

/** Counts of the filtered items by the three home buckets. `filter` is the visibility and `submittedBy` filter. */
export async function countSubmissions(client: PoolClient, companyId: string, filter: ItemListFilter): Promise<SubmissionCounts> {
  const { sql, values } = itemWhere(companyId, filter);
  const { rows } = await client.query<{ returned: number; waiting: number; posted: number }>(
    `SELECT count(*) FILTER (WHERE state = 'returned')::int AS returned,
            count(*) FILTER (WHERE state = 'submitted')::int AS waiting,
            count(*) FILTER (WHERE state IN ('approved','posted') AND decided_at >= now() - interval '30 days')::int AS posted
       FROM review_items WHERE ${sql}`,
    values,
  );
  const r = rows[0]!;
  return { returned: r.returned, waiting: r.waiting, postedLast30: r.posted };
}

/** The newest shared rejection comment of each item (the returned note). */
export async function latestRejectionNotes(client: PoolClient, companyId: string, itemIds: string[]): Promise<Map<string, string>> {
  if (itemIds.length === 0) return new Map();
  const { rows } = await client.query<{ review_item_id: string; body: string }>(
    `SELECT DISTINCT ON (review_item_id) review_item_id, body FROM review_comments
      WHERE company_id = $1 AND review_item_id = ANY($2::uuid[]) AND kind = 'rejection' AND visibility = 'shared'
      ORDER BY review_item_id, created_at DESC, id DESC`,
    [companyId, itemIds],
  );
  return new Map(rows.map((r) => [r.review_item_id, r.body]));
}

export interface SharedEventRow {
  kind: string;
  at: string;
  actorId: string;
  viaType: string;
  viaId: string | null;
  itemId: string;
  documentType: string;
  documentId: string;
  label: string;
}

/**
 * Review events of kinds returned, approved, reviewer_edited and voided in the last `days` days, newest first, on items
 * the `filter` admits (module view or own). `otherSide` keeps only events acted from the other side of the viewer:
 * a client viewer sees events acted via a firm, a practice viewer sees events acted via the company.
 */
export async function recentSharedEvents(
  client: PoolClient,
  companyId: string,
  filter: ItemListFilter,
  viewerSide: 'client' | 'practice',
  days: number,
  limit: number,
): Promise<SharedEventRow[]> {
  const { sql, values } = itemWhere(companyId, filter);
  values.push(days, limit);
  const d = `$${values.length - 1}`;
  const l = `$${values.length}`;
  const side = viewerSide === 'client' ? `e.actor_via_type <> 'company'` : `e.actor_via_type = 'company'`;
  const { rows } = await client.query<{
    kind: string;
    created_at: Date;
    actor_id: string;
    actor_via_type: string;
    actor_via_id: string | null;
    item_id: string;
    document_type: string;
    document_id: string;
    label: string;
  }>(
    `SELECT e.kind, e.created_at, e.actor_id, e.actor_via_type, e.actor_via_id, i.id AS item_id, i.document_type, i.document_id,
            COALESCE(i.document_number, i.voucher_number, i.description, i.document_type) AS label
       FROM review_events e
       JOIN review_items i ON i.company_id = e.company_id AND i.id = e.review_item_id
      WHERE e.company_id = $1 AND e.kind IN ('returned','approved','reviewer_edited','voided')
        AND e.created_at >= now() - (${d}::int * interval '1 day') AND ${side}
        AND e.review_item_id IN (SELECT id FROM review_items WHERE ${sql})
      ORDER BY e.created_at DESC, e.id DESC LIMIT ${l}`,
    values,
  );
  return rows.map((r) => ({
    kind: r.kind,
    at: r.created_at.toISOString(),
    actorId: r.actor_id,
    viaType: r.actor_via_type,
    viaId: r.actor_via_id,
    itemId: r.item_id,
    documentType: r.document_type,
    documentId: r.document_id,
    label: r.label.slice(0, 200),
  }));
}
