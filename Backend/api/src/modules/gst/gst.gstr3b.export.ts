import { isGstr3bExportFormat, periodLabel, periodRange, type Gstr3bHeads, type Gstr3bView, type Gstr3bExportQuery } from '@books/shared';
import { Decimal } from 'decimal.js';

import { buildGstr3bWorking } from './gst.gstr3b.service.js';
import * as rulesRepo from './gst.rules.repository.js';
import { assertValidPeriod } from './gst.settings.service.js';
import { ruleResolver } from './gst.source.js';
import type { GstCtx } from './gst.types.js';
import { gstr3bPdfFooter, gstr3bPdfHtml, type Gstr3bPdfModel, type Gstr3bTable } from './templates/gstr3b-pdf.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { writeTemplateWorkbook, type TemplateSheet } from '../../lib/excel.js';
import { renderPdf } from '../../lib/pdf.js';
import { recordOn } from '../audit/audit.service.js';
import * as brandingService from '../branding/branding.service.js';

/**
 * T-1907 D7 - GSTR-3B file output. One `buildGstr3bWorking` pass feeds both the workbook and the PDF; the tables are built
 * once (`buildTables`) in the portal's layout and rendered two ways. The workbook needs `confirmed=true` (HANDOFF section
 * 9.4) and the guards run before any data is read. Exactly one audit row per file, in the request transaction. Labels are
 * English: this is the accountant's working paper for keying the return into the portal.
 */

export interface Gstr3bFile {
  body: Buffer;
  contentType: string;
  filename: string;
  disposition: 'attachment' | 'inline';
}

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const TEXT_AMOUNT_NOTE = "Some amounts exceed Excel's exact-number range and are shown as text.";
const HEAD_LABEL = { igst: 'IGST', cgst: 'CGST', sgst: 'SGST / UTGST', cess: 'Cess' } as const;
const HEADS = ['igst', 'cgst', 'sgst', 'cess'] as const;

const headCells = (h: Gstr3bHeads): string[] => [h.igst, h.cgst, h.sgst, h.cess];
const taxCols = (): Gstr3bTable['columns'] => HEADS.map((h) => ({ label: HEAD_LABEL[h], kind: 'money' as const }));

