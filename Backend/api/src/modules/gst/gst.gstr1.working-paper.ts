import { periodLabel, type GstSettingsView, type ReadinessCheck, type ReadinessCode, type Gstr1Section } from '@books/shared';

import type { Gstr1Working } from './gst.gstr1.compute.js';
import { posText } from './gst.gstr1.offline-excel.js';
import type { TemplateColumn, TemplateSheet } from '../../lib/excel.js';

/**
 * T-1903 D4 - the readable working-paper workbook: a cover sheet, a summary, one sheet per non-empty section using the
 * T-1902 working-view columns, and an exceptions sheet. Labels are English (the accountant's record); the sheets are
 * built here and written by `writeTemplateWorkbook`, which owns the number and date cells.
 */

const text = (header: string, width?: number): TemplateColumn => ({ header, kind: 'text', ...(width ? { width } : {}) });
const money = (header: string): TemplateColumn => ({ header, kind: 'money' });
const date = (header: string): TemplateColumn => ({ header, kind: 'date' });
const num = (header: string): TemplateColumn => ({ header, kind: 'quantity' });

const SECTION_TITLE: Record<Gstr1Section, string> = {
  b2b: 'B2B invoices (4A)',
  b2cl: 'B2C large invoices (5)',
  b2cs: 'B2C small (7)',
  cdnr: 'Credit notes - registered (9B)',
  cdnur: 'Credit notes - unregistered (9B)',
  exp: 'Exports (6A)',
  nil: 'Nil, exempt and non-GST (8)',
  at: 'Advances received (11A)',
  atadj: 'Advances now invoiced (11B)',
  hsn: 'HSN summary (12)',
  docs: 'Documents issued (13)',
  eco: 'Sales through online shops (14)',
};

export const CHECK_TITLE: Record<ReadinessCode, string> = {
  company_not_registered: 'Company GSTIN or state is missing',
  hsn_missing: 'Item without an HSN or SAC code',
  invoice_number_too_long: 'Invoice number longer than 16 characters',
  customer_gstin_invalid: 'Customer GSTIN fails the checksum',
  hsn_too_short: 'HSN shorter than the required digits',
  unit_unmapped: 'Unit not mapped to a GST unit code',
  unclassified_zero_rate: '0% rate not classified (treated as nil rated)',
  late_credit_note: 'Credit note past the deadline (left out)',
  pending_documents: 'Documents still unposted in this period',
  pos_other_territory: 'Place of supply is Other Territory',
  shop_gstin_missing: 'Online shop without its GSTIN (left out of Table 14)',
  shop_number_missing: 'Online shop sale without an invoice number (not in Table 13)',
  advances_not_reported: 'Receipt not matched to an invoice (is it an advance for services?)',
  advance_not_used: 'Advance not taken off the invoice it paid for',
};

export interface WorkingPaperInput {
  working: Gstr1Working;
  checks: ReadinessCheck[];
  company: { name: string; gstin: string };
  brandName: string;
  generatedAtIst: string;
  settings: Pick<GstSettingsView, 'returnFrequency' | 'itcBasis' | 'aatoBand'>;
  rules: { b2clThreshold: string; creditNoteDeadline: string; hsnMinDigits: number; schemaVersion: string };
}

