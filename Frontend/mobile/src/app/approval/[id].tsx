import type { ReviewItemDetailView, ReviewSnapshot, VoucherPreview } from '@books/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import { StateChip } from '../../features/approvals/ApprovalRow';
import { ApiError } from '../../shared/api/client';
import { approveItem, getCompany, getReviewItem, listComments, returnItem, startReview } from '../../shared/api/endpoints';
import { blockingText, enumText, errorText, snapshotLabel, useT, warningText } from '../../shared/i18n';
import { formatDate } from '../../shared/lib/dates';
import { formatMoney } from '../../shared/lib/money';
import { cellText } from '../../shared/lib/snapshot';
import { useSession } from '../../shared/session/store';
import { useWorkspaceKey } from '../../shared/session/useAccess';
import { Button, Card, Failed, Field, Loading, Notice, Row, Screen, Sheet, Txt } from '../../shared/ui';

const hasValue = (amount: string) => /[1-9]/.test(amount);
/** A journal line has a debit or a credit, never both, so the empty side is left out. The same goes for a tax that does not apply. */
const isNothing = (kind: string, value: string | null | undefined) => kind === 'money' && !!value && !hasValue(value);

/** The document as it was sent for approval. Each table row becomes a small card, since a phone has no room for columns. */
function Snapshot({ snapshot, documentType }: { snapshot: ReviewSnapshot; documentType: string }) {
  const { t } = useT();
  const fields = snapshot.fields.map((f) => ({ ...f, text: cellText(f.kind, f.key, f, documentType) })).filter((f) => f.text);
  return (
    <>
      {fields.length > 0 ? (
        <Card>
          <Txt as="heading">{t('approvals.details')}</Txt>
          {fields.map((f) => (
            <Row key={f.key} label={snapshotLabel(f.labelKey)} value={f.text} />
          ))}
        </Card>
      ) : null}
      {snapshot.tables.map((table) =>
        table.rows.length > 0 ? (
          <Card key={table.key}>
            <Txt as="heading">{snapshotLabel(table.labelKey)}</Txt>
            {table.rows.map((row, index) => {
              const cells = table.columns.map((c) => ({ ...c, text: cellText(c.kind, c.key, row.cells[c.key], documentType) })).filter((c) => c.text && !isNothing(c.kind, row.cells[c.key]?.value));
              const [first, ...rest] = cells;
              return first ? (
                <View key={row.key} style={{ paddingTop: index > 0 ? 12 : 0 }}>
                  <Txt style={{ fontWeight: '600' }}>{first.text}</Txt>
                  {rest.map((c) => (
                    <Row key={c.key} label={snapshotLabel(c.labelKey)} value={c.text} />
                  ))}
                </View>
              ) : null;
            })}
          </Card>
        ) : null,
      )}
      {snapshot.totals.length > 0 ? (
        <Card>
          {snapshot.totals.filter((total, i, all) => hasValue(total.value) || i === all.length - 1).map((total, i, all) => (
            <Row key={total.key} label={snapshotLabel(total.labelKey)} value={formatMoney(total.value)} strong={i === all.length - 1} />
          ))}
        </Card>
      ) : null}
    </>
  );
}

function BooksEffect({ preview }: { preview: VoucherPreview }) {
  const { t } = useT();
  return (
    <Card>
      <Txt as="heading">{t('approvals.willPost')}</Txt>
      {preview.lines.map((line, i) => (
        <Row key={`${line.ledgerId}-${i}`} label={line.ledgerName} value={hasValue(line.debit) ? `${formatMoney(line.debit)} ${t('approvals.debit')}` : `${formatMoney(line.credit)} ${t('approvals.credit')}`} />
      ))}
    </Card>
  );
}

function Issues({ detail }: { detail: ReviewItemDetailView }) {
  const { t } = useT();
  return (
    <>
      {detail.validation?.blocking.map((issue, i) => (
        <Notice key={`b${i}`} tone="danger" title={t('approvals.blocked')}>{blockingText(issue.reason, issue.params)}</Notice>
      ))}
      {detail.validation?.warnings.map((issue, i) => (
        <Notice key={`w${i}`} tone="warning" title={t('approvals.check')}>{warningText(issue.reason, issue.params)}</Notice>
      ))}
    </>
  );
}

