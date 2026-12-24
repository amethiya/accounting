import {
  bankRuleKey,
  bankRuleMatcher,
  type ApplyBankRulesResult,
  type BankRuleCondition,
  type BankRuleResponse,
  type BankRuleTarget,
  type PreparedBankRule,
  type PreviewBankRuleBody,
  type PreviewBankRuleResult,
  type RememberBankRule,
  type SaveBankRuleBody,
  type SaveBankRuleResult,
} from '@books/shared';
import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';

import * as partiesRepo from './statement.parties.repository.js';
import { loadActiveMastersParty, loadSettleLedger, lockRegister } from './statement.parties.service.js';
import * as repo from './statement.rules.repository.js';
import type { Actor } from './statement.types.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { recordOn } from '../audit/audit.service.js';
import * as mastersService from '../masters/masters.service.js';

/**
 * Bank rules (T-5501): "a line that says UPI RAMESH is rent". A rule adds matching lines against a party, the same as a
 * person choosing it by hand. It never posts: those lines still wait for a person to check and post them (HANDOFF §9).
 */

const PREVIEW_SAMPLES = 5;

type RuleRow = repo.BankRuleRow;

const goesTo = (r: RuleRow): BankRuleResponse['goesTo'] => {
  if (r.partyId !== null && r.partyName !== null && r.partyActive) return { kind: 'party', id: r.partyId, name: r.partyName };
  if (r.ledgerId !== null && r.ledgerName !== null && r.ledgerActive) return { kind: 'ledger', id: r.ledgerId, name: r.ledgerName };
  return null;
};

function toResponse(r: RuleRow): BankRuleResponse {
  return {
    id: r.id,
    matchText: r.matchText,
    direction: r.direction,
    bankAccount: r.bankAccountId !== null ? { id: r.bankAccountId, name: r.bankAccountName ?? '' } : null,
    amountMin: r.amountMin,
    amountMax: r.amountMax,
    status: r.status,
    statementParty: { id: r.statementPartyId, name: r.statementPartyName },
    goesTo: goesTo(r),
    filledCount: r.filledCount,
    lastFilledOn: r.lastFilledOn,
    createdAt: r.createdAt,
  };
}

function audit(client: PoolClient, companyId: string, actor: Actor, action: string, id: string, summary: Record<string, unknown>): Promise<void> {
  return recordOn(client, { action, scopeType: 'company', scopeId: companyId, companyId, entityType: 'statement_rule', entityId: id, summary }, actor);
}

const userOf = (actor: Actor): string => {
  if (!actor.userId) throw new AppError('STATEMENT_CALLER_NOT_FOUND');
  return actor.userId;
};

async function requireRule(client: PoolClient, companyId: string, id: string): Promise<RuleRow> {
  const rule = (await repo.listRules(client, companyId, id))[0];
  if (!rule) throw new AppError('STATEMENT_RULE_NOT_FOUND');
  return rule;
}

export async function listRules(client: PoolClient, companyId: string): Promise<{ items: BankRuleResponse[] }> {
  return { items: (await repo.listRules(client, companyId)).map(toResponse) };
}

/** The rules that may fill lines in: switched on, and pointing to something that is still in use. */
export async function loadUsableRules(client: PoolClient, companyId: string): Promise<PreparedBankRule[]> {
  return (await repo.listRules(client, companyId)).filter((r) => r.status === 'active' && goesTo(r) !== null);
}

// ------------------------------------------------------------ where lines go

/** A name in the statement list for a ledger or a customer/supplier, made when there is none yet. */
async function registerPartyFor(client: PoolClient, companyId: string, key: string, name: string, link: { partyId: string } | { ledgerId: string }): Promise<string> {
  const taken = (await partiesRepo.findKeyOwner(client, companyId, key)) !== null || (await partiesRepo.aliasKeyExists(client, companyId, key));
  const nameKey = taken ? `${key}:${randomUUID()}` : key;
  const partyId = 'partyId' in link ? link.partyId : null;
  const id = await partiesRepo.insertRegisterParty(client, { companyId, name, nameKey, partyId, ...(partyId ? { linkSource: 'user' as const } : {}), origin: 'manual' });
  await partiesRepo.insertAlias(client, { companyId, statementPartyId: id, aliasKey: nameKey, sampleRaw: name, origin: 'manual' });
  if ('ledgerId' in link) await partiesRepo.setPartyLedger(client, companyId, id, link.ledgerId);
  return id;
}

