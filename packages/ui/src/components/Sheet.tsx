import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { forwardRef } from 'react';
import type { ComponentPropsWithoutRef, ElementRef, HTMLAttributes } from 'react';

import { cn } from '../lib/cn.js';
import { OVERLAY_MOTION, SHEET_MOTION } from '../lib/motionClasses.js';
import { InsideFrameContext } from '../lib/pageFrame.js';
import { WindowRoot } from '../lib/WindowRoot.js';
import { useUiText } from '../text/useUiText.js';

export const Sheet = WindowRoot;
export const SheetTrigger = DialogPrimitive.Trigger;
export const SheetClose = DialogPrimitive.Close;
export const SheetPortal = DialogPrimitive.Portal;

export const SheetOverlay = forwardRef<
  ElementRef<typeof DialogPrimitive.Overlay>,
  ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Overlay
    ref={ref}
    className={cn('fixed inset-0 z-50 bg-overlay', OVERLAY_MOTION, className)}
    {...props}
  />
));
SheetOverlay.displayName = 'SheetOverlay';

export type SheetSide = 'left' | 'right';

const SIDE_CLASSES: Record<SheetSide, string> = {
  right: 'right-0 md:w-[32rem] lg:w-[36rem]',
  left: 'left-0 md:w-[32rem] lg:w-[36rem]',
};

export interface SheetContentProps extends ComponentPropsWithoutRef<
  typeof DialogPrimitive.Content
> {
  side?: SheetSide;
}

/**
 * A drawer: `side="right"` at md+ (32rem, 36rem from lg), full-screen below md,
 * with a sticky header and footer. Callers supply `SheetHeader`/`SheetFooter`.
 */
export const SheetContent = forwardRef<
  ElementRef<typeof DialogPrimitive.Content>,
  SheetContentProps
>(({ className, children, side = 'right', ...props }, ref) => (
  <SheetPortal>
    <SheetOverlay />
    <DialogPrimitive.Content
      ref={ref}
      className={cn(
        'fixed inset-y-0 z-50 flex w-full flex-col border-border bg-surface-elevated shadow-lg',
        side === 'right' ? 'border-l' : 'border-r',
        SIDE_CLASSES[side],
        SHEET_MOTION[side],
        'focus-visible:outline-none',
        className,
      )}
      {...props}
    >
      <InsideFrameContext.Provider value>{children}</InsideFrameContext.Provider>
    </DialogPrimitive.Content>
  </SheetPortal>
));
SheetContent.displayName = 'SheetContent';

export function SheetHeader({ className, children, ...props }: HTMLAttributes<HTMLDivElement>) {
  const text = useUiText();
  return (
    <div
      className={cn(
        'sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-border bg-surface-elevated px-4 py-4 sm:px-6',
        className,
      )}
      {...props}
    >
      <div className="flex flex-col gap-1">{children}</div>
      <DialogPrimitive.Close
        aria-label={text.dialog.close}
        className={cn(
          'shrink-0 rounded-sm text-text-muted transition-colors hover:text-text',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
        )}
      >
        <X aria-hidden="true" className="h-5 w-5" />
      </DialogPrimitive.Close>
    </div>
  );
}

export function SheetFooter({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'sticky bottom-0 z-10 flex flex-col-reverse gap-2 border-t border-border bg-surface-elevated px-4 py-4 sm:flex-row sm:justify-end sm:px-6',
        className,
      )}
      {...props}
    />
  );
}

export function SheetBody({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('flex-1 overflow-y-auto px-4 py-4 sm:px-6', className)} {...props} />;
}

export const SheetTitle = forwardRef<
  ElementRef<typeof DialogPrimitive.Title>,
  ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Title
    ref={ref}
    className={cn('text-lg font-semibold text-text', className)}
    {...props}
  />
));
SheetTitle.displayName = 'SheetTitle';

export const SheetDescription = forwardRef<
  ElementRef<typeof DialogPrimitive.Description>,
  ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Description
    ref={ref}
    className={cn('text-sm text-text-muted', className)}
    {...props}
  />
));
SheetDescription.displayName = 'SheetDescription';
