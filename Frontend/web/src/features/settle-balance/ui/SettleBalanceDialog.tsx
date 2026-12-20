import { useMutation } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { SettleLedgerPicker } from './SettleLedgerPicker.js';
import type { SettleLedger } from './SettleLedgerPicker.js';
import { useInvalidatePurchase, debitNotePath } from '../../../entities/purchase-document/index.js';
import { creditNotePath, useInvalidateSales } from '../../../entities/sales-document/index.js';
import { getMaster } from '../../../shared/api/masters.js';
import { createSettlementDebitNote } from '../../../shared/api/purchase.js';
import { createSettlementCreditNote } from '../../../shared/api/sales.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { translateApiError, useBankingTranslation } from '../../../shared/i18n/index.js';
import { todayIso } from '../../../shared/lib/dates.js';
import { formatMoney } from '../../../shared/lib/money.js';
import { Alert, Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, FormField, MoneyField, RadioCards } from '../../../shared/ui/index.js';
import { checkSettleAmount } from '../model/settleTarget.js';
import type { SettleAmountProblem, SettleTarget } from '../model/settleTarget.js';

type Method = 'note' | 'journal';

export interface SettleBalanceDialogProps {
  target: SettleTarget;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * "Settle balance" (T-4214 D2): the user picks how a small short payment (kasar) is closed. A credit note (debit note on a bill) is
 * the recommended choice because GST goes down with it; a write-off journal leaves GST as it was and sends the difference to a
 * discount ledger. Both open an ordinary draft the user reviews and posts (or submits), so review rules are unchanged.
 */
export function SettleBalanceDialog({ target, open, onOpenChange }: SettleBalanceDialogProps) {
  const { t } = useBankingTranslation();
  const navigate = useNavigate();
  const sales = target.targetType === 'sales_invoice';
  const canJournal = usePermission('accounting.create');
  const invalidateSales = useInvalidateSales();
  const invalidatePurchase = useInvalidatePurchase();
  const [amount, setAmount] = useState(target.balance);
  const [method, setMethod] = useState<Method>('note');
  const [ledger, setLedger] = useState<SettleLedger | null>(null);
  const [showProblems, setShowProblems] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const noteMutation = useMutation({
    mutationFn: async (settleAmount: string) => {
      if (sales) {
        const result = await createSettlementCreditNote(target.id, settleAmount, t('banking:settle.reasonSales'));
        return { path: creditNotePath(result.document.id), id: result.document.id, prefill: result.prefill };
      }
      const result = await createSettlementDebitNote(target.id, settleAmount, t('banking:settle.reasonPurchase'));
      return { path: debitNotePath(result.document.id), id: result.document.id, prefill: result.prefill };
    },
  });

  useEffect(() => {
    if (open) {
      setAmount(target.balance);
      setMethod('note');
      setLedger(null);
      setShowProblems(false);
      setError(null);
    }
  }, [open, target.balance]);

  const checked = checkSettleAmount(amount, target.balance);
  const problem: SettleAmountProblem | null = checked.problem;
  const amountError =
    showProblems && problem
      ? problem === 'required'
        ? t('banking:settle.amountRequired')
        : t('banking:settle.amountTooLarge', { balance: formatMoney(target.balance) })
      : undefined;
  const ledgerError = showProblems && method === 'journal' && !ledger ? t('banking:settle.ledgerRequired') : undefined;

  async function createNote(settleAmount: string) {
    const result = await noteMutation.mutateAsync(settleAmount);
    if (sales) void invalidateSales();
    else void invalidatePurchase();
    onOpenChange(false);
    void navigate(`${result.path}?edit=1`, {
      state: { outcome: 'created', changedId: result.id, ...(result.prefill ? { settle: result.prefill } : {}) },
    });
  }

  /** The journal starts from the party's own ledger (the one the invoice or bill posted to), so On account can match it later. */
  async function openJournal(settleAmount: string, chosen: SettleLedger) {
    let partyLedger: { id: string; name: string; groupName: string };
    try {
      const party = await getMaster('parties', target.party.id);
      if (!party.ledgerId) throw new Error('party has no ledger');
      const found = await getMaster('ledgers', party.ledgerId);
      const group = await getMaster('ledger-groups', found.groupId).catch(() => null);
      partyLedger = { id: found.id, name: found.name, groupName: group?.name ?? '' };
    } catch {
      setError(t('banking:settle.partyLedgerError'));
      return;
    }
    const partyLine = { ledger: partyLedger, debit: sales ? '' : settleAmount, credit: sales ? settleAmount : '' };
    const writeOff = { ledger: chosen, debit: sales ? settleAmount : '', credit: sales ? '' : settleAmount };
    onOpenChange(false);
    void navigate('/accounting/vouchers/new?type=journal', {
      state: {
        prefill: {
          date: todayIso(),
          narration: t('banking:settle.narration', { number: target.number ?? '' }),
          lines: sales ? [writeOff, partyLine] : [partyLine, writeOff],
        },
        settle: { partyId: target.party.id, documentNumber: target.number ?? '' },
      },
    });
  }

  async function confirm() {
    setError(null);
    setShowProblems(true);
    if (checked.amount === null) return;
    if (method === 'journal' && !ledger) return;
    setBusy(true);
    try {
      if (method === 'note') await createNote(checked.amount);
      else if (ledger) await openJournal(checked.amount, ledger);
    } catch (e) {
      setError(translateApiError(e));
    } finally {
      setBusy(false);
    }
  }

  const options = [
    {
      value: 'note',
      label: `${t(sales ? 'banking:settle.noteSales' : 'banking:settle.notePurchase')} (${t('banking:settle.recommended')})`,
      description: t(sales ? 'banking:settle.noteSalesHelp' : 'banking:settle.notePurchaseHelp'),
    },
    ...(canJournal ? [{ value: 'journal', label: t('banking:settle.journal'), description: t(sales ? 'banking:settle.journalSalesHelp' : 'banking:settle.journalPurchaseHelp') }] : []),
  ];

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('banking:settle.title', { number: target.number ?? '' })}</DialogTitle>
          <DialogDescription>{t(sales ? 'banking:settle.descriptionSales' : 'banking:settle.descriptionPurchase', { party: target.party.name })}</DialogDescription>
        </DialogHeader>
        <FormField label={t('banking:settle.amountLabel')} required hint={t('banking:settle.amountHelp', { balance: formatMoney(target.balance) })} {...(amountError ? { error: amountError } : {})}>
          <MoneyField value={amount} onChange={setAmount} />
        </FormField>
        <RadioCards aria-label={t('banking:settle.methodLabel')} columns={1} value={method} onValueChange={(v) => setMethod(v === 'journal' && canJournal ? 'journal' : 'note')} options={options} />
        {method === 'journal' && canJournal ? <SettleLedgerPicker targetType={target.targetType} value={ledger} onChange={setLedger} error={ledgerError} /> : null}
        {error ? <Alert tone="danger" title={error} /> : null}
        <DialogFooter>
          <Button type="button" variant="secondary" onClick={() => onOpenChange(false)} disabled={busy}>
            {t('common:actions.cancel')}
          </Button>
          <Button type="button" loading={busy} onClick={() => void confirm()}>
            {method === 'journal' ? t('banking:settle.confirmJournal') : t(sales ? 'banking:settle.confirmSalesNote' : 'banking:settle.confirmPurchaseNote')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
