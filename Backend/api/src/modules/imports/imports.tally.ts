import type { ImportVoucherType, LedgerNature } from '@books/shared';
import { Decimal } from 'decimal.js';

import type { SourceAccount, SourceBooks, SourceEntry, SourceGroup, SourceItem, SourceStockLine } from './imports.books.types.js';
import { isNotAccountingType, isStockCountType, isStockJournalType, standardVoucherTypeOf } from './imports.standard.js';
import { parseAmount, parseDate, parseQuantity } from './imports.values.js';
import { readXmlObjects, type XmlNode } from './imports.xml.js';

/**
 * Reads Tally's "XML (Data Interchange)" export: masters, vouchers, or both. In Tally's XML a NEGATIVE amount is a
 * debit, so every sign is flipped here to the debit-positive form of `SourceBooks`.
 */
const WANTED = new Set(['GROUP', 'LEDGER', 'STOCKITEM', 'VOUCHERTYPE', 'VOUCHER', 'SVCURRENTCOMPANY']);

const all = (n: XmlNode, name: string): XmlNode[] => n.children.filter((c) => c.name === name);
const text = (n: XmlNode | undefined, name: string): string | null => {
  const v = n?.children.find((c) => c.name === name)?.text.trim();
  return v ? v : null;
};
const yes = (n: XmlNode, name: string): boolean => text(n, name)?.toLowerCase() === 'yes';
const last = <T>(list: T[]): T | undefined => list[list.length - 1];

function nameOf(n: XmlNode): string {
  return (n.attrs['NAME'] ?? text(n, 'NAME') ?? text(last(all(n, 'NAME.LIST')), 'NAME') ?? '').trim();
}
/** Tally writes a top-level parent as an empty text or `Primary`. */
function parentOf(n: XmlNode): string | null {
  const p = text(n, 'PARENT');
  return p === null || p.toLowerCase() === 'primary' ? null : p;
}
const flipped = (raw: string | null): string | null => (raw === null ? '0.00' : (parseAmount(raw)?.negated().toFixed(2) ?? null));

function readGroup(n: XmlNode): SourceGroup {
  let nature: LedgerNature | null = null;
  const revenue = text(n, 'ISREVENUE');
  if (revenue !== null) {
    const debit = yes(n, 'ISDEEMEDPOSITIVE');
    nature = yes(n, 'ISREVENUE') ? (debit ? 'expense' : 'income') : debit ? 'asset' : 'liability';
  }
  return { name: nameOf(n), parent: parentOf(n), standardName: n.attrs['RESERVEDNAME']?.trim() || null, nature };
}

function readLedger(n: XmlNode): SourceAccount {
  // TallyPrime 3 and later keep the address and the GST registration in dated lists; the last one is current.
  const mailing = last(all(n, 'LEDMAILINGDETAILS.LIST'));
  const gst = last(all(n, 'LEDGSTREGDETAILS.LIST'));
  const address = [mailing, n].map((x) => (x ? all(x, 'ADDRESS.LIST').flatMap((l) => all(l, 'ADDRESS')).map((a) => a.text.trim()).filter(Boolean) : [])).find((a) => a.length > 0) ?? [];
  const payment = last(all(n, 'PAYMENTDETAILS.LIST'));
  const accountNumber = text(n, 'BANKDETAILS') ?? text(payment, 'ACCOUNTNUMBER');
  const ifsc = text(n, 'IFSCODE') ?? text(payment, 'IFSCODE');
  const days = /^(\d+)\s*(days?)?$/i.exec(text(n, 'BILLCREDITPERIOD') ?? '');
  return {
    name: nameOf(n),
    group: parentOf(n),
    opening: flipped(text(n, 'OPENINGBALANCE')),
    gstin: text(gst, 'GSTIN') ?? text(n, 'PARTYGSTIN'),
    state: text(mailing, 'STATE') ?? text(n, 'LEDSTATENAME') ?? text(n, 'STATENAME') ?? text(n, 'PRIORSTATENAME') ?? text(gst, 'STATE'),
    pan: text(n, 'INCOMETAXNUMBER'),
    phone: text(n, 'LEDGERMOBILE') ?? text(n, 'LEDGERPHONE'),
    email: text(n, 'EMAIL'),
    address,
    city: null,
    pincode: text(mailing, 'PINCODE') ?? text(n, 'PINCODE'),
    creditDays: days ? Number(days[1]) : null,
    bank: accountNumber && ifsc ? { accountNumber, ifsc, bankName: text(n, 'BANKINGCONFIGBANK') ?? text(payment, 'BANKNAME') } : null,
  };
}

