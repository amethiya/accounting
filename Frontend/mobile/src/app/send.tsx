import { portalPeriod, PORTAL_FILES_PER_UPLOAD, PORTAL_NOTE_MAX, portalUploadKind, PORTAL_UPLOAD_KINDS, PORTAL_UPLOAD_TYPES } from '@books/shared';
import type { PortalUploadKind } from '@books/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';

import { periodText } from '../features/alerts/sentence';
import { lastMonths, MAX_MB, problemWith } from '../features/papers/papers';
import { paperMonths, sendPapers } from '../shared/api/endpoints';
import { errorText, useT } from '../shared/i18n';
import { lostPhotos, PHOTO, takePhoto } from '../shared/lib/camera';
import { formatDate, toIsoDate } from '../shared/lib/dates';
import { papersBody, sizeOf } from '../shared/lib/files';
import type { PickedFile } from '../shared/lib/files';
import { useWorkspaceKey } from '../shared/session/useAccess';
import { useBack } from '../shared/session/useBack';
import { useTheme } from '../shared/theme';
import { Button, CameraIcon, Card, Choices, Field, FileIcon, ImageIcon, Notice, Screen, Txt } from '../shared/ui';

/** Photos have no name a person would know, so they are called by the day and a number. */
const asFiles = (photos: readonly ImagePicker.ImagePickerAsset[], already: number): PickedFile[] =>
  photos.map((p, i) => ({
    uri: p.uri,
    name: `Photo ${formatDate(toIsoDate(new Date()))} ${already + i + 1}.${p.mimeType === 'image/png' ? 'png' : 'jpg'}`,
    mimeType: p.mimeType ?? 'image/jpeg',
    size: p.fileSize ?? sizeOf(p.uri),
  }));

const SHOWN_MONTHS = 3;

