import type { ImportGroupKey, ImportVoucherType } from '@books/shared';
import { Decimal } from 'decimal.js';

import { PROFIT_AND_LOSS, type ExportBooks } from './exports.books.types.js';

/**
 * Writes books as Tally's "XML (Data Interchange)" import file. In Tally's XML a debit is NEGATIVE, so every sign is
 * flipped on the way out. Groups and voucher types take Tally's own names, so nothing standard is created twice.
 */
const GROUP_NAMES: Record<ImportGroupKey, string> = {
  capital_account: 'Capital Account', reserves_surplus: 'Reserves & Surplus', loans_liability: 'Loans (Liability)', secured_loans: 'Secured Loans', unsecured_loans: 'Unsecured Loans',
  bank_od_cc: 'Bank OD A/c', current_liabilities: 'Current Liabilities', sundry_creditors: 'Sundry Creditors', duties_taxes: 'Duties & Taxes', provisions: 'Provisions',
  fixed_assets: 'Fixed Assets', investments: 'Investments', current_assets: 'Current Assets', stock_in_hand: 'Stock-in-Hand', sundry_debtors: 'Sundry Debtors', cash_in_hand: 'Cash-in-Hand',
  bank_accounts: 'Bank Accounts', loans_advances_asset: 'Loans & Advances (Asset)', deposits_asset: 'Deposits (Asset)', suspense: 'Suspense A/c', sales_accounts: 'Sales Accounts',
  direct_income: 'Direct Incomes', indirect_income: 'Indirect Incomes', purchase_accounts: 'Purchase Accounts', direct_expenses: 'Direct Expenses', indirect_expenses: 'Indirect Expenses',
};
export const VOUCHER_NAMES: Record<ImportVoucherType, string> = {
  journal: 'Journal', payment: 'Payment', receipt: 'Receipt', contra: 'Contra', sales: 'Sales', purchase: 'Purchase', debit_note: 'Debit Note', credit_note: 'Credit Note',
};

// eslint-disable-next-line no-control-regex
const esc = (s: string): string => s.replace(/[\u0000-\u001f]+/g, ' ').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const tag = (name: string, value: string | null): string => (value === null || value === '' ? '' : `<${name}>${esc(value)}</${name}>`);
const flip = (signed: string): string => {
  const v = new Decimal(signed).negated();
  return v.isZero() ? '0.00' : v.toFixed(2);
};
const day = (iso: string): string => iso.replace(/-/g, '');
const message = (body: string): string => `<TALLYMESSAGE xmlns:UDF="TallyUDF">${body}</TALLYMESSAGE>\n`;
const named = (kind: string, name: string, body: string): string =>
  message(`<${kind} NAME="${esc(name)}" ACTION="Create"><NAME.LIST TYPE="String">${tag('NAME', name)}</NAME.LIST>${body}</${kind}>`);

