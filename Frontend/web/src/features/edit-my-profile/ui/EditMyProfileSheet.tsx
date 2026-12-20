import { localeCode, updateProfileBody } from '@books/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';

import { getMyProfile, updateMyProfile, usersKeys } from '../../../shared/api/users.js';
import { encodeFieldIssue, setLocale, translateApiError, useFieldErrorText, useUsersTranslation } from '../../../shared/i18n/index.js';
import { isEnabledLocale } from '../../../shared/i18n/index.js';
import { withDefined } from '../../../shared/lib/optional-props.js';
import { useSessionStore } from '../../../shared/model/session.store.js';
import {
  Alert,
  Button,
  FormField,
  Input,
  Select,
  Sheet,
  SheetBody,
  SheetContent,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  Skeleton,
  toast,
} from '../../../shared/ui/index.js';

const formSchema = z.object({
  fullName: updateProfileBody.innerType().shape.fullName.unwrap(),
  phone: z
    .string()
    .trim()
    .refine((value) => value === '' || /^\+?[0-9]{10,15}$/.test(value), encodeFieldIssue({ code: 'PHONE_INVALID' })),
  locale: z.enum(['en', 'hi', 'none']),
});
type Values = z.infer<typeof formSchema>;

export interface EditMyProfileSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** "My profile" (T-0705 B, D6): name, mobile and language. The email is shown and cannot be changed here. */
export function EditMyProfileSheet({ open, onOpenChange }: EditMyProfileSheetProps) {
  const { t } = useUsersTranslation();
  const fieldError = useFieldErrorText();
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: usersKeys.profile, queryFn: ({ signal }) => getMyProfile(signal), enabled: open });
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  const form = useForm<Values>({
    resolver: zodResolver(formSchema),
    defaultValues: { fullName: '', phone: '', locale: 'none' },
  });
  const errors = form.formState.errors;

  useEffect(() => {
    if (query.data) {
      form.reset({ fullName: query.data.fullName, phone: query.data.phone ?? '', locale: query.data.locale ?? 'none' });
    }
  }, [query.data, form]);

  async function submit(values: Values) {
    setBusy(true);
    setError(null);
    try {
      const saved = await updateMyProfile({
        fullName: values.fullName,
        phone: values.phone === '' ? null : values.phone,
        locale: values.locale === 'none' ? null : values.locale,
      });
      useSessionStore.getState().updateUserName(saved.fullName);
      void queryClient.invalidateQueries({ queryKey: usersKeys.profile });
      if (saved.locale && isEnabledLocale(saved.locale)) await setLocale(saved.locale);
      toast({ tone: 'success', title: t('users:profile.toast') });
      onOpenChange(false);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  const localeOptions = [
    { value: 'none', label: t('users:profile.locale.none') },
    ...localeCode.options.filter((code) => isEnabledLocale(code)).map((code) => ({ value: code, label: t(`users:invite.locale.${code}`) })),
  ];

  return (
    <Sheet open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <SheetContent side="right">
        <SheetHeader>
          <SheetTitle>{t('users:profile.title')}</SheetTitle>
        </SheetHeader>
        <SheetBody>
          {query.isPending ? (
            <div className="flex flex-col gap-3" aria-busy="true">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : query.isError ? (
            <Alert tone="danger" title={translateApiError(query.error)} />
          ) : (
            <form id="my-profile-form" className="flex flex-col gap-4" noValidate onSubmit={form.handleSubmit((values) => void submit(values))}>
              {error ? <Alert tone="danger" title={translateApiError(error)} /> : null}
              <FormField label={t('users:profile.field.email')} hint={t('users:profile.field.emailHint')}>
                <Input value={query.data.email} readOnly />
              </FormField>
              <FormField label={t('users:profile.field.fullName')} required {...withDefined('error', fieldError(errors.fullName?.message))}>
                <Input autoComplete="name" {...form.register('fullName')} />
              </FormField>
              <FormField label={t('users:profile.field.phone')} {...withDefined('error', fieldError(errors.phone?.message))}>
                <Input type="tel" inputMode="tel" autoComplete="tel" {...form.register('phone')} />
              </FormField>
              <FormField label={t('users:profile.field.locale')} hint={t('users:profile.field.localeHint')}>
                <Controller
                  control={form.control}
                  name="locale"
                  render={({ field }) => (
                    <Select options={localeOptions} value={field.value} onValueChange={field.onChange} aria-label={t('users:profile.field.locale')} />
                  )}
                />
              </FormField>
            </form>
          )}
        </SheetBody>
        <SheetFooter>
          <Button type="button" variant="secondary" onClick={() => onOpenChange(false)} disabled={busy}>
            {t('common:actions.cancel')}
          </Button>
          <Button type="submit" form="my-profile-form" loading={busy} disabled={!query.data}>
            {t('users:profile.save')}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
