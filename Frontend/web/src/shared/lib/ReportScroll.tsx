import { useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';

import { REPORT_WRAP } from './reportTable.js';

const BOTTOM_GAP = 24;
const MIN_HEIGHT = 320;

/**
 * The scroll box of a report table (T-4218 D7). It is as tall as the space left under it in the
 * viewport, so a page with a tall header and filters still shows the table's header row and its
 * totals row at 900 px height; the rows scroll between them (the cells are `sticky`, see `reportTable`).
 */
export function ReportScroll({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [style, setStyle] = useState<CSSProperties | undefined>(undefined);

  useLayoutEffect(() => {
    const fit = () => {
      const el = ref.current;
      if (!el) return;
      const top = el.getBoundingClientRect().top;
      const room = window.innerHeight - top - BOTTOM_GAP;
      setStyle({ maxHeight: `${Math.max(MIN_HEIGHT, Math.floor(room))}px` });
    };
    fit();
    window.addEventListener('resize', fit);
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fit);
    if (observer && ref.current?.parentElement) observer.observe(ref.current.parentElement);
    return () => {
      window.removeEventListener('resize', fit);
      observer?.disconnect();
    };
  }, []);

  return (
    <div ref={ref} className={REPORT_WRAP} style={style}>
      {children}
    </div>
  );
}
