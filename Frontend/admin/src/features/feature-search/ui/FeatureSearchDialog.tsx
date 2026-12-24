import type { FeatureCategoryId, FeatureEntry } from '@books/shared/feature-registry';
import { CircleHelp, LayoutGrid } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { useAppTranslation } from '../../../shared/i18n/index.js';
import { useSessionStore } from '../../../shared/model/session.store.js';
import { Button, CommandPalette, EmptyState, Skeleton, StatusChip } from '../../../shared/ui/index.js';
import type { CommandGroup, CommandItem } from '../../../shared/ui/index.js';
import { resolveFeatureAccess } from '../lib/resolveFeatureAccess.js';
import type { FeatureAccess, FeatureAccessContext } from '../lib/resolveFeatureAccess.js';
import { pushRecentFeatureId, readRecentFeatureIds } from '../model/recentFeatures.js';
import { useFeatureRegistry } from '../model/useFeatureRegistry.js';
import { useFeatureSearch } from '../model/useFeatureSearch.js';

const SHOW_ALL_ID = '__showAll';
const THIS_PAGE_GUIDE_ID = '__thisPageGuide';
const DIRECTORY_ROUTE = '/features';

export interface FeatureSearchDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Text already typed into the trigger when it opened the palette. */
  initialQuery: string;
  access: FeatureAccessContext;
  /** Icon per category (the shell passes its nav section icons). */
  categoryIcons: Partial<Record<FeatureCategoryId, LucideIcon>>;
  onCloseAutoFocus?: (event: Event) => void;
  /** The entry for the page on screen, when it has a visible one (T-4105 D7). */
  currentFeature?: { id: string; title: string } | undefined;
  /** Opens the "How to use" panel for a feature (the shell owns the panel). */
  onOpenGuide: (featureId: string) => void;
}

