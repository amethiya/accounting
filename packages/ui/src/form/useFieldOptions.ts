import { useEffect, useRef, useState } from 'react';

import { isBlank } from './checkField.js';
import { resolveDynamic } from './types.js';
import type { FieldOption, FormFieldConfig } from './types.js';

const TYPING_PAUSE_MS = 250;
const NONE: readonly FieldOption[] = [];

export interface FieldOptions {
  options: readonly FieldOption[];
  loading: boolean;
  failed: boolean;
  retry: () => void;
  /** Set when the list is searched on the server as the person types. */
  onSearch: ((text: string) => void) | undefined;
  /** An input this list depends on is still blank. */
  waiting: boolean;
}

/** The choices of one input, wherever they come from: given (`options`), fetched (`loadOptions`) or searched (`searchOptions`). */
export function useFieldOptions<V extends object>(field: FormFieldConfig<V>, value: unknown, values: V): FieldOptions {
  const [fetched, setFetched] = useState<readonly FieldOption[]>(NONE);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>(field.loadOptions ? 'loading' : 'ready');
  const [search, setSearch] = useState('');
  const [attempt, setAttempt] = useState(0);
  // The chosen option stays in the list even when a later search no longer finds it.
  const chosen = useRef<FieldOption | undefined>(field.selectedOption);

  const latest = useRef({ field, values });
  latest.current = { field, values };

  const parents = (field.dependsOn ?? []).map((name) => values[name]);
  const waiting = parents.some(isBlank);
  const parentKey = JSON.stringify(parents);
  const source = field.searchOptions ? 'search' : field.loadOptions ? 'load' : 'given';

  useEffect(() => {
    if (source === 'given') return undefined;
    if (waiting) {
      setFetched(NONE);
      setState('ready');
      return undefined;
    }
    const abort = new AbortController();
    setState('loading');
    const timer = setTimeout(
      () => {
        const { field: f, values: v } = latest.current;
        const request = source === 'search' ? f.searchOptions?.(search, v, abort.signal) : f.loadOptions?.(v, abort.signal);
        Promise.resolve(request ?? NONE).then(
          (options) => {
            if (abort.signal.aborted) return;
            setFetched(options);
            setState('ready');
          },
          () => {
            if (!abort.signal.aborted) setState('failed');
          },
        );
      },
      search ? TYPING_PAUSE_MS : 0,
    );
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [source, waiting, parentKey, search, attempt]);

  let options = source === 'given' ? (resolveDynamic(field.options, values) ?? NONE) : fetched;
  const found = options.find((o) => o.value === value);
  if (found) chosen.current = found;
  else if (field.selectedOption?.value === value) chosen.current = field.selectedOption;
  if (!found && source === 'search' && chosen.current?.value === value && chosen.current) options = [chosen.current, ...options];

  return {
    options,
    loading: field.optionsLoading === true || state === 'loading',
    failed: state === 'failed',
    retry: () => setAttempt((n) => n + 1),
    onSearch: source === 'search' ? (text) => setSearch(text.trim()) : field.onSearch,
    waiting,
  };
}
