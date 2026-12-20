import * as PopoverPrimitive from '@radix-ui/react-popover';
import { forwardRef } from 'react';
import type { ComponentPropsWithoutRef, ElementRef } from 'react';

import { cn } from '../lib/cn.js';
import { POPUP_MOTION } from '../lib/motionClasses.js';

export const Popover = PopoverPrimitive.Root;
export const PopoverTrigger = PopoverPrimitive.Trigger;
export const PopoverAnchor = PopoverPrimitive.Anchor;
export const PopoverClose = PopoverPrimitive.Close;

/** A floating panel for richer content than a menu (a searchable list, a small form). Same surface and motion as the dropdown. */
export const PopoverContent = forwardRef<
  ElementRef<typeof PopoverPrimitive.Content>,
  ComponentPropsWithoutRef<typeof PopoverPrimitive.Content>
>(({ className, align = 'start', sideOffset = 4, forceMount, ...props }, ref) => (
  <PopoverPrimitive.Portal {...(forceMount ? { forceMount: true as const } : {})}>
    <PopoverPrimitive.Content
      ref={ref}
      align={align}
      sideOffset={sideOffset}
      collisionPadding={8}
      {...(forceMount ? { forceMount: true as const } : {})}
      className={cn(
        'z-50 w-[min(24rem,calc(100vw-1rem))] rounded-md border border-border bg-surface-elevated text-text shadow-md',
        'focus-visible:outline-none',
        POPUP_MOTION,
        className,
      )}
      {...props}
    />
  </PopoverPrimitive.Portal>
));
PopoverContent.displayName = 'PopoverContent';
