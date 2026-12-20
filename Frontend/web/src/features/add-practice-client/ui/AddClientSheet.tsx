import { COMPANY_STATES, gstinShape } from '@books/shared';
import type { Engagement } from '@books/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';

import { stateName, useAppTranslation, useFieldErrorText } from '../../../shared/i18n/index.js';
import { applyApiError } from '../../../shared/lib/api-errors.js';
import { withDefined } from '../../../shared/lib/optional-props.js';
import {
  Alert,
  Button,
  Combobox,
  ConfirmDialog,
  FormField,
  Input,
  Drawer,
  Select,
} from '../../../shared/ui/index.js';
import { addClientFormSchema, blankAddClientValues, parseAddClient } from '../model/schema.js';
import type { AddClientFormValues } from '../model/schema.js';
import { useAddPracticeClient } from '../model/useAddPracticeClient.js';

export interface AddClientSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  firmId: string;
  onCreated: (engagement: Engagement) => void;
}

const FORM_ID = 'add-practice-client-form';
const MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;

/** The month's name in the active language (`Intl`, so no month list to translate). */
function monthName(language: string, month: number): string {
  return new Intl.DateTimeFormat(language === 'pseudo' ? 'en' : language, { month: 'long' }).format(
    new Date(2000, month - 1, 1),
  );
}

/** "Add client" drawer (T-0603 B, a `Drawer size="md"` since T-4015): name, legal name, GSTIN (prefills the state), PAN, state, FY start month. */
export function AddClientSheet({ open, onOpenChange, firmId, onCreated }: AddClientSheetProps) {
  return (
    open ? <AddClientForm firmId={firmId} onCreated={onCreated} onClose={() => onOpenChange(false)} /> : null
  );
}

