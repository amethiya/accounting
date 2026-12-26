import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { getDocument, isBill, isDocumentKind, partyOf, settlementsOf, settlementTone, shownStatus, statusEnum, statusTone } from '../../../features/documents/kinds';
import type { Detail } from '../../../features/documents/kinds';
import { billAttachment, invoicePdf, listComments, reviewStatus, submitForReview } from '../../../shared/api/endpoints';
import { blockingText, enumText, errorText, useT, warningText } from '../../../shared/i18n';
import { formatDate } from '../../../shared/lib/dates';
import { shareFile } from '../../../shared/lib/files';
import { compareMoney, formatMoney, formatQuantity } from '../../../shared/lib/money';
import { useAccess, useWorkspaceKey } from '../../../shared/session/useAccess';
import { useTheme } from '../../../shared/theme';
import { Button, Card, Chip, Empty, Failed, ListRow, Loading, Notice, Row, Screen, ShareIcon, Sheet, Txt } from '../../../shared/ui';

const nonZero = (amount: string) => compareMoney(amount, '0') !== 0;

function Body({ document }: { document: Detail }) {
  const { t } = useT();
  const { totals } = document;
  const taxes = [
    ['CGST', totals.cgstTotal],
    [document.stateHalfLabel, totals.sgstTotal],
    ['IGST', totals.igstTotal],
    ['Cess', totals.cessTotal],
  ] as const;
  return (
    <>
      <Card>
        <Row label={t(isBill(document) ? 'bills.supplier' : 'bills.customer')} value={partyOf(document)} />
        <Row label={t('bills.date')} value={formatDate(document.date)} />
        <Row label={t('bills.dueDate')} value={document.dueDate ? formatDate(document.dueDate) : t('bills.noDue')} />
        {isBill(document) && document.supplierBillNumber ? <Row label={t('bills.supplierBill')} value={document.supplierBillNumber} /> : null}
      </Card>
      <Card>
        <Txt as="heading">{t('bills.items')}</Txt>
        {document.lines.map((line, i) => (
          <View key={line.id} style={{ paddingTop: i > 0 ? 8 : 0 }}>
            <Row label={line.item.name} value={formatMoney(line.lineTotal)} />
            {line.quantity && line.rate ? (
              <Txt as="small" color="textMuted">{t('bills.quantityRate', { quantity: formatQuantity(line.quantity), unit: line.item.unit, rate: formatMoney(line.rate) })}</Txt>
            ) : null}
          </View>
        ))}
      </Card>
      <Card>
        {nonZero(totals.discountTotal) ? <Row label={t('bills.discount')} value={formatMoney(totals.discountTotal)} /> : null}
        <Row label={t('bills.taxable')} value={formatMoney(totals.taxableTotal)} />
        {taxes.filter(([, amount]) => nonZero(amount)).map(([label, amount]) => (
          <Row key={label} label={label} value={formatMoney(amount)} />
        ))}
        {nonZero(totals.roundOff) ? <Row label={t('bills.roundOff')} value={formatMoney(totals.roundOff)} /> : null}
        {!isBill(document) && document.tcs ? <Row label={t('bills.tcs')} value={formatMoney(document.tcs.amount)} /> : null}
        <Row label={t('bills.total')} value={formatMoney(totals.grandTotal)} strong />
      </Card>
    </>
  );
}

