import {
  ERROR_CODES,
  type CreateMastersPartyBody,
  type CreateStatementPartyBody,
  type ListStatementPartiesQuery,
  type SettleLedgerBody,
  type StatementLinkChoice,
  type MergeStatementPartyBody,
  type Paginated,
  type StatementPartyResponse,
  type UpdateStatementPartyBody,
} from '@books/shared';
import type { PoolClient } from 'pg';

import { normalisePartyKey } from './statement.detection.js';
import { isUniqueViolation } from './statement.errors.js';
import * as partiesRepo from './statement.parties.repository.js';
import * as rulesRepo from './statement.rules.repository.js';
import * as txnsRepo from './statement.txns.repository.js';
import type { Actor } from './statement.types.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { recordOn } from '../audit/audit.service.js';
import * as mastersService from '../masters/masters.service.js';

/**
 * The statement-party register: list, detail, create, rename, link, merge and
 * the Masters link/create of M2-D16 (T-0403). All business rules live here.
 * Masters is reached ONLY through `mastersService` (HANDOFF §3.1, §9.12).
 */

const ENTITY = 'statement_party';
const ALIAS_SAMPLE_LIMIT = 20;

const PARTY_SORT: Record<string, 'name' | 'unassigned_count' | 'assigned_count'> = {
  name: 'name',
  unassignedCount: 'unassigned_count',
  assignedCount: 'assigned_count',
};

function audit(
  client: PoolClient,
  companyId: string,
  actor: Actor,
  action: string,
  entityId: string,
  summary: Record<string, unknown>,
): Promise<void> {
  return recordOn(client, { action, scopeType: 'company', scopeId: companyId, companyId, entityType: ENTITY, entityId, summary }, actor);
}

