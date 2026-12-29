import {
  Alert,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Label,
  Textarea,
} from '@books/ui';
import { useEffect, useId, useState } from 'react';
import type { ReactNode } from 'react';


import { translateApiError } from '../i18n/index.js';

export interface ReasonDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: ReactNode;
  reasonLabel: string;
  confirmLabel: string;
  cancelLabel: string;
  tone?: 'default' | 'danger';
  /** The shortest reason accepted (after trimming). Default 1. */
  minLength?: number;
  /** The longest reason the box takes. Default 500. */
  maxLength?: number;
  /** Helper text under the reason box, for example the length rule or a counter. */
  hint?: ((length: number) => ReactNode) | undefined;
  /** Content shown between the description and the reason box (a summary of what is affected). */
  children?: ReactNode;
  /** Runs with the trimmed reason. Throw to keep the dialog open; an `ApiError` is shown translated inside it. */
  onSubmit: (reason: string) => Promise<void>;
  /** Richer words for a refusal than the translated one-liner (a list with links); `undefined` keeps the one-liner. */
  renderError?: ((error: unknown) => ReactNode | undefined) | undefined;
}

/**
 * A dialog that will not let the user go on without a written reason (void, edit of a posted
 * entry). Enter inside the reason box adds a line; Ctrl/Cmd+Enter confirms.
 */
export function ReasonDialog({
  open,
  onOpenChange,
  title,
  description,
  reasonLabel,
  confirmLabel,
  cancelLabel,
  tone = 'default',
  minLength = 1,
  maxLength = 500,
  hint,
  children,
  onSubmit,
  renderError,
}: ReasonDialogProps) {
  const fieldId = useId();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<ReactNode>(null);

  useEffect(() => {
    if (open) {
      setReason('');
      setError(null);
      setDetail(null);
    }
  }, [open]);

  const trimmed = reason.trim();
  const tooShort = trimmed.length < minLength;

  async function submit() {
    if (tooShort || busy) return;
    setBusy(true);
    setError(null);
    setDetail(null);
    try {
      await onSubmit(trimmed);
      onOpenChange(false);
    } catch (e) {
      setError(translateApiError(e));
      setDetail(renderError?.(e) ?? null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description ? <DialogDescription>{description}</DialogDescription> : null}
        </DialogHeader>
        {children}
        {error ? <Alert tone="danger" title={error} description={detail ?? undefined} /> : null}
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={fieldId}>{reasonLabel}</Label>
          <Textarea
            id={fieldId}
            value={reason}
            maxLength={maxLength}
            rows={3}
            aria-required="true"
            aria-describedby={hint ? `${fieldId}-hint` : undefined}
            onChange={(e) => setReason(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                e.preventDefault();
                void submit();
              }
            }}
          />
          {hint ? (
            <p id={`${fieldId}-hint`} className="text-xs text-text-muted">
              {hint(trimmed.length)}
            </p>
          ) : null}
        </div>
        <DialogFooter>
          <Button type="button" variant="secondary" onClick={() => onOpenChange(false)} disabled={busy}>
            {cancelLabel}
          </Button>
          <Button
            type="button"
            variant={tone === 'danger' ? 'danger' : 'primary'}
            loading={busy}
            disabled={tooShort}
            onClick={() => void submit()}
          >
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
