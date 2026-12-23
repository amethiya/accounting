import { SHOP_GSTIN_RE } from '@books/shared';
import type { OnlineShopView } from '@books/shared';
import { useState } from 'react';

import { useUpdateOnlineShop } from '../../../entities/online-shop/index.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { translateApiError, useBookImportTranslation } from '../../../shared/i18n/index.js';
import { Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, FormField, Input, toast } from '../../../shared/ui/index.js';

/** Adds or changes the GSTIN GSTR-1 names a shop by (`sales.edit`). */
export function EditOnlineShop({ shop }: { shop: OnlineShopView }) {
  const { t } = useBookImportTranslation();
  const canEdit = usePermission('sales.edit');
  const update = useUpdateOnlineShop(shop.id);
  const [open, setOpen] = useState(false);
  const [gstin, setGstin] = useState('');
  if (!canEdit) return null;
  const wrong = gstin !== '' && !SHOP_GSTIN_RE.test(gstin);
  const error = wrong && gstin.length === 15 ? t('bookImport:shop.gstinInvalid') : update.isError ? translateApiError(update.error) : undefined;

  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={() => {
          update.reset();
          setGstin(shop.gstin ?? '');
          setOpen(true);
        }}
      >
        {shop.gstin ? t('bookImport:shops.edit') : t('bookImport:shops.add')}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <form
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (wrong) return;
              update.mutate(
                { expectedVersion: shop.version, gstin: gstin || null },
                {
                  onSuccess: () => {
                    toast({ tone: 'success', title: t('bookImport:shops.saved') });
                    setOpen(false);
                  },
                },
              );
            }}
          >
            <DialogHeader>
              <DialogTitle>{shop.name}</DialogTitle>
              <DialogDescription>{t('bookImport:shop.gstinHint')}</DialogDescription>
            </DialogHeader>
            <FormField label={t('bookImport:shop.gstin')} {...(error ? { error } : {})}>
              <Input value={gstin} maxLength={15} autoFocus onChange={(e) => setGstin(e.target.value.trim().toUpperCase())} />
            </FormField>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                {t('bookImport:shops.cancel')}
              </Button>
              <Button type="submit" loading={update.isPending} disabled={wrong || gstin === (shop.gstin ?? '')}>
                {t('bookImport:shops.save')}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
