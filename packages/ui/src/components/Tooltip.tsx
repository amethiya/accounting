import * as TooltipPrimitive from '@radix-ui/react-tooltip';
import { createContext, useContext } from 'react';
import type { ComponentPropsWithoutRef, ReactNode } from 'react';

import { cn } from '../lib/cn.js';
import { POPUP_MOTION } from '../lib/motionClasses.js';

/** `off`: no provider above (a bare unit test). `on`: tooltips work. `taken`: a `Tooltip` already describes this element. */
const TooltipState = createContext<'off' | 'on' | 'taken'>('off');

/** Mount once in each portal's providers (open delay 300ms). */
export function TooltipProvider({ delayDuration = 300, ...props }: ComponentPropsWithoutRef<typeof TooltipPrimitive.Provider>) {
  return (
    <TooltipState.Provider value="on">
      <TooltipPrimitive.Provider delayDuration={delayDuration} {...props} />
    </TooltipState.Provider>
  );
}

export interface TooltipProps {
  /** What the control is or does, in a few words. */
  title?: ReactNode;
  /** What happens next. On its own it is the whole tooltip. */
  content?: ReactNode;
  side?: 'top' | 'right' | 'bottom' | 'left';
  /** The trigger element (rendered as-is, must accept a ref). */
  children: ReactNode;
  className?: string;
}

/** A small card on hover or focus: a title, and under it what the action does. */
export function Tooltip({ title, content, side = 'top', children, className }: TooltipProps) {
  if (useContext(TooltipState) === 'off') return children;
  return (
    <TooltipPrimitive.Root>
      <TooltipState.Provider value="taken">
        <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
      </TooltipState.Provider>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content
          side={side}
          sideOffset={6}
          className={cn(
            'z-50 max-w-72 rounded-lg border border-border bg-surface-elevated px-3.5 py-2.5 text-sm text-text shadow-lg',
            POPUP_MOTION,
            className,
          )}
        >
          {title ? <span className="block font-semibold">{title}</span> : null}
          {content}
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
}

/** Names an icon-only control on hover, unless a `Tooltip` around it already does. */
export function AutoTooltip({ label, children }: { label: string | undefined; children: ReactNode }) {
  const state = useContext(TooltipState);
  if (!label || state !== 'on') return children;
  return <Tooltip content={label}>{children}</Tooltip>;
}
