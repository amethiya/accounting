import * as ToastPrimitive from '@radix-ui/react-toast';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';

import { cn } from '../lib/cn.js';
import { TOAST_MOTION } from '../lib/motionClasses.js';
import { dismiss, getSnapshot, subscribe } from '../lib/toastStore.js';
import type { ToastTone } from '../lib/toastStore.js';
import { useUiText } from '../text/useUiText.js';

const TONE_CONFIG: Record<ToastTone, { className: string; icon: typeof CheckCircle2 }> = {
  success: {
    className: 'border-success bg-success-subtle text-success',
    icon: CheckCircle2,
  },
  danger: {
    className: 'border-danger bg-danger-subtle text-danger',
    icon: AlertCircle,
  },
  info: { className: 'border-info bg-info-subtle text-info', icon: Info },
  warning: { className: 'border-warning bg-warning-subtle text-warning', icon: AlertTriangle },
};

export interface ToastProviderProps {
  children?: ReactNode;
  /** Auto-dismiss delay in ms. Defaults to 5s; overridable (mainly for tests). */
  duration?: number;
}

/** The key Radix listens for to focus the notifications region (its default, named in the region's label). */
const TOAST_HOTKEY = 'F8';

/** Mount once near the app root. Renders every queued toast and auto-dismisses each after 5s (paused on hover/focus). */
export function ToastProvider({ children, duration = 5000 }: ToastProviderProps) {
  const text = useUiText();
  const items = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  return (
    <ToastPrimitive.Provider swipeDirection="right" duration={duration}>
      {children}
      {items.map((item) => {
        const { className, icon: Icon } = TONE_CONFIG[item.tone];
        return (
          <ToastPrimitive.Root
            key={item.id}
            onOpenChange={(open) => {
              if (!open) dismiss(item.id);
            }}
            className={cn(
              'pointer-events-auto flex w-full items-start gap-3 rounded-md border p-4 shadow-md',
              'bg-surface-elevated',
              TOAST_MOTION,
              className,
            )}
          >
            <Icon aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0" />
            <div className="flex-1 text-sm">
              <ToastPrimitive.Title className="font-medium text-text">
                {item.title}
              </ToastPrimitive.Title>
              {item.description ? (
                <ToastPrimitive.Description className="text-text-muted">
                  {item.description}
                </ToastPrimitive.Description>
              ) : null}
              {item.action ? (
                <ToastPrimitive.Action
                  altText={item.action.label}
                  onClick={item.action.onClick}
                  className="mt-2 rounded-sm text-sm font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {item.action.label}
                </ToastPrimitive.Action>
              ) : null}
            </div>
            <ToastPrimitive.Close
              aria-label={text.toast.dismiss}
              className={cn(
                'shrink-0 rounded-sm text-text-muted transition-colors hover:text-text',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
              )}
            >
              <X aria-hidden="true" className="h-4 w-4" />
            </ToastPrimitive.Close>
          </ToastPrimitive.Root>
        );
      })}
      <ToastPrimitive.Viewport
        label={text.toast.region({ hotkey: TOAST_HOTKEY })}
        className={cn(
          // Top right, just under the top bar. The empty region lets clicks through to the page behind it.
          'pointer-events-none fixed right-0 top-14 z-[100] flex w-full flex-col gap-2 p-4 sm:w-96',
          'outline-none',
        )}
      />
    </ToastPrimitive.Provider>
  );
}
