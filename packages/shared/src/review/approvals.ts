import { z } from 'zod';

import { reviewRoute } from './engine.js';
import { unsignedMoneyString } from '../masters/common.js';

/**
 * M20 — approval rules: which documents need which people to approve, in order. Configuration on the review engine,
 * not a second engine. An amount band includes its minimum and excludes its maximum, so bands placed end to end
 * neither overlap nor leave a gap. Money is a decimal STRING.
 */
export const APPROVAL_MAX_LEVELS = 5;
export const APPROVAL_RULE_NAME_MAX = 80;

export const approvalRuleBody = z
  .object({
    name: z.string().trim().min(1).max(APPROVAL_RULE_NAME_MAX),
    route: reviewRoute,
    /** Null means every document type. */
    documentType: z.string().min(1).max(41).nullable(),
    minAmount: unsignedMoneyString,
    /** Null means no upper limit. Exclusive. */
    maxAmount: unsignedMoneyString.nullable(),
    isActive: z.boolean(),
    /** Level 1 first. */
    roleIds: z.array(z.string().uuid()).min(1).max(APPROVAL_MAX_LEVELS),
  })
  .strict();
export type ApprovalRuleBody = z.infer<typeof approvalRuleBody>;

export const updateApprovalRuleBody = approvalRuleBody.extend({ expectedVersion: z.number().int().min(1) }).strict();
export type UpdateApprovalRuleBody = z.infer<typeof updateApprovalRuleBody>;

export const approvalRuleIdParams = z.object({ id: z.string().uuid() });

export const approvalRoleView = z.object({ id: z.string().uuid(), slug: z.string(), name: z.string() });
export type ApprovalRoleView = z.infer<typeof approvalRoleView>;

export const approvalRuleView = z.object({
  id: z.string().uuid(),
  name: z.string(),
  route: reviewRoute,
  documentType: z.string().nullable(),
  minAmount: unsignedMoneyString,
  maxAmount: unsignedMoneyString.nullable(),
  isActive: z.boolean(),
  version: z.number().int(),
  steps: z.array(z.object({ level: z.number().int(), role: approvalRoleView })),
});
export type ApprovalRuleView = z.infer<typeof approvalRuleView>;

/** Roles that can be put on a level, per route, with the modules each may approve. */
export const approvalRoleOption = approvalRoleView.extend({ route: reviewRoute, approveModules: z.array(z.string()) });
export type ApprovalRoleOption = z.infer<typeof approvalRoleOption>;

export const approvalRulesResponse = z.object({
  rules: z.array(approvalRuleView),
  roleOptions: z.array(approvalRoleOption),
  /** The firm that currently checks this company's documents, if any: a `practice` rule does nothing without one. */
  managingFirm: z.object({ id: z.string().uuid(), name: z.string() }).nullable(),
});
export type ApprovalRulesResponse = z.infer<typeof approvalRulesResponse>;
