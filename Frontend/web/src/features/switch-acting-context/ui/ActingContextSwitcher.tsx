import { Briefcase, Building2, Check, ChevronDown, History, Inbox } from 'lucide-react';
import { useEffect, useId, useMemo, useState } from 'react';
import type { KeyboardEvent } from 'react';

import { PAPERS_PATH } from '../../../entities/customer-paper/index.js';
import { ViaBadge } from '../../../entities/engagement/index.js';
import { useActingContext } from '../../../shared/hooks/useActingContext.js';
import type { ScopeTarget } from '../../../shared/hooks/useActingContext.js';
import { useDebouncedValue } from '../../../shared/hooks/useDebouncedValue.js';
import { translateApiError, useAppTranslation } from '../../../shared/i18n/index.js';
import { useSessionStore } from '../../../shared/model/session.store.js';
import {
  Button,
  Popover,
  PopoverContent,
  PopoverTrigger,
  SearchInput,
  Skeleton,
  cn,
  toast,
} from '../../../shared/ui/index.js';
import { useCompanyName, useCompanySearch, useCustomersWithNewPapers, useMyScopes } from '../model/queries.js';
import type { PracticeScope } from '../model/queries.js';
import { forgetCompany, readRecentCompanies, rememberCompany } from '../model/recentCompanies.js';

/** Typing settles for this long before a request goes out (T-0603 D5). */
const SEARCH_DEBOUNCE_MS = 250;

/** How many shortcuts each group on top shows. */
const SHORTCUTS = 5;

type Item =
  | { kind: 'recent'; key: string; id: string; name: string }
  | { kind: 'papers'; key: string; id: string; name: string; count: number }
  | { kind: 'scope'; key: string; scope: PracticeScope }
  | { kind: 'company'; key: string; id: string; name: string; gstin: string | null; via: { scopeType: 'platform' | 'partner' | 'ca_firm' | 'company'; name: string } };

function scopeKey(scope: { scopeType: string; scopeId: string | null }): string {
  return `scope:${scope.scopeType}:${scope.scopeId ?? ''}`;
}

/**
 * The top-bar switcher (T-0603 B). One popover, two sections: the caller's practice scopes
 * (their CA firm, their partner), then a searchable, paginated list of every company they can
 * reach, each labelled with HOW (`ViaBadge`). Search and "Load more" are server-side, so it
 * stays fast with a thousand clients. Choosing a row is one action (`useActingContext`): the
 * shell shows skeletons until the new context's permissions arrive.
 *
 * With a long list and nothing typed, two short groups come first: the companies opened last, and the
 * customers whose new papers are waiting (choosing one opens those papers).
 *
 * Keyboard: the search box owns focus (ARIA combobox). Arrow keys move the highlight, Enter
 * chooses, Escape closes.
 *
 * `landing` is the page to open for the chosen company, for a page that waits for one; left out, it is the company home.
 */