async function resolveTarget(client: PoolClient, companyId: string, target: BankRuleTarget): Promise<string> {
  if (target.kind === 'ledger') {
    const ledger = await loadSettleLedger(client, companyId, target.id, 'target.id');
    const key = `ledger:${ledger.id}`;
    const owner = await partiesRepo.findKeyOwner(client, companyId, key);
    const existing = owner && (await partiesRepo.findRegisterPartyById(client, companyId, owner.id, true));
    // Somebody may have sent that name to another account since; the rule must not follow it there.
    if (existing?.ledgerId === ledger.id) return existing.id;
    return registerPartyFor(client, companyId, key, ledger.name, { ledgerId: ledger.id });
  }
  if (target.kind === 'party') {
    const party = await loadActiveMastersParty(client, companyId, target.id, 'target.id');
    const linked = await partiesRepo.findActiveByMastersParty(client, companyId, party.id);
    return linked?.id ?? registerPartyFor(client, companyId, `masters:${party.id}`, party.name, { partyId: party.id });
  }
  const party = await partiesRepo.findRegisterPartyById(client, companyId, target.id, true);
  if (!party) throw new AppError('STATEMENT_PARTY_NOT_FOUND', undefined, { fieldIssues: { 'target.id': [{ code: 'NOT_FOUND' }] } });
  if (party.status === 'merged') throw new AppError('STATEMENT_PARTY_MERGED', undefined, { fieldIssues: { 'target.id': [{ code: 'ALREADY_MERGED' }] } });
  if (party.partyId === null && party.ledgerId === null) {
    throw new AppError('STATEMENT_RULE_PARTY_NOT_LINKED', { partyName: party.name }, { fieldIssues: { 'target.id': [{ code: 'NOT_ALLOWED' }] } });
  }
  return party.id;
}

const conditionOf = (b: PreviewBankRuleBody): BankRuleCondition => ({
  matchText: b.matchText,
  direction: b.direction,
  bankAccountId: b.bankAccountId,
  amountMin: b.amountMin,
  amountMax: b.amountMax,
});

function refuseSame(same: RuleRow, field: string): never {
  throw new AppError('STATEMENT_RULE_EXISTS', { matchText: same.matchText, goesTo: goesTo(same)?.name ?? same.statementPartyName }, { fieldIssues: { [field]: [{ code: 'ALREADY_EXISTS' }] } });
}

// ------------------------------------------------------------ changes

async function save(client: PoolClient, companyId: string, actor: Actor, body: SaveBankRuleBody, id: string | null): Promise<SaveBankRuleResult> {
  const userId = userOf(actor);
  await lockRegister(client, companyId);
  const before = id === null ? null : await requireRule(client, companyId, id);
  const condition = conditionOf(body);
  const matchKey = bankRuleKey(body.matchText);
  if (condition.bankAccountId !== null) await mastersService.getBankAccount(client, companyId, condition.bankAccountId);
  const same = await repo.findSameRule(client, companyId, { ...condition, matchKey }, id ?? undefined);
  if (same) refuseSame(same, 'matchText');
  const statementPartyId = await resolveTarget(client, companyId, body.target);
  const values = { ...condition, matchKey, statementPartyId };
  let ruleId = id;
  if (ruleId === null) ruleId = await repo.insertRule(client, companyId, userId, values);
  else await repo.updateRule(client, companyId, ruleId, userId, values);
  await audit(client, companyId, actor, before ? AUDIT_ACTIONS.STATEMENT_RULE_UPDATED : AUDIT_ACTIONS.STATEMENT_RULE_CREATED, ruleId, {
    ...condition,
    statementPartyId,
    ...(before ? { previous: { ...conditionOf(before), statementPartyId: before.statementPartyId } } : {}),
  });
  const filled = body.applyNow ? await fillWaiting(client, companyId, actor, ruleId) : 0;
  return { rule: toResponse(await requireRule(client, companyId, ruleId)), filled };
}

export const createRule = (client: PoolClient, companyId: string, actor: Actor, body: SaveBankRuleBody): Promise<SaveBankRuleResult> => save(client, companyId, actor, body, null);

export const updateRule = (client: PoolClient, companyId: string, actor: Actor, id: string, body: SaveBankRuleBody): Promise<SaveBankRuleResult> => save(client, companyId, actor, body, id);