export function buildWorkingPaperSheets(input: WorkingPaperInput): TemplateSheet[] {
  const { working, checks, company } = input;
  const { rows } = working;
  const period = periodLabel(working.period);
  const heading = [`${company.name} - GSTR-1 working paper`, `GSTIN ${company.gstin}   |   ${period} (${working.range.from} to ${working.range.to})`, `Prepared with ${input.brandName} on ${input.generatedAtIst} IST`];

  const kv = (k: string, v: string): { cells: (string | null)[]; bold?: boolean } => ({ cells: [k, v] });
  const cover: TemplateSheet = {
    name: 'Cover',
    preamble: heading,
    columns: [text('Item', 36), text('Value', 60)],
    rows: [
      kv('Company', company.name),
      kv('GSTIN', company.gstin),
      kv('Return period', `${period} (${working.range.kind})`),
      kv('Return frequency', input.settings.returnFrequency),
      kv('Turnover band', input.settings.aatoBand === 'above_5cr' ? 'Above 5 crore' : 'Up to 5 crore'),
      kv('Posted documents used', String(working.postedCount)),
      kv('B2C large threshold', input.rules.b2clThreshold),
      kv('Credit note deadline (month-day)', input.rules.creditNoteDeadline),
      kv('Minimum HSN digits', String(input.rules.hsnMinDigits)),
      kv('HSN summary split B2B / B2C', working.hsnSplit ? 'Yes' : 'No'),
      kv('Offline JSON schema version', input.rules.schemaVersion),
      { cells: ['Readiness checks', null], bold: true },
      ...(checks.length === 0
        ? [kv('All clear', 'No issues found')]
        : checks.map((c) => kv(`${c.severity.toUpperCase()}: ${CHECK_TITLE[c.code]}`, String(c.count)))),
    ],
  };

  const summary: TemplateSheet = {
    name: 'Summary',
    preamble: heading,
    columns: [text('Section', 36), { header: 'Documents', kind: 'count' }, money('Invoice value'), money('Taxable value'), money('IGST'), money('CGST'), money('SGST / UTGST'), money('Cess')],
    rows: [
      ...working.sections.map((s) => ({ cells: [SECTION_TITLE[s.section], String(s.documentCount), s.invoiceValue, s.taxable, s.igst, s.cgst, s.sgst, s.cess] as (string | null)[] })),
      {
        cells: ['Net outward tax (credit notes and advances now invoiced deducted)', null, null, working.totals.taxable, working.totals.igst, working.totals.cgst, working.totals.sgst, working.totals.cess],
        bold: true,
        topBorder: true,
      },
    ],
  };

  const sheets: TemplateSheet[] = [cover, summary];

  const docColumns = (kind: 'invoice' | 'note'): TemplateColumn[] => [
    text(kind === 'invoice' ? 'Invoice number' : 'Credit note number'),
    date(kind === 'invoice' ? 'Invoice date' : 'Credit note date'),
    ...(kind === 'note' ? [text('Original invoice'), date('Original date')] : []),
    text('Customer', 28),
    text('GSTIN', 20),
    text('Place of supply', 22),
    money('Document value'),
    num('Rate %'),
    money('Taxable value'),
    money('IGST'),
    money('CGST'),
    money('SGST / UTGST'),
    money('Cess'),
  ];
  const docSheet = (section: 'b2b' | 'b2cl' | 'cdnr' | 'cdnur' | 'exp', kind: 'invoice' | 'note'): TemplateSheet => ({
    name: SECTION_TITLE[section].replace(/ \(.*/, '').slice(0, 31),
    preamble: [...heading.slice(0, 2), SECTION_TITLE[section]],
    columns: docColumns(kind),
    rows: rows[section].flatMap((d) =>
      d.items.map((i, n) => ({
        cells: [
          d.number,
          d.date,
          ...(kind === 'note' ? [d.original?.number ?? null, d.original?.date ?? null] : []),
          d.counterpartyName,
          d.counterpartyGstin,
          posText(d.placeOfSupply),
          n === 0 ? d.invoiceValue : null, // the document value once, so the column sums correctly
          i.rate,
          i.taxable,
          i.igst,
          i.cgst,
          i.sgst,
          i.cess,
        ] as (string | null)[],
      })),
    ),
  });
  if (rows.b2b.length > 0) sheets.push(docSheet('b2b', 'invoice'));
  if (rows.b2cl.length > 0) sheets.push(docSheet('b2cl', 'invoice'));
  if (rows.b2cs.length > 0) {
    sheets.push({
      name: 'B2C small',
      preamble: [...heading.slice(0, 2), SECTION_TITLE.b2cs],
      columns: [text('Place of supply', 24), text('Supply'), num('Rate %'), money('Taxable value'), money('IGST'), money('CGST'), money('SGST / UTGST'), money('Cess')],
      rows: rows.b2cs.map((r) => ({ cells: [posText(r.placeOfSupply), r.supplyType === 'INTER' ? 'Inter-State' : 'Intra-State', r.rate, r.taxable, r.igst, r.cgst, r.sgst, r.cess] })),
    });
  }
  if (rows.cdnr.length > 0) sheets.push(docSheet('cdnr', 'note'));
  if (rows.cdnur.length > 0) sheets.push(docSheet('cdnur', 'note'));
  if (rows.exp.length > 0) sheets.push(docSheet('exp', 'invoice'));
  if (rows.nil.length > 0) {
    sheets.push({
      name: 'Nil exempt non-GST',
      preamble: [...heading.slice(0, 2), SECTION_TITLE.nil],
      columns: [text('Supply type', 24), money('Nil rated'), money('Exempt'), money('Non-GST')],
      rows: rows.nil.map((r) => ({ cells: [r.supplyType, r.nilRated, r.exempt, r.nonGst] })),
    });
  }
  for (const table of ['at', 'atadj'] as const) {
    if (rows[table].length === 0) continue;
    sheets.push({
      name: SECTION_TITLE[table].replace(/ \(.*/, ''),
      preamble: [...heading.slice(0, 2), SECTION_TITLE[table]],
      columns: [text('Place of supply', 24), text('Supply'), num('Rate %'), money('Advance without tax'), money('IGST'), money('CGST'), money('SGST / UTGST'), money('Cess')],
      rows: rows[table].map((r) => ({ cells: [posText(r.placeOfSupply), r.supplyType === 'INTER' ? 'Inter-State' : 'Intra-State', r.rate, r.taxable, r.igst, r.cgst, r.sgst, r.cess] })),
    });
  }
  if (rows.hsn.length > 0) {
    sheets.push({
      name: 'HSN summary',
      preamble: [...heading.slice(0, 2), SECTION_TITLE.hsn],
      columns: [text('Split'), text('HSN / SAC'), text('Description', 30), text('UQC'), num('Quantity'), num('Rate %'), money('Total value'), money('Taxable value'), money('IGST'), money('CGST'), money('SGST / UTGST'), money('Cess')],
      rows: rows.hsn.map((r) => ({ cells: [r.split === null ? 'All' : r.split.toUpperCase(), r.hsn, r.description, r.uqc, r.quantity, r.rate, r.totalValue, r.taxable, r.igst, r.cgst, r.sgst, r.cess] })),
    });
  }
  if (rows.docs.length > 0) {
    sheets.push({
      name: 'Documents issued',
      preamble: [...heading.slice(0, 2), SECTION_TITLE.docs],
      columns: [text('Nature of document', 28), text('Series', 20), text('From'), text('To'), { header: 'Total', kind: 'count' }, { header: 'Cancelled', kind: 'count' }, { header: 'Net issued', kind: 'count' }],
      rows: rows.docs.map((r) => ({ cells: [r.docType === 'invoice' ? 'Invoices for outward supply' : 'Credit Note', r.seriesKey, r.from, r.to, String(r.total), String(r.cancelled), String(r.netIssued)] })),
    });
  }

  if (rows.eco.length > 0) {
    sheets.push({
      name: 'Online shops',
      preamble: [...heading.slice(0, 2), SECTION_TITLE.eco, 'These sales are also in the tables above; they are not added again.'],
      columns: [text('Shop', 28), text('GSTIN', 20), money('Net taxable value'), money('IGST'), money('CGST'), money('SGST / UTGST'), money('Cess')],
      rows: rows.eco.map((r) => ({ cells: [r.shopName, r.shopGstin, r.taxable, r.igst, r.cgst, r.sgst, r.cess] })),
    });
  }

  const exceptionRows: TemplateSheet['rows'] = checks.flatMap((c) => {
    const lead = { cells: [c.severity, CHECK_TITLE[c.code], String(c.count), null, null, null] as (string | null)[], bold: true };
    const samples = c.sample.map((s) => ({ cells: [null, null, null, s.label, s.date, s.detail] as (string | null)[] }));
    const more = c.count > c.sample.length ? [{ cells: [null, null, null, `and ${c.count - c.sample.length} more`, null, null] as (string | null)[] }] : [];
    return [lead, ...samples, ...more];
  });
  sheets.push({
    name: 'Exceptions',
    preamble: [...heading.slice(0, 2), 'Exceptions found by the readiness checks'],
    columns: [text('Severity', 12), text('Check', 48), { header: 'Count', kind: 'count' }, text('Document / item', 24), date('Date'), text('Detail', 36)],
    rows: exceptionRows.length > 0 ? exceptionRows : [{ cells: ['ok', 'No exceptions found', null, null, null, null] }],
  });

  return sheets;
}
