import type { FeatureCategory, FeatureEntry } from '@books/shared/feature-registry';
import { CircleHelp, LayoutGrid, Search } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { useGuideStore } from '../../features/feature-guide/index.js';
import { resolveFeatureAccess, useFeatureRegistry, useFeatureSearch } from '../../features/feature-search/index.js';
import type { FeatureAccess } from '../../features/feature-search/index.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { requestFeatureSearch } from '../../shared/lib/feature-search-bus.js';
import { usePageCrumb } from '../../shared/lib/page-crumb.js';
import {
  Button,
  Card,
  EmptyState,
  FilterBar,
  PageHeader,
  SectionCard,
  SegmentedControl,
  Skeleton,
  StatusChip,
  cn,
} from '../../shared/ui/index.js';
import { NAV_SECTIONS, useFeatureAccessContext } from '../../widgets/app-shell/index.js';

type StatusFilter = 'all' | 'available' | 'comingSoon';

const SETTINGS_FEATURES_ROUTE = '/settings/features';
const CATEGORY_ICONS: Partial<Record<string, LucideIcon>> = Object.fromEntries(
  NAV_SECTIONS.map((section) => [section.id, section.icon]),
);
const sectionDomId = (id: string) => `directory-${id}`;

/**
 * "All features" (T-4106): every feature the user can reach, grouped by area in sidebar order, built
 * from the same registry and the same fail-closed access rules as the palette. The registry is loaded
 * in an inner component so "Try again" can remount it.
 */
export function FeatureDirectoryPage() {
  const { t } = useAppTranslation('featureSearch');
  const [attempt, setAttempt] = useState(0);
  usePageCrumb(t('directory.title'));
  return <DirectoryBody key={attempt} onRetry={() => setAttempt((n) => n + 1)} />;
}

