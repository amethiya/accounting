import { Screen } from './Screen.js';
import type { ScreenName } from './Screen.js';
import { cn } from '../lib/cn.js';

export interface ScreenRow {
  id: string;
  title: string;
  body: string;
  alt: string;
  screen: ScreenName;
}

/** Words beside a real screen, sides alternating on a wide display. */
export function ScreenRows({ rows }: { rows: ScreenRow[] }) {
  return (
    <div className="page flex flex-col gap-16 pb-16 md:gap-24 md:pb-24">
      {rows.map((row, i) => (
        <section key={row.id} className="grid items-center gap-8 lg:grid-cols-12 lg:gap-12">
          <div className={cn('lg:col-span-4', i % 2 === 1 && 'lg:order-2')}>
            <h2 className="text-h3 font-semibold md:text-[28px] md:leading-9">{row.title}</h2>
            <p className="mt-3 max-w-prose text-body text-text-muted">{row.body}</p>
          </div>
          <Screen name={row.screen} alt={row.alt} className="lg:col-span-8" />
        </section>
      ))}
    </div>
  );
}