function toResponse(
  row: partiesRepo.PartyListRow,
  extras: { aliases?: string[]; mastersMatches?: StatementPartyResponse['mastersMatches'] } = {},
): StatementPartyResponse {
  return {
    id: row.id,
    name: row.name,
    origin: row.origin,
    status: row.status,
    mergedIntoId: row.mergedIntoId,
    linkedParty:
      row.partyId !== null && row.linkedName !== null && row.linkedType !== null
        ? { id: row.partyId, name: row.linkedName, partyType: row.linkedType }
        : null,
    linkSource: row.linkSource,
    linkedLedger:
      row.ledgerId !== null && row.linkedLedgerName !== null
        ? { id: row.ledgerId, name: row.linkedLedgerName, groupName: row.linkedLedgerGroupName ?? '' }
        : null,
    mastersMatches: extras.mastersMatches ?? [],
    sidesPresent: { purchase: row.hasPurchase, sales: row.hasSales },
    aliases: extras.aliases ?? [],
    unassignedCount: row.unassignedCount,
    assignedCount: row.assignedCount,
    purchaseTotal: row.purchaseTotal,
    salesTotal: row.salesTotal,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

// -------------------------------------------------------------------- reads

export async function listParties(
  client: PoolClient,
  companyId: string,
  query: ListStatementPartiesQuery,
): Promise<Paginated<StatementPartyResponse>> {
  let sortColumn: 'name' | 'unassigned_count' | 'assigned_count' = 'name';
  let sortDir: 'asc' | 'desc' = 'asc';
  if (query.sort) {
    const [field, dir] = query.sort.split(':');
    const column = field ? PARTY_SORT[field] : undefined;
    if (!column || (dir !== 'asc' && dir !== 'desc')) {
      throw new AppError(
        'REQUEST_SORT_FIELD_INVALID',
        { field: query.sort, allowed: Object.keys(PARTY_SORT).join(', ') },
        { fieldIssues: { sort: [{ code: 'OPTION_INVALID' }] } },
      );
    }
    sortColumn = column;
    sortDir = dir;
  }
  const { rows, total } = await partiesRepo.listPartiesWithCounts(client, {
    companyId,
    status: query.status,
    page: query.page,
    pageSize: query.pageSize,
    sortColumn,
    sortDir,
    ...(query.search !== undefined ? { search: query.search } : {}),
    ...(query.hasUnassigned !== undefined ? { hasUnassigned: query.hasUnassigned } : {}),
    ...(query.hasAssigned !== undefined ? { hasAssigned: query.hasAssigned } : {}),
    ...(query.linked !== undefined ? { linked: query.linked } : {}),
  });
  return {
    data: rows.map((row) => toResponse(row)),
    page: query.page,
    pageSize: query.pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
  };
}

/** Active Masters parties whose normalised name or legal name equals the key (through the masters service only). */
async function findMastersMatches(
  client: PoolClient,
  companyId: string,
  nameKey: string,
): Promise<StatementPartyResponse['mastersMatches']> {
  if (nameKey.startsWith('vpa:')) return [];
  const candidates = await mastersService.listPartyNamesForMatching(client, companyId);
  const ids = candidates
    .filter((candidate) => [candidate.name, candidate.legalName].some((label) => label !== null && normalisePartyKey(label) === nameKey))
    .map((candidate) => candidate.id);
  const matches: StatementPartyResponse['mastersMatches'] = [];
  for (const id of ids) {
    const party = await mastersService.getParty(client, companyId, id);
    matches.push({ id: party.id, name: party.name, partyType: party.partyType });
  }
  return matches;
}

async function detail(client: PoolClient, companyId: string, id: string): Promise<StatementPartyResponse> {
  const row = await partiesRepo.findPartyWithCounts(client, companyId, id);
  if (!row) throw new AppError('STATEMENT_PARTY_NOT_FOUND');
  const aliases = await partiesRepo.listAliasSamples(client, companyId, id, ALIAS_SAMPLE_LIMIT);
  const mastersMatches = row.partyId === null && row.ledgerId === null && row.status === 'active' ? await findMastersMatches(client, companyId, row.nameKey) : [];
  return toResponse(row, { aliases, mastersMatches });
}

export async function getParty(client: PoolClient, companyId: string, id: string): Promise<StatementPartyResponse> {
  return detail(client, companyId, id);
}

// ------------------------------------------------------------ name handling

/**
 * Party create, rename and merge run under the SAME per-company lock the
 * ingest worker takes (statement.ingest.service.ts), inside the request
 * transaction: otherwise a manual create/rename can collide with a running
 * ingest on the unique name_key/alias_key indexes (failing the upload), and a
 * merge committing mid-ingest can leave new rows detected as the merged party.
 * Always taken BEFORE any row lock, the same order the ingest uses.
 */
export async function lockRegister(client: PoolClient, companyId: string): Promise<void> {
  await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`statement_ingest:${companyId}`]);
}

async function assertNameFree(client: PoolClient, companyId: string, name: string, excludeId?: string): Promise<string> {
  const key = normalisePartyKey(name);
  if (key === null) {
    // Names that do contain letters but are only legal suffixes (e.g. "Pvt Ltd") get a more useful message.
    if (/\p{L}/u.test(name)) {
      throw new AppError(
        'STATEMENT_PARTY_NAME_ONLY_SUFFIXES',
        { name },
        { fieldIssues: { name: [{ code: 'NAME_ONLY_SUFFIXES', params: { name } }] } },
      );
    }
    throw new AppError('STATEMENT_PARTY_NAME_NO_LETTER', undefined, { fieldIssues: { name: [{ code: 'NAME_NO_LETTER' }] } });
  }
  const owner = await partiesRepo.findKeyOwner(client, companyId, key, excludeId);
  if (owner) {
    throw new AppError('STATEMENT_PARTY_NAME_TAKEN', { existingName: owner.name }, { fieldIssues: { name: [{ code: 'ALREADY_EXISTS' }] } });
  }
  return key;
}

