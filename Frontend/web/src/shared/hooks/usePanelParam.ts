import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';

export type PanelState = { mode: 'create' } | { mode: 'edit'; id: string } | null;

/**
 * Reads/writes the `?panel=new|<uuid>` URL param the masters detail Sheet
 * uses as its open/closed state (T-0311 WP-E1: "The drawer is URL state
 * too"). Because the value lives in the URL, the browser back button closes
 * the panel for free (it pops the history entry `openCreate`/`openEdit`
 * pushed) and a deep link to `?panel=<id>` opens it directly on load.
 */
export function usePanelParam(): {
  panel: PanelState;
  openCreate: () => void;
  openEdit: (id: string) => void;
  closePanel: () => void;
} {
  const [searchParams, setSearchParams] = useSearchParams();
  const raw = searchParams.get('panel');
  const panel: PanelState = raw === 'new' ? { mode: 'create' } : raw ? { mode: 'edit', id: raw } : null;

  const openCreate = useCallback(() => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('panel', 'new');
      return next;
    });
  }, [setSearchParams]);

  const openEdit = useCallback(
    (id: string) => {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        next.set('panel', id);
        return next;
      });
    },
    [setSearchParams],
  );

  const closePanel = useCallback(() => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete('panel');
      return next;
    });
  }, [setSearchParams]);

  return { panel, openCreate, openEdit, closePanel };
}
