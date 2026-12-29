import { useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, RefObject } from 'react';

/** Room kept under the table for its pages bar and the page padding. */
const BOTTOM_GAP = 88;
const MIN_HEIGHT = 280;

/** Sizes a scroll box to the room left under it in the window, so a totals row at its foot stays on screen. */
export function useFitHeight(active: boolean): { ref: RefObject<HTMLDivElement>; style: CSSProperties | undefined } {
  const ref = useRef<HTMLDivElement>(null);
  const [style, setStyle] = useState<CSSProperties | undefined>(undefined);

  useLayoutEffect(() => {
    if (!active) return;
    const fit = () => {
      const el = ref.current;
      if (!el) return;
      const room = window.innerHeight - el.getBoundingClientRect().top - BOTTOM_GAP;
      setStyle({ maxHeight: `${Math.max(MIN_HEIGHT, Math.floor(room))}px` });
    };
    fit();
    window.addEventListener('resize', fit);
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fit);
    // What sits above the table (figures, filter tags) changes its top edge.
    const around = ref.current?.parentElement?.parentElement?.parentElement;
    if (observer && around) observer.observe(around);
    return () => {
      window.removeEventListener('resize', fit);
      observer?.disconnect();
    };
  }, [active]);

  return { ref, style: active ? style : undefined };
}
