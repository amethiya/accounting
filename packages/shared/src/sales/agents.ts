import { z } from 'zod';

import { agentCommissionPercent, expectedVersion } from './common.js';
import { VALIDATION_CODES } from '../validation-codes.js';

/**
 * Agents and brokers who bring sales. The agent is recorded on the sales document with the commission agreed for
 * that sale; the reports work the commission out. Nothing here posts to the books.
 */
export const agentStatus = z.enum(['active', 'inactive']);
export type AgentStatus = z.infer<typeof agentStatus>;

const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max, VALIDATION_CODES.TOO_LONG)
    .nullish()
    .transform((v) => v || null);

export const agentBody = z
  .object({
    name: z.string().trim().min(1, VALIDATION_CODES.REQUIRED).max(120, VALIDATION_CODES.TOO_LONG),
    phone: optional(20).refine((v) => v === null || /^[0-9+() -]{6,20}$/.test(v), VALIDATION_CODES.PHONE_INVALID),
    email: optional(254).refine((v) => v === null || z.string().email().safeParse(v).success, VALIDATION_CODES.EMAIL_INVALID),
    commissionPercent: agentCommissionPercent.default('0'),
    notes: optional(500),
    status: agentStatus.default('active'),
  })
  .strict();
export type AgentBody = z.infer<typeof agentBody>;

export const updateAgentBody = agentBody.extend({ expectedVersion });
export type UpdateAgentBody = z.infer<typeof updateAgentBody>;

export const agentListQuery = z.object({ status: agentStatus.optional(), search: z.string().trim().max(120).optional() });
export type AgentListQuery = z.infer<typeof agentListQuery>;

export const agentView = z.object({
  id: z.string().uuid(),
  name: z.string(),
  phone: z.string().nullable(),
  email: z.string().nullable(),
  commissionPercent: z.string(),
  notes: z.string().nullable(),
  status: agentStatus,
  version: z.number().int(),
  /** Posted invoices that name this agent. */
  invoiceCount: z.number().int(),
});
export type AgentView = z.infer<typeof agentView>;

export const agentListResponse = z.object({ data: z.array(agentView) });

/** Says, after the invoice is posted, who brought the sale. Null takes the agent off. */
export const setInvoiceAgentBody = z
  .object({ expectedVersion, agentId: z.string().uuid().nullable(), agentCommissionPercent: agentCommissionPercent.nullish() })
  .strict();
export type SetInvoiceAgentBody = z.infer<typeof setInvoiceAgentBody>;
