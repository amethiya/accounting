import type { CreateItemBody, CreatePartyBody, ImportGroupKey, ImportVoucherType, LedgerNature, UpdatePartyBody } from '@books/shared';

import type { NewShopDocument } from '../online-sales/online-sales.service.js';

/**
 * M15: what every reader (Tally XML, spreadsheet) turns a file into. Names are kept as written (trimmed); amounts are
 * signed decimal strings with DEBIT POSITIVE, whatever the source's own convention. No app ids, no database here.
 */
export interface SourceGroup {
  name: string;
  /** Null = a top-level group. */
  parent: string | null;
  /** Set when the source says which standard group this is (Tally's RESERVEDNAME). */
  standardName: string | null;
  /** Nature of a top-level group of the user's own, when the source tells. */
  nature: LedgerNature | null;
}

export interface SourceAccount {
  name: string;
  group: string | null;
  /** Null = the cell could not be read as an amount. */
  opening: string | null;
  gstin: string | null;
  state: string | null;
  pan: string | null;
  phone: string | null;
  email: string | null;
  address: string[];
  city: string | null;
  pincode: string | null;
  creditDays: number | null;
  bank: { accountNumber: string; ifsc: string; bankName: string | null } | null;
}

export interface SourceItem {
  name: string;
  unit: string | null;
  isService: boolean;
  hsn: string | null;
  gstRate: string | null;
  openingQty: string;
  openingValue: string;
  saleRate: string | null;
  purchaseRate: string | null;
}

export interface SourceStockLine {
  item: string;
  direction: 'in' | 'out';
  /** Null = could not be read. */
  quantity: string | null;
  /** Unsigned value of the line. */
  value: string;
}

export interface SourceEntry {
  /** Stable identity in the source (Tally's id), or null: a content fingerprint is used. */
  sourceKey: string | null;
  typeName: string;
  /** Null = the type is not recognised and must be matched. */
  type: ImportVoucherType | null;
  /** ISO, or null when unreadable. */
  date: string | null;
  number: string | null;
  reference: string | null;
  referenceDate: string | null;
  narration: string | null;
  lines: Array<{ account: string; amount: string | null }>;
  stock: SourceStockLine[];
}

export interface SourceBooks {
  companyName: string | null;
  groups: SourceGroup[];
  accounts: SourceAccount[];
  items: SourceItem[];
  entries: SourceEntry[];
  skipped: { cancelled: number; notAccounting: number; stockCounts: number };
}

export function emptyBooks(): SourceBooks {
  return { companyName: null, groups: [], accounts: [], items: [], entries: [], skipped: { cancelled: 0, notAccounting: 0, stockCounts: 0 } };
}

/** Where an account or group sits: one of the app's own groups, or a group this import creates or the user made. */
export type GroupRef = { key: ImportGroupKey } | { name: string };

export interface GroupPayload {
  kind: 'group';
  name: string;
  parent: GroupRef | null;
  nature: LedgerNature;
}
export interface AccountPayload {
  kind: 'account';
  name: string;
  group: GroupRef;
  /** Signed, debit positive; null = leave the opening balance alone. */
  opening: string | null;
  party: {
    partyType: 'customer' | 'supplier';
    stateCode: string;
    gstin?: string;
    pan?: string;
    phone?: string;
    email?: string;
    addressLine1?: string;
    addressLine2?: string;
    city?: string;
    pincode?: string;
    creditDays?: number;
  } | null;
  bank: { accountNumber: string; ifsc: string; bankName?: string } | null;
}
export interface ItemPayload {
  kind: 'item';
  name: string;
  itemType: 'goods' | 'service';
  unit: string;
  hsn: string | null;
  taxRateId: string | null;
  saleRate: string;
  purchaseRate: string;
  /** Null = leave the opening stock alone. */
  opening: { quantity: string; rate: string } | null;
}
export interface EntryPayload {
  kind: 'entry';
  type: ImportVoucherType;
  typeName: string;
  date: string;
  number: string;
  /** The number the entry carried in the old software. */
  originalNumber: string | null;
  reference: string | null;
  referenceDate: string | null;
  narration: string | null;
  /** May be empty for a stock-only entry (a stock journal). */
  lines: Array<{ account: string; debit: string; credit: string }>;
  stock: Array<{ item: string; direction: 'in' | 'out'; quantity: string; value: string }>;
}

// ------------------------------------------------- sales and purchases (K3)

/** A customer or supplier the invoices and bills need: made, or changed so it can be used. Found again by `key`. */
export interface PartyPayload {
  kind: 'party';
  key: string;
  create: CreatePartyBody | null;
  update: UpdatePartyBody | null;
}
export interface NewItemPayload {
  kind: 'new_item';
  key: string;
  create: CreateItemBody;
}
export interface DocumentLinePayload {
  /** The app's item, or the key of one this import makes. */
  itemId: string | null;
  itemKey: string;
  itemName: string;
  description: string | null;
  hsn: string | null;
  quantity: string;
  rate: string;
  discount: { kind: 'percent' | 'amount'; value: string } | null;
  taxRateId: string;
  gstRate: string;
  taxable: string;
  tax: string;
  reverseCharge: boolean;
}
export interface DocumentPayload {
  kind: 'document';
  side: 'sales' | 'purchases';
  /** The app's party, or the key of one this import makes. */
  partyId: string | null;
  partyKey: string;
  date: string;
  number: string | null;
  /** Sales with a number of their own: the series it belongs to and its place there. */
  series: { key: string; seq: number } | null;
  placeOfSupply: string;
  dueDate: string | null;
  reference: string | null;
  notes: string | null;
  /** Null = as the company's settings say. */
  roundOff: boolean | null;
  /** The total printed in the sheet. */
  sheetTotal: string | null;
  lines: DocumentLinePayload[];
}
/** One invoice, return or cancelled number of an online shop (K15), as the shop issued it. */
export interface ShopDocumentPayload extends NewShopDocument {
  kind: 'shop_document';
}
export type RowPayload = GroupPayload | AccountPayload | ItemPayload | EntryPayload | PartyPayload | NewItemPayload | DocumentPayload | ShopDocumentPayload;