/**
 * "Remember this for next time", from "Add against party". Runs in the caller's transaction, after the party is linked.
 * The caller has already taken `lockRegister`.
 */
export async function rememberRule(client: PoolClient, companyId: string, actor: Actor, statementPartyId: string, choice: RememberBankRule): Promise<string> {
  const userId = userOf(actor);
  const condition: BankRuleCondition = { matchText: choice.matchText, direction: choice.direction, bankAccountId: null, amountMin: null, amountMax: null };
  const matchKey = bankRuleKey(choice.matchText);
  const same = await repo.findSameRule(client, companyId, { ...condition, matchKey });
  if (same) {
    if (same.statementPartyId !== statementPartyId) refuseSame(same, 'remember.matchText');
    if (same.status === 'paused') await setStatus(client, companyId, actor, same.id, 'active');
    return same.id;
  }
  const id = await repo.insertRule(client, companyId, userId, { ...condition, matchKey, statementPartyId });
  await audit(client, companyId, actor, AUDIT_ACTIONS.STATEMENT_RULE_CREATED, id, { ...condition, statementPartyId, via: 'assign' });
  return id;
}

export async function setStatus(client: PoolClient, companyId: string, actor: Actor, id: string, status: 'active' | 'paused'): Promise<BankRuleResponse> {
  const rule = await requireRule(client, companyId, id);
  if (rule.status !== status) {
    await repo.setRuleStatus(client, companyId, id, userOf(actor), status);
    await audit(client, companyId, actor, status === 'paused' ? AUDIT_ACTIONS.STATEMENT_RULE_PAUSED : AUDIT_ACTIONS.STATEMENT_RULE_RESUMED, id, { matchText: rule.matchText });
  }
  return toResponse(await requireRule(client, companyId, id));
}

/** The lines it filled in stay as they are. */
export async function removeRule(client: PoolClient, companyId: string, actor: Actor, id: string): Promise<BankRuleResponse> {
  const rule = await requireRule(client, companyId, id);
  await repo.setRuleStatus(client, companyId, id, userOf(actor), 'removed');
  await audit(client, companyId, actor, AUDIT_ACTIONS.STATEMENT_RULE_REMOVED, id, { matchText: rule.matchText, statementPartyId: rule.statementPartyId });
  return toResponse(rule);
}

// ------------------------------------------------------------ filling lines in

/** Runs the rules over the waiting lines. With `onlyRuleId`, fills only what that rule wins, so clashes stay for a person. */
async function fillWaiting(client: PoolClient, companyId: string, actor: Actor, onlyRuleId?: string): Promise<number> {
  const match = bankRuleMatcher(await loadUsableRules(client, companyId));
  const byRule = new Map<string, { rule: PreparedBankRule; ids: string[] }>();
  for (const line of await repo.listWaitingLines(client, companyId, true)) {
    const rule = match(line);
    if (!rule || (onlyRuleId !== undefined && rule.id !== onlyRuleId)) continue;
    const group = byRule.get(rule.id) ?? { rule, ids: [] };
    group.ids.push(line.id);
    byRule.set(rule.id, group);
  }
  let filled = 0;
  for (const { rule, ids } of byRule.values()) {
    const count = await repo.assignByRule(client, companyId, ids, rule, userOf(actor));
    filled += count;
    await audit(client, companyId, actor, AUDIT_ACTIONS.STATEMENT_RULE_APPLIED, rule.id, { matchText: rule.matchText, count });
  }
  return filled;
}

export async function applyRules(client: PoolClient, companyId: string, actor: Actor): Promise<ApplyBankRulesResult> {
  await lockRegister(client, companyId);
  return { filled: await fillWaiting(client, companyId, actor) };
}

/** Which waiting lines these words would catch, before saving. Read-only. */
export async function previewRule(client: PoolClient, companyId: string, body: PreviewBankRuleBody): Promise<PreviewBankRuleResult> {
  const match = bankRuleMatcher([{ ...conditionOf(body), id: 'preview', statementPartyId: 'preview' }]);
  const hits = (await repo.listWaitingLines(client, companyId)).filter((line) => match(line) !== null);
  return { count: hits.length, samples: hits.slice(0, PREVIEW_SAMPLES).map(({ id, txnDate, narration, debit, credit }) => ({ id, txnDate, narration, debit, credit })) };
}
