import type { FeatureEntry } from '@books/shared/feature-registry';
import { CircleHelp } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { useGuideStore } from '../../features/feature-guide/index.js';
import type { ReferenceRegistry } from '../../features/feature-search/index.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import {
  Button,
  Card,
  EmptyState,
  FilterBar,
  SectionCard,
  SegmentedControl,
  StatusChip,
} from '../../shared/ui/index.js';
import { NAV_TREE } from '../../widgets/app-shell/index.js';

type StatusFilter = 'all' | 'available' | 'comingSoon';

const CATEGORY_ICONS: Partial<Record<string, LucideIcon>> = Object.fromEntries(
  NAV_TREE.map((section) => [section.id, section.icon]),
);

/** The admin feature directory: every admin screen grouped by area, with Open and How to use. */
export function AdminTab({ registry, language }: { registry: ReferenceRegistry; language: 'en' | 'hi' }) {
  const { t } = useAppTranslation('featureSearch');
  const navigate = useNavigate();
  const openGuide = useGuideStore((state) => state.open);
  const admin = registry.admin;

  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [expanded, setExpanded] = useState(false);
  useEffect(() => setExpanded(false), [query]);
  const searching = query.trim() !== '';

  const found = useMemo(
    () => (searching ? admin.search(admin.index, query, { language, isVisible: (e: FeatureEntry) => e.portal === 'admin' }) : null),
    [admin, query, language, searching],
  );

  const shown = useMemo(() => {
    let rows: FeatureEntry[] = found
      ? (found.exact && !expanded ? found.hits.slice(0, 1) : found.hits).map((hit) => hit.entry)
      : [...admin.byId.values()];
    rows = rows.filter((e) => (status === 'all' ? true : status === 'comingSoon' ? e.status === 'planned' : e.status !== 'planned'));
    return rows;
  }, [admin, found, expanded, status]);

  const sections = admin.categories
    .map((category) => ({ category, rows: shown.filter((e) => e.category === category.id) }))
    .filter((section) => section.rows.length > 0);

  const clear = () => {
    setQuery('');
    setStatus('all');
  };

  return (
    <div className="flex flex-col gap-6">
      <FilterBar
        search={{ value: query, onChange: setQuery, placeholder: t('directory.filterPlaceholder') }}
        resultCount={t('directory.resultCount', { count: shown.length })}
        {...(searching || status !== 'all' ? { onClearAll: clear } : {})}
      >
        <SegmentedControl
          aria-label={t('directory.status.label')}
          options={[
            { value: 'all', label: t('directory.status.all') },
            { value: 'available', label: t('directory.status.available') },
            { value: 'comingSoon', label: t('directory.status.comingSoon') },
          ]}
          value={status}
          onValueChange={(value) => setStatus(value as StatusFilter)}
        />
      </FilterBar>

      {found && found.exact && !expanded && found.total > 1 ? (
        <div className="flex flex-wrap items-center gap-3 text-sm text-text-muted">
          <span>{t('directory.bestMatch', { query: query.trim() })}</span>
          <Button type="button" variant="ghost" size="sm" onClick={() => setExpanded(true)}>
            {t('directory.showAll', { count: found.total })}
          </Button>
        </div>
      ) : null}

      {sections.length === 0 ? (
        <Card>
          <EmptyState
            variant="search"
            title={searching ? t('directory.noMatch', { query: query.trim() }) : status === 'all' ? t('directory.emptyAll') : t('directory.noneInStatus')}
            {...(searching ? { description: t('directory.noMatchHint') } : {})}
            {...(searching || status !== 'all'
              ? {
                  action: (
                    <Button type="button" variant="outline" onClick={clear}>
                      {t('directory.clearFilters')}
                    </Button>
                  ),
                }
              : {})}
          />
        </Card>
      ) : (
        sections.map(({ category, rows }) => {
          const Icon = CATEGORY_ICONS[category.id] ?? CircleHelp;
          return (
            <SectionCard
              key={category.id}
              aria-label={category.label[language]}
              title={
                <span className="flex items-center gap-2">
                  <Icon className="h-4 w-4 text-primary" aria-hidden="true" />
                  {category.label[language]}
                </span>
              }
              description={category.description[language]}
              actions={<span className="text-sm text-text-muted">{t('directory.count', { count: rows.length })}</span>}
            >
              <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                {rows.map((entry) => {
                  const text = entry.text[language];
                  const planned = entry.status === 'planned';
                  return (
                    <li key={entry.id} className="flex min-w-0">
                      <article
                        data-feature-id={entry.id}
                        className="flex w-full min-w-0 flex-col gap-3 rounded-lg border border-border bg-surface p-4 transition-colors hover:border-border-strong"
                      >
                        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-sm font-semibold text-text">{text.title}</h3>
                            {planned ? (
                              <StatusChip tone="neutral" dot={false}>
                                {t('chip.comingSoon')}
                              </StatusChip>
                            ) : null}
                          </div>
                          <p className="line-clamp-2 text-sm text-text-muted">{text.description}</p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {entry.route ? (
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => void navigate(entry.route as string)}
                              aria-label={t('directory.openAria', { title: text.title })}
                            >
                              {t('directory.open')}
                            </Button>
                          ) : null}
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => openGuide(entry.id)}
                            aria-label={t('directory.howToUseAria', { title: text.title })}
                          >
                            {t('directory.howToUse')}
                          </Button>
                        </div>
                      </article>
                    </li>
                  );
                })}
              </ul>
            </SectionCard>
          );
        })
      )}
    </div>
  );
}
