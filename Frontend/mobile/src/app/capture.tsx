import type { ExpenseReceiptView } from '@books/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';

import { sendOrKeep } from '../features/outbox/outbox';
import { WaitingToSend } from '../features/outbox/WaitingToSend';
import { listMyReceipts } from '../shared/api/endpoints';
import { errorText, useT } from '../shared/i18n';
import { lostPhotos, PHOTO, takePhoto } from '../shared/lib/camera';
import { formatDate } from '../shared/lib/dates';
import { sizeOf } from '../shared/lib/files';
import { formatMoney } from '../shared/lib/money';
import { useSession } from '../shared/session/store';
import { useWorkspaceKey } from '../shared/session/useAccess';
import { useTheme } from '../shared/theme';
import { Button, CameraIcon, Card, Chip, Empty, Failed, ImageIcon, ListRow, Loading, Notice, Screen, Txt } from '../shared/ui';
import type { Tone } from '../shared/ui';

const TONES: Record<ExpenseReceiptView['status'], Tone> = { queued: 'info', processing: 'info', extracted: 'success', failed: 'warning' };
const isReading = (r: ExpenseReceiptView) => r.status === 'queued' || r.status === 'processing';

function ReceiptRow({ receipt }: { receipt: ExpenseReceiptView }) {
  const { t } = useT();
  const read = receipt.extraction;
  return (
    <ListRow
      title={read?.vendorName ?? receipt.fileName}
      {...(read ? { amount: read.total ? formatMoney(read.total) : t('capture.noTotal') } : {})}
      caption={formatDate(receipt.createdAt)}
      chips={receipt.expense ? <Chip tone="success" label={t('capture.status.linked')} /> : <Chip tone={TONES[receipt.status]} label={t(`capture.status.${receipt.status}`)} />}
    />
  );
}

export default function Capture() {
  const { t } = useT();
  const { colors } = useTheme();
  const router = useRouter();
  const key = useWorkspaceKey();
  const queryClient = useQueryClient();
  const companyId = useSession((s) => s.workspace?.id ?? '');
  const [message, setMessage] = useState<{ tone: 'success' | 'danger' | 'info'; text: string } | null>(null);
  const receipts = useQuery({
    queryKey: [...key, 'receipts'],
    queryFn: ({ signal }) => listMyReceipts(signal),
    refetchInterval: (q) => (q.state.data?.data.some(isReading) ? 5_000 : false),
  });

  const { mutate: send, isPending: sending } = useMutation({
    mutationFn: (photo: ImagePicker.ImagePickerAsset) =>
      sendOrKeep({ kind: 'receipt', companyId, fields: {}, files: [{ uri: photo.uri, name: photo.fileName ?? photo.uri.split('/').at(-1) ?? 'bill.jpg', size: photo.fileSize ?? sizeOf(photo.uri) }] }),
    onMutate: () => setMessage(null),
    onSuccess: (answer) => setMessage(answer ? { tone: 'success', text: t('capture.uploaded') } : { tone: 'info', text: t('outbox.kept') }),
    onError: (error) => setMessage({ tone: 'danger', text: errorText(error) }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: [...key, 'receipts'] }),
  });

  useEffect(() => {
    void lostPhotos('capture').then(([photo]) => (photo ? send(photo) : undefined));
  }, [send]);

  async function pick(from: 'camera' | 'gallery') {
    setMessage(null);
    try {
      const photos = from === 'camera' ? await takePhoto('capture') : ((await ImagePicker.launchImageLibraryAsync(PHOTO)).assets ?? []);
      if (!photos) return setMessage({ tone: 'danger', text: t('capture.cameraDenied') });
      const photo = photos[0];
      if (photo) send(photo);
    } catch (error) {
      setMessage({ tone: 'danger', text: errorText(error) });
    }
  }

  const rows = receipts.data?.data ?? [];
  return (
    <Screen title={t('capture.title')} onBack={() => router.back()} onRefresh={() => void receipts.refetch()} refreshing={receipts.isRefetching && !rows.some(isReading)}>
      <Card style={{ gap: 12 }}>
        <Txt>{t('capture.body')}</Txt>
        <Button label={sending ? t('capture.uploading') : t('capture.camera')} busy={sending} icon={<CameraIcon size={20} color={colors.primaryForeground} />} onPress={() => void pick('camera')} />
        <Button kind="secondary" label={t('capture.gallery')} disabled={sending} icon={<ImageIcon size={20} color={colors.text} />} onPress={() => void pick('gallery')} />
      </Card>
      {message ? <Notice tone={message.tone}>{message.text}</Notice> : null}
      <WaitingToSend kind="receipt" />
      <Txt as="heading">{t('capture.mine')}</Txt>
      {receipts.isPending ? (
        <Loading />
      ) : receipts.isError ? (
        <Failed error={receipts.error} onRetry={() => void receipts.refetch()} />
      ) : rows.length === 0 ? (
        <Empty>{t('capture.none')}</Empty>
      ) : (
        rows.map((r) => <ReceiptRow key={r.id} receipt={r} />)
      )}
    </Screen>
  );
}