export default function Send() {
  const { t, language } = useT();
  const { colors } = useTheme();
  const back = useBack('/(tabs)/papers');
  const key = useWorkspaceKey();
  const queryClient = useQueryClient();
  const asked = useLocalSearchParams<{ kind?: string; month?: string }>();
  const [kind, setKind] = useState<PortalUploadKind | null>(portalUploadKind.safeParse(asked.kind).data ?? null);
  const [months, setMonths] = useState(() => {
    const shown = lastMonths(SHOWN_MONTHS);
    const month = portalPeriod.safeParse(asked.month).data;
    return month && !shown.includes(month) ? [...shown, month] : shown;
  });
  const [month, setMonth] = useState(() => portalPeriod.safeParse(asked.month).data ?? months[0] ?? '');
  const [note, setNote] = useState('');
  const [files, setFiles] = useState<PickedFile[]>([]);
  const [problem, setProblem] = useState<string | null>(null);

  const accountant = useQuery({ queryKey: [...key, 'paperMonths'], queryFn: ({ signal }) => paperMonths(signal) }).data?.accountant;
  const send = useMutation({
    mutationFn: async (chosen: PortalUploadKind) => sendPapers(await papersBody({ kind: chosen, period: month, ...(note.trim() ? { note: note.trim() } : {}) }, files)),
    onMutate: () => setProblem(null),
    onSuccess: () => {
      setFiles([]);
      setNote('');
    },
    onError: (error) => setProblem(errorText(error)),
    onSettled: () => Promise.all([queryClient.invalidateQueries({ queryKey: [...key, 'papers'] }), queryClient.invalidateQueries({ queryKey: [...key, 'paperMonths'] })]),
  });

  const addPhotos = useCallback((photos: readonly ImagePicker.ImagePickerAsset[]) => setFiles((now) => [...now, ...asFiles(photos, now.length)]), []);
  useEffect(() => {
    void lostPhotos('send').then(addPhotos);
  }, [addPhotos]);

  async function add(from: 'camera' | 'gallery' | 'file') {
    setProblem(null);
    try {
      if (from === 'camera') {
        const photos = await takePhoto('send');
        if (!photos) return setProblem(t('capture.cameraDenied'));
        addPhotos(photos);
      } else if (from === 'gallery') {
        const result = await ImagePicker.launchImageLibraryAsync({ ...PHOTO, allowsMultipleSelection: true, selectionLimit: PORTAL_FILES_PER_UPLOAD });
        addPhotos(result.assets ?? []);
      } else {
        const result = await DocumentPicker.getDocumentAsync({ multiple: true, type: [...PORTAL_UPLOAD_TYPES.mimeTypes], copyToCacheDirectory: true });
        const picked = (result.assets ?? []).map((a) => ({ uri: a.uri, name: a.name, mimeType: a.mimeType ?? '', size: a.size ?? sizeOf(a.uri) }));
        setFiles((now) => [...now, ...picked]);
      }
    } catch (error) {
      setProblem(errorText(error));
    }
  }

  function submit() {
    if (!kind) return setProblem(t('send.kindMissing'));
    const wrong = problemWith(files);
    if (wrong) return setProblem(t(wrong.key, wrong.params));
    send.mutate(kind);
  }

  const result = send.data;
  if (result) {
    return (
      <Screen title={t('send.title')} onBack={back}>
        {result.files.length > 0 ? <Notice tone="success">{t('send.done', { count: result.files.length })}</Notice> : null}
        {result.duplicates.length > 0 ? <Notice tone="info">{result.files.length > 0 ? t('send.duplicates', { count: result.duplicates.length }) : t('send.allDuplicates')}</Notice> : null}
        <Button label={t('send.more')} onPress={() => send.reset()} />
        <Button kind="secondary" label={t('actions.back')} onPress={back} />
      </Screen>
    );
  }
  return (
    <Screen
      title={t('send.title')}
      subtitle={accountant ? t('send.goesTo', { accountant }) : t('send.kept')}
      onBack={back}
      footer={<Button style={{ flex: 1 }} label={files.length > 0 ? t('send.submit', { count: files.length }) : t('send.title')} busy={send.isPending} onPress={submit} />}
    >
      {problem ? <Notice tone="danger">{problem}</Notice> : null}
      <Choices label={t('send.kindLabel')} value={kind} onChange={setKind} options={PORTAL_UPLOAD_KINDS.map((k) => ({ key: k, label: t(`papers.kind.${k}`) }))} />
      <Choices label={t('send.monthLabel')} value={month} onChange={setMonth} options={months.map((m) => ({ key: m, label: periodText(m, language) }))} />
      {months.length < 12 ? <Button kind="plain" label={t('send.earlier')} onPress={() => setMonths([...new Set([...lastMonths(12), month])])} /> : null}
      <View style={{ gap: 12 }}>
        <Button kind="secondary" label={t('send.camera')} disabled={send.isPending} icon={<CameraIcon size={20} color={colors.text} />} onPress={() => void add('camera')} />
        <Button kind="secondary" label={t('send.gallery')} disabled={send.isPending} icon={<ImageIcon size={20} color={colors.text} />} onPress={() => void add('gallery')} />
        <Button kind="secondary" label={t('send.file')} disabled={send.isPending} icon={<FileIcon size={20} color={colors.text} />} onPress={() => void add('file')} />
        <Txt as="small" color="textMuted">{t('send.limits', { max: MAX_MB, count: PORTAL_FILES_PER_UPLOAD })}</Txt>
      </View>
      {files.length > 0 ? (
        <Card>
          <Txt as="heading">{t('send.files')}</Txt>
          {files.map((f, i) => (
            <View key={`${i}-${f.uri}`} style={{ gap: 4 }}>
              <Txt numberOfLines={2}>{f.name}</Txt>
              <Button kind="plain" style={{ alignSelf: 'flex-start', paddingHorizontal: 0 }} label={t('send.takeOut', { name: f.name })} disabled={send.isPending} onPress={() => setFiles(files.filter((_, at) => at !== i))} />
            </View>
          ))}
        </Card>
      ) : null}
      <Field label={t('send.noteLabel')} hint={t('send.noteHint')} value={note} onChangeText={setNote} maxLength={PORTAL_NOTE_MAX} multiline />
    </Screen>
  );
}