export function buildTables(v: Gstr3bView): Gstr3bTable[] {
  const t31: Gstr3bTable = {
    sheet: '3.1 Outward',
    title: '3.1 Outward supplies and inward supplies liable to reverse charge',
    columns: [{ label: 'Nature of supplies', kind: 'text', width: 52 }, { label: 'Total taxable value', kind: 'money' }, ...taxCols()],
    rows: [
      { cells: ['(a) Outward taxable supplies (other than zero rated, nil rated and exempted)', v.t31.a.taxable, ...headCells(v.t31.a)] },
      { cells: ['(b) Outward taxable supplies (zero rated)', v.t31.b.taxable, v.t31.b.igst, '0.00', '0.00', v.t31.b.cess] },
      { cells: ['(c) Other outward supplies (nil rated, exempted)', v.t31.c.taxable, '0.00', '0.00', '0.00', '0.00'] },
      { cells: ['(d) Inward supplies (liable to reverse charge)', v.t31.d.taxable, ...headCells(v.t31.d)] },
      { cells: ['(e) Non-GST outward supplies', v.t31.e.taxable, '0.00', '0.00', '0.00', '0.00'] },
      { cells: ['3.1.1 Supplies through e-commerce operators (not computed)', v.t311.taxable, v.t311.igst, v.t311.cgst, v.t311.sgst, v.t311.cess], kind: 'note' },
    ],
  };

  const posTotal = v.t32.reduce((n, r) => ({ taxable: n.taxable.plus(r.taxable), igst: n.igst.plus(r.igst) }), { taxable: new Decimal(0), igst: new Decimal(0) });
  const t32: Gstr3bTable = {
    sheet: '3.2 Interstate B2C',
    title: '3.2 Inter-state supplies to unregistered persons, by place of supply',
    note: 'Composition taxable persons and UIN holders: nil (not modelled).',
    columns: [{ label: 'Place of supply', kind: 'text', width: 30 }, { label: 'Total taxable value', kind: 'money' }, { label: 'IGST', kind: 'money' }],
    rows: [
      ...(v.t32.length === 0 ? [{ cells: ['No inter-state supplies to unregistered persons', null, null], kind: 'note' as const }] : v.t32.map((r) => ({ cells: [r.placeOfSupply, r.taxable, r.igst] }))),
      { cells: ['Total', posTotal.taxable.toFixed(2), posTotal.igst.toFixed(2)], kind: 'total' },
    ],
  };

  const t4 = v.t4;
  const sumHeads = (...hs: Gstr3bHeads[]): string[] => HEADS.map((k) => hs.reduce((n, h) => n.plus(h[k]), new Decimal(0)).toFixed(2));
  const t4Table: Gstr3bTable = {
    sheet: '4 ITC',
    title: '4 Eligible input tax credit',
    note: v.basis === 'matched_2b' && !v.basisFallback ? 'Credit shown is limited to supplier bills that match GSTR-2B.' : 'Credit shown follows the books (no GSTR-2B used for at least one month).',
    columns: [{ label: 'Details', kind: 'text', width: 56 }, ...taxCols()],
    rows: [
      { cells: ['(A) ITC available (whether in full or part)', null, null, null, null], kind: 'group' },
      { cells: ['(1) Import of goods', ...headCells(t4.a1)] },
      { cells: ['(2) Import of services', ...headCells(t4.a2)] },
      { cells: ['(3) Inward supplies liable to reverse charge (other than 1 and 2)', ...headCells(t4.a3)] },
      { cells: ['(4) Inward supplies from ISD', ...headCells(t4.a4)] },
      { cells: ['(5) All other ITC', ...headCells(t4.a5)] },
      { cells: ['Total ITC available (A)', ...sumHeads(t4.a1, t4.a2, t4.a3, t4.a4, t4.a5)], kind: 'total' },
      { cells: ['(B) ITC reversed', null, null, null, null], kind: 'group' },
      { cells: ['(1) As per rules 38, 42, 43 and section 17(5)', ...headCells(t4.b1)] },
      { cells: ['(2) Others', ...headCells(t4.b2)] },
      { cells: ['(C) Net ITC available (A) - (B)', ...headCells(t4.c)], kind: 'total' },
      { cells: ['(D) Other details (information only)', null, null, null, null], kind: 'group' },
      { cells: ['(1) ITC reclaimed which was reversed earlier', ...headCells(t4.d1)] },
      { cells: ['(2) Credit past the ITC deadline (not claimed)', ...headCells(t4.d2)] },
    ],
  };

  const t5Table: Gstr3bTable = {
    sheet: '5 Exempt nil non-GST',
    title: '5 Values of exempt, nil-rated and non-GST inward supplies',
    note: 'Inward lines with a 0 % tax rate, by the company classification. Lines with no tax rate are not included.',
    columns: [{ label: 'Nature of supplies', kind: 'text', width: 44 }, { label: 'Inter-State supplies', kind: 'money' }, { label: 'Intra-State supplies', kind: 'money' }],
    rows: [
      { cells: ['From a supplier under composition scheme, exempt and nil rated supply', v.t5.exemptNil.inter, v.t5.exemptNil.intra] },
      { cells: ['Non-GST supply', v.t5.nonGst.inter, v.t5.nonGst.intra] },
      { cells: ['5.1 Interest and late fee: enter on the portal if applicable (not computed)', '0.00', '0.00'], kind: 'note' },
    ],
  };

  const used = (to: (typeof HEADS)[number]): string =>
    v.t61.utilisation.filter((u) => u.to === to).reduce((n, u) => n.plus(u.amount), new Decimal(0)).toFixed(2);
  const cashOf = (h: (typeof HEADS)[number]): Decimal => new Decimal(v.t61.cashPayable.other[h]).plus(v.t61.cashPayable.rcm[h]);
  const payRows: Gstr3bTable['rows'] = HEADS.map((h) => ({
    cells: [HEAD_LABEL[h], v.t61.liability.other[h], v.t61.liability.rcm[h], v.t61.credit[h], used(h), v.t61.cashPayable.other[h], v.t61.cashPayable.rcm[h], cashOf(h).toFixed(2), v.t61.creditCarriedForward[h]],
  }));
  payRows.push({ cells: ['Total cash payable', null, null, null, null, null, null, v.t61.cashPayable.total, null], kind: 'total' });
  const t61: Gstr3bTable = {
    sheet: '6.1 Payment',
    title: '6.1 Payment of tax and set-off',
    note: 'Suggested order under rule 88A; the accountant may change it on the portal. Reverse-charge tax is always paid in cash.',
    columns: [
      { label: 'Head', kind: 'text', width: 44 },
      { label: 'Payable (other than RCM)', kind: 'money' },
      { label: 'Payable (RCM)', kind: 'money' },
      { label: 'ITC (4C)', kind: 'money' },
      { label: 'Paid through ITC', kind: 'money' },
      { label: 'Cash (other)', kind: 'money' },
      { label: 'Cash (RCM)', kind: 'money' },
      { label: 'Cash total', kind: 'money' },
      { label: 'ITC carried forward', kind: 'money' },
    ],
    rows: payRows,
  };

  const utilisation: Gstr3bTable = {
    sheet: '6.1 Set-off',
    title: '6.1 Suggested ITC utilisation',
    note: 'Order: IGST credit first against IGST, then CGST or SGST (the head whose own credit is short first); CGST and SGST credit against their own head, then IGST; cess only against cess; never CGST against SGST.',
    columns: [{ label: 'Credit of', kind: 'text', width: 24 }, { label: 'Used against', kind: 'text', width: 24 }, { label: 'Amount', kind: 'money' }],
    rows:
      v.t61.utilisation.length === 0
        ? [{ cells: ['No credit is used this period', null, null], kind: 'note' }]
        : v.t61.utilisation.map((u) => ({ cells: [HEAD_LABEL[u.from], HEAD_LABEL[u.to], u.amount] })),
  };

  const reasonLabel = { not_in_2b: 'Not in GSTR-2B (credit waits until the supplier reports it)', past_deadline: 'Past the ITC deadline' } as const;
  const notClaimed: Gstr3bTable = {
    sheet: 'Not claimed',
    title: 'Not claimed this period',
    columns: [{ label: 'Reason', kind: 'text', width: 56 }, { label: 'Documents', kind: 'text' }, ...taxCols()],
    rows:
      v.notClaimed.length === 0
        ? [{ cells: ['Nothing is held back', null, null, null, null, null], kind: 'note' }]
        : v.notClaimed.map((n) => ({ cells: [reasonLabel[n.reason], String(n.documentCount), ...headCells(n.heads)] })),
  };

  const lineLabel = { output: 'Output tax (3.1 a + b) vs Output ledgers', input: 'Input credit vs Input ledgers', rcm: 'Reverse charge (3.1 d) vs RCM payable ledgers' } as const;
  const booksCheck: Gstr3bTable = {
    sheet: 'Books check',
    title: 'Books check',
    note: 'Information only. Differences usually come from late credit notes, manual journals to tax ledgers, or documents posted after the figures were last reviewed. Difference = GSTR-3B working minus ledgers.',
    columns: [{ label: 'Check', kind: 'text', width: 52 }, { label: 'Head', kind: 'text' }, { label: 'GSTR-3B working', kind: 'money' }, { label: 'Ledgers', kind: 'money' }, { label: 'Difference', kind: 'money' }],
    rows: v.booksCheck.map((r) => ({ cells: [lineLabel[r.line], HEAD_LABEL[r.head], r.working, r.ledgers, r.difference], kind: new Decimal(r.difference).isZero() ? ('data' as const) : ('total' as const) })),
  };

  return [t31, t32, t4Table, t5Table, t61, utilisation, notClaimed, booksCheck];
}