export default function DocumentScreen() {
  const { t } = useT();
  const router = useRouter();
  const { colors } = useTheme();
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{ kind: string; id: string }>();
  const kind = isDocumentKind(params.kind) ? params.kind : 'bill';
  const { id } = params;
  const key = useWorkspaceKey();
  const { can } = useAccess();
  const [asking, setAsking] = useState(false);
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  const query = useQuery({ queryKey: [...key, 'document', kind, id], queryFn: ({ signal }) => getDocument(kind, id, signal) });
  const document = query.data;
  const review = useQuery({
    queryKey: [...key, 'review', 'status', id],
    queryFn: ({ signal }) => reviewStatus(document?.docType ?? '', id, signal),
    enabled: document?.status === 'draft',
  });
  const paid = useQuery({
    queryKey: [...key, 'document', kind, id, 'paid'],
    queryFn: async ({ signal }) => (document ? ((await settlementsOf(kind, [document], signal)).get(id) ?? null) : null),
    enabled: document?.status === 'posted',
  }).data;
  // Sent back: the reviewer said why, and that is what the person came to read.
  const returnedId = document?.status === 'draft' && document.review?.state === 'returned' ? document.review.itemId : null;
  const comments = useQuery({ queryKey: [...key, 'review', 'comments', returnedId], queryFn: ({ signal }) => listComments(returnedId ?? '', undefined, signal), enabled: returnedId !== null });
  const note = comments.data?.filter((c) => c.kind === 'rejection').at(-1);
  const refresh = () => queryClient.invalidateQueries({ queryKey: key });

  const failed = (error: unknown) => setMessage({ tone: 'danger', text: errorText(error) });
  const share = useMutation({
    mutationFn: async (file: { load: () => Promise<Uint8Array<ArrayBuffer>>; name: string; type: string }) => shareFile(await file.load(), file.name, file.type),
    onMutate: () => setMessage(null),
    onSuccess: (shared) => {
      if (!shared) setMessage({ tone: 'danger', text: t('bills.shareUnavailable') });
    },
    onError: failed,
  });
  const submit = useMutation({
    mutationFn: (d: Detail) => submitForReview({ documentType: d.docType, documentId: d.id, documentVersion: d.version }),
    onMutate: () => setMessage(null),
    onSuccess: () => setMessage({ tone: 'success', text: t('bills.submitted') }),
    onError: failed,
    onSettled: () => {
      setAsking(false);
      return refresh();
    },
  });

  const status = document ? shownStatus(document) : '';
  const statusLabel = paid ? enumText('settlementStatus', paid.status) : enumText(statusEnum(kind), status);
  const stillOpen = paid?.status === 'unpaid' || paid?.status === 'partly_paid';
  const canPrint = document && kind === 'invoice' && document.status === 'posted' && can('sales.print');
  const canSubmit = review.data?.capabilities.canSubmit === true && document?.status === 'draft';
  return (
    <Screen
      title={document ? (document.number ?? t('bills.draft')) : ''}
      onBack={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/bills'))}
      onRefresh={() => void refresh()}
      refreshing={query.isRefetching}
      footer={
        canPrint ? (
          <Button
            style={{ flex: 1 }}
            label={t('actions.sharePdf')}
            icon={<ShareIcon size={20} color={colors.primaryForeground} />}
            busy={share.isPending}
            onPress={() => share.mutate({ load: () => invoicePdf(id), name: `${document.number ?? 'invoice'}.pdf`, type: 'application/pdf' })}
          />
        ) : canSubmit ? (
          <Button style={{ flex: 1 }} label={t('bills.submit')} busy={submit.isPending} onPress={() => setAsking(true)} />
        ) : null
      }
    >
      {message ? <Notice tone={message.tone}>{message.text}</Notice> : null}
      {query.isPending ? (
        <Loading />
      ) : query.isError ? (
        <Failed error={query.error} onRetry={() => void query.refetch()} />
      ) : document ? (
        <>
          <Card>
            <Txt as="figure">{formatMoney(document.grandTotal)}</Txt>
            <Chip label={statusLabel} tone={paid ? settlementTone[paid.status] : statusTone(status)} />
            {stillOpen ? <Row label={t(kind === 'bill' ? 'bills.stillToPay' : 'bills.stillToCollect')} value={formatMoney(paid?.balance ?? '0')} strong /> : null}
          </Card>
          {note ? <Notice tone="warning" title={t('approvals.note')}>{note.body}</Notice> : null}
          {document.issues.blocking.map((issue, i) => (
            <Notice key={`b${i}`} tone="danger" title={t('approvals.blocked')}>{blockingText(issue.code, issue.params)}</Notice>
          ))}
          {document.issues.warnings.map((issue, i) => (
            <Notice key={`w${i}`} tone="warning" title={t('approvals.check')}>{warningText(issue.code, issue.params)}</Notice>
          ))}
          <Body document={document} />
          {isBill(document) && document.attachments.length > 0 ? (
            <>
              <Txt as="heading">{t('bills.files')}</Txt>
              {document.attachments.map((a) => (
                <ListRow key={a.id} title={a.fileName} caption={t('actions.openFile')} onPress={() => share.mutate({ load: () => billAttachment(id, a.id), name: a.fileName, type: a.contentType })} />
              ))}
            </>
          ) : null}
          <Sheet open={asking} title={t('bills.submitTitle')} busy={submit.isPending} onClose={() => setAsking(false)}>
            <Txt>{t('bills.submitBody', { number: document.number ?? t('bills.thisDocument') })}</Txt>
            <Row label={t('bills.total')} value={formatMoney(document.grandTotal)} strong />
            <Button label={t('bills.submit')} busy={submit.isPending} onPress={() => submit.mutate(document)} />
            <Button kind="plain" label={t('actions.cancel')} disabled={submit.isPending} onPress={() => setAsking(false)} />
          </Sheet>
        </>
      ) : (
        <Empty>{t('state.empty')}</Empty>
      )}
    </Screen>
  );
}