export async function createParty(
  client: PoolClient,
  companyId: string,
  actor: Actor,
  body: CreateStatementPartyBody,
): Promise<StatementPartyResponse> {
  await lockRegister(client, companyId);
  const key = await assertNameFree(client, companyId, body.name);
  let id: string;
  try {
    id = await partiesRepo.insertRegisterParty(client, { companyId, name: body.name, nameKey: key, partyId: null, origin: 'manual' });
    await partiesRepo.insertAlias(client, { companyId, statementPartyId: id, aliasKey: key, sampleRaw: body.name, origin: 'manual' });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new AppError('STATEMENT_PARTY_NAME_TAKEN', undefined, { fieldIssues: { name: [{ code: 'ALREADY_EXISTS' }] } });
    }
    throw error;
  }
  await audit(client, companyId, actor, AUDIT_ACTIONS.STATEMENT_PARTY_CREATED, id, { name: body.name });
  return detail(client, companyId, id);
}

// ------------------------------------------------------------ Masters links

export async function loadActiveMastersParty(client: PoolClient, companyId: string, mastersPartyId: string, field: string) {
  let masters;
  try {
    masters = await mastersService.getParty(client, companyId, mastersPartyId);
  } catch (error) {
    if (error instanceof AppError && error.code === ERROR_CODES.NOT_FOUND) {
      throw new AppError('STATEMENT_MASTERS_PARTY_NOT_FOUND', undefined, { fieldIssues: { [field]: [{ code: 'NOT_FOUND' }] } });
    }
    throw error;
  }
  if (masters.status !== 'active') {
    throw new AppError('STATEMENT_MASTERS_PARTY_INACTIVE', { mastersPartyName: masters.name }, { fieldIssues: { [field]: [{ code: 'INACTIVE' }] } });
  }
  return masters;
}

async function linkExisting(
  client: PoolClient,
  companyId: string,
  party: partiesRepo.RegisterPartyRow,
  mastersPartyId: string,
  field: string,
): Promise<{ id: string; name: string }> {
  const masters = await loadActiveMastersParty(client, companyId, mastersPartyId, field);
  const other = await partiesRepo.findActiveByMastersParty(client, companyId, masters.id, party.id);
  if (other) {
    throw new AppError(
      'STATEMENT_MASTERS_PARTY_LINKED_ELSEWHERE',
      { mastersPartyName: masters.name, statementPartyName: other.name },
      { fieldIssues: { [field]: [{ code: 'ALREADY_LINKED' }] } },
    );
  }
  try {
    await partiesRepo.setPartyLink(client, companyId, party.id, masters.id, 'user');
  } catch (error) {
    // Two requests racing for the same Masters party: the UNIQUE (company, party_id) index decides.
    if (isUniqueViolation(error)) {
      throw new AppError(
        'STATEMENT_MASTERS_PARTY_ALREADY_LINKED',
        { mastersPartyName: masters.name },
        { fieldIssues: { [field]: [{ code: 'ALREADY_LINKED' }] } },
      );
    }
    throw error;
  }
  return { id: masters.id, name: masters.name };
}

/**
 * Creates the Masters party through `mastersService.createParty` (which also
 * creates its control ledger and writes its own two `masters.created` rows
 * with the same actor), then links it. Masters' errors keep their message;
 * only the field path moves under `mastersParty.` (T-0403 M2-D16 2c).
 */
