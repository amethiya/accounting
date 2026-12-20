import * as AlertDialogPrimitive from '@radix-ui/react-alert-dialog';
import { AlertTriangle } from 'lucide-react';
import { useRef, useState } from 'react';
import type { ReactNode } from 'react';

import { Button } from './Button.js';
import { INPUT_CLASSES } from './Input.js';
import { cn } from '../lib/cn.js';
import { DIALOG_MOTION, OVERLAY_MOTION } from '../lib/motionClasses.js';
import { useUiText } from '../text/useUiText.js';

export interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'default' | 'danger';
  /** What will happen, as a list ("The voucher is reversed in the books"). */
  consequences?: ReactNode;
  /** When set, Confirm stays disabled until the user types exactly this. */
  confirmText?: string;
  /** The caller is working (spinner, both buttons disabled). */
  pending?: boolean;
  onConfirm: () => void | Promise<void>;
}

/** A confirmation prompt built on Radix AlertDialog. Initial focus goes to Cancel, per WCAG guidance for destructive actions. */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  cancelLabel,
  tone = 'default',
  consequences,
  confirmText,
  pending = false,
  onConfirm,
}: ConfirmDialogProps) {
  const text = useUiText();
  const cancelRef = useRef<HTMLButtonElement>(null);
  const [working, setWorking] = useState(false);
  const [typed, setTyped] = useState('');
  const loading = working || pending;
  const danger = tone === 'danger';
  const typeOk = !confirmText || typed === confirmText;

  async function handleConfirm() {
    setWorking(true);
    try {
      await onConfirm();
      setTyped('');
      onOpenChange(false);
    } catch {
      // Swallow — the caller surfaces the error (e.g. a toast) and the dialog stays open to retry.
    } finally {
      setWorking(false);
    }
  }

  return (
    <AlertDialogPrimitive.Root open={open} onOpenChange={(next) => {
        if (loading) return;
        if (!next) setTyped('');
        onOpenChange(next);
      }}>
      <AlertDialogPrimitive.Portal>
        <AlertDialogPrimitive.Overlay className={cn('fixed inset-0 z-50 bg-overlay', OVERLAY_MOTION)} />
        <AlertDialogPrimitive.Content
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            cancelRef.current?.focus();
          }}
          className={cn(
            'fixed inset-0 z-50 m-auto grid h-fit w-[calc(100vw-2rem)] max-w-md gap-4',
            DIALOG_MOTION,
            'rounded-lg border border-border bg-surface-elevated p-6 shadow-lg focus-visible:outline-none',
          )}
        >
          <div className="flex gap-3">
            {danger ? (
              <div aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-danger-subtle text-danger">
                <AlertTriangle className="h-5 w-5" />
              </div>
            ) : null}
            <div className="flex min-w-0 flex-col gap-1.5">
              <AlertDialogPrimitive.Title className="text-lg font-semibold text-text">
                {title}
              </AlertDialogPrimitive.Title>
              {description ? (
                <AlertDialogPrimitive.Description className="text-sm text-text-muted">
                  {description}
                </AlertDialogPrimitive.Description>
              ) : null}
              {consequences ? <div className="text-sm text-text [&_ul]:list-disc [&_ul]:pl-5">{consequences}</div> : null}
            </div>
          </div>
          {confirmText ? (
            <label className="flex flex-col gap-1.5 text-sm text-text">
              <span>{text.confirmDialog.typeToConfirm({ text: confirmText })}</span>
              <input
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                autoComplete="off"
                spellCheck={false}
                disabled={loading}
                className={INPUT_CLASSES}
              />
            </label>
          ) : null}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <AlertDialogPrimitive.Cancel asChild ref={cancelRef}>
              <Button variant="secondary" disabled={loading}>
                {cancelLabel ?? text.confirmDialog.cancel}
              </Button>
            </AlertDialogPrimitive.Cancel>
            <Button
              variant={danger ? 'danger' : 'primary'}
              loading={loading}
              disabled={!typeOk || loading}
              onClick={handleConfirm}
            >
              {confirmLabel ?? text.confirmDialog.confirm}
            </Button>
          </div>
        </AlertDialogPrimitive.Content>
      </AlertDialogPrimitive.Portal>
    </AlertDialogPrimitive.Root>
  );
}
