import { File, Paths } from 'expo-file-system';
import type { ImagePickerAsset } from 'expo-image-picker';
import * as Sharing from 'expo-sharing';

const safeName = (name: string): string => name.replace(/[^\p{L}\p{N}._-]+/gu, '-');

/** Saves a file from the server in the app's cache and opens the phone's share sheet (WhatsApp, email, print). False when the phone has none. */
export async function shareFile(bytes: Uint8Array<ArrayBuffer>, name: string, mimeType: string): Promise<boolean> {
  if (!(await Sharing.isAvailableAsync())) return false;
  const file = new File(Paths.cache, safeName(name));
  file.create({ overwrite: true });
  await file.write(bytes);
  await Sharing.shareAsync(file.uri, { mimeType, dialogTitle: name });
  return true;
}

export function photoBody(photo: ImagePickerAsset): FormData {
  const body = new FormData();
  body.append('file', new File(photo.uri) as unknown as Blob);
  return body;
}