export default function ApprovalScreen() {
  const { t } = useT();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { id, companyId } = useLocalSearchParams<{ id: string; companyId?: string }>();
  const key = useWorkspaceKey();
  const workspaceName = useSession((s) => s.workspace?.name ?? '');
  const [sheet, setSheet] = useState<'approve' | 'return' | null>(null);
  const [comment, setComment] = useState('');
  const [commentError, setCommentError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  const detail = useQuery({ queryKey: [...key, 'review', 'item', id], queryFn: ({ signal }) => getReviewItem(id, companyId, signal) });
  const item = detail.data?.item;
  // From a firm's list the books belong to a client, so ask whose they are rather than trust the link.
  const client = useQuery({ queryKey: [...key, 'company', companyId], queryFn: ({ signal }) => getCompany(companyId ?? '', signal), enabled: !!companyId });
  const clientName = companyId ? client.data?.name : workspaceName;
  const comments = useQuery({ queryKey: [...key, 'review', 'comments', id], queryFn: ({ signal }) => listComments(id, companyId, signal), enabled: item?.state === 'returned' });
  const note = comments.data?.filter((c) => c.kind === 'rejection').at(-1);
  const refresh = () => queryClient.invalidateQueries({ queryKey: [...key, 'review'] });

  // Tells the sender their document is being looked at, once, as opening it on the web does.
  const { mutate: markStarted } = useMutation({ mutationFn: () => startReview(id, companyId), onSuccess: refresh });
  const started = useRef(false);
  const canOpen = detail.data?.capabilities.canOpen ?? false;
  useEffect(() => {
    if (!canOpen || started.current) return;
    started.current = true;
    markStarted();
  }, [canOpen, markStarted]);

  const failed = async (error: unknown) => {
    // Without a reply we cannot know whether it went through, so show the true state and never resend by ourselves.
    const unsure = error instanceof ApiError && error.status === 0;
    setFailure(`${errorText(error)} ${t(unsure ? 'approvals.unsure' : 'approvals.failedRefreshed')}`);
    setSheet(null);
    await refresh();
  };
  const approve = useMutation({
    mutationFn: (version: number) => approveItem(id, version, companyId),
    onMutate: () => setFailure(null),
    onSuccess: async (result) => {
      const number = result.voucher?.number ?? result.item.documentNumber;
      setDone(number ? t('approvals.approvedNumber', { number }) : t('approvals.approved'));
      setSheet(null);
      await queryClient.invalidateQueries({ queryKey: key });
    },
    onError: failed,
  });
  const sendBack = useMutation({
    mutationFn: (input: { version: number; comment: string }) => returnItem(id, input.version, input.comment, companyId),
    onMutate: () => setFailure(null),
    onSuccess: async () => {
      setDone(t('approvals.returned'));
      setSheet(null);
      await queryClient.invalidateQueries({ queryKey: key });
    },
    onError: failed,
  });

  const can = detail.data?.capabilities;
  const blocked = (detail.data?.validation?.blocking.length ?? 0) > 0;
  const busy = approve.isPending || sendBack.isPending;
  const type = item ? enumText('reviewDocumentType', item.documentType) : '';
  const submitReturn = () => {
    if (!item) return;
    if (!comment.trim()) return setCommentError(t('approvals.returnRequired'));
    setCommentError(null);
    sendBack.mutate({ version: item.version, comment: comment.trim() });
  };

  return (
    <Screen
      title={item ? (item.counterpartyName ?? item.description ?? type) : ''}
      {...(clientName ? { subtitle: clientName } : {})}
      onBack={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/approvals'))}
      footer={
        item && can && (can.canApprove || can.canReject) && !done ? (
          <>
            {can.canReject ? <Button style={{ flex: 1 }} kind="secondary" label={t('approvals.return')} disabled={busy} onPress={() => setSheet('return')} /> : null}
            {can.canApprove ? <Button style={{ flex: 1 }} label={t('approvals.approve')} disabled={busy || blocked || !clientName} onPress={() => setSheet('approve')} /> : null}
          </>
        ) : null
      }
    >
      {done ? <Notice tone="success">{done}</Notice> : null}
      {failure ? <Notice tone="danger">{failure}</Notice> : null}
      {detail.isPending ? (
        <Loading />
      ) : detail.isError ? (
        <Failed error={detail.error} onRetry={() => void detail.refetch()} />
      ) : item ? (
        <>
          <Card>
            <Txt as="small" color="textMuted">{`${type} · ${formatDate(item.documentDate)}`}</Txt>
            {hasValue(item.amount) ? <Txt as="figure">{formatMoney(item.amount)}</Txt> : null}
            <StateChip state={item.state} />
            <Txt as="small" color="textMuted">{t('approvals.from', { name: item.submittedBy.name })}</Txt>
          </Card>
          {note ? <Notice tone="warning" title={t('approvals.note')}>{note.body}</Notice> : null}
          <Issues detail={detail.data} />
          {detail.data.snapshot ? <Snapshot snapshot={detail.data.snapshot} documentType={item.documentType} /> : null}
          {detail.data.voucherPreview ? <BooksEffect preview={detail.data.voucherPreview} /> : null}
        </>
      ) : null}

      {item ? (
        <>
          <Sheet open={sheet === 'approve'} title={t('approvals.approveTitle')} busy={busy} onClose={() => setSheet(null)}>
            <Txt>{t('approvals.approveBody', { client: clientName ?? '' })}</Txt>
            <View>
              <Row label={type} value={item.counterpartyName ?? item.description ?? ''} />
              {hasValue(item.amount) ? <Row label={t('bills.total')} value={formatMoney(item.amount)} strong /> : null}
            </View>
            <Button label={t('approvals.approveConfirm')} busy={approve.isPending} onPress={() => approve.mutate(item.version)} />
            <Button kind="plain" label={t('actions.cancel')} disabled={busy} onPress={() => setSheet(null)} />
          </Sheet>
          <Sheet open={sheet === 'return'} title={t('approvals.returnTitle')} busy={busy} onClose={() => setSheet(null)}>
            <Field label={t('approvals.returnLabel')} hint={t('approvals.returnHint', { name: item.submittedBy.name })} error={commentError} value={comment} onChangeText={setComment} multiline maxLength={2000} />
            <Button label={t('approvals.return')} busy={sendBack.isPending} onPress={submitReturn} />
            <Button kind="plain" label={t('actions.cancel')} disabled={busy} onPress={() => setSheet(null)} />
          </Sheet>
        </>
      ) : null}
    </Screen>
  );
}
