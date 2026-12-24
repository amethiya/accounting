import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Palette } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { applyBrandDetail, usePartnerOptions, useBrandList } from '../../entities/brand/index.js';
import { createBrand } from '../../shared/api/index.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { useSessionStore } from '../../shared/model/session.store.js';
import { Alert, Button, EmptyState, FormField, Input, PageContainer, PageHeader, SectionCard, Select, toast } from '../../shared/ui/index.js';

const NO_PARTNER = '__none__';

/** `/branding/new` (T-2313 D2): name, the brand to copy and an optional partner. Platform staff only. */
export function NewBrandPage() {
  const { t } = useAppTranslation(['branding', 'common']);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const canCreate = usePermission('branding.create');
  const isPlatform = useSessionStore((s) => s.defaultScope?.scopeType === 'platform');
  const allowed = canCreate && isPlatform;
  const brands = useBrandList('all', '');
  const partners = usePartnerOptions(allowed);

  const [name, setName] = useState('');
  const [copyFrom, setCopyFrom] = useState('');
  const [partnerId, setPartnerId] = useState(NO_PARTNER);
  const [nameError, setNameError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);

  const activeBrands = (brands.data?.items ?? []).filter((b) => b.status === 'active');
  const defaultBrand = activeBrands.find((b) => b.isPlatformDefault);
  useEffect(() => {
    if (copyFrom === '' && defaultBrand) setCopyFrom(defaultBrand.id);
  }, [copyFrom, defaultBrand]);

  const takenPartners = new Set((brands.data?.items ?? []).filter((b) => b.partner).map((b) => b.partner?.id ?? ''));

  const create = useMutation({
    mutationFn: () =>
      createBrand({
        name: name.trim(),
        ...(copyFrom !== '' ? { copyFromBrandId: copyFrom } : {}),
        ...(partnerId !== NO_PARTNER ? { partnerId } : {}),
      }),
    onSuccess: (detail) => {
      applyBrandDetail(queryClient, detail);
      toast({ tone: 'success', title: t('branding:new.created') });
      navigate(`/branding/${detail.id}`, { replace: true });
    },
    onError: (e) => setServerError(translateApiError(e)),
  });

  const header = <PageHeader icon={Palette} title={t('branding:new.title')} description={t('branding:new.description')} />;
  if (!allowed) {
    return (
      <PageContainer width="narrow">
        {header}
        <EmptyState title={t('branding:noAccess.title')} description={t('branding:noAccess.description')} />
      </PageContainer>
    );
  }

  const submit = () => {
    setServerError(null);
    if (name.trim() === '') {
      setNameError(t('branding:errors.nameRequired'));
      return;
    }
    setNameError(null);
    create.mutate();
  };

  return (
    <PageContainer width="narrow">
      {header}
      <SectionCard title={t('branding:new.cardTitle')}>
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          {serverError ? <Alert tone="danger" title={serverError} /> : null}
          <FormField label={t('branding:new.name')} required {...(nameError ? { error: nameError } : {})}>
            <Input value={name} maxLength={200} onChange={(e) => setName(e.target.value)} autoFocus />
          </FormField>
          <FormField label={t('branding:new.copyFrom')} hint={t('branding:new.copyFromHint')}>
            <Select
              value={copyFrom}
              onValueChange={setCopyFrom}
              options={activeBrands.map((b) => ({ value: b.id, label: b.isPlatformDefault ? t('branding:new.defaultOption', { name: b.name }) : b.name }))}
              disabled={brands.isLoading}
            />
          </FormField>
          <FormField label={t('branding:new.partner')} hint={t('branding:new.partnerHint')}>
            <Select
              value={partnerId}
              onValueChange={setPartnerId}
              disabled={partners.isLoading}
              options={[
                { value: NO_PARTNER, label: t('branding:new.noPartner') },
                ...(partners.data ?? []).map((p) => ({
                  value: p.id,
                  label: takenPartners.has(p.id) ? t('branding:assignment.hasBrand', { name: p.name }) : p.name,
                  disabled: takenPartners.has(p.id),
                })),
              ]}
            />
          </FormField>
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => navigate('/branding')}>
              {t('common:actions.cancel')}
            </Button>
            <Button type="submit" disabled={create.isPending}>
              {create.isPending ? t('branding:new.creating') : t('branding:new.create')}
            </Button>
          </div>
        </form>
      </SectionCard>
    </PageContainer>
  );
}
