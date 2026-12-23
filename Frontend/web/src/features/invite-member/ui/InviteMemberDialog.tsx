import { createInvitationBody, localeCode } from '@books/shared';
import type { CreateInvitationBody } from '@books/shared';
import { useQuery } from '@tanstack/react-query';
import { useRef, useState } from 'react';

import { RolePicker, useInvalidateUsers } from '../../../entities/member/index.js';
import { ApiError } from '../../../shared/api/client.js';
import { discoverCompanies, getMyPermissions } from '../../../shared/api/practice.js';
import { createInvitation, resendInvitation } from '../../../shared/api/users.js';
import type { UsersScope } from '../../../shared/api/users.js';
import { translateApiError, useUsersTranslation } from '../../../shared/i18n/index.js';
import { Alert, Button, Drawer, Form, FormActions, toast } from '../../../shared/ui/index.js';
import type { FormHandle } from '../../../shared/ui/index.js';

export interface InviteMemberDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  scope: UsersScope;
}

interface CompanyResult {
  companyId: string;
  name: string;
  error: unknown;
}

/** Companies the caller reaches as the client itself (via company or platform): where an invite is possible (D4). */
function useOtherCompanies(scope: UsersScope, enabled: boolean) {
  return useQuery({
    queryKey: ['users', 'invite-companies', scope.kind === 'company' ? scope.companyId : ''] as const,
    enabled: enabled && scope.kind === 'company',
    staleTime: 60_000,
    queryFn: async () => {
      const result = await discoverCompanies({ pageSize: 100 });
      const candidates = result.data.filter(
        (company) =>
          (company.via.scopeType === 'company' || company.via.scopeType === 'platform') &&
          scope.kind === 'company' &&
          company.id !== scope.companyId,
      );
      // Fail closed (HANDOFF 4.4): offer a company only when the server confirms `users.create` there.
      const checked = await Promise.all(
        candidates.map(async (company) => {
          try {
            const response = await getMyPermissions({ kind: 'company', companyId: company.id });
            return response.permissions.includes('users.create') ? company : null;
          } catch {
            return null;
          }
        }),
      );
      return checked.filter((company): company is (typeof candidates)[number] => company !== null);
    },
  });
}

interface Values {
  email: string;
  fullName: string;
  phone: string;
  roleIds: string[];
  locale: string;
  /** Other companies to invite the same person to. */
  alsoIds: string[];
}

/**
 * Invite someone (T-0705 B, D3, D4). A company-scope invite can also go to other companies the caller
 * administers: one request per company, in turn, with that company's own header; the answers are
 * listed per company. A 409 for a pending invite offers Resend.
 */
