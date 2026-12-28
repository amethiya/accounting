import { Directory, File, Paths } from 'expo-file-system';
import * as IntentLauncher from 'expo-intent-launcher';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

const safeName = (name: string): string => name.replace(/[^\p{L}\p{N}._ -]+/gu, '-');

/** Everything the app saves for a moment sits in one folder, so signing out can empty it. */
function folder(): Directory {
  const dir = new Directory(Paths.cache, 'bookserp');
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

export interface PickedFile {
  uri: string;
  name: string;
  size: number;
}

/** Cameras and pickers do not always say how large a file is. */
export const sizeOf = (uri: string): number => new File(uri).size;

/**
 * The server reads the fields first and then streams each file, so the order matters. Pickers rename files to a random
 * code, so each part carries the name the person knows. The server looks at the contents to tell what a file is: the type
 * is left open, because Android cannot name it for a file with a space in its name.
 */
export function papersBody(fields: Record<string, string>, files: readonly PickedFile[]): Promise<FormData> {
  const body = new FormData();
  for (const [name, value] of Object.entries(fields)) body.append(name, value);
  for (const { uri, name } of files) body.append('file', { name, type: 'application/octet-stream', bytes: () => new File(uri).bytes() } as unknown as Blob);
  return Promise.resolve(body);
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

/** Files that wait for the internet. Unlike the cache above, the phone never empties this folder by itself, and no other app can read it. */
const outbox = (...parts: string[]): Directory => new Directory(Paths.document, 'outbox', ...parts);
const outboxList = (): File => new File(outbox(), 'list.json');

/** Copies the files, because the camera's own copies may be gone by the time there is a signal. */
export function keepForSending(id: string, files: readonly PickedFile[]): PickedFile[] {
  const dir = outbox(id);
  dir.create({ intermediates: true, idempotent: true });
  return files.map((f, i) => {
    const kept = new File(dir, `${i}${/\.[a-z0-9]+$/i.exec(f.name)?.[0] ?? ''}`);
    new File(f.uri).copySync(kept, { overwrite: true });
    return { ...f, uri: kept.uri };
  });
}

/** Where a kept file is today. An iPhone moves the app's folder with every update, so a saved address can be out of date. */
export const keptAddress = (id: string, uri: string): string => new File(outbox(id), uri.split('/').at(-1) ?? '').uri;

export function dropKept(id: string): void {
  const dir = outbox(id);
  if (dir.exists) dir.delete();
}

export function readKeptList(): string | null {
  const file = outboxList();
  return file.exists ? file.textSync() : null;
}

export function writeKeptList(text: string): void {
  outbox().create({ intermediates: true, idempotent: true });
  outboxList().writeSync(text);
}
