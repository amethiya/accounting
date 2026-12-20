import { createInvitationBody, localeCode } from '@books/shared';
import type { CreateInvitationBody } from '@books/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';

import { RolePicker, useInvalidateUsers } from '../../../entities/member/index.js';
import { ApiError } from '../../../shared/api/client.js';
import { discoverCompanies, getMyPermissions } from '../../../shared/api/practice.js';
import { createInvitation, resendInvitation } from '../../../shared/api/users.js';
import type { UsersScope } from '../../../shared/api/users.js';
import { translateApiError, useFieldErrorText, useUsersTranslation } from '../../../shared/i18n/index.js';
import { withDefined } from '../../../shared/lib/optional-props.js';
import {
  Alert,
  Button,
  Checkbox,
  Drawer,
  FormActions,
  FormField,
  Input,
  Select,
  toast,
} from '../../../shared/ui/index.js';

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

/**
 * Invite someone (T-0705 B, D3, D4). Mirrors `createInvitationBody`. A company-scope invite can also
 * go to other companies the caller administers: one request per company, in turn, with that
 * company's own header; the answers are listed per company. A 409 for a pending invite offers Resend.
 */
export function InviteMemberDialog({ open, onOpenChange, scope }: InviteMemberDialogProps) {
  const { t, i18n } = useUsersTranslation();
  const fieldError = useFieldErrorText();
  const invalidate = useInvalidateUsers();
  const others = useOtherCompanies(scope, open);
  const [alsoIds, setAlsoIds] = useState<string[]>([]);
  const [banner, setBanner] = useState<unknown>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [results, setResults] = useState<CompanyResult[] | null>(null);
  const [busy, setBusy] = useState(false);

  const currentLocale = localeCode.safeParse(i18n.language);
  const form = useForm<CreateInvitationBody>({
    resolver: zodResolver(createInvitationBody),
    defaultValues: { email: '', fullName: '', phone: '', roleIds: [], locale: currentLocale.success ? currentLocale.data : 'en' },
  });
  const errors = form.formState.errors;

  async function submit(values: CreateInvitationBody) {
    setBusy(true);
    setBanner(null);
    setPendingId(null);
    try {
      await createInvitation(scope, values);
    } catch (error) {
      setBusy(false);
      if (error instanceof ApiError && error.reason === 'USERS_INVITATION_PENDING') {
        const id = error.params?.invitationId;
        setPendingId(typeof id === 'string' ? id : null);
      }
      const emailIssue = error instanceof ApiError ? error.fieldIssues?.email?.[0] : undefined;
      if (emailIssue && !(error instanceof ApiError && error.reason === 'USERS_INVITATION_PENDING')) {
        setBanner(error);
      } else {
        setBanner(error);
      }
      return;
    }
    // The first invite succeeded; the extra companies follow one by one.
    const extra = (others.data ?? []).filter((company) => alsoIds.includes(company.id));
    const outcomes: CompanyResult[] = [];
    for (const company of extra) {
      try {
        await createInvitation({ kind: 'company', companyId: company.id }, values);
        outcomes.push({ companyId: company.id, name: company.name, error: null });
      } catch (error) {
        outcomes.push({ companyId: company.id, name: company.name, error });
      }
    }
    setBusy(false);
    void invalidate();
    toast({ tone: 'success', title: t('users:invite.toast', { email: values.email }) });
    if (outcomes.length === 0) {
      onOpenChange(false);
      return;
    }
    setResults(outcomes);
  }

  async function resendPending() {
    if (!pendingId) return;
    setBusy(true);
    try {
      await resendInvitation(scope, pendingId);
      void invalidate();
      toast({ tone: 'success', title: t('users:invitations.resendToast') });
      onOpenChange(false);
    } catch (error) {
      setBanner(error);
    } finally {
      setBusy(false);
    }
  }

  const localeOptions = localeCode.options.map((code) => ({ value: code, label: t(`users:invite.locale.${code}`) }));

  const footer = results ? (
    <FormActions
      sticky={false}
      end={
        <Button type="button" onClick={() => onOpenChange(false)}>
          {t('common:actions.close')}
        </Button>
      }
    />
  ) : (
    <FormActions
      sticky={false}
      start={
        <Button type="button" variant="secondary" onClick={() => onOpenChange(false)} disabled={busy}>
          {t('common:actions.cancel')}
        </Button>
      }
      end={
        <Button type="submit" form="invite-member-form" loading={busy}>
          {t('users:invite.submit')}
        </Button>
      }
    />
  );

  return (
    <Drawer
      open={open}
      onOpenChange={(next) => !busy && onOpenChange(next)}
      size="md"
      title={t('users:invite.title')}
      description={t('users:invite.description')}
      footer={footer}
    >
      <div>
        {results ? (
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
          </div>
        ) : (
          <form id="invite-member-form" className="flex flex-col gap-4" noValidate onSubmit={form.handleSubmit((values) => void submit(values))}>
            {banner ? (
              <Alert
                tone="danger"
                title={translateApiError(banner)}
                {...(pendingId
                  ? {
                      description: (
                        <Button type="button" size="sm" variant="secondary" onClick={() => void resendPending()} loading={busy}>
                          {t('users:invitations.resend')}
                        </Button>
                      ),
                    }
                  : {})}
              />
            ) : null}
            <FormField label={t('users:invite.field.email')} required {...withDefined('error', fieldError(errors.email?.message))}>
              <Input type="email" autoComplete="off" {...form.register('email')} />
            </FormField>
            <FormField label={t('users:invite.field.fullName')} required {...withDefined('error', fieldError(errors.fullName?.message))}>
              <Input autoComplete="off" {...form.register('fullName')} />
            </FormField>
            <FormField
              label={t('users:invite.field.phone')}
              required
              hint={t('users:invite.field.phoneHint')}
              {...withDefined('error', fieldError(errors.phone?.message))}
            >
              <Input type="tel" inputMode="tel" autoComplete="off" {...form.register('phone')} />
            </FormField>
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-medium text-text" id="invite-roles-label">
                {t('users:invite.field.roles')}
              </span>
              <Controller
                control={form.control}
                name="roleIds"
                render={({ field }) => <RolePicker scope={scope} value={field.value} onChange={field.onChange} aria-invalid={Boolean(errors.roleIds)} />}
              />
              {errors.roleIds ? <p className="text-sm text-danger">{fieldError(errors.roleIds.message ?? 'REQUIRED') ?? t('users:invite.field.rolesRequired')}</p> : null}
            </div>
            <FormField label={t('users:invite.field.locale')}>
              <Controller
                control={form.control}
                name="locale"
                render={({ field }) => (
                  <Select options={localeOptions} value={field.value ?? 'en'} onValueChange={field.onChange} aria-label={t('users:invite.field.locale')} />
                )}
              />
            </FormField>

            {scope.kind === 'company' && (others.data?.length ?? 0) > 0 ? (
              <fieldset className="flex flex-col gap-2 rounded-md border border-border p-3">
                <legend className="px-1 text-sm font-medium text-text">{t('users:invite.also.legend')}</legend>
                <p className="text-xs text-text-muted">{t('users:invite.also.hint')}</p>
                {(others.data ?? []).map((company) => (
                  <Checkbox
                    key={company.id}
                    checked={alsoIds.includes(company.id)}
                    onChange={(e) =>
                      setAlsoIds((current) => (e.target.checked ? [...current, company.id] : current.filter((id) => id !== company.id)))
                    }
                    label={company.name}
                  />
                ))}
              </fieldset>
            ) : null}

          </form>
        )}
      </div>
    </Drawer>
  );
}
