import { INDIAN_STATES, type Gstr1AdvanceRow, type Gstr1DocRow, type Gstr1HsnRow } from '@books/shared';

import type { Gstr1Working } from './gst.gstr1.compute.js';
import type { TemplateColumn, TemplateSheet } from '../../lib/excel.js';

/**
 * T-1903 D3 - the ONE place the GST offline tool's GSTR-1 Excel template layout lives (sheet names, column headers,
 * their order). When the offline template changes, only this file changes. One row per document per rate.
 */

const text = (header: string, width?: number): TemplateColumn => ({ header, kind: 'text', ...(width ? { width } : {}) });
const money = (header: string): TemplateColumn => ({ header, kind: 'money' });
const date = (header: string): TemplateColumn => ({ header, kind: 'date', dateFormat: 'dd-mmm-yyyy' });
const rateColumn = (): TemplateColumn => ({ header: 'Rate', kind: 'quantity' });

const STATE_NAME = new Map(INDIAN_STATES.map((s) => [s.code, s.name]));
/** `27` -> `27-Maharashtra`, the template's place-of-supply text. */
export const posText = (code: string): string => `${code}-${STATE_NAME.get(code) ?? code}`;

const EMPTY_PERCENT = null; // "Applicable % of Tax Rate" is blank unless a reduced-rate regime applies (not modelled).

