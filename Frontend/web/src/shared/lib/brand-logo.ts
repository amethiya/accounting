import { cn } from '../ui/index.js';

/** Our own logo is already a coloured tile. Any other brand's logo gets a light tile, so a dark one stays visible on the dark sidebar. */
export const logoOnInkClass = (logo: string): string => cn('rounded-md', !logo.startsWith('/brands/default/') && 'bg-surface p-1');
