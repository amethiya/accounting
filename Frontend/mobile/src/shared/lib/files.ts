import { Directory, File, Paths } from 'expo-file-system';
import type { ImagePickerAsset } from 'expo-image-picker';
import * as IntentLauncher from 'expo-intent-launcher';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

const safeName = (name: string): string => name.replace(/[^\p{L}\p{N}._ -]+/gu, '-');

/** Everything the app saves for a moment sits in one folder, so signing out can empty it. */
function folder(...path: string[]): Directory {
  const dir = new Directory(Paths.cache, 'bookserp', ...path);
  dir.create({ intermediates: true, idempotent: true });
  return dir;
}

async function save(bytes: Uint8Array<ArrayBuffer>, name: string): Promise<File> {
  const file = new File(folder(), safeName(name));
  file.create({ overwrite: true });
  await file.write(bytes);
  return file;
}

async function share(file: File, name: string, mimeType: string): Promise<boolean> {
  if (!(await Sharing.isAvailableAsync())) return false;
  await Sharing.shareAsync(file.uri, { mimeType, dialogTitle: name });
  return true;
}

/** Opens the phone's share sheet (WhatsApp, email, print) with a file from the server. False when the phone has none. */
export const shareFile = async (bytes: Uint8Array<ArrayBuffer>, name: string, mimeType: string): Promise<boolean> => share(await save(bytes, name), name, mimeType);

/** Opens a file in the app that reads its kind. An iPhone shows it from the share sheet, and so does an Android phone without such an app. */
export async function openFile(bytes: Uint8Array<ArrayBuffer>, name: string, mimeType: string): Promise<boolean> {
  const file = await save(bytes, name);
  if (Platform.OS === 'android') {
    try {
      const READ = 1;
      await IntentLauncher.startActivityAsync('android.intent.action.VIEW', { data: file.contentUri, type: mimeType, flags: READ });
      return true;
    } catch {
      // No app on this phone opens it.
    }
  }
  return share(file, name, mimeType);
}

/** Keeps a picture for a moment and gives its address, so it can be shown on the screen. */
export const keepForViewing = async (bytes: Uint8Array<ArrayBuffer>, name: string): Promise<string> => (await save(bytes, name)).uri;

export function photoBody(photo: ImagePickerAsset): FormData {
  const body = new FormData();
  body.append('file', new File(photo.uri) as unknown as Blob);
  return body;
}

export interface PickedFile {
  uri: string;
  name: string;
  mimeType: string;
  size: number;
}

/** Cameras and pickers do not always say how large a file is. */
export const sizeOf = (uri: string): number => new File(uri).size;

/**
 * The server reads the fields first and then streams each file, so the order matters. Pickers rename files to a random
 * code, so each is copied under the name the person knows.
 */
export async function papersBody(fields: Record<string, string>, files: readonly PickedFile[]): Promise<FormData> {
  const body = new FormData();
  for (const [name, value] of Object.entries(fields)) body.append(name, value);
  for (const [i, picked] of files.entries()) {
    const named = new File(folder('send', String(i)), safeName(picked.name));
    await new File(picked.uri).copy(named, { overwrite: true });
    body.append('file', named as unknown as Blob);
  }
  return body;
}

/** Copies of papers and reports do not stay behind on a phone that signed out. */
export function clearFiles(): void {
  try {
    const dir = new Directory(Paths.cache, 'bookserp');
    if (dir.exists) dir.delete();
  } catch {
    // Still in use; the phone empties its cache by itself.
  }
}
