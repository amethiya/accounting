import { z } from 'zod';

/**
 * T-1903: the GSTR-1 export contract. `json` is the offline-tool JSON, `offline_xlsx` the offline tool's Excel layout and
 * `working_xlsx` the readable working paper. `format` and `confirmed` are plain strings at the boundary so a missing
 * confirmation or an unknown format gets its own GST reason (422) rather than a generic validation error.
 */
export const GSTR1_EXPORT_FORMATS = ['json', 'offline_xlsx', 'working_xlsx'] as const;
export type Gstr1ExportFormat = (typeof GSTR1_EXPORT_FORMATS)[number];

export const gstr1ExportQuery = z.object({
  period: z.string().trim().min(1).max(10),
  format: z.string().trim().min(1).max(30),
  /** Must be exactly `true` (HANDOFF section 9.4): no file leaves the system without the user's explicit confirmation. */
  confirmed: z.string().max(10).optional(),
});
export type Gstr1ExportQuery = z.infer<typeof gstr1ExportQuery>;

export const isGstr1ExportFormat = (value: string): value is Gstr1ExportFormat => (GSTR1_EXPORT_FORMATS as readonly string[]).includes(value);

/** Response header carrying the number of error-severity readiness checks, so the web can warn after a download. */
export const GST_READINESS_ERRORS_HEADER = 'X-Gst-Readiness-Errors';
