import { createContext, useContext, useEffect } from 'react';

/**
 * The last breadcrumb of a detail page (T-4004 D6), for example an invoice number. The shell derives
 * "Section > Leaf" from the nav tree; a detail page adds its own label with `usePageCrumb(label)`.
 * No route handles to maintain: the page that knows its title says it, and the crumb clears itself
 * when the page unmounts.
 */
export const PageCrumbValueContext = createContext<string | null>(null);
export const PageCrumbSetContext = createContext<(label: string | null) => void>(() => undefined);

/** Call from a detail page with its human label; pass nothing (or null) while it is still loading. */
export function usePageCrumb(label: string | null | undefined): void {
  const set = useContext(PageCrumbSetContext);
  useEffect(() => {
    set(label ?? null);
    return () => set(null);
  }, [label, set]);
}

/** What the shell reads to draw the trailing crumb. */
export function usePageCrumbLabel(): string | null {
  return useContext(PageCrumbValueContext);
}