/** The one command palette of the user portal (T-4107 D3): feature search over the registry. */
export function FeatureSearchDialog({
  open,
  onOpenChange,
  initialQuery,
  access,
  categoryIcons,
  onCloseAutoFocus,
  currentFeature,
  onOpenGuide,
}: FeatureSearchDialogProps) {
  const { t, i18n } = useAppTranslation('featureSearch');
  const navigate = useNavigate();
  const userId = useSessionStore((state) => state.user?.id);
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState(false);
  const [recentIds, setRecentIds] = useState<string[]>([]);
  const [everOpened, setEverOpened] = useState(false);

  const state = useFeatureRegistry(everOpened);
  const registry = state.status === 'ready' ? state.registry : undefined;
  const language: 'en' | 'hi' = i18n.language.startsWith('hi') ? 'hi' : 'en';

  useEffect(() => {
    if (!open) return;
    setEverOpened(true);
    setQuery(initialQuery);
    setExpanded(false);
    setRecentIds(readRecentFeatureIds(userId));
  }, [open, initialQuery, userId]);

  useEffect(() => setExpanded(false), [query]);

  const { result, pending } = useFeatureSearch(registry, query, language, access);
  const textOf = useCallback((entry: FeatureEntry) => entry.text[language], [language]);
  const iconOf = useCallback(
    (entry: FeatureEntry) => categoryIcons[entry.category] ?? LayoutGrid,
    [categoryIcons],
  );

  const chipsFor = useCallback(
    (entry: FeatureEntry, state: FeatureAccess) => (
    <>
      {state === 'planned' ? (
        <StatusChip tone="neutral" dot={false}>
          {t('chip.comingSoon')}
        </StatusChip>
      ) : null}
      {entry.kind === 'action' ? (
        <StatusChip tone="neutral" dot={false} className="opacity-80">
          {t('chip.action')}
        </StatusChip>
      ) : null}
    </>
    ),
    [t],
  );

  const toItem = useCallback(
    (entry: FeatureEntry, state: FeatureAccess, hint?: string): CommandItem => ({
      id: entry.id,
      title: textOf(entry).title,
      description: textOf(entry).description,
      ...(hint ? { hint } : {}),
      icon: iconOf(entry),
      meta: chipsFor(entry, state),
      canSecondary: true,
    }),
    [textOf, iconOf, chipsFor],
  );

  const groups: CommandGroup[] = useMemo(() => {
    if (!registry) return [];
    const trimmed = query.trim();
    if (trimmed === '') {
      const recent = recentIds
        .map((id) => registry.byId.get(id))
        .filter((entry): entry is FeatureEntry => !!entry && resolveFeatureAccess(entry, access) !== 'hidden')
        .slice(0, 5);
      const recentSet = new Set(recent.map((e) => e.id));
      const suggested = [...registry.byId.values()]
        .filter((e) => e.suggested && !recentSet.has(e.id) && resolveFeatureAccess(e, access) === 'open')
        .slice(0, 6);
      const thisPage: CommandGroup[] = currentFeature
        ? [
            {
              id: 'thisPage',
              label: t('guide.thisPage'),
              items: [
                {
                  id: THIS_PAGE_GUIDE_ID,
                  title: t('guide.howToUseTitle', { title: currentFeature.title }),
                  icon: CircleHelp,
                },
              ],
            },
          ]
        : [];
      return [
        ...thisPage,
        { id: 'recent', label: t('groups.recent'), items: recent.map((e) => toItem(e, 'open')) },
        { id: 'suggested', label: t('groups.suggested'), items: suggested.map((e) => toItem(e, 'open')) },
      ];
    }
    const hintFor = (hit: (typeof result.hits)[number]['hit']) =>
      (hit.matched.field === 'synonym' || hit.matched.field === 'keyword') &&
      hit.matched.text.toLowerCase() !== textOf(hit.entry).title.toLowerCase()
        ? t('alsoCalled', { text: hit.matched.text })
        : undefined;

    if (result.exact && !expanded) {
      const top = result.hits[0];
      if (!top) return [];
      const items = [toItem(top.hit.entry, top.access, hintFor(top.hit))];
      if (result.total > 1) {
        items.push({ id: SHOW_ALL_ID, title: t('showAll', { count: result.total }) });
      }
      return [{ id: 'best', label: t('groups.bestMatch'), items }];
    }
    const byCategory = new Map<FeatureCategoryId, CommandItem[]>();
    for (const { hit, access: state } of result.hits) {
      const list = byCategory.get(hit.entry.category) ?? [];
      list.push(toItem(hit.entry, state, hintFor(hit)));
      byCategory.set(hit.entry.category, list);
    }
    return registry.categories
      .filter((c) => byCategory.has(c.id))
      .map((c) => ({ id: c.id, label: c.label[language], items: byCategory.get(c.id) ?? [] }));
  }, [registry, query, recentIds, access, result, expanded, language, t, textOf, toItem, currentFeature]);

  const close = () => onOpenChange(false);
  const browseAll = () => {
    close();
    void navigate(DIRECTORY_ROUTE);
  };
  const remember = (id: string) => pushRecentFeatureId(userId, id);

  const openEntry = (entry: FeatureEntry, secondary: boolean) => {
    if (!entry.route) return;
    remember(entry.id);
    close();
    void navigate(entry.route, secondary ? { state: { featureGuide: entry.id } } : undefined);
  };

  const onSelect = (id: string) => {
    // The rows on screen belong to the previous keystroke while the deferred search catches up.
    if (pending) return;
    if (id === SHOW_ALL_ID) {
      setExpanded(true);
      return;
    }
    if (id === THIS_PAGE_GUIDE_ID) {
      if (currentFeature) {
        close();
        onOpenGuide(currentFeature.id);
      }
      return;
    }
    const entry = registry?.byId.get(id);
    if (!entry) return;
    // Open and planned entries both navigate: a planned one lands on its placeholder page (T-4101 D13).
    if (resolveFeatureAccess(entry, access) !== 'hidden') openEntry(entry, false);
  };

  const onSecondary = (id: string) => {
    if (pending) return;
    if (id === THIS_PAGE_GUIDE_ID) {
      onSelect(id);
      return;
    }
    const entry = registry?.byId.get(id);
    if (!entry) return;
    // Entries with a page navigate with the guide already open; the rest show the guide in place (T-4105 D7).
    if (entry.route && resolveFeatureAccess(entry, access) !== 'hidden') openEntry(entry, true);
    else {
      remember(entry.id);
      close();
      onOpenGuide(entry.id);
    }
  };

  let empty: React.ReactNode = null;
  if (state.status === 'loading') {
    empty = (
      <div className="flex flex-col gap-2 p-3" role="status" aria-label={t('loading')}>
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-12 w-full" />
      </div>
    );
  } else if (state.status === 'error') {
    empty = (
      <p className="px-4 py-8 text-center text-sm text-danger" role="alert">
        {t('error.unavailable')}
      </p>
    );
  } else if (query.trim() !== '') {
    empty = (
      <EmptyState
        variant="search"
        title={t('empty.title', { query: query.trim() })}
        description={t('empty.tips')}
        action={
          <Button type="button" variant="outline" onClick={browseAll}>
            {t('directory.browseAll')}
          </Button>
        }
      />
    );
  } else {
    empty = <p className="px-4 py-8 text-center text-sm text-text-muted">{t('empty.start')}</p>;
  }

  return (
    <CommandPalette
      open={open}
      onOpenChange={onOpenChange}
      query={query}
      onQueryChange={setQuery}
      groups={groups}
      onSelect={onSelect}
      onSecondary={onSecondary}
      secondaryLabel={t('howToUse')}
      empty={empty}
      footer={
        <div className="flex items-center justify-end border-t border-border px-3 py-2">
          <Button type="button" variant="ghost" size="sm" onClick={browseAll}>
            <LayoutGrid className="h-4 w-4" aria-hidden="true" />
            {t('directory.browseAll')}
          </Button>
        </div>
      }
      placeholder={t('palette.placeholder')}
      ariaLabel={t('palette.ariaLabel')}
      description={t('palette.description')}
      onCloseAutoFocus={onCloseAutoFocus}
    />
  );
}
