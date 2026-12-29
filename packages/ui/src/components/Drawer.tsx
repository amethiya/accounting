import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import type { ReactNode } from 'react';

import { SheetOverlay } from './Sheet.js';
import { cn } from '../lib/cn.js';
import { POPUP_MOTION, SHEET_MOTION } from '../lib/motionClasses.js';
import { InsideFrameContext } from '../lib/pageFrame.js';
import { WindowRoot } from '../lib/WindowRoot.js';
import { useUiText } from '../text/useUiText.js';

export type DrawerSize = 'sm' | 'md' | 'lg' | 'xl';

const SIZE_CLASSES: Record<DrawerSize, string> = {
  sm: 'sm:w-[400px]',
  md: 'sm:w-[560px]',
  lg: 'sm:w-[720px]',
  xl: 'sm:w-[960px]',
};

export interface DrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  size?: DrawerSize;
  /** `side` only for reading beside the page (the how-to guide). Tasks open in the middle. */
  placement?: 'center' | 'side';
  /** Sticky footer, usually a `FormActions` or buttons. */
  footer?: ReactNode;
  className?: string;
  children?: ReactNode;
}

/** A window in the middle of the page for quick create and peeks: scrollable body, fixed footer, full screen below sm. */
export function Drawer({ open, onOpenChange, title, description, size = 'md', placement = 'center', footer, className, children }: DrawerProps) {
  const text = useUiText();
  return (
    <WindowRoot open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <SheetOverlay />
        <DialogPrimitive.Content
          {...(description ? {} : { 'aria-describedby': undefined })}
          className={cn(
            'fixed z-50 flex w-full max-w-full flex-col border-border bg-surface-elevated shadow-lg focus-visible:outline-none',
            SIZE_CLASSES[size],
            placement === 'side'
              ? cn('inset-y-0 right-0 border-l', SHEET_MOTION.right)
              : cn('inset-0 sm:inset-auto sm:left-1/2 sm:top-1/2 sm:max-h-[calc(100dvh-4rem)] sm:max-w-[calc(100vw-4rem)] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:overflow-hidden sm:rounded-xl sm:border', POPUP_MOTION),
            className,
          )}
        >
          <div className="flex items-start justify-between gap-4 border-b border-border px-4 py-4 sm:px-6">
            <div className="min-w-0">
              <DialogPrimitive.Title className="text-lg font-semibold text-text">{title}</DialogPrimitive.Title>
              {description ? (
                <DialogPrimitive.Description className="mt-1 text-sm text-text-muted">{description}</DialogPrimitive.Description>
              ) : null}
            </div>
            <DialogPrimitive.Close
              aria-label={text.drawer.close}
              className="shrink-0 rounded-sm text-text-muted transition-colors hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              <X aria-hidden="true" className="h-5 w-5" />
            </DialogPrimitive.Close>
          </div>
          <div className="flex-1 overflow-y-auto px-4 pt-4 sm:px-6"><div className="pb-4"><InsideFrameContext.Provider value>{children}</InsideFrameContext.Provider></div></div>
          {footer ? <div className="border-t border-border bg-surface-elevated sm:rounded-b-xl">{footer}</div> : null}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </WindowRoot>
  );
}
