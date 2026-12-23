import { ITEM_TRACKING } from '@books/shared';
import type { ItemResponse } from '@books/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';

import { UnitField } from './UnitField.js';
import { useDocumentDefaults } from '../../../entities/company-settings/index.js';
import { useUqcCodes } from '../../../entities/gst/index.js';
import { itemTypeOptions } from '../../../entities/item/index.js';
import { taxRateOptionsWithCurrent, useAllTaxRates } from '../../../entities/tax-rate/index.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { useFieldErrorText, useMastersTranslation } from '../../../shared/i18n/index.js';
import { applyApiError } from '../../../shared/lib/api-errors.js';
import { pickDirtyFields } from '../../../shared/lib/dirty-fields.js';
import { withDefined } from '../../../shared/lib/optional-props.js';
import {
  Alert,
  Button,
  Checkbox,
  ConfirmDialog,
  FormActions,
  FormField,
  FormGrid,
  FormSection,
  Input,
  QuantityField,
  RateField,
  SegmentedControl,
  Select,
  toast,
} from '../../../shared/ui/index.js';
import type { ItemFormValues } from '../model/schema.js';
import {
  blankItemFormValues,
  buildItemFormSchema,
  itemCreatePayload,
  itemToFormValues,
  itemUpdatePayload,
} from '../model/schema.js';
import { useItemSave, useItemWriteRoute } from '../model/useItemSave.js';

/** `Select` can't represent "no selection" with an empty string value (Radix reserves `""` for clearing back to the placeholder), so an unset `taxRateId` is modelled as this sentinel in the Select's own value space and mapped back to `''` at the edges. */
const NO_TAX_RATE = '__none__';

export interface ItemFormProps {
  mode: 'create' | 'edit';
  item?: ItemResponse;
  onSaved: (item: ItemResponse) => void;
  onCancel: () => void;
}

