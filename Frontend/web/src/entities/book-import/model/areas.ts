import { IMPORT_ROW_KINDS } from '@books/shared';
import type { ImportPurpose, ImportRowKind } from '@books/shared';

/** Where each kind of import lives. The three share the same steps; only the address and the words differ. */
export const IMPORT_PATHS: Record<ImportPurpose, string> = { books: '/import-books', documents: '/import-documents', shops: '/online-sales' };

/** The kinds of row each import holds, in the order a person reads them. */
export const ROW_KINDS_OF: Record<ImportPurpose, readonly ImportRowKind[]> = {
  books: IMPORT_ROW_KINDS.filter((k) => k === 'group' || k === 'account' || k === 'item' || k === 'entry'),
  documents: ['invoice', 'bill', 'account', 'item'],
  shops: ['shop'],
};

/** The word for a kind of row: a sheet of invoices brings customers and suppliers, not accounts. */
export function kindName(purpose: ImportPurpose, kind: ImportRowKind): ImportRowKind | 'party' {
  return purpose === 'documents' && kind === 'account' ? 'party' : kind;
}