function readItem(n: XmlNode): SourceItem {
  const gst = last(all(n, 'GSTDETAILS.LIST'));
  const hsn = last(all(n, 'HSNDETAILS.LIST'));
  const rates = gst ? all(gst, 'STATEWISEDETAILS.LIST').flatMap((s) => all(s, 'RATEDETAILS.LIST')) : [];
  const igst = rates.find((r) => /^(integrated tax|igst)$/i.test(text(r, 'GSTRATEDUTYHEAD') ?? ''));
  const rate = text(igst, 'GSTRATE');
  const quantity = parseQuantity(text(n, 'OPENINGBALANCE') ?? '');
  const value = parseAmount(text(n, 'OPENINGVALUE') ?? '');
  return {
    name: nameOf(n),
    unit: text(n, 'BASEUNITS'),
    isService: /^service/i.test(text(n, 'GSTTYPEOFSUPPLY') ?? ''),
    hsn: text(hsn, 'HSNCODE') ?? text(gst, 'HSNCODE') ?? text(n, 'HSNCODE'),
    gstRate: rate === null ? null : (parseQuantity(rate)?.toString() ?? null),
    openingQty: quantity?.toString() ?? 'unreadable',
    // A stock value is a debit, so Tally writes it negative.
    openingValue: (value ?? new Decimal(0)).negated().toFixed(2),
    saleRate: null,
    purchaseRate: null,
  };
}

const STOCK_LISTS = new Set(['ALLINVENTORYENTRIES.LIST', 'INVENTORYENTRIES.LIST', 'INVENTORYENTRIESIN.LIST', 'INVENTORYENTRIESOUT.LIST']);

function readStock(n: XmlNode, inward: boolean | null): SourceStockLine | null {
  const item = text(n, 'STOCKITEMNAME');
  if (!item) return null;
  const quantity = parseQuantity(text(n, 'ACTUALQTY') ?? text(n, 'BILLEDQTY') ?? '');
  const value = parseAmount(text(n, 'AMOUNT') ?? '');
  // A bill line without a quantity (value only) moves no stock.
  if (quantity?.isZero()) return null;
  return {
    item,
    direction: (inward ?? yes(n, 'ISDEEMEDPOSITIVE')) ? 'in' : 'out',
    quantity: quantity?.abs().toString() ?? null,
    value: (value ?? new Decimal(0)).abs().toFixed(2),
  };
}

interface RawEntry extends SourceEntry {
  cancelled: boolean;
}

