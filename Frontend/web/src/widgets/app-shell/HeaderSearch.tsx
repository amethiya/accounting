import { Search } from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';

import { NAV_SECTIONS } from './navTree.js';
import { useFeatureAccessContext } from './useFeatureAccessContext.js';
import { useGuideStore } from '../../features/feature-guide/index.js';
import { preloadFeatureRegistry } from '../../features/feature-search/index.js';
import { useKeyboardShortcuts } from '../../shared/hooks/useKeyboardShortcuts.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { onFeatureSearchRequest } from '../../shared/lib/feature-search-bus.js';
import { Kbd, cn } from '../../shared/ui/index.js';

// The palette (dialog, command list, search) loads the first time it opens (T-4219).
const loadFeatureSearchDialog = () => import('../../features/feature-search/lazy.js');
const FeatureSearchDialog = lazy(loadFeatureSearchDialog);

const isApplePlatform = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test(navigator.platform);

/**
 * The search-looking button in the topbar and the one command palette it opens (T-4104 D9). Opens from
 * the button, Ctrl or Cmd K, "/" outside a field, or by typing a character while the button has focus.
 * Focus returns to the button when the palette closes.
 */
export interface HeaderSearchProps {
  currentFeature?: { id: string; title: string } | undefined;
}

export function HeaderSearch({ currentFeature }: HeaderSearchProps) {
  const { t } = useAppTranslation('featureSearch');
  const access = useFeatureAccessContext();
  const [open, setOpen] = useState(false);
  const [everOpened, setEverOpened] = useState(false);
  const [initialQuery, setInitialQuery] = useState('');
  const triggerRef = useRef<HTMLButtonElement>(null);
  const openGuide = useGuideStore((state) => state.open);

  const categoryIcons = useMemo(
    () => Object.fromEntries(NAV_SECTIONS.map((section) => [section.id, section.icon])),
    [],
  );

  useEffect(() => preloadFeatureRegistry(), []);
  useEffect(() => {
    if (open) setEverOpened(true);
  }, [open]);
  // Warm the palette chunk once the page is idle so the first open is instant.
  useEffect(() => {
    const id = window.setTimeout(() => void loadFeatureSearchDialog(), 2000);
    return () => window.clearTimeout(id);
  }, []);

  const openWith = (text: string) => {
    setInitialQuery(text);
    setOpen(true);
  };

  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setInitialQuery('');
        setOpen(true);
      }
    };
    document.addEventListener('keydown', listener);
    return () => document.removeEventListener('keydown', listener);
  }, []);
  useKeyboardShortcuts({ '/': () => openWith('') });
  useEffect(
    () =>
      onFeatureSearchRequest(() => {
        setInitialQuery('');
        setOpen(true);
      }),
    [],
  );

  const shortcutLabel = isApplePlatform ? '⌘' : 'Ctrl';

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => openWith('')}
        onKeyDown={(event) => {
          if (event.key.length === 1 && event.key !== ' ' && !event.ctrlKey && !event.metaKey && !event.altKey) {
            event.preventDefault();
            openWith(event.key);
          }
        }}
        aria-label={t('trigger.label')}
        aria-haspopup="dialog"
        className={cn(
          'flex h-9 min-w-0 items-center gap-2 rounded-md border border-border bg-surface-muted px-2.5 text-sm text-text-muted transition-colors hover:border-border-strong hover:text-text',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
          'md:w-64 lg:w-72',
        )}
      >
        <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="hidden flex-1 truncate text-left md:inline">{t('trigger.placeholder')}</span>
        <span className="hidden items-center gap-1 md:flex" aria-hidden="true">
          <Kbd>{shortcutLabel}</Kbd>
          <Kbd>K</Kbd>
        </span>
      </button>
      {everOpened || open ? (
      <Suspense fallback={null}>
      <FeatureSearchDialog
        open={open}
        onOpenChange={setOpen}
        initialQuery={initialQuery}
        access={access}
        currentFeature={currentFeature}
        onOpenGuide={openGuide}
        categoryIcons={categoryIcons}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          triggerRef.current?.focus();
        }}
      />
      </Suspense>
      ) : null}
    </>
  );
}