async function createAndLink(
  client: PoolClient,
  companyId: string,
  actor: Actor,
  party: partiesRepo.RegisterPartyRow,
  choice: Extract<StatementLinkChoice, { mode: 'create' }>,
): Promise<{ id: string }> {
  // No duplicates: an exact normalised-name match means "link to it instead".
  const existing = await findMastersMatches(client, companyId, party.nameKey);
  const first = existing[0];
  if (first) {
    throw new AppError('STATEMENT_MASTERS_NAME_EXISTS', { name: first.name }, { fieldIssues: { mastersParty: [{ code: 'ALREADY_EXISTS' }] } });
  }

  let created;
  try {
    created = await mastersService.createParty(client, companyId, { name: party.name, partyType: choice.partyType, stateCode: choice.stateCode }, actor);
  } catch (error) {
    if (error instanceof AppError && error.code === ERROR_CODES.CONFLICT && error.fieldIssues?.['name']) {
      throw new AppError(
        'STATEMENT_MASTERS_NAME_CONFLICT',
        { name: party.name },
        { fieldIssues: { 'mastersParty.name': [{ code: 'ALREADY_EXISTS' }] } },
      );
    }
    const stateCodeIssues = error instanceof AppError ? error.fieldIssues?.['stateCode'] : undefined;
    if (error instanceof AppError && error.code === ERROR_CODES.VALIDATION_FAILED && stateCodeIssues) {
      throw new AppError('MASTERS_PARTY_GSTIN_STATE_MISMATCH', undefined, {
        fieldIssues: { 'mastersParty.stateCode': stateCodeIssues },
      });
    }
    throw error;
  }
  try {
    await partiesRepo.setPartyLink(client, companyId, party.id, created.id, 'created');
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new AppError('STATEMENT_MASTERS_PARTY_ALREADY_LINKED', undefined, {
        fieldIssues: { mastersParty: [{ code: 'ALREADY_LINKED' }] },
      });
    }
    throw error;
  }
  return { id: created.id };
}

/**
 * Validates a settle-to ledger (T-0804 D2) and returns its name. Reached only
 * through `mastersService.getPostingLedgers` (HANDOFF §3.1, §9.12).
 */
export async function loadSettleLedger(client: PoolClient, companyId: string, ledgerId: string, field: string): Promise<{ id: string; name: string }> {
  const ledger = (await mastersService.getPostingLedgers(client, companyId, [ledgerId]))[0];
  if (!ledger) throw new AppError('MASTERS_LEDGER_NOT_FOUND', undefined, { fieldIssues: { [field]: [{ code: 'NOT_FOUND' }] } });
  const refuse = (why: 'inactive' | 'party_control' | 'duties_taxes'): never => {
    throw new AppError('STATEMENT_SETTLE_LEDGER_NOT_ALLOWED', { why }, { fieldIssues: { [field]: [{ code: 'NOT_ALLOWED' }] } });
  };
  if (ledger.status !== 'active' || ledger.groupStatus !== 'active') refuse('inactive');
  if (ledger.isPartyControl) refuse('party_control');
  if (ledger.inDutiesTaxes) refuse('duties_taxes');
  return { id: ledger.id, name: ledger.name };
}

async function settleTo(
  client: PoolClient,
  companyId: string,
  actor: Actor,
  party: partiesRepo.RegisterPartyRow,
  ledgerId: string,
  field: string,
  via: 'assign' | 'party_page',
): Promise<{ id: string; name: string }> {
  const ledger = await loadSettleLedger(client, companyId, ledgerId, field);
  await partiesRepo.setPartyLedger(client, companyId, party.id, ledger.id);
  await audit(client, companyId, actor, AUDIT_ACTIONS.STATEMENT_PARTY_LEDGER_SETTLED, party.id, {
    ledgerId: ledger.id,
    ledgerName: ledger.name,
    previousLedgerId: party.ledgerId,
    via,
  });
  return ledger;
}

/**
 * M2-D16 / T-0804 D4 — makes sure the assignment target ends up linked to a
 * Masters party or settled to a ledger (or is already, and still active).
 * Runs inside the caller's transaction, so any later failure rolls the Masters
 * party, its ledger and the link back together. The server never picks for the
 * user.
 */
