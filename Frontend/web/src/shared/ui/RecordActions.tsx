import { Alert, Button, ConfirmDialog, toast } from '@books/ui';
import type { ButtonProps } from '@books/ui';
import { ArrowLeft } from 'lucide-react';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { ReasonDialog } from './ReasonDialog.js';
import { translateApiError, useAppTranslation } from '../i18n/index.js';

interface ActionProps {
  label: string;
  /** Question at the top of the dialog; the button's own words when left out. */
  title?: string | undefined;
  body?: ReactNode;
  /** Shown once the work is done; "Saved" when left out. */
  done?: string | undefined;
  variant?: NonNullable<ButtonProps['variant']>;
  size?: NonNullable<ButtonProps['size']>;
  danger?: boolean | undefined;
}

/** A button that asks before it acts and says what went wrong if the server refuses. */
export function ConfirmAction({ label, title, body, done, variant = 'primary', size = 'md', danger, onConfirm }: ActionProps & { onConfirm: () => Promise<unknown> }) {
  const { t } = useAppTranslation('common');
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <Button type="button" variant={variant} size={size} onClick={() => setOpen(true)}>
        {label}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={(next) => {
          setError(null);
          setOpen(next);
        }}
        {...(error ? { consequences: <Alert tone="danger" title={error} /> } : {})}
        title={title ?? label}
        description={body}
        confirmLabel={label}
        cancelLabel={t('actions.cancel')}
        tone={danger ? 'danger' : 'default'}
        onConfirm={async () => {
          setError(null);
          try {
            await onConfirm();
          } catch (failure) {
            setError(translateApiError(failure));
            throw failure;
          }
          toast({ tone: 'success', title: done ?? t('record.saved') });
        }}
      />
    </>
  );
}

/** A button that needs a written reason: undo, reopen, cancel. */
export function ReasonAction({ label, title, body, done, variant = 'secondary', size = 'md', onSubmit }: ActionProps & { onSubmit: (reason: string) => Promise<unknown> }) {
  const { t } = useAppTranslation('common');
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" variant={variant} size={size} onClick={() => setOpen(true)}>
        {label}
      </Button>
      <ReasonDialog
        open={open}
        onOpenChange={setOpen}
        title={title ?? label}
        description={body}
        reasonLabel={t('record.reason')}
        confirmLabel={label}
        cancelLabel={t('actions.cancel')}
        onSubmit={async (reason) => {
          await onSubmit(reason);
          toast({ tone: 'success', title: done ?? t('record.saved') });
          setOpen(false);
        }}
      />
    </>
  );
}

export function BackLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className="inline-flex items-center gap-1 text-sm text-primary hover:underline">
      <ArrowLeft aria-hidden="true" className="h-4 w-4" />
      {children}
    </Link>
  );
}
