import type { ItcMatchRow } from '@books/shared';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { IgnoreItcDialog } from './IgnoreItcDialog.js';
import { LinkItcDrawer } from './LinkItcDrawer.js';
import { useClearItcDecision, useMakeDraftBills, useSetItcDecision } from '../../../entities/gst/index.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { translateApiError, useGstTranslation } from '../../../shared/i18n/index.js';
import { Button, toast } from '../../../shared/ui/index.js';

export interface ItcRowActionsProps {
  row: ItcMatchRow;
  period: string;
}

/**
 * The next step for one match row (T-1913 D5). Accept, link, ignore and undo need `gst.edit`; making a draft bill (T-5703) also needs `purchase.create`.
 * Every control is hidden without its permission (fail closed). A missing-in-2B row has no action, only the advice to ask the supplier.
 */
export function ItcRowActions({ row, period }: ItcRowActionsProps) {
  const { t } = useGstTranslation();
  const canEdit = usePermission('gst.edit');
  const canCreateBill = usePermission('purchase.create');
  const decide = useSetItcDecision();
  const clear = useClearItcDecision();
  const draft = useMakeDraftBills();
  const [linkOpen, setLinkOpen] = useState(false);
  const [ignoreOpen, setIgnoreOpen] = useState(false);

  async function accept() {
    try {
      await decide.mutateAsync({ rowKey: row.key, body: { action: 'accept' } });
      toast({ tone: 'success', title: t('gst:itc.toast.accepted') });
    } catch (error) {
      toast({ tone: 'danger', title: translateApiError(error) });
    }
  }

  async function undo() {
    try {
      await clear.mutateAsync(row.key);
      toast({ tone: 'success', title: t('gst:itc.toast.undone') });
    } catch (error) {
      toast({ tone: 'danger', title: translateApiError(error) });
    }
  }

  async function makeDraft() {
    try {
      const result = await draft.mutateAsync({ period, rowKeys: [row.key] });
      const made = result.created[0];
      if (made) toast({ tone: made.checkRate ? 'warning' : 'success', title: made.checkRate ? t('gst:itc.draft.checkRateToast') : t('gst:itc.draft.madeToast') });
      else toast({ tone: 'warning', title: t(`gst:itc.draft.skip.${result.skipped[0]?.reason ?? 'refused'}`) });
    } catch (error) {
      toast({ tone: 'danger', title: translateApiError(error) });
    }
  }

  const buttons: ReactNode[] = [];
  if (row.status === 'books_only') {
    return <span className="text-xs text-text-muted">{t('gst:itc.hint.askSupplier')}</span>;
  }
  if (canEdit && (row.status === 'mismatch' || row.status === 'probable') && !row.decision) {
    buttons.push(
      <Button key="accept" type="button" size="sm" disabled={decide.isPending} onClick={() => void accept()}>
        {t('gst:itc.action.accept')}
      </Button>,
      <Button key="link" type="button" size="sm" variant="outline" onClick={() => setLinkOpen(true)}>
        {t('gst:itc.action.linkAnother')}
      </Button>,
    );
  }
  if (row.status === 'portal_only') {
    if (row.draftBillId) {
      buttons.push(
        <Button key="draft" asChild size="sm">
          <Link to={`/purchase/bills/${row.draftBillId}`}>{t('gst:itc.draft.open')}</Link>
        </Button>,
      );
    } else if (canEdit && canCreateBill && row.portal?.docType === 'invoice') {
      buttons.push(
        <Button key="draft" type="button" size="sm" loading={draft.isPending} onClick={() => void makeDraft()}>
          {t('gst:itc.draft.make')}
        </Button>,
      );
    }
    if (canEdit) {
      buttons.push(
        <Button key="link" type="button" size="sm" variant="outline" onClick={() => setLinkOpen(true)}>
          {t('gst:itc.action.linkBill')}
        </Button>,
        <Button key="ignore" type="button" size="sm" variant="outline" onClick={() => setIgnoreOpen(true)}>
          {t('gst:itc.action.ignore')}
        </Button>,
      );
    }
    if (canCreateBill && !canEdit) {
      buttons.push(
        <Button key="record" asChild size="sm" variant="outline">
          <Link to="/purchase/bills/new">{t('gst:itc.action.recordBill')}</Link>
        </Button>,
      );
    }
  }
  if (canEdit && row.decision) {
    buttons.push(
      <Button key="undo" type="button" size="sm" variant="ghost" disabled={clear.isPending} onClick={() => void undo()}>
        {t('gst:itc.action.undo')}
      </Button>,
    );
  }

  if (buttons.length === 0) return null;
  return (
    <div className="flex flex-wrap justify-end gap-1.5">
      {buttons}
      {linkOpen ? <LinkItcDrawer open={linkOpen} onOpenChange={setLinkOpen} row={row} period={period} /> : null}
      {ignoreOpen ? <IgnoreItcDialog open={ignoreOpen} onOpenChange={setIgnoreOpen} row={row} /> : null}
    </div>
  );
}
