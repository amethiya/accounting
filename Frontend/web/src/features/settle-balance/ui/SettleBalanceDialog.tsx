import { useMutation } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';

import { SettleLedgerPicker } from './SettleLedgerPicker.js';
import type { SettleLedger } from './SettleLedgerPicker.js';
import { useInvalidatePurchase, debitNotePath } from '../../../entities/purchase-document/index.js';
import { creditNotePath, useInvalidateSales } from '../../../entities/sales-document/index.js';
import { getMaster } from '../../../shared/api/masters.js';
import { createSettlementDebitNote } from '../../../shared/api/purchase.js';
import { createSettlementCreditNote } from '../../../shared/api/sales.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { useBankingTranslation } from '../../../shared/i18n/index.js';
import { todayIso } from '../../../shared/lib/dates.js';
import { formatMoney } from '../../../shared/lib/money.js';
import { FormDialog, FormProblem } from '../../../shared/ui/index.js';
import { checkSettleAmount } from '../model/settleTarget.js';
import type { SettleTarget } from '../model/settleTarget.js';

interface Values {
  amount: string;
  method: 'note' | 'journal';
  /** Where a write-off goes. */
  ledger: SettleLedger | null;
}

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
      throw new FormProblem({ form: t('banking:settle.partyLedgerError') });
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

  const options = [
    {
      value: 'note',
      label: `${t(sales ? 'banking:settle.noteSales' : 'banking:settle.notePurchase')} (${t('banking:settle.recommended')})`,
      description: t(sales ? 'banking:settle.noteSalesHelp' : 'banking:settle.notePurchaseHelp'),
    },
    ...(canJournal ? [{ value: 'journal', label: t('banking:settle.journal'), description: t(sales ? 'banking:settle.journalSalesHelp' : 'banking:settle.journalPurchaseHelp') }] : []),
  ];

  return (
    <FormDialog
      open={open}
      onClose={() => onOpenChange(false)}
      title={t('banking:settle.title', { number: target.number ?? '' })}
      description={t(sales ? 'banking:settle.descriptionSales' : 'banking:settle.descriptionPurchase', { party: target.party.name })}
      submitLabel={({ method }) => (method === 'journal' ? t('banking:settle.confirmJournal') : t(sales ? 'banking:settle.confirmSalesNote' : 'banking:settle.confirmPurchaseNote'))}
      initialValues={{ amount: target.balance, method: 'note', ledger: null } as Values}
      onSubmit={async (_, { values: { amount, method, ledger } }) => {
        const settled = checkSettleAmount(amount, target.balance).amount;
        if (settled === null) return;
        if (method === 'note') await createNote(settled);
        else if (ledger) await openJournal(settled, ledger);
        else throw new FormProblem({ ledger: t('banking:settle.ledgerRequired') });
      }}
      fields={[
        {
          name: 'amount',
          type: 'money',
          label: t('banking:settle.amountLabel'),
          hint: t('banking:settle.amountHelp', { balance: formatMoney(target.balance) }),
          required: t('banking:settle.amountRequired'),
          validation: {
            custom: (amount) => {
              const { problem } = checkSettleAmount(String(amount), target.balance);
              if (!problem) return undefined;
              return problem === 'required' ? t('banking:settle.amountRequired') : t('banking:settle.amountTooLarge', { balance: formatMoney(target.balance) });
            },
          },
        },
        { name: 'method', type: 'radioCards', columns: 1, label: t('banking:settle.methodLabel'), options },
      ]}
    >
      {({ values, set, errorOf }) =>
        values.method === 'journal' ? <SettleLedgerPicker targetType={target.targetType} value={values.ledger} onChange={(ledger) => set({ ledger })} error={errorOf('ledger')} /> : null
      }
    </FormDialog>
  );
}
