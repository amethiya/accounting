import { Search, X } from 'lucide-react';
import { forwardRef } from 'react';
import type { InputHTMLAttributes } from 'react';

import { cn } from '../lib/cn.js';
import { useUiText } from '../text/useUiText.js';

export interface SearchInputProps extends Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'type' | 'value' | 'onChange'
> {
  value: string;
  onChange: (value: string) => void;
}

/** A controlled search box. Debouncing is the caller's responsibility. */
export const SearchInput = forwardRef<HTMLInputElement, SearchInputProps>(
  ({ value, onChange, placeholder, className, ...props }, ref) => {
    const text = useUiText();
    return (
    <div className={cn('relative', className)}>
      <Search
        aria-hidden="true"
        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted"
      />
      <input
        ref={ref}
        type="search"
        value={value}
        placeholder={placeholder ?? text.search.placeholder}
        aria-label={placeholder ?? text.search.placeholder}
        onChange={(e) => onChange(e.target.value)}
        className={cn(
          'h-10 w-full rounded-md border border-border-strong bg-surface py-2 pl-9 text-base text-text',
          value ? 'pr-9' : 'pr-3',
          'placeholder:text-text-subtle',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
          'disabled:cursor-not-allowed disabled:opacity-50',
          '[&::-webkit-search-cancel-button]:hidden',
        )}
        {...props}
      />
      {value ? (
        <button
          type="button"
          aria-label={text.search.clear}
          onClick={() => onChange('')}
          className="absolute right-2 top-1/2 -translate-y-1/2 rounded-sm p-1 text-text-muted hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X aria-hidden="true" className="h-3.5 w-3.5" />
        </button>
      ) : null}
    </div>
    );
  },
);
SearchInput.displayName = 'SearchInput';
