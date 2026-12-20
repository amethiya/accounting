import { forwardRef } from 'react';
import type { InputHTMLAttributes } from 'react';

import { cn } from '../lib/cn.js';

export const INPUT_CLASSES =
  'flex h-10 w-full rounded-md border border-border-strong bg-surface px-3 py-2 text-base text-text ' +
  'placeholder:text-text-subtle ' +
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background ' +
  'aria-invalid:border-danger ' +
  'disabled:cursor-not-allowed disabled:opacity-50';

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  ({ className, type = 'text', ...props }, ref) => (
    <input ref={ref} type={type} className={cn(INPUT_CLASSES, className)} {...props} />
  ),
);
Input.displayName = 'Input';
