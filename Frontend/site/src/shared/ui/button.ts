import { cn } from '../lib/cn.js';

export type ButtonTone = 'primary' | 'secondary';

/** 48px tall: a comfortable thumb target on a phone. */
export function buttonClass(tone: ButtonTone, className?: string): string {
  return cn(
    'inline-flex min-h-12 items-center justify-center whitespace-nowrap rounded-md px-5 text-md font-semibold transition-colors',
    'disabled:cursor-not-allowed disabled:opacity-60',
    tone === 'primary' ? 'bg-primary text-primary-foreground hover:bg-primary-hover' : 'border border-border-strong bg-surface text-text hover:bg-surface-muted',
    className,
  );
}
