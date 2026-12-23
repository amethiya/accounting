import {
  REVIEW_DOCUMENT_TYPES,
  findReviewDocumentType,
  type ApprovalRoleOption,
  type ApprovalRuleBody,
  type ApprovalRulesResponse,
  type ApprovalRuleView,
  type ReviewApprovalView,
  type UpdateApprovalRuleBody,
} from '@books/shared';
import { Decimal } from 'decimal.js';
import type { PoolClient } from 'pg';

import * as repo from './review.approvals.repository.js';
import type { ApprovalStep, Approver, ReviewItemRow, ReviewRoute } from './review.types.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import type { AdmissionVia } from '../../common/context.js';
import { AppError } from '../../common/errors.js';
import { recordOn } from '../audit/audit.service.js';
import * as rbacService from '../rbac/rbac.service.js';
import * as tenancyService from '../tenancy/tenancy.service.js';

/**
 * M20 — approval levels on the review engine. A rule says which documents (type, amount band) need which roles, in
 * order. The chain is captured on the review item when it is submitted, so changing a rule never moves a document that
 * is already waiting. Only the last approval posts. The base rules of the engine still hold at every level: the caller
 * needs `<module>.approve`, is on the reviewing side, and is neither the author nor the submitter.
 */

/** The head of each side may stand in for any level (never for two levels of one document). */
const OWNER_SLUGS: ReadonlySet<string> = new Set(['business-owner', 'ca-owner']);

const SCOPE_OF_ROUTE = { company: 'company', practice: 'ca_firm' } as const;

export async function approverOf(client: PoolClient, userId: string, via: AdmissionVia): Promise<Approver> {
  if (via.scopeType !== 'company' && via.scopeType !== 'ca_firm') return { roleIds: [], isOwner: false };
  const mine = await rbacService.listAssignmentsAt(client, { scopeType: via.scopeType, scopeId: via.scopeId }, userId);
  return { roleIds: mine.map((a) => a.roleId), isOwner: mine.some((a) => OWNER_SLUGS.has(a.slug)) };
}

// -------------------------------------------------------------------- chain

export interface CapturedChain {
  approvalRuleName: string | null;
  approvalChain: ApprovalStep[];
}

export async function captureChain(
  client: PoolClient,
  companyId: string,
  q: { route: ReviewRoute; documentType: string; amount: string },
): Promise<CapturedChain> {
  const rule = await repo.matchRule(client, companyId, q);
  if (!rule) return { approvalRuleName: null, approvalChain: [] };
  const names = new Map((await rbacService.getRolesByIds(client, rule.steps.map((s) => s.roleId))).map((r) => [r.id, r.name]));
  return {
    approvalRuleName: rule.name,
    approvalChain: rule.steps.map((s) => ({ level: s.level, roleId: s.roleId, roleName: names.get(s.roleId) ?? '', approvedAt: null })),
  };
}

/**
 * The level that is waiting, or null when one approval is enough. A practice chain names the firm's roles, so it stops
 * applying when the item falls back to the company because the engagement ended (T-1001 D5, Q-REV-21 A).
 */
export function pendingStep(item: ReviewItemRow, managing: { caFirmId: string } | null): ApprovalStep | null {
  if (item.route === 'practice' && managing?.caFirmId !== item.caFirmId) return null;
  return item.approvalChain[item.approvalsDone] ?? null;
}

/**
 * The caller has the level's role, or is the owner standing in. An owner does not stand in when a later level names a
 * role they hold: nobody approves twice, so using them early could leave nobody for the later one.
 */
function holdsLevel(item: ReviewItemRow, step: ApprovalStep, approver: Approver | undefined): boolean {
  if (!approver) return false;
  if (approver.roleIds.includes(step.roleId)) return true;
  return approver.isOwner && !item.approvalChain.some((s) => s.level > step.level && approver.roleIds.includes(s.roleId));
}

export function assertMayGive(item: ReviewItemRow, step: ApprovalStep | null, userId: string, approver: Approver | undefined): void {
  if (!step) return;
  if (item.approvalUserIds.includes(userId)) throw new AppError('APPROVAL_ALREADY_GIVEN');
  if (holdsLevel(item, step, approver)) return;
  throw new AppError('APPROVAL_LEVEL_ROLE_REQUIRED', { level: step.level, total: item.approvalChain.length, role: step.roleName });
}

