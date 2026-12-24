import * as DialogPrimitive from '@radix-ui/react-dialog';
import { createContext, useContext, useEffect, useRef } from 'react';
import type { ComponentProps, MutableRefObject } from 'react';

type AskFirst = MutableRefObject<(() => void) | null>;

const WindowContext = createContext<AskFirst | null>(null);

/**
 * The root of every dialog, drawer and sheet. When the person closes the window with the X, the Escape key or a click
 * outside, a form inside it is asked to cancel, so that typed work is never lost without a question.
 */
export function WindowRoot({ onOpenChange, children, ...props }: ComponentProps<typeof DialogPrimitive.Root>) {
  const askFirst: AskFirst = useRef(null);
  return (
    <WindowContext.Provider value={askFirst}>
      <DialogPrimitive.Root
        {...props}
        onOpenChange={(open) => {
          if (!open && askFirst.current) askFirst.current();
          else onOpenChange?.(open);
        }}
      >
        {children}
      </DialogPrimitive.Root>
    </WindowContext.Provider>
  );
}

/** For the form: `cancel` runs instead of closing the window at once. Give nothing when the form cannot be cancelled. */
export function useWindowClose(cancel: (() => void) | undefined): void {
  const askFirst = useContext(WindowContext);
  const latest = useRef(cancel);
  useEffect(() => {
    latest.current = cancel;
  });
  const canCancel = cancel !== undefined;
  useEffect(() => {
    if (!askFirst || !canCancel) return undefined;
    const ask = () => latest.current?.();
    askFirst.current = ask;
    return () => {
      if (askFirst.current === ask) askFirst.current = null;
    };
  }, [askFirst, canCancel]);
}
