import { Check } from 'lucide-react';

import { cn } from '../lib/cn.js';

export interface ColorChoice {
  id: string;
  label: string;
  /** Main, second and menu colour, as the swatch shows them. */
  colors: readonly [main: string, second: string, menu: string];
}

export interface ColorChoiceGridProps {
  label: string;
  choices: readonly ColorChoice[];
  value: string;
  onChange: (id: string) => void;
}

/** Ready-made colour combinations to choose from. A press chooses at once. */
export function ColorChoiceGrid({ label, choices, value, onChange }: ColorChoiceGridProps) {
  return (
    <div role="group" aria-label={label} className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      {choices.map(({ id, label: name, colors }) => {
        const active = id === value;
        return (
          <button
            key={id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(id)}
            className={cn(
              'flex min-h-14 items-center gap-3 rounded-md border px-3 py-2 text-left text-sm font-medium text-text transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              active ? 'border-primary bg-highlight' : 'border-border',
            )}
          >
            <span aria-hidden="true" className="flex h-8 w-12 shrink-0 overflow-hidden rounded-md border border-border">
              <span className="w-1/2" style={{ backgroundColor: colors[0] }} />
              <span className="flex w-1/2 flex-col">
                <span className="h-1/2" style={{ backgroundColor: colors[1] }} />
                <span className="h-1/2" style={{ backgroundColor: colors[2] }} />
              </span>
            </span>
            <span className="flex-1">{name}</span>
            {active ? <Check aria-hidden="true" className="h-4 w-4 shrink-0 text-primary" /> : null}
          </button>
        );
      })}
    </div>
  );
}
