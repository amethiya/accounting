import { keepPreviousData, useQueries } from '@tanstack/react-query';
import { FileText, Package, Receipt, Truck, Users } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import { listMasters } from '../../../shared/api/masters.js';
import { listPurchaseDocuments } from '../../../shared/api/purchase.js';
import { listInvoices } from '../../../shared/api/sales.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';
import { useDebouncedValue } from '../../../shared/hooks/useDebouncedValue.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { formatMoney } from '../../../shared/lib/money.js';
import type { FeatureAccessContext } from '../lib/resolveFeatureAccess.js';

export type RecordKind = 'customers' | 'suppliers' | 'items' | 'invoices' | 'bills';

export interface FoundRecord {
  id: string;
  /** Null for a draft, which has no number yet. */
  title: string | null;
  detail: string;
  to: string;
}

const MIN_CHARS = 2;
const PER_KIND = 4;

const facts = (...parts: (string | null | undefined)[]) => parts.filter(Boolean).join(' · ');

interface Source {
  kind: RecordKind;
  icon: LucideIcon;
  permission: string;
  find: (search: string, signal: AbortSignal) => Promise<FoundRecord[]>;
}

const party = (kind: 'customers' | 'suppliers', type: 'customer' | 'supplier', icon: LucideIcon): Source => ({
  kind,
  icon,
  permission: 'masters.view',
  find: async (search) => {
    const page = await listMasters('parties', { search, type, pageSize: PER_KIND });
    return page.data.map((p) => ({ id: p.id, title: p.name, detail: facts(p.gstin, p.phone, p.city), to: `/masters/${kind}?panel=${p.id}` }));
  },
});

const SOURCES: Source[] = [
  party('customers', 'customer', Users),
  party('suppliers', 'supplier', Truck),
  {
    kind: 'items',
    icon: Package,
    permission: 'masters.view',
    find: async (search) => {
      const page = await listMasters('items', { search, pageSize: PER_KIND });
      return page.data.map((i) => ({ id: i.id, title: i.name, detail: facts(i.code, i.hsnCode, i.unit), to: `/masters/items?panel=${i.id}` }));
    },
  },
  {
    kind: 'invoices',
    icon: FileText,
    permission: 'sales.view',
    find: async (search, signal) => {
      const page = await listInvoices({ search, pageSize: PER_KIND }, signal);
      return page.data.map((d) => ({ id: d.id, title: d.number, detail: facts(d.customer.name, formatDate(d.date), formatMoney(d.grandTotal)), to: `/sales/invoices/${d.id}` }));
    },
  },
  {
    kind: 'bills',
    icon: Receipt,
    permission: 'purchase.view',
    find: async (search, signal) => {
      const page = await listPurchaseDocuments('purchase_bill', { search, pageSize: PER_KIND }, signal);
      return page.data.map((d) => ({
        id: d.id,
        title: d.number ?? d.supplierBillNumber,
        detail: facts(d.supplier.name, formatDate(d.date), formatMoney(d.grandTotal)),
        to: `/purchase/bills/${d.id}`,
      }));
    },
  },
];

/**
 * The records half of "Find anything": customers, suppliers, items, invoices and bills of the open company, each asked
 * for only when the user may read it. A kind that fails to load is left out; the pages and actions still show.
 */
export function useRecordSearch(query: string, open: boolean, access: FeatureAccessContext) {
  const companyKey = useCompanyKey();
  const search = useDebouncedValue(query.trim(), 250);
  const ready = open && companyKey !== '' && access.mode === 'company' && search.length >= MIN_CHARS && query.trim() !== '';
  return useQueries({
    queries: SOURCES.map((source) => ({
      queryKey: ['find-anything', companyKey, source.kind, search],
      queryFn: ({ signal }: { signal: AbortSignal }) => source.find(search, signal),
      enabled: ready && access.has(source.permission),
      placeholderData: keepPreviousData,
      staleTime: 30_000,
      retry: false,
    })),
    combine: (results) =>
      ready
        ? SOURCES.map((source, i) => ({ kind: source.kind, icon: source.icon, records: results[i]?.data ?? [] })).filter((g) => g.records.length > 0)
        : [],
  });
}