export async function ensureMastersLink(
  client: PoolClient,
  companyId: string,
  actor: Actor,
  party: partiesRepo.RegisterPartyRow,
  choice: StatementLinkChoice | undefined,
  via: 'assign' | 'party_page',
): Promise<{ mode: 'link' | 'create'; partyId: string } | { mode: 'ledger'; ledgerId: string } | null> {
  if (party.ledgerId !== null) {
    if (choice !== undefined) {
      throw new AppError('STATEMENT_PARTY_ALREADY_LINKED', { kind: 'ledger' }, { fieldIssues: { link: [{ code: 'ALREADY_LINKED' }] } });
    }
    // Assigning to a ledger that has since been retired is refused, as for a retired master.
    await loadSettleLedger(client, companyId, party.ledgerId, 'link');
    return null;
  }
  if (party.partyId !== null) {
    const linked = await mastersService.getParty(client, companyId, party.partyId);
    if (choice !== undefined) {
      if (choice.mode === 'ledger') {
        throw new AppError('STATEMENT_PARTY_ALREADY_LINKED', { kind: 'party' }, { fieldIssues: { link: [{ code: 'ALREADY_LINKED' }] } });
      }
      throw new AppError(
        'STATEMENT_PARTY_LINK_CHOICE_NOT_ALLOWED',
        { mastersPartyName: linked.name },
        { fieldIssues: { mastersParty: [{ code: 'ALREADY_LINKED' }] } },
      );
    }
    // Assigning to a retired master is refused.
    if (linked.status !== 'active') {
      throw new AppError(
        'STATEMENT_MASTERS_PARTY_INACTIVE',
        { mastersPartyName: linked.name },
        { fieldIssues: { mastersParty: [{ code: 'INACTIVE' }] } },
      );
    }
    return null;
  }
  if (choice === undefined) {
    throw new AppError('STATEMENT_MASTERS_PARTY_REQUIRED', undefined, { fieldIssues: { mastersParty: [{ code: 'REQUIRED' }] } });
  }

  if (choice.mode === 'ledger') {
    const ledger = await settleTo(client, companyId, actor, party, choice.ledgerId, 'link.ledgerId', via);
    return { mode: 'ledger', ledgerId: ledger.id };
  }

  if (choice.mode === 'link') {
    const linked = await linkExisting(client, companyId, party, choice.partyId, 'mastersParty.partyId');
    await audit(client, companyId, actor, AUDIT_ACTIONS.STATEMENT_PARTY_MASTERS_LINKED, party.id, {
      mastersPartyId: linked.id,
      linkSource: 'user',
      via,
    });
    return { mode: 'link', partyId: linked.id };
  }

  const created = await createAndLink(client, companyId, actor, party, choice);
  await audit(client, companyId, actor, AUDIT_ACTIONS.STATEMENT_PARTY_MASTERS_LINKED, party.id, {
    mastersPartyId: created.id,
    linkSource: 'created',
    partyType: choice.partyType,
    stateCode: choice.stateCode,
    via,
  });
  return { mode: 'create', partyId: created.id };
}

/** `POST /statement/parties/:id/masters-party` — the create branch alone, assigning nothing. */
export async function createMastersParty(
  client: PoolClient,
  companyId: string,
  actor: Actor,
  id: string,
  body: CreateMastersPartyBody,
): Promise<StatementPartyResponse> {
  const party = await partiesRepo.findRegisterPartyById(client, companyId, id, true);
  if (!party) throw new AppError('STATEMENT_PARTY_NOT_FOUND');
  if (party.status === 'merged') throw new AppError('STATEMENT_PARTY_MERGED');
  if (party.partyId !== null) throw new AppError('STATEMENT_PARTY_ALREADY_LINKED', { kind: 'party' });
  if (party.ledgerId !== null) throw new AppError('STATEMENT_PARTY_ALREADY_LINKED', { kind: 'ledger' });
  await ensureMastersLink(client, companyId, actor, party, { mode: 'create', partyType: body.partyType, stateCode: body.stateCode }, 'party_page');
  return detail(client, companyId, id);
}

// ------------------------------------------------------------------- update

