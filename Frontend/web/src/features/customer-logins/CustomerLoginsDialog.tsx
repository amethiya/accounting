import { PORTAL_ACCESS, loginId as loginIdSchema } from '@books/shared';
import type { CustomerLoginSecret, CustomerLoginView, PortalAccess } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { Power, PowerOff, RotateCcw } from 'lucide-react';
import { useState } from 'react';

import { LoginSecretCard } from './LoginSecretCard.js';
import { useCustomerLogins, useInvalidatePapers } from '../../entities/customer-paper/index.js';
import { createCustomerLogin, resetCustomerPassword, turnCustomerLogin } from '../../shared/api/customerPortal.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { formatDateTime } from '../../shared/lib/dates.js';
import { Alert, Button, CardSkeleton, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, Form, StatusChip, toast } from '../../shared/ui/index.js';
import type { StatusChipTone } from '../../shared/ui/index.js';

const STATE_TONE: Record<CustomerLoginView['state'], StatusChipTone> = { active: 'success', waiting: 'info', expired: 'warning', off: 'neutral' };

export interface CustomerLoginsDialogProps {
  firmId: string;
  /** Null keeps it closed. */
  customer: { id: string; name: string } | null;
  onClose: () => void;
}

/** Who at one customer can sign in: make a login, hand it over, send a new password, switch it off. */
export function CustomerLoginsDialog({ firmId, customer, onClose }: CustomerLoginsDialogProps) {
  const { t } = useAppTranslation('portal');
  return (
    <Dialog open={customer !== null} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-h-[100dvh] max-w-2xl grid-cols-[minmax(0,1fr)] overflow-y-auto max-sm:h-[100dvh] max-sm:w-screen max-sm:max-w-none max-sm:rounded-none">
        <DialogHeader>
          <DialogTitle>{t('logins.title', { name: customer?.name ?? '' })}</DialogTitle>
          <DialogDescription>{t('logins.description')}</DialogDescription>
        </DialogHeader>
        {customer ? <Body key={customer.id} firmId={firmId} customer={customer} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function Body({ firmId, customer }: { firmId: string; customer: { id: string; name: string } }) {
  const { t } = useAppTranslation('portal');
  const invalidate = useInvalidatePapers();
  const list = useCustomerLogins(firmId, customer.id);
  const [secret, setSecret] = useState<CustomerLoginSecret | null>(null);
  const reset = useMutation({ mutationFn: (id: string) => resetCustomerPassword(firmId, id) });
  const turn = useMutation({ mutationFn: (input: { id: string; to: 'on' | 'off' }) => turnCustomerLogin(firmId, input.id, input.to) });
  const busy = reset.isPending || turn.isPending;

  if (list.isPending) return <CardSkeleton className="h-40" />;
  if (!list.data) return <Alert tone="danger" title={translateApiError(list.error)} />;
  const { logins, canManage, canGiveFullAccess } = list.data;

  async function newPassword(login: CustomerLoginView) {
    try {
      setSecret(await reset.mutateAsync(login.id));
    } catch (e) {
      toast({ tone: 'danger', title: translateApiError(e) });
    }
    void invalidate();
  }
  async function change(login: CustomerLoginView, to: 'on' | 'off') {
    try {
      await turn.mutateAsync({ id: login.id, to });
      toast({ tone: 'success', title: t(`logins.turned.${to}`, { name: login.fullName }) });
      if (to === 'off' && secret?.login.id === login.id) setSecret(null);
    } catch (e) {
      toast({ tone: 'danger', title: translateApiError(e) });
    }
    void invalidate();
  }

  return (
    <div className="flex flex-col gap-5">
      {secret ? <LoginSecretCard login={{ fullName: secret.login.fullName, loginId: secret.login.loginId, password: secret.password }} /> : null}
      {logins.length > 0 ? (
        <ul aria-label={t('logins.list')} className="flex flex-col divide-y divide-border rounded-md border border-border">
          {logins.map((login) => (
            <li key={login.id} className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-text">{login.fullName}</span>
                  <StatusChip tone={STATE_TONE[login.state]}>{t(`logins.state.${login.state}`)}</StatusChip>
                </div>
                <p className="break-all text-sm text-text-muted">{login.loginId}</p>
                <p className="text-xs text-text-muted">
                  {t(`logins.access.${login.access}.label`)}
                  {' · '}
                  {login.lastSignInAt ? t('logins.lastSignIn', { when: formatDateTime(login.lastSignInAt) }) : t('logins.neverSignedIn')}
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap gap-2">
                {login.canReset ? (
                  <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void newPassword(login)}>
                    <RotateCcw aria-hidden="true" className="h-4 w-4" />
                    {t('logins.reset')}
                  </Button>
                ) : null}
                {login.canTurnOff ? (
                  <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => void change(login, login.state === 'off' ? 'on' : 'off')}>
                    {login.state === 'off' ? <Power aria-hidden="true" className="h-4 w-4" /> : <PowerOff aria-hidden="true" className="h-4 w-4" />}
                    {t(login.state === 'off' ? 'logins.turnOn' : 'logins.turnOff')}
                  </Button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-text-muted">{t('logins.none')}</p>
      )}
      {canManage ? (
        <NewLogin
          firmId={firmId}
          companyId={customer.id}
          canGiveFullAccess={canGiveFullAccess}
          onCreated={(created) => {
            setSecret(created);
            void invalidate();
          }}
        />
      ) : null}
    </div>
  );
}

interface NewLoginProps {
  firmId: string;
  companyId: string;
  canGiveFullAccess: boolean;
  onCreated: (secret: CustomerLoginSecret) => void;
}

function NewLogin({ firmId, companyId, canGiveFullAccess, onCreated }: NewLoginProps) {
  const { t } = useAppTranslation('portal');
  const create = useMutation({ mutationFn: (body: { fullName: string; loginId: string; access: PortalAccess }) => createCustomerLogin(firmId, companyId, body) });
  /** Goes up after each login made, which empties the form for the next one. */
  const [made, setMade] = useState(0);

  return (
    <section className="flex flex-col gap-4 border-t border-border pt-4">
      <h3 className="text-sm font-semibold text-text">{t('logins.new')}</h3>
      <Form
        key={made}
        initialValues={{ fullName: '', loginId: '', access: 'simple' as PortalAccess }}
        onSubmit={async (_, { values }) => {
          const created = await create.mutateAsync({ fullName: values.fullName.trim(), loginId: values.loginId.trim(), access: values.access });
          setMade((n) => n + 1);
          onCreated(created);
        }}
        submitLabel={t('logins.create')}
        fields={[
          { name: 'fullName', type: 'text', label: t('logins.fullName'), required: t('logins.fullNameMissing'), autoComplete: 'off', validation: { maxLength: 120 } },
          {
            name: 'loginId',
            type: 'email',
            label: t('logins.loginIdLabel'),
            hint: t('logins.loginIdHint'),
            required: t('logins.loginIdWrong'),
            autoComplete: 'off',
            validation: { maxLength: 254, custom: (value) => (loginIdSchema.safeParse(value).success ? undefined : t('logins.loginIdWrong')) },
          },
          {
            name: 'access',
            type: 'radioCards',
            wide: true,
            label: t('logins.accessLabel'),
            show: () => canGiveFullAccess,
            options: PORTAL_ACCESS.map((value) => ({ value, label: t(`logins.access.${value}.label`), description: t(`logins.access.${value}.hint`) })),
          },
        ]}
      />
    </section>
  );
}
