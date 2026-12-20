import type { BrandDetail } from '@books/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Archive, ArchiveRestore } from 'lucide-react';
import { useState } from 'react';

import { applyBrandDetail } from '../../entities/brand/index.js';
import { archiveBrand, restoreBrand } from '../../shared/api/index.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { Alert, Button, ConfirmDialog, SectionCard, toast } from '../../shared/ui/index.js';

export interface ArchiveBrandCardProps {
  brand: BrandDetail;
  /** Archive and restore bump the version, so they wait for unsaved edits to be saved or discarded. */
  disabled: boolean;
  onUpdated: (detail: BrandDetail) => void;
}

/**
 * Danger zone: archive an unassigned, non-default brand, or restore an archived one (T-2313 D3). Records are never deleted
 * (HANDOFF rule 10). The caller shows this card only to platform staff holding `branding.delete`.
 */
export function ArchiveBrandCard({ brand, disabled, onUpdated }: ArchiveBrandCardProps) {
  const { t } = useAppTranslation('branding');
  const queryClient = useQueryClient();
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const archived = brand.status === 'archived';

  const mutation = useMutation({
    mutationFn: () => (archived ? restoreBrand(brand.id, brand.version) : archiveBrand(brand.id, brand.version)),
    onSuccess: (detail) => {
      setError(null);
      setConfirm(false);
      applyBrandDetail(queryClient, detail);
      onUpdated(detail);
      toast({ tone: 'success', title: archived ? t('archive.restored') : t('archive.archived') });
    },
    onError: (e) => {
      setConfirm(false);
      setError(translateApiError(e));
    },
  });

  const blocked = brand.isPlatformDefault ? t('archive.blockedDefault') : brand.partner ? t('archive.blockedAssigned') : null;

  return (
    <SectionCard title={archived ? t('archive.restoreTitle') : t('archive.title')} description={archived ? t('archive.restoreDescription') : t('archive.description')}>
      <div className="flex flex-col gap-3">
        {error ? <Alert tone="danger" title={error} /> : null}
        {!archived && blocked ? <p className="text-sm text-text-muted">{blocked}</p> : null}
        {disabled ? <p className="text-xs text-text-muted">{t('saveFirst')}</p> : null}
        <div>
          <Button
            type="button"
            variant={archived ? 'secondary' : 'danger'}
            disabled={disabled || mutation.isPending || (!archived && blocked !== null)}
            onClick={() => (archived ? mutation.mutate() : setConfirm(true))}
          >
            {archived ? <ArchiveRestore className="h-4 w-4" aria-hidden="true" /> : <Archive className="h-4 w-4" aria-hidden="true" />}
            {archived ? t('archive.restore') : t('archive.archive')}
          </Button>
        </div>
      </div>
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        tone="danger"
        title={t('archive.confirmTitle', { name: brand.brand.name })}
        description={t('archive.confirmBody')}
        confirmLabel={t('archive.archive')}
        pending={mutation.isPending}
        onConfirm={() => mutation.mutate()}
      />
    </SectionCard>
  );
}
