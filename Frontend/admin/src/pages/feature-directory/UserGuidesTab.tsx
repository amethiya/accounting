import type { FeatureEntry } from '@books/shared/feature-registry';
import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';

import type { ReferenceRegistry } from '../../features/feature-search/index.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import {
  Button,
  Card,
  Drawer,
  EmptyState,
  FilterBar,
  GuidePanel,
  SegmentedControl,
  StatusChip,
  cn,
} from '../../shared/ui/index.js';
import type { BreadcrumbLinkProps } from '../../shared/ui/index.js';

type Language = 'en' | 'hi';
const LANGUAGES: readonly Language[] = ['en', 'hi'];

/** Keys are data here, so they render as mono chips (a reference, never a control). */
function KeyChip({ children }: { children: ReactNode }) {
  return (
    <code className="rounded border border-border bg-surface-muted px-1.5 py-0.5 font-mono text-xs text-text">
      {children}
    </code>
  );
}

/** The guide panel has no related links in this read-only view; the prop is required, so it renders plain text. */
function PlainLink({ className, children }: BreadcrumbLinkProps) {
  return <span className={className}>{children}</span>;
}

function WhoCanOpen({ entry }: { entry: FeatureEntry }) {
  const { t } = useAppTranslation('featureSearch');
  const anyOf = entry.anyOf ?? [];
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-1.5">
      {entry.allOf.length === 0 && anyOf.length === 0 ? (
        <span className="text-xs text-text-muted">{t('userGuides.noPermission')}</span>
      ) : null}
      {entry.allOf.length > 0 ? (
        <>
          <span className="text-xs text-text-muted">{t('userGuides.requiresAll')}</span>
          {entry.allOf.map((key) => (
            <KeyChip key={key}>{key}</KeyChip>
          ))}
        </>
      ) : null}
      {anyOf.length > 0 ? (
        <>
          <span className="text-xs text-text-muted">{t('userGuides.requiresAny')}</span>
          {anyOf.map((key) => (
            <KeyChip key={key}>{key}</KeyChip>
          ))}
        </>
      ) : null}
      <span className="text-xs text-text-muted">{t('userGuides.mode.label')}</span>
      <KeyChip>{`mode ${entry.mode}`}</KeyChip>
      {entry.featureGate ? (
        <>
          <span className="text-xs text-text-muted">{t('userGuides.featureGate')}</span>
          <KeyChip>{entry.featureGate}</KeyChip>
        </>
      ) : null}
    </span>
  );
}

/**
 * Read-only reference of every user-portal guide for support staff (T-4108 D2, D3). No access
 * filtering and no link into the other portal: the route is shown as text.
 */
