import { cn } from '../lib/cn.js';
import { THEMES } from '../lib/theme.js';

export type ScreenName = 'dashboard' | 'parties' | 'invoices' | 'bills' | 'stock' | 'receivables' | 'gst' | 'profit' | 'audit' | 'practice' | 'review' | 'clients';

const WIDTH = 1536;
const HEIGHT = 1056;

/** A real app screen (scripts/capture-screens.mjs) in the visitor's theme. Only the visible one downloads: a lazy image that is `display: none` is never fetched. */
export function Screen({ name, alt, className }: { name: ScreenName; alt: string; className?: string }) {
  return (
    <div className={cn('overflow-hidden rounded-lg border border-border bg-surface shadow-lg', className)}>
      {THEMES.map((mode) => (
        <img
          key={mode}
          src={`/screens/${name}-${mode}.webp`}
          alt={alt}
          width={WIDTH}
          height={HEIGHT}
          loading="lazy"
          decoding="async"
          className={cn('h-auto w-full', mode === 'light' ? 'only-light' : 'only-dark')}
        />
      ))}
    </div>
  );
}
