import { FILE_FOLDERS, FILE_STORE_FOLDERS } from '@books/shared';
import type { FileFolder, FileStoreFolder } from '@books/shared';

const VIEWABLE = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);

/** The browser can show it in a tab; anything else is downloaded. */
export const isViewable = (contentType: string): boolean => VIEWABLE.has(contentType);
export const isFileFolder = (value: string | undefined): value is FileFolder => (FILE_FOLDERS as readonly string[]).includes(value ?? '');
export const isStoreFolder = (folder: FileFolder): folder is FileStoreFolder => (FILE_STORE_FOLDERS as readonly string[]).includes(folder);
