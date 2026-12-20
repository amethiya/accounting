import type { HTMLAttributes, ReactNode } from 'react';

import { Card } from './Card.js';
import { cn } from '../lib/cn.js';
import { useDensity } from '../lib/density.js';

export interface SectionCardProps extends Omit<HTMLAttributes<HTMLDivElement>, 'title'> {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  /** Extra classes for the body, e.g. `p-0` for an edge-to-edge table. */
  bodyClassName?: string;
}

/** A Card with a header row (title, description, actions) and a body; padding follows the density. */
export function SectionCard({ title, description, actions, className, bodyClassName, children, ...props }: SectionCardProps) {
  const compact = useDensity() === 'compact';
  const pad = compact ? 'px-3 py-2.5' : 'px-4 py-4';
  return (
    <Card className={className} {...props}>
      <div className={cn('flex items-start justify-between gap-3 border-b border-border', pad)}>
        <div className="min-w-0">
          <h3 className="text-base font-semibold text-text">{title}</h3>
          {description ? <p className="text-sm text-text-muted">{description}</p> : null}
        </div>
        {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
      </div>
      <div className={cn(pad, bodyClassName)}>{children}</div>
    </Card>
  );
}
