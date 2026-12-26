import {
  GSTR1_SECTIONS,
  type Gstr1SectionQuery,
  type Gstr1SectionResponse,
  type Gstr1SummaryView,
  type Gstr1Section,
} from '@books/shared';

import type { Gstr1Working } from './gst.gstr1.compute.js';
import { buildGstr1Working } from './gst.gstr1.working.js';
import { computeChecks } from './gst.readiness.service.js';
import { assertGstRegistered, assertValidPeriod } from './gst.settings.service.js';
import type { GstCtx } from './gst.types.js';
import { AppError } from '../../common/errors.js';

/** T-1902 D8/D9: the GSTR-1 summary and section pages, both cut from one `buildGstr1Working` pass. */

export async function getSummary(ctx: GstCtx, period: string): Promise<Gstr1SummaryView> {
  assertValidPeriod(period);
  const company = await assertGstRegistered(ctx);
  const { source, working } = await buildGstr1Working(ctx, period);
  const { input, settings } = source;
  const checks = computeChecks(source, working).map(({ code, severity, count }) => ({ code, severity, count }));
  const asOf = input.range.to;
  const minKey = settings.aatoBand === 'above_5cr' ? 'hsn_min_digits_above_5cr' : 'hsn_min_digits_upto_5cr';
  return {
    period,
    range: { from: input.range.from, to: input.range.to },
    company: { gstin: company.gstin, legalName: company.name, stateCode: company.stateCode },
    sections: working.sections,
    totals: working.totals,
    checks,
    rulesUsed: {
      b2clThreshold: input.ruleAsOf('b2cl_invoice_threshold', asOf),
      creditNoteDeadline: input.ruleAsOf('credit_note_deadline', asOf),
      hsnMinDigits: Number(input.ruleAsOf(minKey, asOf)),
      hsnSplit: working.hsnSplit,
    },
    generatedAt: new Date().toISOString(),
  };
}

const isSection = (s: string): s is Gstr1Section => (GSTR1_SECTIONS as readonly string[]).includes(s);

function matches(section: Gstr1Section, row: Record<string, unknown>, needle: string): boolean {
  const fields: string[] =
    section === 'hsn'
      ? ['hsn', 'description']
      : section === 'docs'
        ? ['seriesKey', 'from', 'to']
        : section === 'b2cs' || section === 'at' || section === 'atadj'
          ? ['placeOfSupply']
          : section === 'nil'
            ? ['supplyType']
            : section === 'eco'
              ? ['shopName', 'shopGstin']
            : ['number', 'counterpartyName', 'counterpartyGstin', 'original.number'];
  return fields.some((f) => {
    const v = f.includes('.') ? (row.original as { number?: string } | undefined)?.number : row[f];
    return typeof v === 'string' && v.toLowerCase().includes(needle);
  });
}

export function pageRows(working: Gstr1Working, section: Gstr1Section, query: Pick<Gstr1SectionQuery, 'page' | 'pageSize' | 'search'>): Gstr1SectionResponse {
  const needle = query.search?.toLowerCase();
  const all = working.rows[section] as Record<string, unknown>[];
  const filtered = needle ? all.filter((r) => matches(section, r, needle)) : all;
  const start = (query.page - 1) * query.pageSize;
  const totals = working.sections.find((s) => s.section === section)!;
  return { section, rows: filtered.slice(start, start + query.pageSize), total: filtered.length, totals } as Gstr1SectionResponse;
}

export async function getSection(ctx: GstCtx, section: string, query: Gstr1SectionQuery): Promise<Gstr1SectionResponse> {
  if (!isSection(section)) throw new AppError('GST_SECTION_UNKNOWN');
  assertValidPeriod(query.period);
  await assertGstRegistered(ctx);
  const { working } = await buildGstr1Working(ctx, query.period);
  return pageRows(working, section, query);
}
