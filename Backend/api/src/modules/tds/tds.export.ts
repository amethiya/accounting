import { tdsQuarterRange, tdsReturnDueDate, tdsTaxYearLabel, TDS_FORM, type TdsExportQuery } from '@books/shared';
import { Decimal } from 'decimal.js';

import * as read from './tds.read.service.js';
import * as repo from './tds.repository.js';
import type { TdsCtx } from './tds.types.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { writeTemplateWorkbook, type TemplateSheet } from '../../lib/excel.js';
import { recordOn } from '../audit/audit.service.js';
import * as tenancyService from '../tenancy/tenancy.service.js';

/**
 * T-4901 - the quarter's working paper, in the order Form 140 (TDS) and Form 143 (TCS) ask for the figures: deductor,
 * payments to the government, then one line per deduction. It is typed or imported into the return tool by a person;
 * the app never files it. English only, like the GST working papers.
 */

export interface TdsFile {
  body: Buffer;
  contentType: string;
  filename: string;
}

const REASON = { standard: '', no_pan: 'Higher rate: no PAN', lower_certificate: 'Lower rate: certificate' } as const;
const total = (values: string[]): string => values.reduce((a, v) => a.plus(v), new Decimal(0)).toFixed(2);

export async function exportQuarter(ctx: TdsCtx, query: TdsExportQuery): Promise<TdsFile> {
  if (query.confirmed !== 'true') throw new AppError('TDS_EXPORT_CONFIRM_REQUIRED');
  const { kind, taxYear, quarter } = query;
  const range = tdsQuarterRange(taxYear, quarter);
  const tds = kind === 'tds';
  const form = TDS_FORM[kind];
  const entries = (await read.getEntries(ctx, query)).filter((e) => ['recorded', 'depositing', 'deposited'].includes(e.view.state));
  const deposits = (await read.getDeposits(ctx, query)).filter((d) => d.state === 'paid').sort((a, b) => a.depositDate.localeCompare(b.depositDate));
  const depositNo = new Map(deposits.map((d, i) => [d.id, String(i + 1)]));
  const sections = await read.sectionsOn(ctx, range.to);
  const settings = await repo.findSettings(ctx.client, ctx.companyId);
  const company = await tenancyService.getCompanyDeductorProfile(ctx.client, ctx.companyId);
  const label = tdsTaxYearLabel(taxYear);
  const unpaid = entries.filter((e) => e.view.state !== 'deposited');

  const sheets: TemplateSheet[] = [
    {
      name: tds ? 'Deductor' : 'Collector',
      preamble: [`Working paper for Form ${form}, tax year ${label}, ${quarter}`, 'Not filed with the government. Check it, then prepare the return in the official tool.'],
      columns: [{ header: 'Field', kind: 'text', width: 34 }, { header: 'Value', kind: 'text', width: 60 }],
      rows: [
        ['Name', company.name],
        ['TAN', settings?.tan ?? 'NOT ENTERED'],
        ['PAN', company.pan ?? 'NOT ENTERED'],
        ['Address', company.address],
        ['Person responsible', settings?.responsibleName ?? ''],
        ['Designation', settings?.responsibleDesignation ?? ''],
        ['Quarter', `${range.from} to ${range.to}`],
        ['Return due', tdsReturnDueDate(taxYear, quarter)],
        [tds ? 'Tax deducted' : 'Tax collected', total(entries.map((e) => e.tax))],
        ['Not yet paid to the government', total(unpaid.map((e) => e.tax))],
      ].map((cells) => ({ cells })),
    },
    {
      name: 'Challans',
      columns: [
        { header: 'Sl. no.', kind: 'count', width: 8 },
        { header: 'Tax', kind: 'money', width: 16 },
        { header: 'Interest', kind: 'money', width: 14 },
        { header: 'Fee', kind: 'money', width: 14 },
        { header: 'Total paid', kind: 'money', width: 16 },
        { header: 'BSR code', kind: 'text', width: 12 },
        { header: 'Date paid', kind: 'date', width: 14 },
        { header: 'Challan serial no.', kind: 'text', width: 18 },
        { header: 'Voucher', kind: 'text', width: 18 },
      ],
      rows: [
        ...deposits.map((d) => ({ cells: [depositNo.get(d.id)!, d.tax, d.interest, d.fee, d.total, d.bsrCode, d.depositDate, d.challanSerial, d.voucherNumber] })),
        { cells: [null, total(deposits.map((d) => d.tax)), total(deposits.map((d) => d.interest)), total(deposits.map((d) => d.fee)), total(deposits.map((d) => d.total)), null, null, null, null], bold: true, topBorder: true },
      ],
    },
    {
      name: tds ? 'Deductions' : 'Collections',
      columns: [
        { header: 'Sl. no.', kind: 'count', width: 8 },
        { header: 'Challan sl. no.', kind: 'count', width: 10 },
        { header: 'PAN', kind: 'text', width: 14 },
        { header: 'Name', kind: 'text', width: 32 },
        { header: 'Section code', kind: 'text', width: 10 },
        { header: 'Nature', kind: 'text', width: 34 },
        { header: 'Section', kind: 'text', width: 22 },
        { header: tds ? 'Date deducted' : 'Date collected', kind: 'date', width: 14 },
        { header: tds ? 'Amount paid or credited' : 'Amount received or debited', kind: 'money', width: 18 },
        { header: 'Rate %', kind: 'quantity', width: 9 },
        { header: tds ? 'Tax deducted' : 'Tax collected', kind: 'money', width: 16 },
        { header: 'Tax paid to government', kind: 'money', width: 16 },
        { header: 'Reason for a different rate', kind: 'text', width: 24 },
        { header: 'Certificate no.', kind: 'text', width: 18 },
        { header: 'Document', kind: 'text', width: 18 },
        { header: 'Voucher', kind: 'text', width: 18 },
      ],
      rows: [
        ...entries.map((e, i) => ({
          cells: [
            String(i + 1),
            e.view.state === 'deposited' ? (depositNo.get(e.view.depositId!) ?? null) : null,
            e.pan ?? 'PANNOTAVBL',
            e.partyName,
            e.sectionCode,
            sections.get(e.sectionCode)?.name ?? '',
            sections.get(e.sectionCode)?.statuteRef ?? '',
            e.deductionDate,
            e.base,
            e.rate,
            e.tax,
            e.view.state === 'deposited' ? e.tax : '0.00',
            REASON[e.rateReason],
            e.certificateNumber,
            e.sourceNumber,
            e.view.voucherNumber,
          ],
        })),
        {
          cells: [null, null, null, 'Total', null, null, null, null, total(entries.map((e) => e.base)), null, total(entries.map((e) => e.tax)), total(entries.filter((e) => e.view.state === 'deposited').map((e) => e.tax)), null, null, null, null],
          bold: true,
          topBorder: true,
        },
      ],
    },
  ];
  const body = await writeTemplateWorkbook(sheets, { textAmountNote: "Some amounts exceed Excel's exact-number range and are shown as text." });
  await recordOn(
    ctx.client,
    {
      action: AUDIT_ACTIONS.TDS_WORKING_EXPORTED,
      scopeType: 'company',
      scopeId: ctx.companyId,
      companyId: ctx.companyId,
      entityType: 'tds_document',
      entityId: ctx.companyId,
      summary: { kind, taxYear, quarter, entries: entries.length },
    },
    ctx.actor,
  );
  return { body, contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', filename: `${kind}-form-${form}-${label}-${quarter}.xlsx`.toLowerCase() };
}
