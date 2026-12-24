import type { SmallBalanceItem, SmallBalanceSide } from '@books/shared';
import { useRef, useState } from 'react';

import { LedgerCombobox } from '../../../entities/ledger/index.js';
import type { LedgerOption } from '../../../entities/ledger/index.js';
import { useWriteOffSmallBalances } from '../../../entities/small-balance/index.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { translateApiError, useBankingTranslation } from '../../../shared/i18n/index.js';
import { formatDate, todayIso } from '../../../shared/lib/dates.js';
import { newIdempotencyKey } from '../../../shared/lib/idempotency.js';
import { formatMoney, sumMoney } from '../../../shared/lib/money.js';
import { Alert, Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, FormField, Input, toast } from '../../../shared/ui/index.js';

export interface ClearSmallBalancesDialogProps {
  side: SmallBalanceSide;
  items: SmallBalanceItem[];
  /** From the server: this person may post, otherwise drafts go to whoever approves vouchers. */
  canPost: boolean;
  onClose: () => void;
  onDone: () => void;
}

/** The one confirm before many leftovers are written off: how many, how much, on which date and to which account. */
export function ClearSmallBalancesDialog({ side, items, canPost, onClose, onDone }: ClearSmallBalancesDialogProps) {
  const { t } = useBankingTranslation();
  const write = useWriteOffSmallBalances();
  const canPickLedger = usePermission('masters.view');
  // One reference per opened dialog: a double click or a retry after a lost reply never clears twice.
  const clientRef = useRef(newIdempotencyKey());
  const [date, setDate] = useState(todayIso());
  const [ledger, setLedger] = useState<LedgerOption | null>(null);
  const earliest = items.reduce((latest, i) => (i.date > latest ? i.date : latest), '');
  const dateOk = date >= earliest && date <= todayIso();

  async function submit() {
    if (!dateOk) return;
    try {
      const result = await write.mutateAsync({
        clientRef: clientRef.current,
        side,
        date,
        ...(ledger ? { ledgerId: ledger.id } : {}),
        items: items.map(({ targetType, targetId, balance }) => ({ targetType, targetId, balance })),
        post: canPost,
        confirmed: true,
      });
      const drafts = result.writeOffs.some((w) => w.state === 'draft');
      onDone();
      toast({
        tone: 'success',
        title: t(drafts ? 'banking:smallBalances.draftDone' : 'banking:smallBalances.done', { count: result.documents, total: formatMoney(result.total) }),
        ...(drafts ? { description: t('banking:smallBalances.draftNext') } : {}),
      });
    } catch {
      // shown through write.error
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !write.isPending && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('banking:smallBalances.confirm.title', { count: items.length })}</DialogTitle>
          <DialogDescription>{t(`banking:smallBalances.confirm.description.${side}`)}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          {write.error ? <Alert tone="danger" title={translateApiError(write.error)} /> : null}
          <div className="rounded-md border border-border bg-surface-muted p-3">
            <p className="text-sm text-text-muted">{t('banking:smallBalances.confirm.total')}</p>
            <p className="text-2xl font-semibold tabular-nums text-text">{formatMoney(sumMoney(items.map((i) => i.balance)))}</p>
            <p className="text-xs text-text-muted">{t('banking:smallBalances.confirm.parties', { count: new Set(items.map((i) => i.partyId)).size })}</p>
          </div>
          <FormField label={t('banking:smallBalances.confirm.date')} required {...(dateOk ? {} : { error: t('banking:smallBalances.confirm.dateError', { from: formatDate(earliest) }) })}>
            <Input type="date" value={date} min={earliest} max={todayIso()} onChange={(e) => setDate(e.target.value)} />
          </FormField>
          {canPickLedger ? (
            <FormField label={t('banking:smallBalances.confirm.ledger')} hint={t(`banking:smallBalances.confirm.ledgerHint.${side}`)}>
              <LedgerCombobox value={ledger} onChange={setLedger} clearable />
            </FormField>
          ) : null}
          <Alert tone="info" title={t('banking:smallBalances.confirm.gst')} />
        </div>
        <DialogFooter>
          <Button type="button" variant="secondary" onClick={onClose} disabled={write.isPending}>
            {t('common:actions.cancel')}
          </Button>
          <Button type="button" loading={write.isPending} onClick={() => void submit()}>
            {t(canPost ? 'banking:smallBalances.confirm.clear' : 'banking:smallBalances.confirm.draft')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
