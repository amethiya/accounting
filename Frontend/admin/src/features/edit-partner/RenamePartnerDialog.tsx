import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';

import { useInvalidatePartners } from '../../entities/partner/index.js';
import { updatePartner } from '../../shared/api/index.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { Alert, Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, FormField, Input, toast } from '../../shared/ui/index.js';

/** Changes the partner's own name. The name clients see is on the brand. Mount it to open it. */
export function RenamePartnerDialog({ partner, onClose }: { partner: { id: string; name: string }; onClose: () => void }) {
  const { t } = useAppTranslation(['partners', 'common']);
  const invalidate = useInvalidatePartners();
  const [name, setName] = useState(partner.name);
  const save = useMutation({
    mutationFn: () => updatePartner(partner.id, { name: name.trim() }),
    onSuccess: () => {
      void invalidate();
      toast({ tone: 'success', title: t('partners:rename.saved') });
      onClose();
    },
  });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('partners:rename.title')}</DialogTitle>
          <DialogDescription>{t('partners:rename.description')}</DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim() !== '') save.mutate();
          }}
        >
          {save.isError ? <Alert tone="danger" title={translateApiError(save.error)} /> : null}
          <FormField label={t('partners:rename.field')} required>
            <Input value={name} maxLength={200} onChange={(e) => setName(e.target.value)} autoFocus />
          </FormField>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={onClose}>
              {t('common:actions.cancel')}
            </Button>
            <Button type="submit" loading={save.isPending} disabled={name.trim() === ''}>
              {t('partners:rename.save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
