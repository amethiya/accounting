/** Sheets a person can download, fill in and bring back. The titles are ones the import recognises by itself. */
const SALES = [
  ['Invoice date', 'Invoice no', 'Customer name', 'GSTIN', 'State', 'Item name', 'HSN code', 'Quantity', 'Unit', 'Rate', 'Discount %', 'GST rate %'],
  ['05-04-2026', 'INV-101', 'Meena Stores', '', 'Maharashtra', 'Steel bottle 1 L', '7323', '10', 'PCS', '250.00', '0', '5'],
  ['05-04-2026', 'INV-101', 'Meena Stores', '', 'Maharashtra', 'Lunch box', '7323', '4', 'PCS', '400.00', '5', '5'],
  ['07-04-2026', 'INV-102', 'Ravi Kumar', '', 'Gujarat', 'Steel bottle 1 L', '7323', '2', 'PCS', '260.00', '0', '5'],
];
const PURCHASES = [
  ['Bill date', 'Bill no', 'Supplier name', 'GSTIN', 'State', 'Item name', 'HSN code', 'Quantity', 'Unit', 'Rate', 'GST rate %', 'Due date'],
  ['02-04-2026', 'KM/2201', 'Kiran Metals', '27ABCDE1234F1Z0', 'Maharashtra', 'Steel bottle 1 L', '7323', '100', 'PCS', '150.00', '5', '02-05-2026'],
];
const csv = (rows: string[][]): string => rows.map((r) => r.join(',')).join('\r\n') + '\r\n';
export const IMPORT_SAMPLES = { sales: csv(SALES), purchases: csv(PURCHASES) } as const;