function AddClientForm({
  firmId,
  onCreated,
  onClose,
}: {
  firmId: string;
  onCreated: (engagement: Engagement) => void;
  onClose: () => void;
}) {
  const { t, i18n } = useAppTranslation(['practice', 'common', 'enums']);
  const language = i18n.language;
  const fieldError = useFieldErrorText();
  const [banner, setBanner] = useState<string | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const mutation = useAddPracticeClient(firmId);

  const {
    control,
    handleSubmit,
    setError,
    setValue,
    getValues,
    formState: { errors, isDirty },
  } = useForm<AddClientFormValues>({
    resolver: zodResolver(addClientFormSchema),
    defaultValues: blankAddClientValues(),
  });

  const stateOptions = useMemo(
    () =>
      COMPANY_STATES.map((s) => ({
        value: s.code,
        label: t('practice:addClient.field.stateOption', { code: s.code, name: stateName(t, s.code) }),
      })),
    [t],
  );
  const monthOptions = useMemo(
    () => MONTHS.map((m) => ({ value: String(m), label: monthName(language, m) })),
    [language],
  );

  /** Once a well-formed GSTIN is typed and the state is still empty, fill the state from its first two digits (as Masters does). */
  function handleGstinChange(raw: string) {
    const gstin = raw.toUpperCase();
    setValue('gstin', gstin, { shouldDirty: true, shouldValidate: true });
    if (gstin.length === 15 && gstinShape.safeParse(gstin).success && getValues('stateCode') === '') {
      setValue('stateCode', gstin.slice(0, 2), { shouldDirty: true, shouldValidate: true });
    }
  }

  async function onSubmit(values: AddClientFormValues) {
    setBanner(null);
    try {
      const created = await mutation.mutateAsync(parseAddClient(values));
      onCreated(created);
    } catch (error) {
      const result = applyApiError(error, setError, [
        'name',
        'legalName',
        'gstin',
        'pan',
        'stateCode',
        'fyStartMonth',
      ] as const);
      setBanner(result.banner);
    }
  }

  function requestClose() {
    if (isDirty) {
      setConfirmDiscard(true);
      return;
    }
    onClose();
  }

  return (
    <>
      <Drawer
        open
        onOpenChange={(next) => {
          if (!next) requestClose();
        }}
        size="md"
        title={t('practice:addClient.title')}
        description={t('practice:addClient.description')}
        footer={
          <div className="flex justify-end gap-2 px-4 py-3 sm:px-6">
            <Button type="button" variant="secondary" onClick={requestClose} disabled={mutation.isPending}>
              {t('common:actions.cancel')}
            </Button>
            <Button type="submit" form={FORM_ID} loading={mutation.isPending}>
              {t('practice:addClient.submit')}
            </Button>
          </div>
        }
      >
        <form
          id={FORM_ID}
          className="flex flex-col gap-6"
          noValidate
          onSubmit={(event) => {
            void handleSubmit(onSubmit)(event);
          }}
        >
          <fieldset disabled={mutation.isPending} className="flex flex-col gap-6">
            {banner ? <Alert tone="danger" title={banner} /> : null}
            <fieldset className="flex flex-col gap-4">
              <legend className="mb-2 text-sm font-semibold text-text">{t('practice:addClient.section.basic')}</legend>
              <FormField label={t('practice:addClient.field.name')} required {...withDefined('error', fieldError(errors.name?.message))}>
                <Controller name="name" control={control} render={({ field }) => <Input {...field} autoFocus />} />
              </FormField>
              <FormField label={t('practice:addClient.field.legalName')} {...withDefined('error', fieldError(errors.legalName?.message))}>
                <Controller name="legalName" control={control} render={({ field }) => <Input {...field} />} />
              </FormField>
            </fieldset>
            <fieldset className="flex flex-col gap-4">
              <legend className="mb-2 text-sm font-semibold text-text">{t('practice:addClient.section.tax')}</legend>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <FormField
                  label={t('practice:addClient.field.gstin')}
                  hint={t('practice:addClient.field.gstinHint')}
                  {...withDefined('error', fieldError(errors.gstin?.message))}
                >
                  <Controller
                    name="gstin"
                    control={control}
                    render={({ field }) => (
                      <Input
                        name={field.name}
                        ref={field.ref}
                        value={field.value}
                        onBlur={field.onBlur}
                        onChange={(e) => handleGstinChange(e.target.value)}
                      />
                    )}
                  />
                </FormField>
                <FormField label={t('practice:addClient.field.pan')} {...withDefined('error', fieldError(errors.pan?.message))}>
                  <Controller
                    name="pan"
                    control={control}
                    render={({ field }) => <Input {...field} onChange={(e) => field.onChange(e.target.value.toUpperCase())} />}
                  />
                </FormField>
                <FormField label={t('practice:addClient.field.stateCode')} {...withDefined('error', fieldError(errors.stateCode?.message))}>
                  <Controller
                    name="stateCode"
                    control={control}
                    render={({ field }) => (
                      <Combobox
                        aria-label={t('practice:addClient.field.stateCode')}
                        options={stateOptions}
                        value={field.value || null}
                        onValueChange={(v) => field.onChange(v ?? '')}
                        placeholder={t('practice:addClient.field.statePlaceholder')}
                      />
                    )}
                  />
                </FormField>
                <FormField label={t('practice:addClient.field.fyStartMonth')} {...withDefined('error', fieldError(errors.fyStartMonth?.message))}>
                  <Controller
                    name="fyStartMonth"
                    control={control}
                    render={({ field }) => (
                      <Select
                        aria-label={t('practice:addClient.field.fyStartMonth')}
                        options={monthOptions}
                        value={field.value}
                        onValueChange={field.onChange}
                      />
                    )}
                  />
                </FormField>
              </div>
            </fieldset>
          </fieldset>
        </form>
      </Drawer>
      <ConfirmDialog
        open={confirmDiscard}
        onOpenChange={setConfirmDiscard}
        title={t('practice:addClient.discard.title')}
        description={t('practice:addClient.discard.body')}
        confirmLabel={t('common:actions.discard')}
        tone="danger"
        onConfirm={() => {
          setConfirmDiscard(false);
          onClose();
        }}
      />
    </>
  );
}
