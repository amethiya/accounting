import { PORTAL_FILES_PER_UPLOAD } from '@books/shared';
import { View } from 'react-native';

import { MAX_MB } from './papers';
import type { From } from './useAttach';
import { useT } from '../../shared/i18n';
import type { PickedFile } from '../../shared/lib/files';
import { useTheme } from '../../shared/theme';
import { Button, CameraIcon, Card, FileIcon, ImageIcon, Txt } from '../../shared/ui';

export function Attach({ files, add, takeOut, disabled }: { files: readonly PickedFile[]; add: (from: From) => Promise<void>; takeOut: (at: number) => void; disabled: boolean }) {
  const { t } = useT();
  const { colors } = useTheme();
  return (
    <>
      <View style={{ gap: 12 }}>
        <Button kind="secondary" label={t('send.camera')} disabled={disabled} icon={<CameraIcon size={20} color={colors.text} />} onPress={() => void add('camera')} />
        <Button kind="secondary" label={t('send.gallery')} disabled={disabled} icon={<ImageIcon size={20} color={colors.text} />} onPress={() => void add('gallery')} />
        <Button kind="secondary" label={t('send.file')} disabled={disabled} icon={<FileIcon size={20} color={colors.text} />} onPress={() => void add('file')} />
        <Txt as="small" color="textMuted">{t('send.limits', { max: MAX_MB, count: PORTAL_FILES_PER_UPLOAD })}</Txt>
      </View>
      {files.length > 0 ? (
        <Card>
          <Txt as="heading">{t('send.files')}</Txt>
          {files.map((f, i) => (
            <View key={`${i}-${f.uri}`} style={{ gap: 4 }}>
              <Txt numberOfLines={2}>{f.name}</Txt>
              <Button kind="plain" style={{ alignSelf: 'flex-start', paddingHorizontal: 0 }} label={t('send.takeOut', { name: f.name })} disabled={disabled} onPress={() => takeOut(i)} />
            </View>
          ))}
        </Card>
      ) : null}
    </>
  );
}