function readVoucher(n: XmlNode): RawEntry {
  const amountLine = (l: XmlNode): { account: string; amount: string | null } => ({ account: text(l, 'LEDGERNAME') ?? '', amount: flipped(text(l, 'AMOUNT')) });
  const ledgerNodes = [...all(n, 'ALLLEDGERENTRIES.LIST'), ...all(n, 'LEDGERENTRIES.LIST')];
  const stockNodes = n.children.filter((c) => STOCK_LISTS.has(c.name));
  const live = (l: { amount: string | null }): boolean => l.amount === null || !new Decimal(l.amount).isZero();
  const balanced = (lines: Array<{ amount: string | null }>): boolean => lines.reduce((s, l) => s.plus(l.amount ?? 0), new Decimal(0)).isZero();

  let lines = ledgerNodes.map(amountLine).filter(live);
  // An item invoice keeps its sales or purchase account inside each item line. Some views repeat it outside as well, so
  // it is added only when the entry does not balance without it.
  if (lines.length < 2 || !balanced(lines)) lines = [...lines, ...stockNodes.flatMap((s) => all(s, 'ACCOUNTINGALLOCATIONS.LIST')).map(amountLine).filter(live)];

  const stock = [
    ...stockNodes.map((s) => readStock(s, s.name === 'INVENTORYENTRIESIN.LIST' ? true : s.name === 'INVENTORYENTRIESOUT.LIST' ? false : null)),
    ...ledgerNodes.flatMap((l) => all(l, 'INVENTORYALLOCATIONS.LIST')).map((s) => readStock(s, null)),
  ].filter((s): s is SourceStockLine => s !== null);

  return {
    sourceKey: n.attrs['REMOTEID']?.trim() || text(n, 'GUID'),
    typeName: text(n, 'VOUCHERTYPENAME') ?? n.attrs['VCHTYPE']?.trim() ?? '',
    type: null,
    date: parseDate(text(n, 'DATE') ?? ''),
    number: text(n, 'VOUCHERNUMBER'),
    reference: text(n, 'REFERENCE'),
    referenceDate: parseDate(text(n, 'REFERENCEDATE') ?? ''),
    narration: text(n, 'NARRATION'),
    lines,
    stock,
    cancelled: yes(n, 'ISCANCELLED') || yes(n, 'ISOPTIONAL') || yes(n, 'ISDELETED') || n.attrs['ACTION']?.toLowerCase() === 'delete',
  };
}

export async function readTallyFiles(paths: string[]): Promise<SourceBooks> {
  const books: SourceBooks = { companyName: null, groups: [], accounts: [], items: [], entries: [], skipped: { cancelled: 0, notAccounting: 0, stockCounts: 0 } };
  const parents = new Map<string, string | null>();
  const raw: RawEntry[] = [];
  for (const path of paths) {
    await readXmlObjects(path, WANTED, (n) => {
      switch (n.name) {
        case 'GROUP':
          books.groups.push(readGroup(n));
          break;
        case 'LEDGER':
          books.accounts.push(readLedger(n));
          break;
        case 'STOCKITEM':
          books.items.push(readItem(n));
          break;
        case 'VOUCHERTYPE':
          parents.set(nameOf(n).toLowerCase(), text(n, 'PARENT'));
          break;
        case 'VOUCHER':
          raw.push(readVoucher(n));
          break;
        default:
          books.companyName ??= n.text.trim() || null;
      }
    });
  }

  /** The user's own type (`Sales - Export`) resolves through its parents to one of Tally's standard types. */
  const baseName = (name: string): string => {
    let current = name;
    for (let hop = 0; hop < 10; hop += 1) {
      if (standardVoucherTypeOf(current) || isNotAccountingType(current) || isStockCountType(current) || isStockJournalType(current)) return current;
      const parent = parents.get(current.toLowerCase());
      if (!parent || parent.toLowerCase() === current.toLowerCase()) return current;
      current = parent;
    }
    return current;
  };
  for (const { cancelled, ...entry } of raw) {
    const base = baseName(entry.typeName);
    if (cancelled) books.skipped.cancelled += 1;
    else if (isStockCountType(base)) books.skipped.stockCounts += 1;
    else if (isNotAccountingType(base) || (entry.lines.length === 0 && entry.stock.length === 0)) books.skipped.notAccounting += 1;
    else {
      const type: ImportVoucherType | null = standardVoucherTypeOf(base) ?? (isStockJournalType(base) ? 'journal' : null);
      books.entries.push({ ...entry, type });
    }
  }
  return books;
}
