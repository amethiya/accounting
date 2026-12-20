import type { ItcMatchRow } from '@books/shared';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { IgnoreItcDialog } from './IgnoreItcDialog.js';
import { LinkItcDrawer } from './LinkItcDrawer.js';
import { useClearItcDecision, useSetItcDecision } from '../../../entities/gst/index.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { translateApiError, useGstTranslation } from '../../../shared/i18n/index.js';
import { Button, toast } from '../../../shared/ui/index.js';

export interface ItcRowActionsProps {
  row: ItcMatchRow;
  period: string;
}

/**
 * The next step for one match row (T-1913 D5). Accept, link, ignore and undo need `gst.edit`; "Record bill" needs `purchase.create`.
 * Every control is hidden without its permission (fail closed). A missing-in-2B row has no action, only the advice to ask the supplier.
 */
export function ItcRowActions({ row, period }: ItcRowActionsProps) {
  const { t } = useGstTranslation();
  const canEdit = usePermission('gst.edit');
  const canCreateBill = usePermission('purchase.create');
  const decide = useSetItcDecision();
  const clear = useClearItcDecision();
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
    if (canEdit) {
      buttons.push(
        <Button key="link" type="button" size="sm" onClick={() => setLinkOpen(true)}>
          {t('gst:itc.action.linkBill')}
        </Button>,
        <Button key="ignore" type="button" size="sm" variant="outline" onClick={() => setIgnoreOpen(true)}>
          {t('gst:itc.action.ignore')}
        </Button>,
      );
    }
    if (canCreateBill) {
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
