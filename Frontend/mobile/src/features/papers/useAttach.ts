import { PORTAL_FILES_PER_UPLOAD, PORTAL_UPLOAD_TYPES } from '@books/shared';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { useCallback, useEffect, useState } from 'react';

import { errorText, useT } from '../../shared/i18n';
import { lostPhotos, PHOTO, takePhoto } from '../../shared/lib/camera';
import type { Screen } from '../../shared/lib/camera';
import { formatDate, toIsoDate } from '../../shared/lib/dates';
import { sizeOf } from '../../shared/lib/files';
import type { PickedFile } from '../../shared/lib/files';

/** Photos have no name a person would know, so they are called by the day and a number. */
const asFiles = (photos: readonly ImagePicker.ImagePickerAsset[], already: number): PickedFile[] =>
  photos.map((p, i) => ({
    uri: p.uri,
    name: `Photo ${formatDate(toIsoDate(new Date()))} ${already + i + 1}.${p.mimeType === 'image/png' ? 'png' : 'jpg'}`,
    size: p.fileSize ?? sizeOf(p.uri),
  }));

export type From = 'camera' | 'gallery' | 'file';

/** The photos and files a person collects before sending them. */
export function useAttach(screen: Screen, onProblem: (problem: string | null) => void) {
  const { t } = useT();
  const [files, setFiles] = useState<PickedFile[]>([]);
  const addPhotos = useCallback((photos: readonly ImagePicker.ImagePickerAsset[]) => setFiles((now) => [...now, ...asFiles(photos, now.length)]), []);
  useEffect(() => {
    void lostPhotos(screen).then(addPhotos);
  }, [screen, addPhotos]);

  async function add(from: From) {
    onProblem(null);
    try {
      if (from === 'camera') {
        const photos = await takePhoto(screen);
        if (!photos) return onProblem(t('capture.cameraDenied'));
        addPhotos(photos);
      } else if (from === 'gallery') {
        const result = await ImagePicker.launchImageLibraryAsync({ ...PHOTO, allowsMultipleSelection: true, selectionLimit: PORTAL_FILES_PER_UPLOAD });
        addPhotos(result.assets ?? []);
      } else {
        const result = await DocumentPicker.getDocumentAsync({ multiple: true, type: [...PORTAL_UPLOAD_TYPES.mimeTypes], copyToCacheDirectory: true });
        const picked = (result.assets ?? []).map((a) => ({ uri: a.uri, name: a.name, size: a.size ?? sizeOf(a.uri) }));
        setFiles((now) => [...now, ...picked]);
      }
    } catch (error) {
      onProblem(errorText(error));
    }
  }
  return { files, add, takeOut: (at: number) => setFiles((now) => now.filter((_, i) => i !== at)), clear: () => setFiles([]) };
}