export function mayGive(item: ReviewItemRow, step: ApprovalStep | null, userId: string, approver: Approver | undefined): boolean {
  if (!step) return true;
  return !item.approvalUserIds.includes(userId) && holdsLevel(item, step, approver);
}

/**
 * Who to alert about the level that is waiting: `holders` have its role, `standIns` are owners who may give it instead.
 * Null when no level is waiting, so anyone who may review is told.
 */
export async function levelApprovers(
  client: PoolClient,
  item: ReviewItemRow,
  managing: { caFirmId: string } | null,
  people: readonly { userId: string; via: AdmissionVia }[],
): Promise<{ holders: ReadonlySet<string>; standIns: ReadonlySet<string> } | null> {
  const step = pendingStep(item, managing);
  if (!step) return null;
  const holders = new Set<string>();
  const standIns = new Set<string>();
  const side = people.filter((p) => p.via.scopeType === SCOPE_OF_ROUTE[item.route]);
  for (const scopeId of new Set(side.map((p) => p.via.scopeId))) {
    const assignments = await rbacService.listAssignmentsAt(client, { scopeType: SCOPE_OF_ROUTE[item.route], scopeId });
    for (const p of side.filter((x) => x.via.scopeId === scopeId)) {
      const mine = assignments.filter((a) => a.userId === p.userId);
      const approver = { roleIds: mine.map((a) => a.roleId), isOwner: mine.some((a) => OWNER_SLUGS.has(a.slug)) };
      if (mayGive(item, step, p.userId, approver)) (approver.roleIds.includes(step.roleId) ? holders : standIns).add(p.userId);
    }
  }
  return { holders, standIns };
}

/** The chain with the waiting level stamped. */
export function stamped(item: ReviewItemRow, step: ApprovalStep): ApprovalStep[] {
  const now = new Date().toISOString();
  return item.approvalChain.map((s) => (s.level === step.level ? { ...s, approvedAt: now } : s));
}

export function approvalView(item: ReviewItemRow): ReviewApprovalView | null {
  if (item.approvalChain.length === 0) return null;
  return {
    ruleName: item.approvalRuleName ?? '',
    done: item.approvalsDone,
    total: item.approvalChain.length,
    steps: item.approvalChain.map((s) => ({ level: s.level, roleName: s.roleName, approvedAt: s.approvedAt })),
  };
}

// ------------------------------------------------------------ settings (CRUD)

export interface RulesCtx {
  client: PoolClient;
  companyId: string;
  actor: { userId: string; ip?: string; requestId?: string };
}

const REVIEWABLE = REVIEW_DOCUMENT_TYPES.filter((t) => t.reviewable);
const ALL_MODULES = [...new Set(REVIEWABLE.map((t) => t.module as string))];

async function roleOptions(ctx: RulesCtx): Promise<ApprovalRoleOption[]> {
  const partnerId = await tenancyService.getCompanyPartnerId(ctx.client, ctx.companyId);
  const out: ApprovalRoleOption[] = [];
  for (const route of ['company', 'practice'] as const) {
    // A firm's own roles are left out: a rule naming one would stop working when the company changes firm.
    const scope = { scopeType: SCOPE_OF_ROUTE[route], scopeId: route === 'company' ? ctx.companyId : null };
    for (const { role, permissionKeys } of await rbacService.listRolesWithKeys(ctx.client, scope, partnerId)) {
      const approveModules = ALL_MODULES.filter((m) => permissionKeys.includes(`${m}.approve`));
      if (approveModules.length > 0) out.push({ id: role.id, slug: role.slug, name: role.name, route, approveModules });
    }
  }
  return out;
}

export async function listRules(ctx: RulesCtx): Promise<ApprovalRulesResponse> {
  const rules = await repo.listRules(ctx.client, ctx.companyId);
  const roles = new Map((await rbacService.getRolesByIds(ctx.client, [...new Set(rules.flatMap((r) => r.steps.map((s) => s.roleId)))])).map((r) => [r.id, r]));
  const managing = await tenancyService.getManagingEngagement(ctx.client, ctx.companyId);
  return {
    rules: rules.map(
      ({ steps, ...r }): ApprovalRuleView => ({
        ...r,
        steps: steps.map((s) => ({ level: s.level, role: { id: s.roleId, slug: roles.get(s.roleId)?.slug ?? '', name: roles.get(s.roleId)?.name ?? '' } })),
      }),
    ),
    roleOptions: await roleOptions(ctx),
    managingFirm: managing ? { id: managing.caFirmId, name: managing.caFirmName } : null,
  };
}