export function toTallyXml(books: ExportBooks, withMasters: boolean): string {
  const tallyGroup = new Map(books.groups.map((g) => [g.name, g.systemKey ? GROUP_NAMES[g.systemKey] : g.name]));
  const out: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>\n<ENVELOPE><HEADER><TALLYREQUEST>Import Data</TALLYREQUEST></HEADER><BODY><IMPORTDATA>',
    `<REQUESTDESC><REPORTNAME>${withMasters ? 'All Masters' : 'Vouchers'}</REPORTNAME></REQUESTDESC><REQUESTDATA>\n`,
  ];
  if (withMasters) {
    for (const g of books.groups) {
      if (g.systemKey) continue;
      const positive = g.nature === 'asset' || g.nature === 'expense' ? 'Yes' : 'No';
      const own = g.parent ? '' : `<ISREVENUE>${g.nature === 'income' || g.nature === 'expense' ? 'Yes' : 'No'}</ISREVENUE><ISDEEMEDPOSITIVE>${positive}</ISDEEMEDPOSITIVE>`;
      out.push(named('GROUP', g.name, `<PARENT>${esc(g.parent ? (tallyGroup.get(g.parent) ?? g.parent) : '')}</PARENT>${own}`));
    }
    for (const unit of new Set(books.items.map((i) => i.unit))) out.push(message(`<UNIT NAME="${esc(unit)}" ACTION="Create">${tag('NAME', unit)}<ISSIMPLEUNIT>Yes</ISSIMPLEUNIT></UNIT>`));
    if (!new Decimal(books.earlierProfit).isZero()) {
      out.push(message(`<LEDGER NAME="${esc(PROFIT_AND_LOSS)}" ACTION="Alter"><PARENT/><OPENINGBALANCE>${flip(books.earlierProfit)}</OPENINGBALANCE></LEDGER>`));
    }
    for (const a of books.accounts) {
      const address = [...a.address, ...(a.city ? [a.city] : [])];
      out.push(
        named(
          'LEDGER',
          a.name,
          [
            tag('PARENT', tallyGroup.get(a.group) ?? a.group),
            new Decimal(a.opening).isZero() ? '' : tag('OPENINGBALANCE', flip(a.opening)),
            address.length > 0 ? `<ADDRESS.LIST TYPE="String">${address.map((l) => tag('ADDRESS', l)).join('')}</ADDRESS.LIST>` : '',
            tag('LEDSTATENAME', a.state),
            tag('PINCODE', a.pincode),
            a.gstin ? '<GSTREGISTRATIONTYPE>Regular</GSTREGISTRATIONTYPE>' : '',
            tag('PARTYGSTIN', a.gstin),
            tag('INCOMETAXNUMBER', a.pan),
            tag('LEDGERMOBILE', a.phone),
            tag('EMAIL', a.email),
            a.creditDays ? tag('BILLCREDITPERIOD', `${a.creditDays} Days`) : '',
            a.bank ? tag('BANKDETAILS', a.bank.accountNumber) + tag('IFSCODE', a.bank.ifsc) + tag('BANKINGCONFIGBANK', a.bank.bankName) : '',
          ].join(''),
        ),
      );
    }
    for (const i of books.items) {
      if (i.isService) continue;
      const quantity = new Decimal(i.openingQty);
      const gst = i.hsn || i.gstRate
        ? `<GSTDETAILS.LIST><APPLICABLEFROM>${day(books.from)}</APPLICABLEFROM>${tag('HSNCODE', i.hsn)}<TAXABILITY>Taxable</TAXABILITY>${
            i.gstRate ? `<STATEWISEDETAILS.LIST><STATENAME>&#4; Any</STATENAME><RATEDETAILS.LIST><GSTRATEDUTYHEAD>IGST</GSTRATEDUTYHEAD>${tag('GSTRATE', new Decimal(i.gstRate).toString())}</RATEDETAILS.LIST></STATEWISEDETAILS.LIST>` : ''
          }</GSTDETAILS.LIST>`
        : '';
      const opening = quantity.isZero() ? '' : tag('OPENINGBALANCE', `${quantity.toString()} ${i.unit}`) + tag('OPENINGVALUE', flip(i.openingValue)) + tag('OPENINGRATE', `${new Decimal(i.openingValue).div(quantity).abs().toFixed(2)}/${i.unit}`);
      out.push(named('STOCKITEM', i.name, `${tag('BASEUNITS', i.unit)}${opening}${gst}`));
    }
  }
  for (const e of books.entries) {
    const type = VOUCHER_NAMES[e.type];
    const lines = e.lines
      .map((l) => `<ALLLEDGERENTRIES.LIST>${tag('LEDGERNAME', l.account)}<ISDEEMEDPOSITIVE>${new Decimal(l.amount).isPositive() ? 'Yes' : 'No'}</ISDEEMEDPOSITIVE>${tag('AMOUNT', flip(l.amount))}</ALLLEDGERENTRIES.LIST>`)
      .join('');
    out.push(
      message(
        `<VOUCHER REMOTEID="${esc(e.id)}" VCHTYPE="${type}" ACTION="Create" OBJVIEW="Accounting Voucher View"><DATE>${day(e.date)}</DATE>${tag('VOUCHERTYPENAME', type)}${tag('VOUCHERNUMBER', e.number)}${tag('REFERENCE', e.reference)}${tag('NARRATION', e.narration)}<PERSISTEDVIEW>Accounting Voucher View</PERSISTEDVIEW>${lines}</VOUCHER>`,
      ),
    );
  }
  out.push('</REQUESTDATA></IMPORTDATA></BODY></ENVELOPE>\n');
  return out.join('');
}