function istStamp(date: Date): string {
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(date);
  const get = (t: string): string => p.find((x) => x.type === t)?.value ?? '';
  return `${get('day')}-${get('month')}-${get('year')} ${get('hour')}:${get('minute')}`;
}

const periodToken = (period: string): string => {
  const r = periodRange(period);
  return r.kind === 'month' ? r.fp : period;
};

const basisText = (v: Gstr3bView): string =>
  v.basis === 'books' ? 'ITC basis: books (all eligible bills of the period)' : v.basisFallback ? 'ITC basis: GSTR-2B match, but a month has no 2B uploaded, so the books figure was used for it' : 'ITC basis: matched with GSTR-2B';

async function audit(ctx: GstCtx, action: string, period: string, format: string): Promise<void> {
  await recordOn(
    ctx.client,
    { action, scopeType: 'company', scopeId: ctx.companyId, companyId: ctx.companyId, entityType: 'gst_return', entityId: ctx.companyId, summary: { returnType: 'gstr3b', period, format } },
    ctx.actor,
  );
}

export async function exportGstr3b(ctx: GstCtx, query: Gstr3bExportQuery): Promise<Gstr3bFile> {
  if (query.confirmed !== 'true') throw new AppError('GST_EXPORT_NOT_CONFIRMED');
  if (!isGstr3bExportFormat(query.format)) throw new AppError('GST_EXPORT_FORMAT_UNKNOWN');
  assertValidPeriod(query.period);
  const view = await buildGstr3bWorking(ctx, query.period);
  const brand = await brandingService.getDocumentBrand(ctx.client, ctx.companyId);
  const rule = ruleResolver(await rulesRepo.listAllRules(ctx.client));
  const asOf = view.range.to;
  const label = periodLabel(view.period);
  const heading = [`${view.company.legalName} - GSTR-3B working`, `GSTIN ${view.company.gstin}   |   ${label} (${view.range.from} to ${view.range.to})`, `Prepared with ${brand.name} on ${istStamp(new Date())} IST`];

  const kv = (k: string, val: string): { cells: (string | null)[]; bold?: boolean } => ({ cells: [k, val] });
  const cover: TemplateSheet = {
    name: 'Cover',
    preamble: heading,
    columns: [{ header: 'Item', kind: 'text', width: 40 }, { header: 'Value', kind: 'text', width: 70 }],
    rows: [
      kv('Company', view.company.legalName),
      kv('GSTIN', view.company.gstin),
      kv('Return period', label),
      kv('ITC basis', basisText(view)),
      kv('Credit note deadline (month-day)', rule('credit_note_deadline', asOf)),
      kv('ITC claim deadline (month-day)', rule('itc_deadline', asOf)),
      kv('2B match tolerance', rule('itc_match_tolerance', asOf)),
      kv('Reverse charge credit', 'Taken in the period of the document'),
      kv('Late credit notes', 'Do not reduce 3.1'),
      kv('Blocked and reversal credit', 'Shown in 4A(5) and reversed in 4B(1)'),
      { cells: ['Readiness checks', null], bold: true },
      ...(view.checks.length === 0 ? [kv('All clear', 'No issues found')] : view.checks.map((c) => kv(`${c.severity.toUpperCase()}: ${c.code}`, String(c.count)))),
    ],
  };
  const sheets: TemplateSheet[] = [
    cover,
    ...buildTables(view).map((t): TemplateSheet => ({
      name: t.sheet,
      preamble: [...heading.slice(0, 2), t.title, ...(t.note ? [t.note] : [])],
      columns: t.columns.map((c) => ({ header: c.label, kind: c.kind, ...(c.width ? { width: c.width } : {}) })),
      rows: t.rows.map((r) => ({ cells: r.cells, ...(r.kind === 'total' || r.kind === 'group' ? { bold: true } : {}), ...(r.kind === 'total' ? { topBorder: true } : {}) })),
    })),
  ];

  const body = await writeTemplateWorkbook(sheets, { textAmountNote: TEXT_AMOUNT_NOTE });
  await audit(ctx, AUDIT_ACTIONS.GST_RETURN_EXPORTED, query.period, 'xlsx');
  return { body, contentType: XLSX_TYPE, filename: `GSTR3B_${view.company.gstin}_${periodToken(query.period)}.xlsx`, disposition: 'attachment' };
}

