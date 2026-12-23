import { BANK_RULE_DIRECTIONS, BANK_RULE_TEXT_MAX, bankRuleText, previewBankRuleBody } from '@books/shared';
import type { BankRuleDirection, BankRuleResponse, BankRuleTarget } from '@books/shared';
import { useState } from 'react';

import { useBankRulePreview, useSaveBankRule } from '../../../entities/bank-rule/index.js';
import { LedgerCombobox } from '../../../entities/ledger/index.js';
import type { LedgerOption } from '../../../entities/ledger/index.js';
import { useMasterList } from '../../../entities/master/index.js';
import { MastersPartyPicker } from '../../../entities/statement-party/index.js';
import type { MastersPartyRef } from '../../../entities/statement-party/index.js';
import { useDebouncedValue } from '../../../shared/hooks/useDebouncedValue.js';
import { translateApiError, useStatementTranslation } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { formatMoney } from '../../../shared/lib/money.js';
import {
  Alert,
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FormField,
  Input,
  MoneyField,
  SegmentedControl,
  Select,
  toast,
} from '../../../shared/ui/index.js';

const ANY = 'any';
type TargetKind = 'ledger' | 'party';

/** Adds a rule, or changes `rule`: the words to look for, and where those lines go. Shows which waiting lines it would catch. */
export function BankRuleDialog({ rule, onClose }: { rule: BankRuleResponse | null; onClose: () => void }) {
  const { t } = useStatementTranslation();
  const save = useSaveBankRule();
  const accounts = useMasterList('bank-accounts', { status: 'all', pageSize: 200 });
  const goesTo = rule?.goesTo ?? null;
  const [matchText, setMatchText] = useState(rule?.matchText ?? '');
  const [direction, setDirection] = useState<BankRuleDirection>(rule?.direction ?? ANY);
  const [bankAccountId, setBankAccountId] = useState(rule?.bankAccount?.id ?? ANY);
  const [amountMin, setAmountMin] = useState(rule?.amountMin ?? '');
  const [amountMax, setAmountMax] = useState(rule?.amountMax ?? '');
  const [kind, setKind] = useState<TargetKind>(goesTo?.kind ?? 'ledger');
  const [ledger, setLedger] = useState<LedgerOption | null>(goesTo?.kind === 'ledger' ? { id: goesTo.id, name: goesTo.name, groupName: '' } : null);
  const [party, setParty] = useState<MastersPartyRef | null>(goesTo?.kind === 'party' ? { id: goesTo.id, name: goesTo.name, partyType: 'both' } : null);
  const [applyNow, setApplyNow] = useState(true);
  const [touched, setTouched] = useState(false);

  const condition = previewBankRuleBody.safeParse({
    matchText,
    direction,
    bankAccountId: bankAccountId === ANY ? null : bankAccountId,
    amountMin: amountMin || null,
    amountMax: amountMax || null,
  });
  const wanted = useDebouncedValue(condition.success ? JSON.stringify(condition.data) : '', 300);
  const preview = useBankRulePreview(wanted ? previewBankRuleBody.parse(JSON.parse(wanted)) : null);
  const picked = kind === 'ledger' ? ledger : party;
  const errors = {
    words: bankRuleText.safeParse(matchText).success ? undefined : t('statement:rules.error.words'),
    amount: condition.success || !bankRuleText.safeParse(matchText).success ? undefined : t('statement:rules.error.amount'),
    target: picked ? undefined : t(`statement:rules.error.${kind}`),
  };
  const show = (e: string | undefined) => (touched && e ? { error: e } : {});

  async function submit() {
    setTouched(true);
    if (!condition.success || !picked) return;
    // Unchanged target: keep the very name in the statement list the rule already points to.
    const target: BankRuleTarget = rule && goesTo?.kind === kind && goesTo.id === picked.id ? { kind: 'statement_party', id: rule.statementParty.id } : { kind, id: picked.id };
    try {
      const result = await save.mutateAsync({ id: rule?.id ?? null, body: { ...condition.data, target, applyNow } });
      onClose();
      toast({ tone: 'success', title: t('statement:rules.saved'), ...(result.filled > 0 ? { description: t('statement:rules.filled', { count: result.filled }) } : {}) });
    } catch {
      // shown through save.error
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !save.isPending && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t(rule ? 'statement:rules.editTitle' : 'statement:rules.addTitle')}</DialogTitle>
          <DialogDescription>{t('statement:rules.dialogHint')}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          {save.error ? <Alert tone="danger" title={translateApiError(save.error)} /> : null}
          <FormField label={t('statement:rules.words.label')} required hint={t('statement:rules.words.hint')} {...show(errors.words)}>
            <Input value={matchText} maxLength={BANK_RULE_TEXT_MAX} placeholder={t('statement:rules.words.placeholder')} onChange={(e) => setMatchText(e.target.value)} />
          </FormField>
          <SegmentedControl
            aria-label={t('statement:rules.direction.label')}
            options={BANK_RULE_DIRECTIONS.map((d) => ({ value: d, label: t(`statement:rules.direction.${d}`) }))}
            value={direction}
            onValueChange={(v) => setDirection(v as BankRuleDirection)}
          />
          <div className="flex flex-col gap-3 border-t border-border pt-4">
            <SegmentedControl
              aria-label={t('statement:rules.goesTo')}
              options={[
                { value: 'ledger', label: t('statement:rules.kind.ledger') },
                { value: 'party', label: t('statement:rules.kind.party') },
              ]}
              value={kind}
              onValueChange={(v) => setKind(v as TargetKind)}
            />
            {kind === 'ledger' ? (
              <FormField label={t('statement:rules.ledger')} required {...show(errors.target)}>
                <LedgerCombobox value={ledger} onChange={setLedger} clearable placeholder={t('statement:rules.ledgerPlaceholder')} />
              </FormField>
            ) : (
              <FormField label={t('statement:rules.party')} required {...show(errors.target)}>
                <MastersPartyPicker value={party} onChange={setParty} />
              </FormField>
            )}
          </div>
          <details className="text-sm" open={Boolean(rule?.bankAccount ?? rule?.amountMin ?? rule?.amountMax)}>
            <summary className="cursor-pointer text-text-muted">{t('statement:rules.more')}</summary>
            <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-3">
              <FormField label={t('statement:txns.filter.bankAccount.label')}>
                <Select
                  options={[{ value: ANY, label: t('statement:txns.filter.bankAccount.all') }, ...(accounts.data?.data ?? []).map((a) => ({ value: a.id, label: a.name }))]}
                  value={bankAccountId}
                  onValueChange={setBankAccountId}
                />
              </FormField>
              <FormField label={t('statement:rules.amountMin')}>
                <MoneyField value={amountMin} onChange={setAmountMin} />
              </FormField>
              <FormField label={t('statement:rules.amountMax')} {...show(errors.amount)}>
                <MoneyField value={amountMax} onChange={setAmountMax} />
              </FormField>
            </div>
          </details>
          <div className="rounded-md border border-border bg-surface-muted p-3 text-sm" aria-live="polite">
            {!condition.success ? (
              <p className="text-text-muted">{t('statement:rules.preview.type')}</p>
            ) : preview.error ? (
              <p className="text-danger">{translateApiError(preview.error)}</p>
            ) : (
              <>
                <p className="font-medium text-text">{t('statement:rules.preview.count', { count: preview.data?.count ?? 0 })}</p>
                <ul className="mt-1 flex flex-col gap-1 text-text-muted">
                  {(preview.data?.samples ?? []).map((s) => (
                    <li key={s.id} className="flex justify-between gap-3">
                      <span className="truncate" title={s.narration}>
                        {formatDate(s.txnDate)} · {s.narration}
                      </span>
                      <span className="shrink-0 tabular-nums">{formatMoney(s.debit ?? s.credit ?? '0.00')}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
          <Checkbox checked={applyNow} onChange={(e) => setApplyNow(e.target.checked)} label={t('statement:rules.applyNow')} />
        </div>
        <DialogFooter>
          <Button type="button" variant="secondary" onClick={onClose} disabled={save.isPending}>
            {t('common:actions.cancel')}
          </Button>
          <Button type="button" loading={save.isPending} onClick={() => void submit()}>
            {t('statement:rules.save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