export function ActingContextSwitcher({ landing }: { landing?: string }) {
  const { t } = useAppTranslation('shell');
  const { context, status, switchToCompany, switchToScope } = useActingContext();
  const [open, setOpen] = useState(false);
  const [searchInput, setSearchInput] = useState('');
  const [highlight, setHighlight] = useState(-1);
  const [pending, setPending] = useState<string | null>(null);
  const listId = useId();

  const search = useDebouncedValue(searchInput.trim(), SEARCH_DEBOUNCE_MS);
  const scopes = useMyScopes();
  const companies = useCompanySearch(search, open);
  const activeCompanyId = context?.kind === 'company' ? context.companyId : null;
  const companyName = useCompanyName(activeCompanyId);

  const userId = useSessionStore((state) => state.user?.id ?? '');
  const name = companyName.data;
  // However the company was opened (here, a link, an alert), it counts as opened last.
  useEffect(() => {
    if (userId !== '' && activeCompanyId !== null && name !== undefined) rememberCompany(userId, { id: activeCompanyId, name });
  }, [userId, activeCompanyId, name]);
  const firmId = (scopes.data ?? []).find((scope) => scope.scopeType === 'ca_firm')?.scopeId ?? null;
  const long = (companies.data?.pages[0]?.total ?? 0) > 8;
  const withPapers = useCustomersWithNewPapers(firmId, SHORTCUTS, open && long);

  const needle = searchInput.trim().toLowerCase();
  const items = useMemo<Item[]>(() => {
    const scopeItems: Item[] = (scopes.data ?? [])
      .filter((scope) => needle === '' || scope.name.toLowerCase().includes(needle))
      .map((scope) => ({ kind: 'scope', key: scopeKey(scope), scope }));
    const companyItems: Item[] = (companies.data?.pages ?? []).flatMap((page) =>
      page.data.map((company): Item => ({
        kind: 'company',
        key: `company:${company.id}`,
        id: company.id,
        name: company.name,
        gstin: company.gstin,
        via: company.via,
      })),
    );
    // Render order is the keyboard order: firms, then the user's own companies, then clients reached through a practice.
    const own = companyItems.filter((item) => item.kind === 'company' && item.via.scopeType === 'company');
    const clients = companyItems.filter((item) => !(item.kind === 'company' && item.via.scopeType === 'company'));
    if (!long || needle !== '') return [...scopeItems, ...own, ...clients];
    const recent: Item[] = readRecentCompanies(userId)
      .filter((c) => c.id !== activeCompanyId)
      .slice(0, SHORTCUTS)
      .map((c) => ({ kind: 'recent', key: `recent:${c.id}`, id: c.id, name: c.name }));
    const papers: Item[] = (withPapers.data?.data ?? []).map((c) => ({ kind: 'papers', key: `papers:${c.id}`, id: c.id, name: c.name, count: c.newPapers }));
    return [...scopeItems, ...recent, ...papers, ...own, ...clients];
    // `open`: the shortcuts are read again each time the list opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopes.data, companies.data, needle, long, userId, activeCompanyId, withPapers.data, open]);

  const scopeItems = items.filter((item) => item.kind === 'scope');
  const recentItems = items.filter((item) => item.kind === 'recent');
  const paperItems = items.filter((item) => item.kind === 'papers');
  const ownCompanyItems = items.filter((item) => item.kind === 'company' && item.via.scopeType === 'company');
  const clientItems = items.filter((item) => item.kind === 'company' && item.via.scopeType !== 'company');
  const companyItems = [...ownCompanyItems, ...clientItems];
  // A search box earns its place once the list is long (or already filtered / paged server side).
  const showSearch = items.length > 8 || searchInput !== '' || companies.hasNextPage === true;

  // Reset the box each time the list closes, so reopening starts clean.
  useEffect(() => {
    if (!open) {
      setSearchInput('');
      setHighlight(-1);
    }
  }, [open]);
  // A new result set restarts keyboard highlighting.
  useEffect(() => {
    setHighlight(-1);
  }, [search]);

  const activeKey =
    context?.kind === 'company'
      ? `company:${context.companyId}`
      : context?.kind === 'scope'
        ? scopeKey(context)
        : null;

  let triggerLabel: string;
  if (context?.kind === 'company') {
    triggerLabel = companyName.data ?? t('companySwitcher.loading');
  } else if (context?.kind === 'scope') {
    const match = (scopes.data ?? []).find((scope) => scopeKey(scope) === scopeKey(context));
    triggerLabel = match?.name ?? t('companySwitcher.loading');
  } else {
    triggerLabel = t('companySwitcher.select');
  }
  if (landing) triggerLabel = t('companySwitcher.select');
  const switching = pending !== null || status === 'syncing';
  const TriggerIcon = context?.kind === 'scope' ? Briefcase : Building2;

  async function choose(item: Item) {
    if (switching) return;
    // Choosing the company you are already in is a no-op. Choosing your practice again is not: it goes to Clients.
    if (item.key === activeKey && item.kind === 'company') {
      setOpen(false);
      return;
    }
    setPending(item.key);
    try {
      if (item.kind === 'company' || item.kind === 'recent') {
        await switchToCompany(item.id, landing);
      } else if (item.kind === 'papers') {
        await switchToCompany(item.id, `${PAPERS_PATH}?show=new`);
      } else {
        const target: ScopeTarget = { kind: 'scope', scopeType: item.scope.scopeType, scopeId: item.scope.scopeId };
        await switchToScope(target);
      }
      setOpen(false);
    } catch (error) {
      if (item.kind === 'recent') forgetCompany(userId, item.id);
      toast({ tone: 'danger', title: t('companySwitcher.switchFailed'), description: translateApiError(error) });
    } finally {
      setPending(null);
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setHighlight((index) => (items.length === 0 ? -1 : Math.min(index + 1, items.length - 1)));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setHighlight((index) => Math.max(index - 1, 0));
    } else if (event.key === 'Enter') {
      const item = items[highlight];
      if (item) {
        event.preventDefault();
        void choose(item);
      }
    }
  }

  const optionId = (index: number) => `${listId}-option-${index}`;
  const showSkeleton = (companies.isPending && companies.fetchStatus !== 'idle') || (scopes.isPending && items.length === 0);
  const refining = companies.isPlaceholderData;

  function renderOption(item: Item) {
    const index = items.indexOf(item);
    const isActive = item.key === activeKey;
    const isPending = pending === item.key;
    return (
      <div
        key={item.key}
        id={optionId(index)}
        role="option"
        tabIndex={-1}
        aria-selected={isActive}
        aria-disabled={switching && !isPending}
        data-highlighted={index === highlight ? '' : undefined}
        onMouseEnter={() => setHighlight(index)}
        onClick={() => void choose(item)}
        className={cn(
          'flex min-h-11 cursor-pointer select-none items-center gap-2 rounded-sm px-2 py-1.5 text-sm text-text',
          'transition-colors duration-fast ease-standard',
          'data-[highlighted]:bg-surface-muted',
          switching && !isPending && 'pointer-events-none opacity-60',
        )}
      >
        <Check className={cn('h-4 w-4 shrink-0 text-primary', !isActive && 'opacity-0')} aria-hidden="true" />
        {item.kind === 'scope' ? (
          <>
            <Briefcase className="h-4 w-4 shrink-0 text-text-muted" aria-hidden="true" />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate font-medium">{item.scope.name}</span>
              <PracticeScopeType type={item.scope.scopeType} />
            </span>
          </>
        ) : item.kind === 'recent' || item.kind === 'papers' ? (
          <>
            {item.kind === 'recent' ? <History className="h-4 w-4 shrink-0 text-text-muted" aria-hidden="true" /> : <Inbox className="h-4 w-4 shrink-0 text-info" aria-hidden="true" />}
            <span className="min-w-0 flex-1 truncate font-medium">{item.name}</span>
            {item.kind === 'papers' ? (
              <span className="shrink-0 rounded-full bg-info-subtle px-2 py-0.5 text-xs font-medium tabular-nums text-info">{t('companySwitcher.newPapers', { count: item.count })}</span>
            ) : null}
          </>
        ) : (
          <>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate font-medium">{item.name}</span>
              {item.gstin ? <span className="truncate text-xs text-text-muted">{item.gstin}</span> : null}
            </span>
            <ViaBadge via={item.via} className="max-w-[45%] shrink-0" />
          </>
        )}
        {isPending ? <span className="sr-only">{t('companySwitcher.switching')}</span> : null}
      </div>
    );
  }

  return (
    <Popover open={open} onOpenChange={(next) => !switching && setOpen(next)}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={t('companySwitcher.trigger')}
          title={triggerLabel}
          aria-busy={switching}
          className="flex h-9 min-w-0 max-w-[9.5rem] items-center gap-2 rounded-md border border-border bg-surface px-2.5 text-sm text-text outline-none transition-colors duration-fast ease-standard hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background sm:max-w-[18rem]"
        >
          <TriggerIcon className="h-4 w-4 shrink-0 text-text-muted" aria-hidden="true" />
          <span className="truncate font-medium">{switching ? t('companySwitcher.switching') : triggerLabel}</span>
          {context ? (
            <span
              className={cn(
                'hidden shrink-0 rounded-sm px-1.5 py-0.5 text-2xs font-medium sm:inline',
                context.kind === 'scope' ? 'bg-primary-subtle text-primary' : 'bg-surface-muted text-text-muted',
              )}
            >
              {context.kind === 'scope' ? t('companySwitcher.modePractice') : t('companySwitcher.modeCompany')}
            </span>
          ) : null}
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-text-muted" aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[min(26rem,calc(100vw-1rem))] p-0">
        {showSearch ? (
        <div className="border-b border-border p-2">
          <SearchInput
            value={searchInput}
            onChange={setSearchInput}
            placeholder={t('companySwitcher.searchPlaceholder')}
            role="combobox"
            aria-label={t('companySwitcher.searchLabel')}
            aria-expanded="true"
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={highlight >= 0 ? optionId(highlight) : undefined}
            autoComplete="off"
            onKeyDown={onKeyDown}
          />
        </div>
        ) : null}
        <div
          id={listId}
          role="listbox"
          aria-label={t('companySwitcher.companiesHeading')}
          aria-busy={showSkeleton || refining}
          // Without a search box the list itself owns the keyboard (arrows and Enter).
          tabIndex={showSearch ? undefined : 0}
          aria-activedescendant={!showSearch && highlight >= 0 ? optionId(highlight) : undefined}
          onKeyDown={showSearch ? undefined : onKeyDown}
          className="max-h-[min(24rem,60vh)] overflow-y-auto p-1"
        >
          {showSkeleton ? (
            <div className="flex flex-col gap-2 p-2" aria-hidden="true">
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-3/4" />
            </div>
          ) : (
            <div className={cn('transition-opacity duration-fast ease-standard', refining && 'opacity-60')}>
              {scopeItems.length > 0 ? (
                <div role="group" aria-label={t('companySwitcher.firmsHeading')}>
                  <p className="px-2 pb-1 pt-2 text-xs font-medium text-text-muted" aria-hidden="true">
                    {t('companySwitcher.firmsHeading')}
                  </p>
                  {scopeItems.map(renderOption)}
                </div>
              ) : null}
              {[
                { label: t('companySwitcher.recentHeading'), rows: recentItems },
                { label: t('companySwitcher.papersHeading'), rows: paperItems },
              ].map(({ label, rows }) =>
                rows.length > 0 ? (
                  <div key={label} role="group" aria-label={label}>
                    <p className="px-2 pb-1 pt-2 text-xs font-medium text-text-muted" aria-hidden="true">
                      {label}
                    </p>
                    {rows.map(renderOption)}
                  </div>
                ) : null,
              )}
              {companies.isError ? (
                <div className="flex flex-col items-start gap-2 p-3 text-sm">
                  <p className="text-danger">{t('companySwitcher.loadError')}</p>
                  <Button size="sm" variant="secondary" onClick={() => void companies.refetch()}>
                    {t('companySwitcher.retry')}
                  </Button>
                </div>
              ) : companyItems.length === 0 ? (
                <p className="px-3 py-4 text-sm text-text-muted">
                  {search ? t('companySwitcher.noResults', { search }) : t('companySwitcher.none')}
                </p>
              ) : (
                <>
                  {ownCompanyItems.length > 0 ? (
                    <div role="group" aria-label={t('companySwitcher.myCompaniesHeading')}>
                      <p className="px-2 pb-1 pt-2 text-xs font-medium text-text-muted" aria-hidden="true">
                        {t('companySwitcher.myCompaniesHeading')}
                      </p>
                      {ownCompanyItems.map(renderOption)}
                    </div>
                  ) : null}
                  {clientItems.length > 0 ? (
                    <div role="group" aria-label={t('companySwitcher.clientsHeading')}>
                      <p className="px-2 pb-1 pt-2 text-xs font-medium text-text-muted" aria-hidden="true">
                        {t('companySwitcher.clientsHeading')}
                      </p>
                      {clientItems.map(renderOption)}
                    </div>
                  ) : null}
                </>
              )}
            </div>
          )}
        </div>
        {companies.hasNextPage ? (
          <div className="border-t border-border p-2">
            <Button
              variant="ghost"
              size="sm"
              className="w-full"
              loading={companies.isFetchingNextPage}
              onClick={() => void companies.fetchNextPage()}
            >
              {t('companySwitcher.loadMore')}
            </Button>
          </div>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}

function PracticeScopeType({ type }: { type: PracticeScope['scopeType'] }) {
  const { t } = useAppTranslation('practice');
  return <span className="truncate text-xs text-text-muted">{t(`scopeType.${type}`)}</span>;
}
