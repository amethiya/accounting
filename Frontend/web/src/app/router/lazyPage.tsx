import { lazy, Suspense, useState } from 'react';
import type { ComponentType } from 'react';
import { useLocation } from 'react-router-dom';

import { PageSkeleton } from '../../shared/ui/index.js';

type Load = () => Promise<Record<string, unknown>>;

/** What each chunk still has to hand over once it is here. */
const pages = new Map<Load, Array<(module: Record<string, unknown>) => void>>();

/** The frame of the page about to open, from its address. A section's own header and tabs stay as they are. */
function PageLoading() {
  const { pathname } = useLocation();
  if (/\/(new|edit)$|^\/settings(\/|$)|\/settings$/.test(pathname)) return <PageSkeleton variant="form" />;
  if (/\/(\d+|[0-9a-f-]{36})$/.test(pathname)) return <PageSkeleton variant="detail" />;
  return <PageSkeleton variant="list" />;
}

/**
 * One lazy page: `key` is the named export of the area barrel the loader returns. A page whose chunk is already here
 * renders at once; `lazy` alone would show its fallback for a moment even then.
 */
export function page<M extends Record<string, unknown>, K extends keyof M & string>(
  load: () => Promise<M>,
  key: K,
): M[K] extends ComponentType<infer P> ? ComponentType<P> : never {
  let ready: ComponentType | undefined;
  const Lazy = lazy(() => load().then((module) => ({ default: (ready = module[key] as ComponentType) })));
  pages.set(load, [...(pages.get(load) ?? []), (module) => (ready = module[key] as ComponentType)]);

  function LazyPage(props: object) {
    // Chosen once: a chunk that arrives while the page is open must not remount it.
    const [Page] = useState<ComponentType>(() => ready ?? Lazy);
    return (
      <Suspense fallback={<PageLoading />}>
        <Page {...props} />
      </Suspense>
    );
  }
  return LazyPage as never;
}

const idle = () =>
  new Promise<void>((resolve) => {
    if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(() => resolve(), { timeout: 2000 });
    else window.setTimeout(resolve, 200);
  });

let started = false;

/** Fetches every page's code one by one while the browser has nothing else to do, so opening a page waits for its data only. */
export async function preloadPages(): Promise<void> {
  const { saveData } = (navigator as { connection?: { saveData?: boolean } }).connection ?? {};
  if (started || saveData) return;
  started = true;
  for (const [load, deliver] of pages) {
    await idle();
    // A chunk that fails here is asked for again when its page opens, which reports the failure.
    const module = await load().catch(() => null);
    if (module) deliver.forEach((give) => give(module));
  }
}