/** M48: what would stop working if this role lost its approval right: the rule, and the modules it must be able to approve. */
export async function approvalsNeedingRole(client: PoolClient, companyId: string, roleId: string): Promise<{ ruleName: string; modules: string[] }[]> {
  return (await repo.listNeedingRole(client, companyId, roleId)).map(({ ruleName, documentType }) => {
    const type = documentType === null ? null : findReviewDocumentType(documentType);
    return { ruleName, modules: type ? [type.module] : ALL_MODULES };
  });
}

/** Every level's role must be able to approve what the rule covers, or documents would wait for ever. */
async function checkBody(ctx: RulesCtx, body: ApprovalRuleBody): Promise<ApprovalRoleOption[]> {
  if (body.maxAmount !== null && !new Decimal(body.maxAmount).gt(body.minAmount)) {
    throw new AppError('APPROVAL_RULE_BAND_INVALID');
  }
  const type = body.documentType === null ? null : findReviewDocumentType(body.documentType);
  if (type === undefined || (type && !type.reviewable)) {
    throw new AppError('APPROVAL_RULE_TYPE_INVALID');
  }
  const needed = type ? [type.module] : ALL_MODULES;
  const options = (await roleOptions(ctx)).filter((o) => o.route === body.route);
  return body.roleIds.map((id, i) => {
    const role = options.find((o) => o.id === id);
    if (!role || !needed.every((m) => role.approveModules.includes(m))) {
      throw new AppError('APPROVAL_RULE_ROLE_INVALID', { level: i + 1 });
    }
    return role;
  });
}

async function audit(ctx: RulesCtx, action: string, id: string, body: Omit<ApprovalRuleBody, 'roleIds'>, roles: string[]): Promise<void> {
  await recordOn(
    ctx.client,
    {
      action,
      scopeType: 'company',
      scopeId: ctx.companyId,
      companyId: ctx.companyId,
      entityType: 'approval_rule',
      entityId: id,
      summary: {
        name: body.name,
        route: body.route,
        documentType: body.documentType,
        minAmount: body.minAmount,
        maxAmount: body.maxAmount,
        isActive: body.isActive,
        roles: roles.join(' > '),
      },
    },
    { userId: ctx.actor.userId, ip: ctx.actor.ip, requestId: ctx.actor.requestId },
  );
}

export async function createRule(ctx: RulesCtx, body: ApprovalRuleBody): Promise<ApprovalRulesResponse> {
  const roles = await checkBody(ctx, body);
  const id = await repo.insertRule(ctx.client, ctx.companyId, ctx.actor.userId, body);
  await audit(ctx, AUDIT_ACTIONS.APPROVAL_RULE_CREATED, id, body, roles.map((r) => r.name));
  return listRules(ctx);
}

export async function updateRule(ctx: RulesCtx, id: string, { expectedVersion, ...body }: UpdateApprovalRuleBody): Promise<ApprovalRulesResponse> {
  const before = await repo.findRule(ctx.client, ctx.companyId, id, true);
  if (!before) throw new AppError('APPROVAL_RULE_NOT_FOUND');
  if (before.version !== expectedVersion) throw new AppError('APPROVAL_RULE_VERSION_CONFLICT', { current: before.version });
  const roles = await checkBody(ctx, body);
  await repo.updateRule(ctx.client, ctx.companyId, id, ctx.actor.userId, body);
  await audit(ctx, AUDIT_ACTIONS.APPROVAL_RULE_UPDATED, id, body, roles.map((r) => r.name));
  return listRules(ctx);
}

/** Documents already waiting keep the chain they captured. */
export async function deleteRule(ctx: RulesCtx, id: string): Promise<ApprovalRulesResponse> {
  const before = await repo.findRule(ctx.client, ctx.companyId, id, true);
  if (!before) throw new AppError('APPROVAL_RULE_NOT_FOUND');
  await repo.deleteRule(ctx.client, ctx.companyId, id);
  await audit(ctx, AUDIT_ACTIONS.APPROVAL_RULE_DELETED, id, before, []);
  return listRules(ctx);
}
