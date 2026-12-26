import { useEffect, useRef, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';

/** A part of a page that a link can open at: `?view=<name>` brings it into sight. */
export function ScrollTarget({ name, children }: { name: string; children: ReactNode }) {
  const [search] = useSearchParams();
  const ref = useRef<HTMLDivElement | null>(null);
  const wanted = search.get('view') === name;
  useEffect(() => {
    if (wanted) ref.current?.scrollIntoView?.({ block: 'start' });
  }, [wanted]);
  return <div ref={ref}>{children}</div>;
}
