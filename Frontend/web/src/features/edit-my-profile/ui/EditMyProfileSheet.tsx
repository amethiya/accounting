import { localeCode, updateProfileBody } from '@books/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';

import { getMyProfile, updateMyProfile, usersKeys } from '../../../shared/api/users.js';
import { isEnabledLocale, setLocale, translateApiError, useUsersTranslation } from '../../../shared/i18n/index.js';
import { useSessionStore } from '../../../shared/model/session.store.js';
import { Alert, Form, Sheet, SheetBody, SheetContent, SheetHeader, SheetTitle, Skeleton, toast } from '../../../shared/ui/index.js';
import type { FormHandle } from '../../../shared/ui/index.js';

export interface EditMyProfileSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** "My profile" (T-0705 B, D6): name, mobile and language. The email is shown and cannot be changed here. */
export function EditMyProfileSheet({ open, onOpenChange }: EditMyProfileSheetProps) {
  const { t } = useUsersTranslation();
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: usersKeys.profile, queryFn: ({ signal }) => getMyProfile(signal), enabled: open });
  const form = useRef<FormHandle>(null);
  const close = () => onOpenChange(false);

  async function save(body: Parameters<typeof updateMyProfile>[0]) {
    const saved = await updateMyProfile(body);
    useSessionStore.getState().updateUserName(saved.fullName);
    void queryClient.invalidateQueries({ queryKey: usersKeys.profile });
    if (saved.locale && isEnabledLocale(saved.locale)) await setLocale(saved.locale);
    toast({ tone: 'success', title: t('users:profile.toast') });
    close();
  }

  return (
    <Sheet open={open} onOpenChange={(next) => (next ? onOpenChange(true) : form.current ? form.current.cancel() : close())}>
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
            <Form
              handle={form}
              actions="bar"
              columns={1}
              submitLabel={t('users:profile.save')}
              initialValues={{ email: query.data.email, fullName: query.data.fullName, phone: query.data.phone ?? '', locale: query.data.locale ?? '' }}
              schema={updateProfileBody}
              toBody={({ fullName, phone, locale }) => ({ fullName, phone: phone.trim() || null, locale: locale || null })}
              onSubmit={save}
              onCancel={close}
              fields={[
                { name: 'email', type: 'email', label: t('users:profile.field.email'), hint: t('users:profile.field.emailHint'), disabled: true },
                { name: 'fullName', type: 'text', label: t('users:profile.field.fullName'), required: true, autoComplete: 'name' },
                { name: 'phone', type: 'phone', label: t('users:profile.field.phone'), autoComplete: 'tel' },
                {
                  name: 'locale',
                  type: 'select',
                  label: t('users:profile.field.locale'),
                  hint: t('users:profile.field.localeHint'),
                  options: [
                    { value: '', label: t('users:profile.locale.none') },
                    ...localeCode.options.filter((code) => isEnabledLocale(code)).map((code) => ({ value: code, label: t(`users:invite.locale.${code}`) })),
                  ],
                },
              ]}
            />
          )}
        </SheetBody>
      </SheetContent>
    </Sheet>
  );
}