export async function printGstr3b(ctx: GstCtx, period: string): Promise<Gstr3bFile> {
  assertValidPeriod(period);
  const view = await buildGstr3bWorking(ctx, period);
  const brand = await brandingService.getDocumentBrand(ctx.client, ctx.companyId);
    const model: Gstr3bPdfModel = {
    brand,
    company: { name: view.company.legalName, gstin: view.company.gstin },
    title: 'GSTR-3B working',
    periodLine: `${periodLabel(period)} (${view.range.from} to ${view.range.to})`,
    basisLine: basisText(view),
    tables: buildTables(view),
    footerLeft: `Prepared with ${brand.name} on ${istStamp(new Date())} IST`,
  };
  const { pdf } = await renderPdf(gstr3bPdfHtml(model), {
    format: 'A4',
    margin: { top: '12mm', right: '10mm', bottom: '16mm', left: '10mm' },
    footerTemplate: gstr3bPdfFooter(model),
    unavailableReason: 'REPORTS_PDF_UNAVAILABLE',
  });
  await audit(ctx, AUDIT_ACTIONS.GST_RETURN_PRINTED, period, 'pdf');
  return { body: pdf, contentType: 'application/pdf', filename: `GSTR3B_${view.company.gstin}_${periodToken(period)}.pdf`, disposition: 'inline' };
}