function DirectoryBody({ onRetry }: { onRetry: () => void }) {
  const { t, i18n } = useAppTranslation('featureSearch');
  const navigate = useNavigate();
  const openGuide = useGuideStore((state) => state.open);
  const access = useFeatureAccessContext();
  const state = useFeatureRegistry(true);
  const registry = state.status === 'ready' ? state.registry : undefined;
  const language: 'en' | 'hi' = i18n.language.startsWith('hi') ? 'hi' : 'en';

  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [expanded, setExpanded] = useState(false);
  const [activeCategory, setActiveCategory] = useState<string | undefined>();
  useEffect(() => setExpanded(false), [query]);

  const { result } = useFeatureSearch(registry, query, language, access);
  const searching = query.trim() !== '';

  // Visible entries (never hidden), each with its access state; narrowed by search and status chip.
  const shown = useMemo(() => {
    if (!registry) return [] as { entry: FeatureEntry; access: FeatureAccess }[];
    let rows: { entry: FeatureEntry; access: FeatureAccess }[];
    if (searching) {
      const hits = result.exact && !expanded ? result.hits.slice(0, 1) : result.hits;
      rows = hits.map(({ hit, access: a }) => ({ entry: hit.entry, access: a }));
    } else {
      rows = [...registry.byId.values()]
        .map((entry) => ({ entry, access: resolveFeatureAccess(entry, access) }))
        .filter((row) => row.access !== 'hidden');
    }
    return rows.filter((row) =>
      status === 'all' ? true : status === 'comingSoon' ? row.access === 'planned' : row.access !== 'planned',
    );
  }, [registry, searching, result, expanded, status, access]);

  const sections = useMemo(() => {
    if (!registry) return [];
    return registry.categories
      .map((category: FeatureCategory) => {
        const rows = shown.filter((row) => row.entry.category === category.id);
        return {
          category,
          cards: rows.filter((row) => row.entry.kind !== 'action'),
          actions: rows.filter((row) => row.entry.kind === 'action'),
          count: rows.length,
        };
      })
      .filter((section) => section.count > 0);
  }, [registry, shown]);

  // Scroll-spy for the category rail.
  const observed = useRef(new Map<string, boolean>());
  const sectionIds = useMemo(() => sections.map((s) => s.category.id), [sections]);
  useEffect(() => {
    observed.current.clear();
    setActiveCategory(sectionIds[0]);
    if (typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) observed.current.set(e.target.id, e.isIntersecting);
        const first = sectionIds.find((id) => observed.current.get(sectionDomId(id)));
        if (first) setActiveCategory(first);
      },
      { rootMargin: '-10% 0px -75% 0px' },
    );
    for (const id of sectionIds) {
      const el = document.getElementById(sectionDomId(id));
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, [sectionIds]);

  const jumpTo = (id: string) => {
    setActiveCategory(id);
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    document.getElementById(sectionDomId(id))?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  };

  const open = useCallback(
    (entry: FeatureEntry) => {
      if (entry.route) void navigate(entry.route);
    },
    [navigate],
  );

  const statusChip = (a: FeatureAccess) => {
    if (a === 'planned') return <StatusChip tone="neutral" dot={false}>{t('chip.comingSoon')}</StatusChip>;
    if (a === 'turnedOff') return <StatusChip tone="warning" dot={false}>{t('chip.turnedOff')}</StatusChip>;
    if (a === 'locked') return <StatusChip tone="info" dot={false}>{t('chip.locked')}</StatusChip>;
    return null;
  };

  /** The primary button of a card or quick action, by access state. Null when there is nothing to open. */
  const primaryButton = (entry: FeatureEntry, a: FeatureAccess, size: 'sm' | 'md' = 'sm') => {
    const title = entry.text[language].title;
    if (a === 'open' && entry.route) {
      return (
        <Button type="button" size={size} onClick={() => open(entry)} aria-label={t('directory.openAria', { title })}>
          {t('directory.open')}
        </Button>
      );
    }
    if (a === 'planned') {
      const interim = entry.interimFeatureId ? registry?.byId.get(entry.interimFeatureId) : undefined;
      if (interim && interim.route && resolveFeatureAccess(interim, access) === 'open') {
        return (
          <Button type="button" size={size} onClick={() => open(interim)}>
            {t('directory.useForNow', { title: interim.text[language].title })}
          </Button>
        );
      }
      return null;
    }
    if (a === 'turnedOff') {
      return (
        <Button
          type="button"
          size={size}
          onClick={() => void navigate(SETTINGS_FEATURES_ROUTE, { state: { highlightFeature: entry.featureGate } })}
        >
          {t('directory.openSettings')}
        </Button>
      );
    }
    return null;
  };

  const statusOptions = [
    { value: 'all', label: t('directory.status.all') },
    { value: 'available', label: t('directory.status.available') },
    { value: 'comingSoon', label: t('directory.status.comingSoon') },
  ];

  const header = (
    <PageHeader
      icon={LayoutGrid}
      title={t('directory.title')}
      description={t('directory.description')}
      primaryAction={
        <Button type="button" onClick={requestFeatureSearch}>
          <Search className="h-4 w-4" aria-hidden="true" />
          {t('directory.searchButton')}
        </Button>
      }
    />
  );

  if (state.status === 'loading') {
    return (
      <div className="flex flex-col gap-6">
        {header}
        <div role="status" aria-label={t('directory.loading')} className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-32 w-full" />
          ))}
        </div>
      </div>
    );
  }
  if (state.status === 'error') {
    return (
      <div className="flex flex-col gap-6">
        {header}
        <Card>
          <EmptyState
            icon={CircleHelp}
            title={t('directory.loadError')}
            description={t('directory.loadErrorHint')}
            action={
              <Button type="button" onClick={onRetry}>
                {t('directory.retry')}
              </Button>
            }
          />
        </Card>
      </div>
    );
  }

  const total = shown.length;
  const clearFilters = () => {
    setQuery('');
    setStatus('all');
  };

  return (
    <div className="flex flex-col gap-6">
      {header}
      <FilterBar
        search={{ value: query, onChange: setQuery, placeholder: t('directory.filterPlaceholder') }}
        resultCount={t('directory.resultCount', { count: total })}
        {...(searching || status !== 'all' ? { onClearAll: clearFilters } : {})}
      >
        <SegmentedControl
          aria-label={t('directory.status.label')}
          options={statusOptions}
          value={status}
          onValueChange={(value) => setStatus(value as StatusFilter)}
        />
      </FilterBar>

      {searching && result.exact && !expanded && result.total > 1 ? (
        <div className="flex flex-wrap items-center gap-3 text-sm text-text-muted">
          <span>{t('directory.bestMatch', { query: query.trim() })}</span>
          <Button type="button" variant="ghost" size="sm" onClick={() => setExpanded(true)}>
            {t('directory.showAll', { count: result.total })}
          </Button>
        </div>
      ) : null}

      {sections.length === 0 ? (
        <Card>
          {searching ? (
            <EmptyState
              variant="search"
              title={t('empty.title', { query: query.trim() })}
              description={`${t('empty.tips')}${access.mode === 'practice' ? ` ${t('empty.practiceTip')}` : ''}`}
              action={
                <Button type="button" variant="outline" onClick={clearFilters}>
                  {t('directory.clearFilters')}
                </Button>
              }
            />
          ) : (
            <EmptyState
              variant="search"
              title={status === 'all' ? t('directory.emptyAll') : t('directory.noneInStatus')}
              action={
                status !== 'all' ? (
                  <Button type="button" variant="outline" onClick={clearFilters}>
                    {t('directory.clearFilters')}
                  </Button>
                ) : undefined
              }
            />
          )}
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[13rem_minmax(0,1fr)]">
          <nav aria-label={t('directory.categoriesNav')} className="min-w-0 lg:sticky lg:top-0 lg:self-start">
            <p className="mb-2 hidden text-xs font-semibold uppercase tracking-wide text-text-subtle lg:block">
              {t('directory.categoriesLabel')}
            </p>
            <ul className="flex gap-2 overflow-x-auto pb-1 lg:flex-col lg:gap-0.5 lg:overflow-visible lg:pb-0">
              {sections.map(({ category, count }) => {
                const Icon = CATEGORY_ICONS[category.id] ?? CircleHelp;
                const active = activeCategory === category.id;
                return (
                  <li key={category.id} className="shrink-0">
                    <button
                      type="button"
                      onClick={() => jumpTo(category.id)}
                      aria-current={active ? 'true' : undefined}
                      className={cn(
                        'flex w-full items-center gap-2 whitespace-nowrap rounded-md border px-3 py-1.5 text-sm transition-colors',
                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        active
                          ? 'border-transparent bg-primary-subtle font-medium text-primary'
                          : 'border-border bg-surface text-text-muted hover:text-text lg:border-transparent lg:bg-transparent lg:hover:bg-surface-muted',
                      )}
                    >
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span className="flex-1 text-left">{category.label[language]}</span>
                      <span className="text-xs text-text-subtle">{count}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>

          <div className="flex min-w-0 flex-col gap-6">
            {sections.map(({ category, cards, actions, count }) => {
              const Icon = CATEGORY_ICONS[category.id] ?? CircleHelp;
              return (
                <SectionCard
                  key={category.id}
                  id={sectionDomId(category.id)}
                  aria-label={category.label[language]}
                  className="scroll-mt-4"
                  title={
                    <span className="flex items-center gap-2">
                      <Icon className="h-4 w-4 text-primary" aria-hidden="true" />
                      {category.label[language]}
                    </span>
                  }
                  description={category.description[language]}
                  actions={<span className="text-sm text-text-muted">{t('directory.count', { count })}</span>}
                  bodyClassName="flex flex-col gap-4"
                >
                  {actions.length > 0 ? (
                    <div className="flex flex-col gap-2">
                      <h4 className="text-xs font-semibold uppercase tracking-wide text-text-subtle">
                        {t('directory.quickActions')}
                      </h4>
                      <div className="flex flex-wrap gap-2">
                        {actions.map(({ entry, access: a }) => (
                          <Button
                            key={entry.id}
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={a !== 'open'}
                            onClick={() => open(entry)}
                            title={entry.text[language].description}
                          >
                            {entry.text[language].title}
                          </Button>
                        ))}
                      </div>
                    </div>
                  ) : null}
                  {cards.length > 0 ? (
                    <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                      {cards.map(({ entry, access: a }) => {
                        const text = entry.text[language];
                        return (
                          <li key={entry.id} className="flex min-w-0">
                            <article
                              data-feature-id={entry.id}
                              className="flex w-full min-w-0 flex-col gap-3 rounded-lg border border-border bg-surface p-4 transition-colors hover:border-border-strong"
                            >
                              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                                <div className="flex flex-wrap items-center gap-2">
                                  <h4 className="text-sm font-semibold text-text">{text.title}</h4>
                                  {statusChip(a)}
                                </div>
                                <p className="line-clamp-2 text-sm text-text-muted">{text.description}</p>
                              </div>
                              <div className="flex flex-wrap items-center gap-2">
                                {primaryButton(entry, a)}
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
                  ) : null}
                </SectionCard>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
