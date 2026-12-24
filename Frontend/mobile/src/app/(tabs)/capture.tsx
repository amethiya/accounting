import type { ExpenseReceiptView } from '@books/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

import { listMyReceipts, uploadReceipt } from '../../shared/api/endpoints';
import { errorText, useT } from '../../shared/i18n';
import { formatDate } from '../../shared/lib/dates';
import { photoBody } from '../../shared/lib/files';
import { formatMoney } from '../../shared/lib/money';
import { useWorkspaceKey } from '../../shared/session/useAccess';
import { useTheme } from '../../shared/theme';
import { Button, CameraIcon, Card, Chip, Empty, Failed, ImageIcon, ListRow, Loading, Notice, Screen, Txt } from '../../shared/ui';
import type { Tone } from '../../shared/ui';

/** Small enough to upload on a phone signal and under the server's 10 MB limit, sharp enough to read. `Compatible` turns iPhone HEIC into JPEG. */
const PHOTO: ImagePicker.ImagePickerOptions = {
  mediaTypes: ['images'],
  quality: 0.7,
  preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
};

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
  const key = useWorkspaceKey();
  const queryClient = useQueryClient();
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const receipts = useQuery({
    queryKey: [...key, 'receipts'],
    queryFn: ({ signal }) => listMyReceipts(signal),
    refetchInterval: (q) => (q.state.data?.data.some(isReading) ? 5_000 : false),
  });

  const { mutate: send, isPending: sending } = useMutation({
    mutationFn: (photo: ImagePicker.ImagePickerAsset) => uploadReceipt(photoBody(photo)),
    onMutate: () => setMessage(null),
    onSuccess: () => setMessage({ tone: 'success', text: t('capture.uploaded') }),
    onError: (error) => setMessage({ tone: 'danger', text: errorText(error) }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: [...key, 'receipts'] }),
  });

  // Android may close the app while the camera is open; the photo is handed over when it starts again.
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    void ImagePicker.getPendingResultAsync().then((pending) => {
      const photo = pending && 'assets' in pending ? pending.assets?.[0] : undefined;
      if (photo) send(photo);
    });
  }, [send]);

  async function pick(from: 'camera' | 'gallery') {
    setMessage(null);
    try {
      if (from === 'camera' && !(await ImagePicker.requestCameraPermissionsAsync()).granted) {
        setMessage({ tone: 'danger', text: t('capture.cameraDenied') });
        return;
      }
      const result = await (from === 'camera' ? ImagePicker.launchCameraAsync(PHOTO) : ImagePicker.launchImageLibraryAsync(PHOTO));
      const photo = result.assets?.[0];
      if (photo) send(photo);
    } catch (error) {
      setMessage({ tone: 'danger', text: errorText(error) });
    }
  }

  const rows = receipts.data?.data ?? [];
  return (
    <Screen inTabs title={t('capture.title')} onRefresh={() => void receipts.refetch()} refreshing={receipts.isRefetching && !rows.some(isReading)}>
      <Card style={{ gap: 12 }}>
        <Txt>{t('capture.body')}</Txt>
        <Button label={sending ? t('capture.uploading') : t('capture.camera')} busy={sending} icon={<CameraIcon size={20} color={colors.primaryForeground} />} onPress={() => void pick('camera')} />
        <Button kind="secondary" label={t('capture.gallery')} disabled={sending} icon={<ImageIcon size={20} color={colors.text} />} onPress={() => void pick('gallery')} />
      </Card>
      {message ? <Notice tone={message.tone}>{message.text}</Notice> : null}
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
