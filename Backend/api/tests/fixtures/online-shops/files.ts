import ExcelJS from 'exceljs';

/**
 * Made-up monthly files in the layouts Amazon, Flipkart and Meesho publish. The seller is 27AAPFU0939F1ZV (Maharashtra).
 * No real sales are in here.
 */
export const SELLER = '27AAPFU0939F1ZV';

const csv = (rows: Array<Array<string | number>>): Buffer => Buffer.from(rows.map((r) => r.map((c) => (/[",\n]/.test(String(c)) ? `"${String(c).replace(/"/g, '""')}"` : String(c))).join(',')).join('\r\n'));
export async function xlsx(sheets: Record<string, Array<Array<string | number>>>): Promise<Buffer> {
  const book = new ExcelJS.Workbook();
  for (const [name, rows] of Object.entries(sheets)) book.addWorksheet(name).addRows(rows);
  return Buffer.from(await book.xlsx.writeBuffer());
}
const table = (header: string[], rows: Array<Record<string, string | number>>): Array<Array<string | number>> => [header, ...rows.map((r) => header.map((h) => r[h] ?? ''))];

const AMAZON = [
  'Seller Gstin', 'Invoice Number', 'Invoice Date', 'Transaction Type', 'Order Id', 'Shipment Id', 'Shipment Date', 'Order Date', 'Shipment Item Id', 'Quantity', 'Item Description', 'Asin', 'Hsn/sac', 'Sku',
  'Ship From State', 'Ship To City', 'Ship To State', 'Ship To Country', 'Ship To Postal Code', 'Invoice Amount', 'Tax Exclusive Gross', 'Total Tax Amount', 'Cgst Rate', 'Sgst Rate', 'Utgst Rate', 'Igst Rate',
  'Compensatory Cess Rate', 'Cgst Tax', 'Sgst Tax', 'Igst Tax', 'Utgst Tax', 'Compensatory Cess Tax', 'Tcs Cgst Rate', 'Tcs Cgst Amount', 'Tcs Sgst Amount', 'Tcs Igst Amount', 'Credit Note No', 'Credit Note Date',
];
const AMAZON_B2B = [...AMAZON.slice(0, -2), 'Bill From State', 'Bill To State', 'Customer Bill To Gstid', 'Customer Ship To Gstid', 'Buyer Name', 'Credit Note No', 'Credit Note Date', 'Irn'];
const amazonRow = (o: Record<string, string | number>): Record<string, string | number> => ({
  'Seller Gstin': SELLER, 'Transaction Type': 'Shipment', 'Shipment Item Id': 'X1', Quantity: 1, 'Item Description': 'Steel bottle, 1 litre', 'Hsn/sac': '73239390', Sku: 'SB-1', 'Ship From State': 'MAHARASHTRA', 'Ship To Country': 'IN',
  'Cgst Rate': 0, 'Sgst Rate': 0, 'Utgst Rate': 0, 'Igst Rate': 0, 'Cgst Tax': 0, 'Sgst Tax': 0, 'Utgst Tax': 0, 'Igst Tax': 0, 'Compensatory Cess Tax': 0, ...o,
});

/** Consumer sales: Karnataka 1,000 + 180; Maharashtra 500 + 45 + 45; a refund of 200 + 36; one cancelled number; one row of another registration. */
export const amazonB2c = (ym: string): Buffer =>
  csv(
    table(AMAZON, [
      amazonRow({ 'Invoice Number': 'BOM7-1', 'Invoice Date': `${ym}-02 10:11:12`, 'Order Id': '403-1', 'Ship To State': 'KARNATAKA', 'Invoice Amount': 1180, 'Tax Exclusive Gross': 1000, 'Total Tax Amount': 180, 'Igst Rate': 0.18, 'Igst Tax': 180, 'Tcs Igst Amount': 5 }),
      amazonRow({ 'Invoice Number': 'BOM7-2', 'Invoice Date': `${ym}-03`, 'Order Id': '403-2', 'Ship To State': 'MAHARASHTRA', 'Invoice Amount': 590, 'Tax Exclusive Gross': 500, 'Total Tax Amount': 90, 'Cgst Rate': 0.09, 'Sgst Rate': 0.09, 'Cgst Tax': 45, 'Sgst Tax': 45 }),
      amazonRow({ 'Invoice Number': 'BOM7-3', 'Invoice Date': `${ym}-04`, 'Transaction Type': 'Cancel', 'Order Id': '403-3', 'Ship To State': 'KARNATAKA' }),
      amazonRow({ 'Invoice Number': 'BOM7-1', 'Invoice Date': `${ym}-02`, 'Transaction Type': 'Refund', 'Order Id': '403-1', 'Ship To State': 'KARNATAKA', 'Invoice Amount': -236, 'Tax Exclusive Gross': -200, 'Total Tax Amount': -36, 'Igst Rate': 0.18, 'Igst Tax': -36, 'Tcs Igst Amount': -1, 'Credit Note No': 'BOM7-C-1', 'Credit Note Date': `${ym}-20` }),
      amazonRow({ 'Seller Gstin': '29AAPFU0939F1ZR', 'Invoice Number': 'BLR5-1', 'Invoice Date': `${ym}-05`, 'Order Id': '403-9', 'Ship To State': 'KERALA', 'Invoice Amount': 118, 'Tax Exclusive Gross': 100, 'Total Tax Amount': 18, 'Igst Rate': 0.18, 'Igst Tax': 18 }),
      amazonRow({ 'Invoice Number': '', 'Invoice Date': `${ym}-06`, 'Transaction Type': 'FreeReplacement', 'Order Id': '403-4', 'Ship To State': 'KERALA' }),
    ]),
  );
/** One business buyer in Karnataka, two items on one invoice, 5% and 18%. */
export const amazonB2b = (ym: string): Buffer =>
  csv(
    table(AMAZON_B2B, [
      amazonRow({ 'Invoice Number': 'BOM7-B-1', 'Invoice Date': `${ym}-07`, 'Order Id': '404-1', 'Ship To State': 'KARNATAKA', 'Bill To State': 'KARNATAKA', 'Customer Bill To Gstid': '29AAACR5055K1ZK', 'Buyer Name': 'Asha Stores', 'Invoice Amount': 2360, 'Tax Exclusive Gross': 2000, 'Total Tax Amount': 360, 'Igst Rate': 0.18, 'Igst Tax': 360 }),
      amazonRow({ 'Invoice Number': 'BOM7-B-1', 'Invoice Date': `${ym}-07`, 'Order Id': '404-1', 'Shipment Item Id': 'X2', 'Item Description': 'Rope', 'Hsn/sac': '5607', 'Ship To State': 'KARNATAKA', 'Bill To State': 'KARNATAKA', 'Customer Bill To Gstid': '29AAACR5055K1ZK', 'Buyer Name': 'Asha Stores', 'Invoice Amount': 105, 'Tax Exclusive Gross': 100, 'Total Tax Amount': 5, 'Igst Rate': 0.05, 'Igst Tax': 5 }),
    ]),
  );

const FLIPKART = [
  'Seller GSTIN', 'Order ID', 'Order Item ID', 'Product Title/Description', 'FSN', 'SKU', 'HSN Code', 'Event Type', 'Event Sub Type', 'Order Type', 'Fulfilment Type', 'Order Date', 'Order Approval Date', 'Item Quantity',
  'Order Shipped From (State)', 'Warehouse ID', 'Price before discount', 'Total Discount', 'Final Invoice Amount (Price after discount+Shipping Charges)', 'Type of tax', 'Taxable Value (Final Invoice Amount -Taxes)',
  'CST Rate', 'IGST Rate', 'IGST Amount', 'CGST Rate', 'CGST Amount', 'SGST Rate (or UTGST as applicable)', 'SGST Amount (Or UTGST as applicable)', 'TCS IGST Rate', 'TCS IGST Amount', 'Total TCS Deducted',
  'Buyer Invoice ID', 'Buyer Invoice Date', 'Buyer Invoice Amount', "Customer's Billing Pincode", "Customer's Billing State", "Customer's Delivery Pincode", "Customer's Delivery State", 'Business Name', 'Business GST Number', 'Beneficiary Name',
];
const flipkartRow = (o: Record<string, string | number>): Record<string, string | number> => ({
  'Seller GSTIN': SELLER, 'Product Title/Description': '"""Cotton bag"""', 'HSN Code': '4202', 'Event Type': 'Sale', 'Event Sub Type': 'Sale', 'Item Quantity': 1, 'Order Shipped From (State)': 'IN-MH', 'Business GST Number': 'NA', ...o,
});
/** Delhi 300 + 54; own state 100 + 9 + 9, state left as "-"; the Delhi sale returned; a return called off. */
export const flipkart = (ym: string): Promise<Buffer> => {
  const day = (d: string): string => `${ym}-${d}`;
  const inv = 'Final Invoice Amount (Price after discount+Shipping Charges)';
  const taxable = 'Taxable Value (Final Invoice Amount -Taxes)';
  return xlsx({
    'Sales Report': table(FLIPKART, [
      flipkartRow({ 'Order Item ID': 'OI:1', 'Order Date': day('01'), [inv]: 354, [taxable]: 300, 'IGST Rate': 18, 'IGST Amount': 54, 'Total TCS Deducted': 1.5, 'Buyer Invoice ID': 'FAKE1-01', 'Buyer Invoice Date': day('02'), "Customer's Delivery State": 'Delhi' }),
      flipkartRow({ 'Order Item ID': 'OI:2', 'Order Date': day('01'), [inv]: 118, [taxable]: 100, 'CGST Rate': 9, 'CGST Amount': 9, 'SGST Rate (or UTGST as applicable)': 9, 'SGST Amount (Or UTGST as applicable)': 9, 'Buyer Invoice ID': 'FAKE1-02', 'Buyer Invoice Date': day('03'), "Customer's Delivery State": '-' }),
      flipkartRow({ 'Order Item ID': 'OI:1', 'Event Type': 'Return', 'Event Sub Type': 'Return', 'Order Date': day('01'), [inv]: -354, [taxable]: -300, 'IGST Rate': 18, 'IGST Amount': -54, 'Buyer Invoice ID': 'FAKC1-01', 'Buyer Invoice Date': day('15'), "Customer's Delivery State": 'Delhi' }),
      flipkartRow({ 'Order Item ID': 'OI:8', 'Event Type': 'Return', 'Event Sub Type': 'Return Cancellation', 'Order Date': day('01'), [inv]: 59, [taxable]: 50, 'IGST Rate': 18, 'IGST Amount': 9, 'Buyer Invoice ID': 'FAKC1-09', 'Buyer Invoice Date': day('16'), "Customer's Delivery State": 'Delhi' }),
    ]),
    'Cash Back Report': [['Seller GSTIN', 'Order ID', 'Order Item ID', 'Document Type', 'Document Sub Type', 'Credit Note ID/ Debit Note ID'], [SELLER, 'OD9', 'OI:9', 'Credit Note', 'Sale', 'C1']],
  });
};

const MEESHO = ['identifier', 'sup_name', 'gstin', 'sub_order_num', 'order_date', 'hsn_code', 'quantity', 'gst_rate', 'total_taxable_sale_value', 'tax_amount', 'total_invoice_value', 'taxable_shipping', 'end_customer_state_new', 'enrollment_no', 'financial_year', 'month_number', 'supplier_id'];
export const MEESHO_GSTIN = '29AACCF0683K1CD';
/** Kerala 400 + 20, ordered the month before; own state 200 + 10; the Kerala one came back. */
export async function meesho(ym: string): Promise<{ sales: Buffer; returns: Buffer; invoices: Buffer }> {
  const [y, m] = [Number(ym.slice(0, 4)), Number(ym.slice(5))];
  const before = m === 1 ? `${y - 1}-12-29` : `${y}-${String(m - 1).padStart(2, '0')}-29`;
  const row = (o: Record<string, string | number>): Record<string, string | number> => ({ gstin: SELLER, hsn_code: 6109, quantity: 1, gst_rate: 5, month_number: m, financial_year: y, eco_tcs_gstin: MEESHO_GSTIN, ...o });
  const kerala = row({ sub_order_num: '900_1', order_date: before, total_taxable_sale_value: 400, tax_amount: 20, total_invoice_value: 420, end_customer_state_new: 'Kerala' });
  return {
    sales: await xlsx({ Sheet1: table([...MEESHO, 'eco_tcs_gstin'], [kerala, row({ sub_order_num: '900_2', order_date: `${ym}-05`, total_taxable_sale_value: 200, tax_amount: 10, total_invoice_value: 210, end_customer_state_new: 'Maharashtra' })]) }),
    returns: await xlsx({ Sheet1: table([...MEESHO, 'eco_tcs_gstin', 'cancel_return_date'], [{ ...kerala, cancel_return_date: `${ym}-25` }]) }),
    invoices: await xlsx({ Sheet1: [['Type', 'Order Date', 'Suborder No.', 'Product Description', 'HSN Code', 'Invoice No.'], ['INVOICE', before, '900_1', 'T-shirt', 6109, 'ms12a1'], ['CREDIT NOTE', `${ym}-25`, '900_1', 'T-shirt', 6109, 'msc12a1'], ['INVOICE', `${ym}-05`, '900_2', 'T-shirt', 6109, 'ms12a2']] }),
  };
}

/** Any other shop: titles of its own, and no tax amounts. */
export const otherShop = (ym: string): Buffer =>
  csv([
    ['Sale or Return', 'Invoice No', 'Invoice Date', 'Customer State', 'Product Name', 'HSN', 'Qty', 'Taxable Value', 'GST %'],
    ['Sale', 'W-1', `${ym}-10`, 'Goa', 'Mug', '6912', 2, 300, 12],
    ['Return', 'W-1', `${ym}-10`, 'Goa', 'Mug', '6912', 1, 150, 12],
  ]);