/** Create/edit form for an Item (T-0311 WP-E2). Switching Goods -> Service clears and hides `hsnCode` (the service rejects it for a service item); switching back requires it again. */
export function ItemForm({ mode, item, onSaved, onCancel }: ItemFormProps) {
  const { t } = useMastersTranslation();
  const fieldError = useFieldErrorText();
  const [banner, setBanner] = useState<string | null>(null);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);
  const { taxRates } = useAllTaxRates();
  const route = useItemWriteRoute(mode, item);
  const { create: createMutation, update: updateMutation } = useItemSave(route);
  const submitting = createMutation.isPending || updateMutation.isPending;
  const { visible, viaInventory } = route;
  const uqcCodes = useUqcCodes();
  // The unit hint mentions UQC suggestions only when the list is actually there (gst.view held and loaded).
  const canSuggestUnits = usePermission('gst.view') && uqcCodes.data !== undefined;

  const itemTypeOptionList = useMemo(() => itemTypeOptions(t), [t]);
  const taxRateOptions = useMemo(
    () => [{ value: NO_TAX_RATE, label: t('masters:item.field.taxRateId.none') }, ...taxRateOptionsWithCurrent(taxRates, item?.taxRateId ?? null, t)],
    [taxRates, item?.taxRateId, t],
  );

  const {
    control,
    handleSubmit,
    setError,
    setValue,
    watch,
    formState: { errors, isDirty, dirtyFields },
  } = useForm<ItemFormValues>({
    resolver: zodResolver(buildItemFormSchema(mode)),
    defaultValues: item ? itemToFormValues(item) : blankItemFormValues(),
  });

  const itemType = watch('itemType');
  const tracking = watch('tracking');
  const batchesOn = useDocumentDefaults().data?.features.find((f) => f.key === 'stock_batches')?.enabled === true;
  // Through the stock-keeping door only goods exist (T-1207 D7), whatever the hidden field holds.
  const isGoods = viaInventory || itemType === 'goods';

  async function onSubmit(values: ItemFormValues) {
    setBanner(null);
    try {
      if (mode === 'create') {
        const created = await createMutation.mutateAsync(itemCreatePayload(values, visible));
        toast({ tone: 'success', title: t('masters:common.toast.created', { name: created.name }) });
        onSaved(created);
        return;
      }
      const fullPatch = itemUpdatePayload(values, visible);
      const patch = pickDirtyFields(fullPatch as Record<string, unknown>, dirtyFields as Record<string, unknown>);
      if (Object.keys(patch).length === 0) {
        onCancel();
        return;
      }
      const updated = await updateMutation.mutateAsync({ id: item?.id ?? '', patch });
      toast({ tone: 'success', title: t('masters:common.toast.updated', { name: updated.name }) });
      onSaved(updated);
    } catch (error) {
      const knownFields = [
        'name',
        'code',
        'itemType',
        'unit',
        'hsnCode',
        'taxRateId',
        'saleRate',
        'purchaseRate',
        'openingStock',
        'openingStockRate',
        'reorderLevel',
        'tracking',
        'tracksExpiry',
      ] as const;
      const result = applyApiError(error, setError, knownFields);
      if (result.notFound) {
        toast({ tone: 'danger', title: t('masters:common.detail.recordGone') });
        onCancel();
        return;
      }
      setBanner(result.banner);
    }
  }

  function handleCancel() {
    if (isDirty) {
      setConfirmDiscardOpen(true);
      return;
    }
    onCancel();
  }

  return (
    <form
      id="item-form"
      className="flex flex-col gap-6"
      onSubmit={(e) => {
        void handleSubmit(onSubmit)(e);
      }}
    >
      <fieldset disabled={submitting} className="flex flex-col gap-0">
        {banner ? <Alert tone="danger" title={banner} className="mb-4" /> : null}

        <FormSection title={t('masters:item.form.section.basic')}>
          <FormGrid>
            <FormField label={t('masters:item.field.name.label')} required {...withDefined('error', fieldError(errors.name?.message))}>
              <Controller name="name" control={control} render={({ field }) => <Input {...field} />} />
            </FormField>
            <FormField label={t('masters:item.field.code.label')} {...withDefined('error', fieldError(errors.code?.message))}>
              <Controller name="code" control={control} render={({ field }) => <Input {...field} />} />
            </FormField>
            {viaInventory ? null : (
              <FormField label={t('masters:item.field.itemType.label')} required {...withDefined('error', fieldError(errors.itemType?.message))}>
                <Controller
                  name="itemType"
                  control={control}
                  render={({ field }) => (
                    <SegmentedControl
                      aria-label={t('masters:item.field.itemType.ariaLabel')}
                      options={itemTypeOptionList}
                      value={field.value}
                      onValueChange={(v) => {
                        field.onChange(v);
                        // Switching to Service clears the now-hidden HSN field — the service rejects hsnCode for itemType=service.
                        if (v === 'service') {
                          setValue('hsnCode', '', { shouldDirty: true });
                        }
                      }}
                    />
                  )}
                />
              </FormField>
            )}
            <FormField label={t('masters:item.field.unit.label')} required hint={canSuggestUnits ? t('masters:item.field.unit.hintGst') : t('masters:item.field.unit.hint')} {...withDefined('error', fieldError(errors.unit?.message))}>
              <Controller
                name="unit"
                control={control}
                render={({ field }) => <UnitField value={field.value} onChange={field.onChange} onBlur={field.onBlur} name={field.name} />}
              />
            </FormField>
          </FormGrid>
        </FormSection>

        <FormSection title={t('masters:item.form.section.tax')}>
          <FormGrid>
            {isGoods ? (
              <FormField label={t('masters:item.field.hsnCode.label')} required {...withDefined('error', fieldError(errors.hsnCode?.message))}>
                <Controller
                  name="hsnCode"
                  control={control}
                  render={({ field }) => <Input {...field} inputMode="numeric" />}
                />
              </FormField>
            ) : null}
            <FormField label={t('masters:item.field.taxRateId.label')} {...withDefined('error', fieldError(errors.taxRateId?.message))}>
              <Controller
                name="taxRateId"
                control={control}
                render={({ field }) => (
                  <Select
                    aria-label={t('masters:item.field.taxRateId.label')}
                    options={taxRateOptions}
                    value={field.value === '' ? NO_TAX_RATE : field.value}
                    onValueChange={(v) => field.onChange(v === NO_TAX_RATE ? '' : v)}
                  />
                )}
              />
            </FormField>
          </FormGrid>
        </FormSection>

        {visible.sale || visible.cost ? (
        <FormSection title={t('masters:item.form.section.pricing')}>
          <FormGrid>
            {visible.sale ? (
            <FormField label={t('masters:item.field.saleRate.label')} {...withDefined('error', fieldError(errors.saleRate?.message))}>
              <Controller name="saleRate" control={control} render={({ field }) => <RateField {...field} />} />
            </FormField>
            ) : null}
            {visible.cost ? (
            <FormField label={t('masters:item.field.purchaseRate.label')} {...withDefined('error', fieldError(errors.purchaseRate?.message))}>
              <Controller name="purchaseRate" control={control} render={({ field }) => <RateField {...field} />} />
            </FormField>
            ) : null}
          </FormGrid>
        </FormSection>
        ) : null}

        <FormSection title={t('masters:item.form.section.stock')}>
          <FormGrid>
            <FormField label={t('masters:item.field.openingStock.label')} {...withDefined('error', fieldError(errors.openingStock?.message))}>
              <Controller name="openingStock" control={control} render={({ field }) => <QuantityField {...field} />} />
            </FormField>
            {visible.cost ? (
            <FormField label={t('masters:item.field.openingStockRate.label')} {...withDefined('error', fieldError(errors.openingStockRate?.message))}>
              <Controller name="openingStockRate" control={control} render={({ field }) => <RateField {...field} />} />
            </FormField>
            ) : null}
            <FormField label={t('masters:item.field.reorderLevel.label')} {...withDefined('error', fieldError(errors.reorderLevel?.message))}>
              <Controller name="reorderLevel" control={control} render={({ field }) => <QuantityField {...field} />} />
            </FormField>
            {isGoods && batchesOn ? (
              <FormField label={t('masters:item.field.tracking.label')} hint={t('masters:item.field.tracking.hint')} {...withDefined('error', fieldError(errors.tracking?.message))}>
                <Controller
                  name="tracking"
                  control={control}
                  render={({ field }) => (
                    <Select
                      aria-label={t('masters:item.field.tracking.label')}
                      options={ITEM_TRACKING.map((v) => ({ value: v, label: t(`masters:item.field.tracking.${v}`) }))}
                      value={field.value}
                      onValueChange={field.onChange}
                    />
                  )}
                />
              </FormField>
            ) : null}
            {isGoods && batchesOn && tracking !== 'none' ? (
              <FormField label={t('masters:item.field.tracksExpiry.label')} hint={t('masters:item.field.tracksExpiry.hint')} {...withDefined('error', fieldError(errors.tracksExpiry?.message))}>
                <Controller name="tracksExpiry" control={control} render={({ field: { value, onChange, ...field } }) => <Checkbox {...field} checked={value} onChange={(e) => onChange(e.target.checked)} />} />
              </FormField>
            ) : null}
          </FormGrid>
        </FormSection>
      </fieldset>

      <FormActions
        className="-mx-4 -mb-4 mt-2 sm:-mx-6"
        start={
          <Button type="button" variant="secondary" onClick={handleCancel} disabled={submitting}>
          {t('common:actions.cancel')}
        </Button>
        }
        end={
          <Button type="submit" loading={submitting}>
          {t('common:actions.save')}
        </Button>
        }
      />

      <ConfirmDialog
        open={confirmDiscardOpen}
        onOpenChange={setConfirmDiscardOpen}
        title={t('masters:common.discard.title')}
        description={t('masters:common.discard.body')}
        confirmLabel={t('common:actions.discard')}
        tone="danger"
        onConfirm={() => {
          setConfirmDiscardOpen(false);
          onCancel();
        }}
      />
    </form>
  );
}
