import { PROFIT_FIGURE_KEYS, REPORT_GROUPS } from '@books/shared';
import type { ReportCatalogItem, ReportGroup } from '@books/shared';
import { BarChart3, FileSpreadsheet, Star } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';

import { LinkCard } from './LinkCard.js';
import { ReportCard } from './ReportCard.js';
import { reportEntryFor, useReportCatalog, useToggleFavourite } from '../../../entities/report/index.js';
import { useAllPermissions } from '../../../shared/hooks/useAllPermissions.js';
import { useKeyboardShortcuts } from '../../../shared/hooks/useKeyboardShortcuts.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { ApiErrorState, CardGridSkeleton, EmptyState, SearchInput } from '../../../shared/ui/index.js';

const GRID = 'grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3';

/**
 * The catalogue of reports a user may open (T-1721 D3): search, Favourites on top, then one section per
 * group in catalogue order. The server decides WHICH reports appear; the web registry decides WHERE they
 * open. Keyboard: `/` focuses search, arrow keys move between cards, Enter opens, `f` toggles favourite.
 */
export function ReportsCentre() {
  const { t } = useAppTranslation('reports');
  const catalog = useReportCatalog();
  const toggle = useToggleFavourite(t('favourite.error'));
  const [query, setQuery] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);

  useKeyboardShortcuts({ '/': () => searchRef.current?.focus() });

  const canPack = useAllPermissions(PROFIT_FIGURE_KEYS);
  const needle = query.trim().toLowerCase();
  const sections = useMemo(() => {
    const matchesText = (text: string): boolean => needle.split(/\s+/).every((word) => text.toLowerCase().includes(word));
    const matches = (item: ReportCatalogItem): boolean => {
      if (!reportEntryFor(item.key)) return false;
      if (!needle) return true;
      return matchesText(`${t(`items.${item.key}.title`)} ${t(`items.${item.key}.description`)} ${t(`groups.${item.group}`)}`);
    };
    const groups = catalog.data?.groups ?? [];
    const taxText = (title: string, description: string) => `${title} ${description} ${t('groups.tax_filing')}`;
    const showPack = canPack && matchesText(taxText(t('itrPack.title'), t('itrPack.tile')));
    // Its own home stays Registers; tax filing links to it (T-2012 D2).
    const expenseSummary = groups.flatMap((g) => g.items).find((i) => i.key === 'expense_category_summary');
    const showExpense = Boolean(expenseSummary) && matchesText(taxText(t('items.expense_category_summary.title'), t('items.expense_category_summary.description')));
    const visible: { group: ReportGroup; items: ReportCatalogItem[]; pack: boolean; expense: boolean }[] = REPORT_GROUPS.flatMap((g) => {
      const items = (groups.find((x) => x.group === g)?.items ?? []).filter(matches);
      const tax = g === 'tax_filing';
      const pack = tax && showPack;
      const expense = tax && showExpense && (items.length > 0 || pack);
      return items.length || pack ? [{ group: g, items, pack, expense }] : [];
    });
    const favourites = visible.flatMap((s) => s.items).filter((i) => i.favourite);
    return { visible, favourites };
    // `t` changes with the language, which changes the searched text.
  }, [catalog.data, needle, t, canPack]);

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const target = event.target as HTMLElement;
    const link = target.closest<HTMLElement>('[data-report-card-link]');
    if (event.key === 'f' && link) {
      const key = link.dataset.reportCardLink;
      const item = catalog.data?.groups.flatMap((g) => g.items).find((i) => i.key === key);
      if (item) {
        event.preventDefault();
        toggle.mutate({ key: item.key, favourite: !item.favourite });
      }
      return;
    }
    if (!['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(event.key) || !link) return;
    const links = Array.from(gridRef.current?.querySelectorAll<HTMLElement>('[data-report-card-link]') ?? []);
    const index = links.indexOf(link);
    const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1;
    const next = links[index + step];
    if (next) {
      event.preventDefault();
      next.focus();
    }
  }

  if (catalog.error) {
    return <ApiErrorState error={catalog.error} onRetry={() => void catalog.refetch()} what={t('centre.what')} />;
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <SearchInput
          ref={searchRef}
          value={query}
          onChange={setQuery}
          placeholder={t('centre.searchPlaceholder')}
          aria-label={t('centre.searchLabel')}
          className="w-full sm:max-w-md"
        />
        <p className="text-xs text-text-subtle">{t('centre.shortcuts')}</p>
      </div>

      {catalog.isLoading ? (
        <CardGridSkeleton count={6} />
      ) : sections.visible.length === 0 ? (
        <div className="rounded-lg border border-border bg-surface shadow-card">
          <EmptyState
            variant={needle ? 'search' : 'page'}
            icon={needle ? undefined : BarChart3}
            title={needle ? t('centre.empty.search', { query: query.trim() }) : t('centre.empty.none')}
            description={needle ? t('centre.empty.searchHint') : t('centre.empty.noneHint')}
          />
        </div>
      ) : (
        // The grid's key handler is an enhancement for the cards' own links; every action is also a normal link or button.
        <div ref={gridRef} onKeyDown={onKeyDown} className="flex flex-col gap-8">
          {sections.favourites.length > 0 ? (
            <section aria-labelledby="reports-favourites" className="flex flex-col gap-3">
              <h2 id="reports-favourites" className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-text-muted">
                <Star aria-hidden="true" className="h-4 w-4 fill-current text-warning" />
                {t('centre.favourites')}
              </h2>
              <ul className={GRID}>
                {sections.favourites.map((item) => (
                  <ReportCard key={item.key} item={item} />
                ))}
              </ul>
            </section>
          ) : null}
          {sections.visible.map((section) => (
            <section key={section.group} aria-labelledby={`reports-group-${section.group}`} className="flex flex-col gap-3">
              <h2 id={`reports-group-${section.group}`} className="text-sm font-semibold uppercase tracking-wide text-text-muted">
                {t(`groups.${section.group}`)}
              </h2>
              {section.group === 'tax_filing' ? <p className="-mt-2 text-sm text-text-muted">{t('centre.taxFilingHint')}</p> : null}
              <ul className={GRID}>
                {section.pack ? <LinkCard featured to="/reports/itr-pack" icon={FileSpreadsheet} title={t('itrPack.title')} description={t('itrPack.tile')} /> : null}
                {section.items.map((item) => (
                  <ReportCard key={item.key} item={item} />
                ))}
                {section.expense ? (
                  <LinkCard
                    to={reportEntryFor('expense_category_summary')?.path ?? '/reports'}
                    title={t('items.expense_category_summary.title')}
                    description={t('items.expense_category_summary.description')}
                  />
                ) : null}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
