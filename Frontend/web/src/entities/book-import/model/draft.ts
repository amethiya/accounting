import { IMPORT_REQUIRED_FIELDS, IMPORT_SHEET_FIELDS, SHOP_GSTIN_RE } from '@books/shared';
import type { BookImportSheetView, BookImportView, BookImportMapping, ImportGroupKey, ImportShopMapping, ImportSheetKind, ImportSheetMapping, ImportVoucherType } from '@books/shared';

/** The answers as the person edits them. Everything already chosen is filled in, so saving never loses an earlier answer. */
export function draftFrom(view: BookImportView): BookImportMapping {
  const { analysis, mapping } = view;
  if (!analysis) return mapping;
  const chosen = <V extends string>(rows: Array<{ key: string; chosen: string | null }>): Record<string, V> =>
    Object.fromEntries(rows.filter((r) => r.chosen !== null).map((r) => [r.key, r.chosen as V]));
  return {
    ...mapping,
    groups: { ...mapping.groups, ...chosen<ImportGroupKey>(analysis.groupsToMatch) },
    accounts: { ...mapping.accounts, ...chosen<ImportGroupKey>(analysis.accountsToMatch) },
    voucherTypes: { ...mapping.voucherTypes, ...chosen<ImportVoucherType>(analysis.voucherTypesToMatch) },
    shop: mapping.shop ?? analysis.shop?.shop ?? null,
    sheets: analysis.sheets.map(({ sheet, kind, headerRow, columns }) => ({ sheet, kind, headerRow, columns })),
  };
}

/** A new kind or title row makes the old column choices meaningless; with none sent, the server recognises them again. */
export function withSheetKind(sheet: ImportSheetMapping, kind: ImportSheetKind): ImportSheetMapping {
  return { ...sheet, kind, columns: {} };
}
export function withHeaderRow(sheet: ImportSheetMapping, headerRow: number): ImportSheetMapping {
  return { ...sheet, headerRow, columns: {} };
}

/** Sets or clears (`null`) one field. A column can feed only one field, so it is taken from the field that had it. */
export function withColumn(sheet: ImportSheetMapping, field: string, column: number | null): ImportSheetMapping {
  const columns = Object.fromEntries(Object.entries(sheet.columns).filter(([f, c]) => f !== field && c !== column));
  return { ...sheet, columns: column === null ? columns : { ...columns, [field]: column } };
}

export function missingSheetFields(sheet: ImportSheetMapping): string[] {
  const has = (field: string): boolean => sheet.columns[field] !== undefined;
  const missing = IMPORT_REQUIRED_FIELDS[sheet.kind].filter((f) => !has(f));
  if (sheet.kind === 'entries' && !has('amount')) missing.push(...['debit', 'credit'].filter((f) => !has(f)));
  return missing;
}

/** The columns on screen belong to the saved kind and title row; after a change the server reads the sheet again first. */
export function sheetNeedsReread(sheet: ImportSheetMapping, saved: BookImportSheetView): boolean {
  return sheet.kind !== saved.kind || sheet.headerRow !== saved.headerRow;
}

export function sheetFields(kind: ImportSheetKind): readonly string[] {
  return IMPORT_SHEET_FIELDS[kind];
}

/** Questions still without an answer, sheets included. */
export function answersLeft(view: BookImportView, draft: BookImportMapping): number {
  const { analysis } = view;
  if (!analysis) return 0;
  const open = (rows: Array<{ key: string }>, answers: Record<string, string>): number => rows.filter((r) => !answers[r.key]).length;
  // A shop file the app knows needs no column answers; which shop it is may still be open.
  const shop = view.purpose === 'shops' && !draft.shop?.name.trim() ? 1 : 0;
  if (analysis.shop?.recognised) return shop;
  const sheets = draft.sheets.filter((s) => {
    const saved = analysis.sheets.find((v) => v.sheet === s.sheet);
    return s.kind !== 'skip' && saved !== undefined && !sheetNeedsReread(s, saved) && missingSheetFields(s).length > 0;
  }).length;
  const nothingChosen = draft.sheets.length > 0 && draft.sheets.every((s) => s.kind === 'skip') ? 1 : 0;
  return (
    open(analysis.groupsToMatch, draft.groups) +
    open(analysis.accountsToMatch, draft.accounts) +
    open(analysis.voucherTypesToMatch, draft.voucherTypes) +
    sheets +
    nothingChosen +
    shop
  );
}

/** Named, and its GSTIN either left for later or right. */
export function shopIsReady(shop: ImportShopMapping | null): boolean {
  return shop === null || (shop.name.trim() !== '' && (shop.gstin === null || SHOP_GSTIN_RE.test(shop.gstin)));
}