/** D7: a party with posted rows keeps its Masters link, because its vouchers sit on that party's ledger. */
async function assertNoPostedRows(client: PoolClient, companyId: string, statementPartyId: string): Promise<void> {
  const posted = await txnsRepo.countPostedForParty(client, companyId, statementPartyId);
  if (posted > 0) throw new AppError('STATEMENT_PARTY_HAS_POSTED', { count: posted });
}

export async function updateParty(
  client: PoolClient,
  companyId: string,
  actor: Actor,
  id: string,
  body: UpdateStatementPartyBody,
): Promise<StatementPartyResponse> {
  if (body.name !== undefined) await lockRegister(client, companyId);
  const party = await partiesRepo.findRegisterPartyById(client, companyId, id, true);
  if (!party) throw new AppError('STATEMENT_PARTY_NOT_FOUND');
  if (party.status === 'merged') throw new AppError('STATEMENT_PARTY_MERGED_READONLY');

  const patch: { name?: string; partyId?: string | null } = {};

  if (body.name !== undefined && body.name !== party.name) {
    const key = await assertNameFree(client, companyId, body.name, party.id);
    try {
      await partiesRepo.updatePartyName(client, companyId, party.id, body.name, key);
      // Every existing alias stays, so old narrations keep resolving here; the new key gets its own.
      if (!(await partiesRepo.aliasKeyExists(client, companyId, key))) {
        await partiesRepo.insertAlias(client, { companyId, statementPartyId: party.id, aliasKey: key, sampleRaw: body.name, origin: 'rename' });
      }
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new AppError('STATEMENT_PARTY_NAME_TAKEN', undefined, { fieldIssues: { name: [{ code: 'ALREADY_EXISTS' }] } });
      }
      throw error;
    }
    patch.name = body.name;
  }

  if (body.partyId !== undefined && body.partyId !== party.partyId) {
    // T-0804: a party settled to a ledger cannot also be linked to a Masters party; unsettle it first.
    if (body.partyId !== null && party.ledgerId !== null) {
      throw new AppError('STATEMENT_PARTY_ALREADY_LINKED', { kind: 'ledger' }, { fieldIssues: { partyId: [{ code: 'ALREADY_LINKED' }] } });
    }
    await assertNoPostedRows(client, companyId, party.id);
    if (body.partyId === null) {
      await partiesRepo.setPartyLink(client, companyId, party.id, null, null);
    } else {
      await linkExisting(client, companyId, party, body.partyId, 'partyId');
    }
    patch.partyId = body.partyId;
  }

  if (Object.keys(patch).length > 0) {
    await audit(client, companyId, actor, AUDIT_ACTIONS.STATEMENT_PARTY_UPDATED, party.id, {
      patch,
      previous: { name: party.name, partyId: party.partyId },
    });
  }
  return detail(client, companyId, id);
}

// ----------------------------------------------------------- settle ledger

/** `PUT /statement/parties/:id/ledger` — settles the party to a ledger, or unsettles it (`ledgerId: null`) (T-0804 D5). */
export async function settleLedger(
  client: PoolClient,
  companyId: string,
  actor: Actor,
  id: string,
  body: SettleLedgerBody,
): Promise<StatementPartyResponse> {
  const party = await partiesRepo.findRegisterPartyById(client, companyId, id, true);
  if (!party) throw new AppError('STATEMENT_PARTY_NOT_FOUND');
  if (party.status === 'merged') throw new AppError('STATEMENT_PARTY_MERGED_READONLY');

  if (body.ledgerId === null) {
    if (party.ledgerId !== null) {
      // D7: posted rows sit on this ledger.
      await assertNoPostedRows(client, companyId, party.id);
      const previous = (await mastersService.getPostingLedgers(client, companyId, [party.ledgerId]))[0];
      await partiesRepo.setPartyLedger(client, companyId, party.id, null);
      await audit(client, companyId, actor, AUDIT_ACTIONS.STATEMENT_PARTY_LEDGER_UNSETTLED, party.id, {
        ledgerId: party.ledgerId,
        ledgerName: previous?.name ?? null,
      });
    }
    return detail(client, companyId, id);
  }

  if (party.partyId !== null) {
    throw new AppError('STATEMENT_PARTY_ALREADY_LINKED', { kind: 'party' }, { fieldIssues: { ledgerId: [{ code: 'ALREADY_LINKED' }] } });
  }
  if (party.ledgerId === body.ledgerId) return detail(client, companyId, id);
  // Switching to another ledger moves where posted rows sit, so it is refused while any are posted.
  if (party.ledgerId !== null) await assertNoPostedRows(client, companyId, party.id);
  await settleTo(client, companyId, actor, party, body.ledgerId, 'ledgerId', 'party_page');
  return detail(client, companyId, id);
}

