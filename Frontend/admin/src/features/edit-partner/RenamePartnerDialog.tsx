import { useInvalidatePartners } from '../../entities/partner/index.js';
import { updatePartner } from '../../shared/api/index.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, Form, asTyped, toast } from '../../shared/ui/index.js';

/** Changes the partner's own name. The name clients see is on the brand. Mount it to open it. */
export function RenamePartnerDialog({ partner, onClose }: { partner: { id: string; name: string }; onClose: () => void }) {
  const { t } = useAppTranslation(['partners', 'common']);
  const invalidate = useInvalidatePartners();

  async function rename({ name }: { name: string }) {
    await updatePartner(partner.id, { name: name.trim() });
    void invalidate();
    toast({ tone: 'success', title: t('partners:rename.saved') });
    onClose();
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('partners:rename.title')}</DialogTitle>
          <DialogDescription>{t('partners:rename.description')}</DialogDescription>
        </DialogHeader>
        <Form
          columns={1}
          submitLabel={t('partners:rename.save')}
          initialValues={{ name: partner.name }}
          toBody={asTyped}
          onSubmit={rename}
          onCancel={onClose}
          fields={[{ name: 'name', type: 'text', label: t('partners:rename.field'), required: true, autoFocus: true, validation: { maxLength: 200 } }]}
        />
      </DialogContent>
    </Dialog>
  );
}
