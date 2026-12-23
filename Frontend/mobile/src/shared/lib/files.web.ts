import type { ImagePickerAsset } from 'expo-image-picker';

/** Browser preview of `files.ts`: opens the file in a new tab. */
export function shareFile(bytes: Uint8Array<ArrayBuffer>, _name: string, mimeType: string): Promise<boolean> {
  window.open(URL.createObjectURL(new Blob([bytes], { type: mimeType })), '_blank');
  return Promise.resolve(true);
}

export function photoBody(photo: ImagePickerAsset): FormData {
  const body = new FormData();
  if (photo.file) body.append('file', photo.file, photo.fileName ?? 'bill.jpg');
  return body;
}
