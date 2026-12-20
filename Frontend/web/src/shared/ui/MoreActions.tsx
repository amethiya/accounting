import { Button, Popover, PopoverContent, PopoverTrigger } from '@books/ui';
import { MoreHorizontal } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';


export interface MoreActionsProps {
  /** Visible label of the trigger, e.g. "More". */
  label: string;
  /** The existing action components (each renders its own button and dialog, or nothing when not permitted). */
  children: ReactNode;
}

/**
 * The "More" menu of a document page (design system section 10, detail page): the secondary and destructive actions
 * behind one trigger. The panel stays mounted while closed, so an action's dialog keeps its state after the panel
 * hides. The trigger itself only shows while at least one action renders a button (permission-aware, fail-closed:
 * nothing permitted means no "More" at all). Each child is a `Can`-gated action; wrap a destructive one in
 * `<div className="contents" data-tone="danger">` to colour its row.
 */
export function MoreActions({ label, children }: MoreActionsProps) {
  const [open, setOpen] = useState(false);
  const [hasItems, setHasItems] = useState(false);
  const [panel, setPanel] = useState<HTMLDivElement | null>(null);

  useEffect(() => {
    const node = panel;
    if (!node) return undefined;
    const check = () => setHasItems(node.querySelector('button') !== null);
    check();
    const observer = new MutationObserver(check);
    observer.observe(node, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [panel]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" className={hasItems ? undefined : 'hidden'}>
          <MoreHorizontal aria-hidden="true" className="h-4 w-4" />
          {label}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        forceMount
        align="end"
        className="w-56 p-1 data-[state=closed]:hidden"
        onClick={() => setOpen(false)}
      >
        <div
          ref={setPanel}
          className="flex flex-col [&_button]:h-9 [&_button]:w-full [&_button]:justify-start [&_button]:border-transparent [&_button]:bg-transparent [&_button]:px-2 [&_button]:text-sm [&_button]:font-normal [&_button:hover]:bg-surface-muted [&_[data-tone=danger]_button]:text-danger"
        >
          {children}
        </div>
      </PopoverContent>
    </Popover>
  );
}