export function UserGuidesTab({ registry, uiLanguage }: { registry: ReferenceRegistry; uiLanguage: Language }) {
  const { t } = useAppTranslation('featureSearch');
  const web = registry.web;
  const [language, setLanguage] = useState<Language>(uiLanguage);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  useEffect(() => setExpanded(false), [query]);
  const searching = query.trim() !== '';

  const found = useMemo(
    () => (searching ? web.search(web.index, query, { language, isVisible: (e: FeatureEntry) => e.portal === 'web' }) : null),
    [web, query, language, searching],
  );

  const rows = useMemo<FeatureEntry[]>(
    () => (found ? (found.exact && !expanded ? found.hits.slice(0, 1) : found.hits).map((hit) => hit.entry) : [...web.entries]),
    [web, found, expanded],
  );

  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const entry of rows) map.set(entry.category, (map.get(entry.category) ?? 0) + 1);
    return map;
  }, [rows]);

  const shown = category ? rows.filter((e) => e.category === category) : rows;
  const categoryLabel = (id: string) => web.categories.find((c) => c.id === id)?.label[language] ?? id;
  const clear = () => {
    setQuery('');
    setCategory(null);
  };

  const railItems: { id: string | null; label: string; count: number }[] = [
    { id: null, label: t('directory.status.all'), count: rows.length },
    ...web.categories
      .filter((c) => counts.has(c.id))
      .map((c) => ({ id: c.id as string, label: c.label[language], count: counts.get(c.id) ?? 0 })),
  ];

  const openEntry = openId ? web.byId.get(openId) : undefined;

  return (
    <div className="flex flex-col gap-6">
      <p className="text-sm text-text-muted">{t('userGuides.readOnlyNote')}</p>
      <FilterBar
        search={{ value: query, onChange: setQuery, placeholder: t('directory.filterPlaceholder') }}
        resultCount={t('directory.resultCount', { count: shown.length })}
        {...(searching || category ? { onClearAll: clear } : {})}
      >
        <SegmentedControl
          aria-label={t('userGuides.languageLabel')}
          options={[
            { value: 'en', label: t('userGuides.languageEn') },
            { value: 'hi', label: t('userGuides.languageHi') },
          ]}
          value={language}
          onValueChange={(value) => setLanguage(value as Language)}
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

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[13rem_minmax(0,1fr)]">
        <nav aria-label={t('directory.categoriesNav')} className="min-w-0 lg:sticky lg:top-0 lg:self-start">
          <p className="mb-2 hidden text-xs font-semibold uppercase tracking-wide text-text-subtle lg:block">
            {t('directory.categoriesLabel')}
          </p>
          <ul className="flex gap-2 overflow-x-auto pb-1 lg:flex-col lg:gap-0.5 lg:overflow-visible lg:pb-0">
            {railItems.map((item) => {
              const active = category === item.id;
              return (
                <li key={item.id ?? 'all'} className="shrink-0">
                  <button
                    type="button"
                    onClick={() => setCategory(item.id)}
                    aria-pressed={active}
                    className={cn(
                      'flex w-full items-center gap-2 whitespace-nowrap rounded-md border px-3 py-1.5 text-sm transition-colors',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      active
                        ? 'border-transparent bg-primary-subtle font-medium text-primary'
                        : 'border-border bg-surface text-text-muted hover:text-text lg:border-transparent lg:bg-transparent lg:hover:bg-surface-muted',
                    )}
                  >
                    <span className="flex-1 text-left">{item.label}</span>
                    <span className="text-xs text-text-subtle">{item.count}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        {shown.length === 0 ? (
          <Card>
            <EmptyState
              variant="search"
              title={searching ? t('directory.noMatch', { query: query.trim() }) : t('directory.emptyAll')}
              {...(searching ? { description: t('directory.noMatchHint') } : {})}
              {...(searching || category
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
          <ul aria-label={t('userGuides.listLabel')} className="flex min-w-0 flex-col gap-2">
            {shown.map((entry) => {
              const text = entry.text[language];
              return (
                <li key={entry.id}>
                  <button
                    type="button"
                    data-feature-id={entry.id}
                    onClick={() => setOpenId(entry.id)}
                    aria-label={t('userGuides.rowAria', { title: text.title })}
                    className="flex w-full min-w-0 flex-col gap-2 rounded-lg border border-border bg-surface p-4 text-left transition-colors hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-text">{text.title}</span>
                      <StatusChip tone="primary" dot={false}>
                        {categoryLabel(entry.category)}
                      </StatusChip>
                      <StatusChip tone="neutral" dot={false}>
                        {t(`userGuides.kind.${entry.kind}`)}
                      </StatusChip>
                      {entry.status === 'planned' ? (
                        <StatusChip tone="warning" dot={false}>
                          {t('chip.comingSoon')}
                        </StatusChip>
                      ) : null}
                    </span>
                    <span className="line-clamp-2 text-sm text-text-muted">{text.description}</span>
                    <span className="flex flex-col gap-1">
                      <span className="text-xs font-semibold uppercase tracking-wide text-text-subtle">
                        {t('userGuides.whoCanOpen')}
                      </span>
                      <WhoCanOpen entry={entry} />
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <Drawer
        open={openEntry !== undefined}
        onOpenChange={(next) => {
          if (!next) setOpenId(null);
        }}
        title={openEntry?.text[language].title ?? ''}
        description={t('userGuides.drawerDescription')}
        size="md"
      >
        {openEntry ? <GuideBody entry={openEntry} language={language} registry={registry} categoryLabel={categoryLabel} /> : null}
      </Drawer>
    </div>
  );
}

function GuideBody({
  entry,
  language,
  registry,
  categoryLabel,
}: {
  entry: FeatureEntry;
  language: Language;
  registry: ReferenceRegistry;
  categoryLabel: (id: string) => string;
}) {
  const { t } = useAppTranslation('featureSearch');
  const text = entry.text[language];
  const planned = entry.status === 'planned';
  const interim = entry.interimFeatureId ? registry.web.byId.get(entry.interimFeatureId) : undefined;

  return (
    <div className="flex flex-col gap-6">
      <GuidePanel
        title={text.title}
        hideTitle
        description={text.description}
        status={
          <>
            <StatusChip tone="primary" dot={false}>
              {categoryLabel(entry.category)}
            </StatusChip>
            {planned ? (
              <StatusChip tone="warning" dot={false}>
                {t('chip.comingSoon')}
              </StatusChip>
            ) : null}
          </>
        }
        steps={text.guide?.steps ?? []}
        {...(text.guide?.tips ? { tips: text.guide.tips } : {})}
        {...(planned ? { note: text.plannedNote ?? t('userGuides.plannedNoteFallback') } : {})}
        linkComponent={PlainLink}
      />

      <dl className="flex flex-col gap-4 rounded-md border border-border p-4 text-sm">
        {interim ? (
          <div className="flex flex-col gap-1">
            <dt className="text-xs font-semibold uppercase tracking-wide text-text-subtle">{t('userGuides.interim')}</dt>
            <dd className="text-text">{interim.text[language].title}</dd>
          </div>
        ) : null}
        {entry.reportKey ? (
          <div className="flex flex-col gap-1">
            <dt className="text-xs font-semibold uppercase tracking-wide text-text-subtle">{t('userGuides.reportKey')}</dt>
            <dd>
              <KeyChip>{entry.reportKey}</KeyChip>
            </dd>
          </div>
        ) : null}
        <div className="flex flex-col gap-1">
          <dt className="text-xs font-semibold uppercase tracking-wide text-text-subtle">{t('userGuides.whoCanOpen')}</dt>
          <dd>
            <WhoCanOpen entry={entry} />
          </dd>
        </div>
        <div className="flex flex-col gap-1">
          <dt className="text-xs font-semibold uppercase tracking-wide text-text-subtle">{t('userGuides.route')}</dt>
          <dd className="flex flex-col items-start gap-1">
            {entry.route ? <KeyChip>{entry.route}</KeyChip> : <span className="text-text-muted">{t('userGuides.noRoute')}</span>}
            <span className="text-xs text-text-muted">{t('userGuides.routeNote')}</span>
          </dd>
        </div>
        {LANGUAGES.map((lng) => (
          <div key={lng} className="flex flex-col gap-1">
            <dt className="text-xs font-semibold uppercase tracking-wide text-text-subtle">
              {t('userGuides.synonyms')} · {t(lng === 'en' ? 'userGuides.synonymsEn' : 'userGuides.synonymsHi')}
            </dt>
            <dd className="flex flex-wrap gap-1.5">
              {entry.text[lng].synonyms.map((phrase) => (
                <StatusChip key={phrase} tone="neutral" dot={false}>
                  {phrase}
                </StatusChip>
              ))}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
