import type { HTMLAttributes } from 'react';

import { cn } from '../lib/cn.js';
import { useUiText } from '../text/useUiText.js';

export interface SpinnerProps extends HTMLAttributes<HTMLSpanElement> {
  /** Diameter in pixels. */
  size?: number;
}

export function Spinner({ className, size = 16, style, ...props }: SpinnerProps) {
  const text = useUiText();
  return (
    <span
      role="status"
      aria-label={text.spinner.loading}
      className={cn(
        'inline-block animate-spin motion-reduce:animate-none rounded-full border-2 border-border border-t-primary',
        className,
      )}
      style={{ width: size, height: size, ...style }}
      {...props}
    />
  );
}
