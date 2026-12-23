import type { LucideIcon } from 'lucide-react';
import { Link } from 'react-router-dom';

import { cn } from '../../../shared/ui/index.js';

export interface LinkCardProps {
  to: string;
  title: string;
  description: string;
  icon?: LucideIcon;
  featured?: boolean;
}

/** A card for a page that is not a catalogue report of this group (T-2012 D2): the ITR workbook, or a cross-link. */
export function LinkCard({ to, title, description, icon: Icon, featured = false }: LinkCardProps) {
  return (
    <li
      className={cn(
        'group relative flex flex-col gap-2 rounded-lg border bg-surface p-4 shadow-card transition-colors focus-within:ring-2 focus-within:ring-ring hover:border-primary',
        featured ? 'border-primary bg-primary-subtle' : 'border-border',
      )}
    >
      <h3 className="flex items-center gap-2 text-base font-semibold text-text">
        {Icon ? <Icon aria-hidden="true" className="h-5 w-5 shrink-0 text-primary" /> : null}
        <Link to={to} data-report-card-link="" className="after:absolute after:inset-0 after:content-[''] focus-visible:outline-none group-hover:text-primary">
          {title}
        </Link>
      </h3>
      <p className="text-sm text-text-muted">{description}</p>
    </li>
  );
}
