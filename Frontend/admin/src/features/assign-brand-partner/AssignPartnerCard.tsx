import type { BrandDetail, BrandListItem } from '@books/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';

import { applyBrandDetail, usePartnerOptions } from '../../entities/brand/index.js';
import { assignBrand } from '../../shared/api/index.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { Alert, Button, FormField, SectionCard, Select, toast } from '../../shared/ui/index.js';

export interface AssignPartnerCardProps {
  brand: BrandDetail;
  /** Every brand (any status), to know which partners already have one. */
  allBrands: BrandListItem[];
  /** Assignment bumps the version, so it waits for unsaved edits to be saved or discarded. */
  disabled: boolean;
  onUpdated: (detail: BrandDetail) => void;
}

/** Assign a brand to a partner, or unassign it (platform scope only; the caller gates this card). T-2313 D3. */
export function AssignPartnerCard({ brand, allBrands, disabled, onUpdated }: AssignPartnerCardProps) {
  const { t } = useAppTranslation('branding');
  const queryClient = useQueryClient();
  const partners = usePartnerOptions(true);
  const [partnerId, setPartnerId] = useState<string>(brand.partner?.id ?? '');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => setPartnerId(brand.partner?.id ?? ''), [brand.partner?.id]);

  const takenBy = useMemo(
    () => new Set(allBrands.filter((b) => b.partner && b.id !== brand.id).map((b) => b.partner?.id ?? '')),
    [allBrands, brand.id],
  );
  const options = (partners.data ?? []).map((p) => ({
    value: p.id,
    label: takenBy.has(p.id) ? t('assignment.hasBrand', { name: p.name }) : p.name,
    disabled: takenBy.has(p.id),
  }));

  const mutation = useMutation({
    mutationFn: (next: string | null) => assignBrand(brand.id, { version: brand.version, partnerId: next }),
    onSuccess: (detail, next) => {
      setError(null);
      applyBrandDetail(queryClient, detail);
      onUpdated(detail);
      toast({ tone: 'success', title: next ? t('assignment.assigned') : t('assignment.unassigned') });
    },
    onError: (e) => setError(translateApiError(e)),
  });

  const changed = partnerId !== (brand.partner?.id ?? '');
  const locked = brand.isPlatformDefault || brand.status === 'archived';

  return (
    <SectionCard title={t('assignment.title')} description={t('assignment.description')}>
      <div className="flex flex-col gap-3">
        {brand.isPlatformDefault ? <Alert tone="info" title={t('assignment.defaultNote')} /> : null}
        {error ? <Alert tone="danger" title={error} /> : null}
        <FormField label={t('assignment.partner')} {...(partners.isError ? { hint: t('assignment.partnersFailed') } : {})}>
          <Select
            options={options}
            value={partnerId}
            onValueChange={setPartnerId}
            placeholder={t('assignment.unassignedOption')}
            disabled={disabled || locked || partners.isLoading || mutation.isPending}
          />
        </FormField>
        {disabled ? <p className="text-xs text-text-muted">{t('saveFirst')}</p> : null}
        <div className="flex flex-wrap gap-2">
          <Button type="button" disabled={disabled || locked || !changed || partnerId === '' || mutation.isPending} onClick={() => mutation.mutate(partnerId)}>
            {t('assignment.assign')}
          </Button>
          <Button type="button" variant="secondary" disabled={disabled || locked || brand.partner === null || mutation.isPending} onClick={() => mutation.mutate(null)}>
            {t('assignment.unassign')}
          </Button>
        </div>
      </div>
    </SectionCard>
  );
}
