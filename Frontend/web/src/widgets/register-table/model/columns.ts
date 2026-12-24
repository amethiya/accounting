import type { RegisterColumn } from '../ui/RegisterTable.js';

export interface TaxColumnLabels {
  taxable: string;
  cgst: string;
  sgst: string;
  igst: string;
  cess: string;
  rcmTax?: string;
  itc?: string;
}

/**
 * Column presets of the registers (T-1723 D2). `gstSplit` is Taxable, CGST, SGST, IGST and Cess; passing the
 * `rcmTax` and `itc` labels adds the purchase tax columns (RCM, ITC). Taxable stays; the tax columns can be hidden.
 */
export function gstSplitColumns<T extends Record<string, unknown>>(labels: TaxColumnLabels): RegisterColumn<T>[] {
  const cols: RegisterColumn<T>[] = [
    { key: 'taxable', header: labels.taxable, kind: 'money' },
    { key: 'cgst', header: labels.cgst, kind: 'money', optional: true },
    { key: 'sgst', header: labels.sgst, kind: 'money', optional: true },
    { key: 'igst', header: labels.igst, kind: 'money', optional: true },
    { key: 'cess', header: labels.cess, kind: 'money', optional: true },
  ];
  if (labels.rcmTax) cols.push({ key: 'rcmTax', header: labels.rcmTax, kind: 'money', optional: true });
  if (labels.itc) cols.push({ key: 'itc', header: labels.itc, kind: 'money', optional: true });
  return cols;
}
