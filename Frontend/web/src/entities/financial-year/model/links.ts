import type { YearEndLink } from '@books/shared';

const YEAR_END_PATH = '/accounting/year-end';

export const yearEndPath = (financialYearId: string): string => `${YEAR_END_PATH}/${financialYearId}`;

/** `params` as the wire carries them, or `''`. */
const query = (entries: [string, string | undefined][]): string => {
  const params = new URLSearchParams();
  for (const [key, value] of entries) if (value) params.set(key, value);
  const text = params.toString();
  return text ? `?${text}` : '';
};

/** Where a checklist row's Fix button goes (T-2011 D6). The server sends a typed hint; only the web knows its routes. */
export function yearEndLinkTo(link: YearEndLink): string {
  const p = link.params;
  const range: [string, string | undefined][] = [['dateFrom', p['from']], ['dateTo', p['to']]];
  switch (link.to) {
    case 'vouchers':
      return `/accounting/vouchers${query([['tab', p['status']], ...range])}`;
    case 'ledger':
      return `/accounting/ledgers/${p['ledgerId'] ?? ''}${query(range)}`;
    case 'trial_balance':
      return `/accounting/trial-balance${query(range)}`;
    case 'stock_valuation':
      return `/inventory/reports/valuation${query([['asOf', p['asOf']]])}`;
    case 'company_profile':
      return '/settings/company';
    case 'year_end':
      return yearEndPath(p['fyId'] ?? '');
    case 'module_list': {
      const route = p['route'] ?? '/accounting';
      // The statement's own index drops the query, so go straight to the list, both assigned and unassigned lines.
      if (route === '/statement') return `/statement/transactions${query([['assignment', 'all'], ...range])}`;
      return `${route}${query([['status', p['status']], ...range])}`;
    }
  }
}
