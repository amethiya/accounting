import type { InvoiceBody, SalesDocumentDetail } from '@books/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { BackHandler, View } from 'react-native';

import { DocumentBody } from '../features/documents/DocumentBody';
import { finishInvoice, finishKind } from '../features/newBill/finish';
import type { Finish } from '../features/newBill/finish';
import { PickCustomer } from '../features/newBill/PickCustomer';
import type { Customer } from '../features/newBill/PickCustomer';
import { PickItem } from '../features/newBill/PickItem';
import { createInvoice, reviewStatus, salesDefaults, taxRates, updateInvoice } from '../shared/api/endpoints';
import { blockingText, errorText, useT, warningText } from '../shared/i18n';
import { toIsoDate } from '../shared/lib/dates';
import { compareMoney, typableAmount, typedAmount } from '../shared/lib/money';
import { useAccess, useWorkspaceKey } from '../shared/session/useAccess';
import { useBack } from '../shared/session/useBack';
import { useTheme } from '../shared/theme';
import { Button, Card, Choices, Failed, Field, ListRow, Loading, Notice, PlusIcon, Screen, Sheet, Txt } from '../shared/ui';

interface Line {
  key: string;
  itemId: string;
  name: string;
  unit: string;
  quantity: string;
  rate: string;
  /** Asked for here only when the item itself has none. */
  askTax: boolean;
  taxRateId: string | null;
}
type Step = 'write' | 'customer' | 'item' | 'check';