// -------------------------------------------------------------------- merge

export async function mergeParty(
  client: PoolClient,
  companyId: string,
  actor: Actor,
  sourceId: string,
  body: MergeStatementPartyBody,
): Promise<StatementPartyResponse> {
  const targetId = body.intoPartyId;
  if (sourceId === targetId) {
    throw new AppError('STATEMENT_PARTY_MERGE_SELF', undefined, { fieldIssues: { intoPartyId: [{ code: 'MERGE_TARGET_SAME' }] } });
  }
  await lockRegister(client, companyId);
  // Lock both in id order so two merges cannot deadlock.
  const [firstId, secondId] = sourceId < targetId ? [sourceId, targetId] : [targetId, sourceId];
  const first = await partiesRepo.findRegisterPartyById(client, companyId, firstId, true);
  const second = await partiesRepo.findRegisterPartyById(client, companyId, secondId, true);
  const source = firstId === sourceId ? first : second;
  const target = firstId === sourceId ? second : first;
  if (!source) throw new AppError('STATEMENT_PARTY_NOT_FOUND');
  if (!target) throw new AppError('STATEMENT_TARGET_PARTY_NOT_FOUND', undefined, { fieldIssues: { intoPartyId: [{ code: 'NOT_FOUND' }] } });
  if (source.status === 'merged' || target.status === 'merged') {
    throw new AppError('STATEMENT_PARTY_ALREADY_MERGED');
  }
  // Two different links (a Masters party and a ledger, or two of one kind) cannot be merged into one.
  const sourceLink = source.partyId ?? source.ledgerId;
  const targetLink = target.partyId ?? target.ledgerId;
  if (sourceLink !== null && targetLink !== null && sourceLink !== targetLink) {
    throw new AppError('STATEMENT_PARTY_MERGE_LINK_CONFLICT');
  }

  await assertNoPostedRows(client, companyId, source.id);
  const txnsRepointed = await txnsRepo.countTxnsTouchingParty(client, companyId, source.id);
  const aliasesMoved = await partiesRepo.repointAliases(client, companyId, source.id, target.id);
  await txnsRepo.repointTxnParty(client, companyId, source.id, target.id);
  await rulesRepo.repointRules(client, companyId, source.id, target.id);

  // The target inherits the source's Masters link if it has none. The source
  // gives its link up first: one active statement party per Masters party.
  if (targetLink === null && source.partyId !== null) {
    await partiesRepo.setPartyLink(client, companyId, source.id, null, null);
    await partiesRepo.setPartyLink(client, companyId, target.id, source.partyId, source.linkSource);
  }
  if (targetLink === null && source.ledgerId !== null) {
    await partiesRepo.setPartyLedger(client, companyId, source.id, null);
    await partiesRepo.setPartyLedger(client, companyId, target.id, source.ledgerId);
  }
  await partiesRepo.markPartyMerged(client, companyId, source.id, target.id);

  await audit(client, companyId, actor, AUDIT_ACTIONS.STATEMENT_PARTY_MERGED, source.id, {
    intoPartyId: target.id,
    aliasesMoved,
    txnsRepointed,
  });
  return detail(client, companyId, target.id);
}