export function InviteMemberDialog({ open, onOpenChange, scope }: InviteMemberDialogProps) {
  const { t, i18n } = useUsersTranslation();
  const invalidate = useInvalidateUsers();
  const others = useOtherCompanies(scope, open);
  const form = useRef<FormHandle>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [results, setResults] = useState<CompanyResult[] | null>(null);
  const close = () => onOpenChange(false);
  const currentLocale = localeCode.safeParse(i18n.language);

  async function submit(body: CreateInvitationBody, { values }: { values: Values }) {
    setPendingId(null);
    try {
      await createInvitation(scope, body);
    } catch (error) {
      const id = error instanceof ApiError && error.reason === 'USERS_INVITATION_PENDING' ? error.params?.invitationId : undefined;
      if (typeof id === 'string') setPendingId(id);
      throw error;
    }
    // The first invite succeeded; the extra companies follow one by one.
    const outcomes: CompanyResult[] = [];
    for (const company of (others.data ?? []).filter((c) => values.alsoIds.includes(c.id))) {
      const outcome: CompanyResult = { companyId: company.id, name: company.name, error: null };
      try {
        await createInvitation({ kind: 'company', companyId: company.id }, body);
      } catch (error) {
        outcome.error = error;
      }
      outcomes.push(outcome);
    }
    void invalidate();
    toast({ tone: 'success', title: t('users:invite.toast', { email: body.email }) });
    if (outcomes.length === 0) close();
    else setResults(outcomes);
  }

  return (
    <Drawer
      open={open}
      onOpenChange={() => (form.current ? form.current.cancel() : close())}
      size="md"
      title={t('users:invite.title')}
      description={t('users:invite.description')}
    >
      {results ? (
        <InviteResults results={results} onClose={close} />
      ) : (
        <Form
          handle={form}
          actions="bar"
          columns={1}
          submitLabel={t('users:invite.submit')}
          initialValues={{ email: '', fullName: '', phone: '', roleIds: [], locale: currentLocale.success ? currentLocale.data : 'en', alsoIds: [] } as Values}
          schema={createInvitationBody}
          toBody={({ email, fullName, phone, roleIds, locale }) => ({ email, fullName, phone, roleIds, locale })}
          onSubmit={submit}
          onCancel={close}
          notice={pendingId ? <ResendPending scope={scope} invitationId={pendingId} onSent={close} /> : null}
          fields={[
            { name: 'email', type: 'email', label: t('users:invite.field.email'), required: true, autoComplete: 'off' },
            { name: 'fullName', type: 'text', label: t('users:invite.field.fullName'), required: true, autoComplete: 'off' },
            { name: 'phone', type: 'phone', label: t('users:invite.field.phone'), hint: t('users:invite.field.phoneHint'), required: true, autoComplete: 'off' },
            {
              name: 'roleIds',
              type: 'custom',
              label: t('users:invite.field.roles'),
              required: t('users:invite.field.rolesRequired'),
              render: ({ value, onChange }) => <RolePicker scope={scope} value={value as string[]} onChange={onChange} />,
            },
            {
              name: 'locale',
              type: 'select',
              label: t('users:invite.field.locale'),
              options: localeCode.options.map((code) => ({ value: code, label: t(`users:invite.locale.${code}`) })),
            },
            {
              name: 'alsoIds',
              type: 'checkboxGroup',
              label: t('users:invite.also.legend'),
              hint: t('users:invite.also.hint'),
              show: () => scope.kind === 'company' && (others.data?.length ?? 0) > 0,
              options: (others.data ?? []).map((company) => ({ value: company.id, label: company.name })),
            },
          ]}
        />
      )}
    </Drawer>
  );
}

/** Someone was already invited and has not answered: offer to send that invitation again. */
function ResendPending({ scope, invitationId, onSent }: { scope: UsersScope; invitationId: string; onSent: () => void }) {
  const { t } = useUsersTranslation();
  const invalidate = useInvalidateUsers();
  const [busy, setBusy] = useState(false);

  async function resend() {
    setBusy(true);
    try {
      await resendInvitation(scope, invitationId);
      void invalidate();
      toast({ tone: 'success', title: t('users:invitations.resendToast') });
      onSent();
    } catch (error) {
      toast({ tone: 'danger', title: translateApiError(error) });
      setBusy(false);
    }
  }

  return (
    <Button type="button" size="sm" variant="secondary" className="self-start" loading={busy} onClick={() => void resend()}>
      {t('users:invitations.resend')}
    </Button>
  );
}

/** How the invitation went in each of the other companies. */
function InviteResults({ results, onClose }: { results: CompanyResult[]; onClose: () => void }) {
  const { t } = useUsersTranslation();
  return (
    <div className="flex flex-col gap-3">
      <Alert tone="success" title={t('users:invite.perCompany.first')} />
      <ul className="flex flex-col gap-2 text-sm">
        {results.map((result) => (
          <li key={result.companyId}>
            {result.error ? (
              <Alert tone="danger" title={t('users:invite.perCompany.failed', { name: result.name })} description={translateApiError(result.error)} />
            ) : (
              <Alert tone="success" title={t('users:invite.perCompany.sent', { name: result.name })} />
            )}
          </li>
        ))}
      </ul>
      <FormActions
        className="-mx-4 -mb-4 sm:-mx-6"
        end={
          <Button type="button" onClick={onClose}>
            {t('common:actions.close')}
          </Button>
        }
      />
    </div>
  );
}
