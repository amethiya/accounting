import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import type { LedgerScene } from './ledgerScene.js';
import { cn } from '../../shared/lib/cn.js';
import { currentTheme, THEME_EVENT, THEMES } from '../../shared/lib/theme.js';

/** Where the animation is worth its download: a wide screen, a mouse or trackpad, and no wish for less motion or data. */
function wants3d(): boolean {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return matchMedia('(min-width: 1024px) and (prefers-reduced-motion: no-preference)').matches && !connection?.saveData;
}

/**
 * The home page's first view. The HTML carries a still picture of the open book, which is all that phones, reduced-motion
 * visitors and browsers without WebGL get. On a wide screen the live scene replaces it, and scrolling opens the book.
 */
export function LedgerHero({ alt, children }: { alt: string; children: ReactNode }) {
  const track = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [mode, setMode] = useState<'still' | 'loading' | 'live'>('still');

  useEffect(() => {
    if (wants3d()) setMode('loading');
  }, []);

  const active = mode !== 'still';
  useEffect(() => {
    if (!active) return undefined;
    let scene: LedgerScene | null = null;
    let cancelled = false;
    const onScroll = () => {
      const el = track.current;
      if (!el) return;
      const { top, height } = el.getBoundingClientRect();
      // Starts a little open, so the first view already shows what is inside.
      scene?.setProgress(0.22 + 0.78 * (-top / Math.max(1, height - window.innerHeight)));
    };
    const onResize = () => {
      scene?.resize();
      onScroll();
    };
    const onTheme = () => scene?.setTheme();
    void import('./ledgerScene.js')
      .then(({ createLedgerScene }) => {
        if (cancelled || !canvas.current) return;
        scene = createLedgerScene(canvas.current, {
          screenUrl: () => `/screens/dashboard-${currentTheme()}.webp`,
          onReady: () => setMode('live'),
        });
        onScroll();
      })
      .catch(() => {
        if (!cancelled) setMode('still'); // No WebGL, or the chunk did not load: the still picture stays.
      });
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize);
    window.addEventListener(THEME_EVENT, onTheme);
    return () => {
      cancelled = true;
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      window.removeEventListener(THEME_EVENT, onTheme);
      scene?.dispose();
    };
  }, [active]);

  return (
    <div ref={track} className={cn('bg-background', active && 'lg:h-[190vh]')}>
      <div className={cn('overflow-hidden', active && 'relative lg:sticky lg:top-[72px] lg:h-[calc(100vh-72px)]')}>
        {active ? (
          <canvas
            ref={canvas}
            aria-hidden="true"
            className={cn('absolute inset-0 h-full w-full transition-opacity duration-slower', mode === 'live' ? 'opacity-100' : 'opacity-0')}
          />
        ) : null}
        <div className={cn('page relative grid h-full items-center gap-6 pt-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-4', active ? 'lg:pt-0' : 'lg:py-12')}>
          <div className="lg:pb-16">{children}</div>
          <div role="img" aria-label={alt} className="relative -mx-5 aspect-[4/3] lg:mx-0 lg:-mr-16">
            {THEMES.map((theme) => (
              <img
                key={theme}
                src={`/screens/ledger-${theme}.webp`}
                alt=""
                width={1400}
                height={1050}
                loading="lazy"
                className={cn(
                  'absolute inset-0 h-full w-full object-contain transition-opacity duration-slower',
                  theme === 'light' ? 'only-light' : 'only-dark',
                  mode === 'live' && 'opacity-0',
                )}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