const newKey = () => `phone-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

/** An invoice made at the counter: who, what, how much. Tax and totals are the server's. The payment code is on the finished one. */
export default function NewBill() {
  const { t } = useT();
  const { colors } = useTheme();
  const router = useRouter();
  const leave = useBack('/(tabs)/bills');
  const key = useWorkspaceKey();
  const queryClient = useQueryClient();
  const { can } = useAccess();
  const [step, setStep] = useState<Step>('write');
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [tried, setTried] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [draft, setDraft] = useState<SalesDocumentDetail | null>(null);
  const [asking, setAsking] = useState(false);
  /** A save that lost its answer is sent again under the same key, so it never makes two bills. */
  const attempt = useRef({ text: '', key: '' });

  const defaults = useQuery({ queryKey: [...key, 'salesDefaults'], queryFn: ({ signal }) => salesDefaults(signal) });
  const taxes = useQuery({ queryKey: [...key, 'taxRates'], queryFn: ({ signal }) => taxRates(signal), enabled: lines.some((l) => l.askTax) });
  const byRate = [...(taxes.data?.data ?? [])].sort((a, b) => compareMoney(a.rate, b.rate));
  const review = useQuery({ queryKey: [...key, 'review', 'status', draft?.id, draft?.version], queryFn: ({ signal }) => reviewStatus('sales_invoice', draft?.id ?? '', signal), enabled: draft !== null });
  const finish = finishKind(review.data, can);

  // The phone's own back button goes one step back, not out of a half-written bill.
  useEffect(() => {
    if (step === 'write') return undefined;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      setStep('write');
      return true;
    });
    return () => back.remove();
  }, [step]);

  const save = useMutation({
    mutationFn: async (body: InvoiceBody) => {
      if (draft) return updateInvoice(draft.id, { ...body, expectedVersion: draft.version });
      const text = JSON.stringify(body);
      if (attempt.current.text !== text) attempt.current = { text, key: newKey() };
      return createInvoice(body, attempt.current.key);
    },
    onMutate: () => setProblem(null),
    onSuccess: ({ document }) => {
      setDraft(document);
      setStep('check');
    },
    onError: (error) => setProblem(errorText(error)),
    onSettled: () => queryClient.invalidateQueries({ queryKey: [...key, 'documents'] }),
  });
  const done = useMutation({
    mutationFn: (how: Finish) => finishInvoice(draft as SalesDocumentDetail, how),
    onMutate: () => setProblem(null),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: [...key] });
      router.replace({ pathname: '/document/[kind]/[id]', params: { kind: 'invoice', id: draft?.id ?? '' } });
    },
    onError: (error) => {
      setProblem(errorText(error));
      return review.refetch();
    },
    onSettled: () => setAsking(false),
  });

  const edit = (at: string, next: Partial<Line>) => setLines(lines.map((l) => (l.key === at ? { ...l, ...next } : l)));
  const wrongQuantity = (l: Line) => (typedAmount(l.quantity, 4) ? null : t('newBill.quantityWrong'));
  const wrongRate = (l: Line) => (typedAmount(l.rate, 4) ? null : t('newBill.rateWrong'));
  const wrongTax = (l: Line) => (l.askTax && !l.taxRateId ? t('newBill.taxMissing') : null);
  function toCheck() {
    setTried(true);
    if (!customer) return setProblem(t('newBill.customerMissing'));
    if (lines.length === 0) return setProblem(t('newBill.itemMissing'));
    if (lines.some((l) => wrongQuantity(l) ?? wrongRate(l) ?? wrongTax(l))) return setProblem(t('notices.checkFields'));
    save.mutate({
      date: draft?.date ?? toIsoDate(new Date()),
      customerId: customer.id,
      lines: lines.map((l) => ({ itemId: l.itemId, quantity: typedAmount(l.quantity, 4) ?? '', rate: typedAmount(l.rate, 4) ?? '', ...(l.taxRateId ? { taxRateId: l.taxRateId } : {}) })),
    });
  }

  if (step === 'customer') {
    return (
      <PickCustomer
        homeState={defaults.data?.supplier.stateCode ?? null}
        onBack={() => setStep('write')}
        onPick={(c) => {
          setCustomer(c);
          setProblem(null);
          setStep('write');
        }}
      />
    );
  }
  if (step === 'item') {
    return (
      <PickItem
        onBack={() => setStep('write')}
        onPick={(i) => {
          setLines([...lines, { key: newKey(), itemId: i.id, name: i.name, unit: i.unit, quantity: '1', rate: i.saleRate && /[1-9]/.test(i.saleRate) ? typableAmount(i.saleRate) : '', askTax: !i.taxRateId, taxRateId: null }]);
          setProblem(null);
          setStep('write');
        }}
      />
    );
  }
  if (step === 'check' && draft) {
    const { blocking, warnings } = draft.issues;
    return (
      <Screen
        title={t('newBill.checkTitle')}
        subtitle={t('newBill.checkHint')}
        onBack={() => setStep('write')}
        footer={
          <>
            <Button style={{ flex: 1 }} kind="secondary" label={t('actions.change')} disabled={done.isPending} onPress={() => setStep('write')} />
            {finish && blocking.length === 0 ? <Button style={{ flex: 1 }} label={t(finish === 'confirm' ? 'newBill.confirm' : 'bills.submit')} busy={done.isPending} onPress={() => setAsking(true)} /> : null}
          </>
        }
      >
        {problem ? <Notice tone="danger">{problem}</Notice> : null}
        {blocking.map((issue, i) => (
          <Notice key={`b${i}`} tone="danger" title={t('approvals.blocked')}>{blockingText(issue.code, issue.params)}</Notice>
        ))}
        {warnings.map((issue, i) => (
          <Notice key={`w${i}`} tone="warning" title={t('approvals.check')}>{warningText(issue.code, issue.params)}</Notice>
        ))}
        <DocumentBody document={draft} />
        {review.isError ? <Failed error={review.error} onRetry={() => void review.refetch()} /> : review.data && !finish ? <Notice tone="info">{t('newBill.draftOnly')}</Notice> : null}
        <Sheet open={asking} title={t(finish === 'confirm' ? 'newBill.confirmTitle' : 'bills.submitTitle')} busy={done.isPending} onClose={() => setAsking(false)}>
          <Txt>{t(finish === 'confirm' ? 'newBill.confirmBody' : 'newBill.submitBody')}</Txt>
          <Button label={t(finish === 'confirm' ? 'newBill.confirm' : 'bills.submit')} busy={done.isPending} onPress={() => (finish ? done.mutate(finish) : undefined)} />
          <Button kind="plain" label={t('actions.cancel')} disabled={done.isPending} onPress={() => setAsking(false)} />
        </Sheet>
      </Screen>
    );
  }
  return (
    <Screen title={t('newBill.title')} onBack={leave} footer={<Button style={{ flex: 1 }} label={t('newBill.next')} busy={save.isPending} onPress={toCheck} />}>
      {problem ? <Notice tone="danger">{problem}</Notice> : null}
      {defaults.isPending ? (
        <Loading />
      ) : defaults.isError ? (
        <Failed error={defaults.error} onRetry={() => void defaults.refetch()} />
      ) : (
        <>
          <Txt as="heading">{t('bills.customer')}</Txt>
          <ListRow title={customer?.name ?? t('newBill.pickCustomer')} {...(customer ? { caption: t('actions.change') } : {})} onPress={() => setStep('customer')} />
          <Txt as="heading">{t('bills.items')}</Txt>
          {lines.map((l) => (
            <Card key={l.key}>
              <Txt style={{ fontWeight: '600' }}>{l.name}</Txt>
              <View style={{ flexDirection: 'row', gap: 12 }}>
                <View style={{ flex: 1 }}>
                  <Field label={t('newBill.quantity', { unit: l.unit })} value={l.quantity} onChangeText={(quantity) => edit(l.key, { quantity })} keyboardType="decimal-pad" selectTextOnFocus error={tried ? wrongQuantity(l) : null} />
                </View>
                <View style={{ flex: 1 }}>
                  <Field label={t(defaults.data.pricesIncludeTax ? 'newBill.rateWithTax' : 'newBill.rateBeforeTax')} value={l.rate} onChangeText={(rate) => edit(l.key, { rate })} keyboardType="decimal-pad" selectTextOnFocus error={tried ? wrongRate(l) : null} />
                </View>
              </View>
              {l.askTax ? <Choices label={t('newBill.tax')} value={l.taxRateId} onChange={(taxRateId) => edit(l.key, { taxRateId })} options={byRate.map((r) => ({ key: r.id, label: r.name }))} /> : null}
              {l.askTax && taxes.isError ? <Failed error={taxes.error} onRetry={() => void taxes.refetch()} /> : null}
              {tried && wrongTax(l) ? <Txt as="small" color="danger">{wrongTax(l)}</Txt> : null}
              <Button kind="plain" style={{ alignSelf: 'flex-start', paddingHorizontal: 0 }} label={t('newBill.takeOut', { name: l.name })} onPress={() => setLines(lines.filter((x) => x.key !== l.key))} />
            </Card>
          ))}
          <Button kind="secondary" label={t('newBill.addItem')} icon={<PlusIcon color={colors.text} size={20} />} onPress={() => setStep('item')} />
        </>
      )}
    </Screen>
  );
}
