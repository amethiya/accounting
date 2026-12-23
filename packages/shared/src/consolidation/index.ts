import { z } from 'zod';

import { unsignedMoneyString } from '../masters/common.js';

/**
 * M25 - group reports: a person's own groups of companies, the combined statements over them, and the manual
 * adjustments that take out business done between the companies. Money is a decimal STRING.
 */
export const GROUP_MIN_COMPANIES = 2;
export const GROUP_MAX_COMPANIES = 20;

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const companyGroupBody = z
  .object({
    name: z.string().trim().min(1).max(80),
    companyIds: z.array(z.string().uuid()).min(GROUP_MIN_COMPANIES).max(GROUP_MAX_COMPANIES),
  })
  .strict();
export type CompanyGroupBody = z.infer<typeof companyGroupBody>;

export const updateCompanyGroupBody = companyGroupBody.extend({ expectedVersion: z.number().int().min(1) }).strict();
export type UpdateCompanyGroupBody = z.infer<typeof updateCompanyGroupBody>;

export const companyGroupIdParams = z.object({ id: z.string().uuid() });
export const groupAdjustmentParams = companyGroupIdParams.extend({ adjustmentId: z.string().uuid() });

export const companyGroupView = z.object({
  id: z.string().uuid(),
  name: z.string(),
  version: z.number().int(),
  /** `name` is null for a company whose full reports the person can no longer open. */
  companies: z.array(z.object({ id: z.string().uuid(), name: z.string().nullable() })),
});
export type CompanyGroupView = z.infer<typeof companyGroupView>;
export const companyGroupsResponse = z.object({ groups: z.array(companyGroupView) });
export type CompanyGroupsResponse = z.infer<typeof companyGroupsResponse>;

export const groupCompanyOptionsQuery = z.object({ search: z.string().trim().max(100).optional() });
export type GroupCompanyOptionsQuery = z.infer<typeof groupCompanyOptionsQuery>;
export const groupCompanyOptionsResponse = z.object({ companies: z.array(z.object({ id: z.string().uuid(), name: z.string() })) });
export type GroupCompanyOptionsResponse = z.infer<typeof groupCompanyOptionsResponse>;

// ------------------------------------------------------------ adjustments

/** A standard account group, the same in every company, that an adjustment line can touch. */
export const adjustmentAccount = z.object({ key: z.string(), name: z.string(), nature: z.enum(['asset', 'liability', 'income', 'expense']) });
export type AdjustmentAccount = z.infer<typeof adjustmentAccount>;

const adjustmentLine = z.object({ accountKey: z.string().min(1).max(40), debit: unsignedMoneyString, credit: unsignedMoneyString });

export const groupAdjustmentBody = z
  .object({
    /** Counts in reports of its own financial year, from this date on. */
    date: isoDate,
    description: z.string().trim().min(1).max(200),
    lines: z.array(adjustmentLine.strict()).min(2).max(20),
  })
  .strict();
export type GroupAdjustmentBody = z.infer<typeof groupAdjustmentBody>;

export const groupAdjustmentView = z.object({
  id: z.string().uuid(),
  date: z.string(),
  description: z.string(),
  lines: z.array(adjustmentLine.extend({ accountName: z.string() })),
});
export type GroupAdjustmentView = z.infer<typeof groupAdjustmentView>;
export const groupAdjustmentsResponse = z.object({ adjustments: z.array(groupAdjustmentView), accounts: z.array(adjustmentAccount) });
export type GroupAdjustmentsResponse = z.infer<typeof groupAdjustmentsResponse>;

// ----------------------------------------------------------------- report

export const GROUP_REPORT_KINDS = ['profit_and_loss', 'balance_sheet', 'trial_balance'] as const;
export type GroupReportKind = (typeof GROUP_REPORT_KINDS)[number];

/** `dateFrom` matters for profit and loss only; the other two are as on `dateTo`. */
export const groupReportQuery = z.object({ kind: z.enum(GROUP_REPORT_KINDS), dateFrom: isoDate, dateTo: isoDate });
export type GroupReportQuery = z.infer<typeof groupReportQuery>;

const figures = { amounts: z.array(z.string()), adjustment: z.string(), total: z.string() };
export const groupReportRow = z.object({
  key: z.string(),
  name: z.string(),
  /** Set on computed rows: the web translates it with the same keys as the single-company statements. */
  labelKey: z.string().optional(),
  depth: z.number().int(),
  ...figures,
});
export type GroupReportRow = z.infer<typeof groupReportRow>;

export const GROUP_REPORT_SECTIONS = ['direct_income', 'direct_expense', 'indirect_income', 'indirect_expense', 'liabilities', 'assets', 'accounts'] as const;
export const GROUP_REPORT_RESULTS = ['gross_profit', 'net_profit', 'total_debit', 'total_credit'] as const;
const reportFigures = z.object(figures);
export type GroupReportFigures = z.infer<typeof reportFigures>;

export const groupReportView = z.object({
  group: z.object({ id: z.string().uuid(), name: z.string() }),
  kind: z.enum(GROUP_REPORT_KINDS),
  dateFrom: z.string(),
  dateTo: z.string(),
  /** Column order of every `amounts` array. */
  companies: z.array(z.object({ id: z.string().uuid(), name: z.string() })),
  /** In `accounts` (trial balance) a figure is signed, debit positive; elsewhere it is on the section's natural side. */
  sections: z.array(z.object({ key: z.enum(GROUP_REPORT_SECTIONS), rows: z.array(groupReportRow), total: reportFigures })),
  results: z.array(z.object({ key: z.enum(GROUP_REPORT_RESULTS), ...figures })),
  balanced: z.boolean(),
  adjustmentCount: z.number().int(),
  warnings: z.array(z.object({ companyName: z.string(), code: z.string(), params: z.record(z.string(), z.string()).optional() })),
});
export type GroupReportView = z.infer<typeof groupReportView>;
