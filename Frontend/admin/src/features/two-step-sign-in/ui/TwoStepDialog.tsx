import { useQuery } from '@tanstack/react-query';
import { Copy, Download } from 'lucide-react';
import { useState } from 'react';

import { disableMfa, enrollMfa, me, verifyMfa } from '../../../shared/api/auth.js';
import type { MfaSetup } from '../../../shared/api/auth.js';
import { translateApiError, useAppTranslation } from '../../../shared/i18n/index.js';
import { useSessionStore } from '../../../shared/model/session.store.js';
import { Alert, Button, CardSkeleton, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, Form, toast } from '../../../shared/ui/index.js';

/**
 * "Two-step sign-in" in the user menu. Turning it on: password, then a QR code and the first code from the authenticator app,
 * then the recovery codes, which can only be seen here. Turning it off signs every device out, this one too.
 */
export function TwoStepDialog({ onClose }: { onClose: () => void }) {
  const { t } = useAppTranslation('auth');
  const [setup, setSetup] = useState<MfaSetup | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const account = useQuery({ queryKey: ['auth', 'me'], queryFn: ({ signal }) => me(signal), staleTime: 0, gcTime: 0 });
  const on = account.data?.mfaEnabled ?? false;

  const step = codes ? 'codes' : setup ? 'scan' : on ? 'on' : 'off';

  return (
    // The recovery codes are never shown again, so only the button that says they are saved closes that step.
    <Dialog open onOpenChange={(open) => (open || codes ? undefined : onClose())}>
      <DialogContent hideClose={codes !== null} className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t(`twoStep.${step}.title`)}</DialogTitle>
          <DialogDescription>{t(`twoStep.${step}.body`)}</DialogDescription>
        </DialogHeader>
        {account.isPending ? (
          <CardSkeleton className="h-24" />
        ) : account.isError ? (
          <Alert tone="danger" title={translateApiError(account.error)} />
        ) : codes ? (
          <RecoveryCodes codes={codes} onDone={onClose} />
        ) : setup ? (
          <>
            <img src={setup.qr} alt={t('twoStep.scan.qrAlt')} className="mx-auto h-48 w-48 rounded-md border border-border" />
            <p className="text-sm text-text-muted">
              {t('twoStep.scan.byHand')} <span className="select-all break-all font-mono text-text">{setup.secret}</span>
            </p>
            <Form
              key="scan"
              columns={1}
              initialValues={{ code: '' }}
              submitLabel={t('twoStep.scan.submit')}
              onCancel={onClose}
              onSubmit={async ({ code }: { code: string }) => setCodes(await verifyMfa(code.replace(/\s/g, '')))}
              fields={[
                {
                  name: 'code',
                  type: 'text',
                  label: t('twoStep.scan.code'),
                  placeholder: '000000',
                  inputMode: 'numeric',
                  autoComplete: 'one-time-code',
                  autoFocus: true,
                  validation: { custom: (value) => (/^\d{6}$/.test(String(value).replace(/\s/g, '')) ? undefined : t('twoStep.scan.codeInvalid')) },
                },
              ]}
            />
          </>
        ) : (
          <Form
            key="password"
            columns={1}
            initialValues={{ password: '' }}
            submitLabel={t(`twoStep.${on ? 'on' : 'off'}.submit`)}
            onCancel={onClose}
            onSubmit={async ({ password }: { password: string }) => {
              if (on) {
                await disableMfa(password);
                useSessionStore.getState().signOut('twoStepOff');
              } else setSetup(await enrollMfa(password));
            }}
            fields={[
              {
                name: 'password',
                type: 'password',
                label: t('changePassword.current'),
                autoComplete: 'current-password',
                autoFocus: true,
                validation: { custom: (value) => (value === '' ? t('validation.passwordRequired') : undefined) },
              },
            ]}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function RecoveryCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const { t } = useAppTranslation('auth');
  const text = codes.join('\n');

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      toast({ tone: 'success', title: t('twoStep.codes.copied') });
    } catch {
      // Some browsers refuse the clipboard: the codes are on screen to copy by hand, and can be downloaded.
      toast({ tone: 'warning', title: t('twoStep.codes.copyFailed') });
    }
  }

  function download() {
    const url = URL.createObjectURL(new Blob([`${text}\n`], { type: 'text/plain' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'recovery-codes.txt';
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <>
      <ul className="grid grid-cols-1 gap-x-6 gap-y-1 rounded-md border border-border bg-surface-muted p-4 font-mono text-sm text-text sm:grid-cols-2" aria-label={t('twoStep.codes.title')}>
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button variant="secondary" onClick={() => void copy()}>
          <Copy className="h-4 w-4" aria-hidden="true" />
          {t('twoStep.codes.copy')}
        </Button>
        <Button variant="secondary" onClick={download}>
          <Download className="h-4 w-4" aria-hidden="true" />
          {t('twoStep.codes.download')}
        </Button>
        <Button onClick={onDone}>{t('twoStep.codes.done')}</Button>
      </div>
    </>
  );
}