export function toOfflineSheets(working: Gstr1Working): TemplateSheet[] {
  const { rows } = working;

  const perRate = (docs: Gstr1DocRow[], lead: (d: Gstr1DocRow) => (string | null)[], tail: (d: Gstr1DocRow, i: Gstr1DocRow['items'][number]) => (string | null)[]): TemplateSheet['rows'] =>
    docs.flatMap((d) => d.items.map((i) => ({ cells: [...lead(d), ...tail(d, i)] })));

  const b2b: TemplateSheet = {
    name: 'b2b,sez,de',
    columns: [
      text('GSTIN/UIN of Recipient', 22),
      text('Receiver Name', 30),
      text('Invoice Number'),
      date('Invoice date'),
      money('Invoice Value'),
      text('Place Of Supply', 24),
      text('Reverse Charge', 14),
      text('Applicable % of Tax Rate', 16),
      text('Invoice Type', 22),
      text('E-Commerce GSTIN', 20),
      rateColumn(),
      money('Taxable Value'),
      money('Cess Amount'),
    ],
    rows: perRate(
      rows.b2b,
      (d) => [d.counterpartyGstin, d.counterpartyName, d.number, d.date, d.invoiceValue, posText(d.placeOfSupply), 'N', EMPTY_PERCENT, 'Regular', null],
      (_d, i) => [i.rate, i.taxable, i.cess],
    ),
  };

  const b2cl: TemplateSheet = {
    name: 'b2cl',
    columns: [text('Invoice Number'), date('Invoice Date'), money('Invoice Value'), text('Place Of Supply', 24), text('Applicable % of Tax Rate', 16), rateColumn(), money('Taxable Value'), money('Cess Amount'), text('E-Commerce GSTIN', 20)],
    rows: perRate(
      rows.b2cl,
      (d) => [d.number, d.date, d.invoiceValue, posText(d.placeOfSupply), EMPTY_PERCENT],
      (_d, i) => [i.rate, i.taxable, i.cess, null],
    ),
  };

  const b2cs: TemplateSheet = {
    name: 'b2cs',
    columns: [text('Type'), text('Place Of Supply', 24), text('Applicable % of Tax Rate', 16), rateColumn(), money('Taxable Value'), money('Cess Amount'), text('E-Commerce GSTIN', 20)],
    rows: rows.b2cs.map((r) => ({ cells: ['OE', posText(r.placeOfSupply), EMPTY_PERCENT, r.rate, r.taxable, r.cess, null] })),
  };

  // The reason for issuing a note is not captured on the credit note working row: "07-Others" is the template's catch-all.
  const REASON = '07-Others';
  const cdnr: TemplateSheet = {
    name: 'cdnr',
    columns: [
      text('GSTIN/UIN of Recipient', 22),
      text('Receiver Name', 30),
      text('Invoice/Advance Receipt Number', 22),
      date('Invoice/Advance Receipt date'),
      text('Note/Refund Voucher Number', 22),
      date('Note/Refund Voucher date'),
      text('Document Type', 14),
      text('Reason For Issuing document', 24),
      text('Place Of Supply', 24),
      money('Note/Refund Voucher Value'),
      text('Applicable % of Tax Rate', 16),
      rateColumn(),
      money('Taxable Value'),
      money('Cess Amount'),
    ],
    rows: perRate(
      rows.cdnr,
      (d) => [d.counterpartyGstin, d.counterpartyName, d.original?.number ?? null, d.original?.date ?? null, d.number, d.date, 'C', REASON, posText(d.placeOfSupply), d.invoiceValue, EMPTY_PERCENT],
      (_d, i) => [i.rate, i.taxable, i.cess],
    ),
  };

  const cdnur: TemplateSheet = {
    name: 'cdnur',
    columns: [
      text('UR Type'),
      text('Note/Refund Voucher Number', 22),
      date('Note/Refund Voucher date'),
      text('Document Type', 14),
      text('Invoice/Advance Receipt Number', 22),
      date('Invoice/Advance Receipt date'),
      text('Reason For Issuing document', 24),
      text('Place Of Supply', 24),
      money('Note/Refund Voucher Value'),
      text('Applicable % of Tax Rate', 16),
      rateColumn(),
      money('Taxable Value'),
      money('Cess Amount'),
    ],
    rows: perRate(
      rows.cdnur,
      (d) => [d.subType ?? 'B2CL', d.number, d.date, 'C', d.original?.number ?? null, d.original?.date ?? null, REASON, d.subType === 'B2CL' ? posText(d.placeOfSupply) : null, d.invoiceValue, EMPTY_PERCENT],
      (_d, i) => [i.rate, i.taxable, i.cess],
    ),
  };

  const exp: TemplateSheet = {
    name: 'exp',
    columns: [text('Export Type'), text('Invoice Number'), date('Invoice date'), money('Invoice Value'), text('Port Code'), text('Shipping Bill Number'), date('Shipping Bill Date'), text('Applicable % of Tax Rate', 16), rateColumn(), money('Taxable Value'), money('Cess Amount')],
    rows: perRate(
      rows.exp,
      (d) => [d.subType ?? 'WPAY', d.number, d.date, d.invoiceValue, null, null, null, EMPTY_PERCENT],
      (_d, i) => [i.rate, i.taxable, i.cess],
    ),
  };

  const NIL_LABEL: Record<string, string> = {
    INTRB2B: 'Inter-State supplies to registered persons',
    INTRAB2B: 'Intra-State supplies to registered persons',
    INTRB2C: 'Inter-State supplies to unregistered persons',
    INTRAB2C: 'Intra-State supplies to unregistered persons',
  };
  const exemp: TemplateSheet = {
    name: 'exemp',
    columns: [text('Description', 44), money('Nil Rated Supplies'), money('Exempted(other than nil rated/non GST supply)'), money('Non-GST supplies')],
    rows: rows.nil.map((r) => ({ cells: [NIL_LABEL[r.supplyType] ?? r.supplyType, r.nilRated, r.exempt, r.nonGst] })),
  };

  /** Table 11A and 11B; the tool wants the advance without its tax. */
  const advanceSheet = (name: 'at' | 'atadj', header: string, list: Gstr1AdvanceRow[]): TemplateSheet => ({
    name,
    columns: [text('Place Of Supply', 24), text('Applicable % of Tax Rate', 16), rateColumn(), money(header), money('Cess Amount')],
    rows: list.map((r) => ({ cells: [posText(r.placeOfSupply), EMPTY_PERCENT, r.rate, r.taxable, r.cess] })),
  });
  const advances = [advanceSheet('at', 'Gross Advance Received', rows.at), advanceSheet('atadj', 'Gross Advance Adjusted', rows.atadj)];

  const hsnColumns = (): TemplateColumn[] => [
    text('HSN'),
    text('Description', 30),
    text('UQC'),
    { header: 'Total Quantity', kind: 'quantity' },
    money('Total Value'),
    rateColumn(),
    money('Taxable Value'),
    money('Integrated Tax Amount'),
    money('Central Tax Amount'),
    money('State/UT Tax Amount'),
    money('Cess Amount'),
  ];
  const hsnCells = (r: Gstr1HsnRow): (string | null)[] => [r.hsn, r.description, r.uqc, r.quantity, r.totalValue, r.rate, r.taxable, r.igst, r.cgst, r.sgst, r.cess];
  const hsnSheets: TemplateSheet[] = working.hsnSplit
    ? [
        { name: 'hsn(b2b)', columns: hsnColumns(), rows: rows.hsn.filter((r) => r.split === 'b2b').map((r) => ({ cells: hsnCells(r) })) },
        { name: 'hsn(b2c)', columns: hsnColumns(), rows: rows.hsn.filter((r) => r.split !== 'b2b').map((r) => ({ cells: hsnCells(r) })) },
      ]
    : [{ name: 'hsn', columns: hsnColumns(), rows: rows.hsn.map((r) => ({ cells: hsnCells(r) })) }];

  const DOC_LABEL = { invoice: 'Invoices for outward supply', credit_note: 'Credit Note' } as const;
  const docs: TemplateSheet = {
    name: 'docs',
    columns: [text('Nature of Document', 30), text('Sr. No. From'), text('Sr. No. To'), { header: 'Total Number', kind: 'count' }, { header: 'Cancelled', kind: 'count' }],
    rows: rows.docs.map((r) => ({ cells: [DOC_LABEL[r.docType], r.from, r.to, String(r.total), String(r.cancelled)] })),
  };

  const shops = rows.eco.filter((r) => r.shopGstin !== null);
  const eco: TemplateSheet = {
    name: 'eco',
    columns: [
      text('Nature of Supply', 34), text('GSTIN of E-Commerce Operator', 24), text('E-Commerce Operator Name', 28), money('Net value of supplies'), money('Integrated tax'), money('Central tax'), money('State/UT tax'), money('Cess'),
    ],
    rows: shops.map((r) => ({ cells: ['Liable to collect tax u/s 52(TCS)', r.shopGstin, r.shopName, r.taxable, r.igst, r.cgst, r.sgst, r.cess] })),
  };

  return [b2b, b2cl, b2cs, cdnr, cdnur, exp, ...advances, exemp, ...hsnSheets, docs, ...(shops.length > 0 ? [eco] : [])];
}
