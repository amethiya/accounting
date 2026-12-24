import { z } from 'zod';

import { CLIENT_REQUEST_FILE_TYPES } from '../client-portal/requests.js';
import { paginated } from '../pagination.js';
import { PROFIT_FIGURE_KEYS } from '../reports/access.js';
import { reviewActor } from '../review/read.js';

/**
 * T-2601 - the company file store (M17): one place for every paper of a business. A file is either kept here
 * directly (`source: 'store'`) or already belongs to a bill, expense, bank statement, GST download or client request;
 * those rows are read-only here and are changed where they belong.
 */

/** Folders a person files a paper into. */
export const FILE_STORE_FOLDERS = ['registration', 'tax_returns', 'financials', 'agreements', 'loans', 'insurance', 'other'] as const;
/** Folders that fill themselves from the rest of the app. */
export const FILE_AUTO_FOLDERS = ['purchase_papers', 'expense_receipts', 'bank_statements', 'gst_2b', 'request_files', 'customer_uploads'] as const;
export const FILE_FOLDERS = [...FILE_STORE_FOLDERS, ...FILE_AUTO_FOLDERS] as const;
export const FILE_SOURCES = ['store', 'purchase', 'expense', 'statement', 'gst', 'request', 'portal'] as const;

/** Papers in these folders show profit figures, so they follow the same keys as the profit reports. */
export const FILE_PROFIT_FOLDERS: readonly FileStoreFolder[] = ['tax_returns', 'financials'];
export const FILE_PROFIT_FOLDER_KEYS: readonly string[] = PROFIT_FIGURE_KEYS;

export const FILE_MAX_BYTES = 10 * 1024 * 1024;
export const FILES_PER_UPLOAD = 10;
export const FILE_NOTE_MAX = 500;
export const FILE_NAME_MAX = 200;
export const FILE_TYPES = CLIENT_REQUEST_FILE_TYPES;

export const fileStoreFolder = z.enum(FILE_STORE_FOLDERS);
export type FileStoreFolder = z.infer<typeof fileStoreFolder>;
export const fileFolder = z.enum(FILE_FOLDERS);
export type FileFolder = z.infer<typeof fileFolder>;
export const fileSource = z.enum(FILE_SOURCES);
export type FileSource = z.infer<typeof fileSource>;

const note = z.string().trim().max(FILE_NOTE_MAX);

export const FILE_SORTS = ['createdAt:desc', 'createdAt:asc', 'fileName:asc', 'fileName:desc'] as const;
export const fileListQuery = z.object({
  folder: fileFolder.optional(),
  search: z.string().trim().min(2).max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
  sort: z.enum(FILE_SORTS).default('createdAt:desc'),
});
export type FileListQuery = z.infer<typeof fileListQuery>;

export const fileIdParams = z.object({ id: z.string().uuid() });
export type FileIdParams = z.infer<typeof fileIdParams>;
export const fileContentParams = z.object({ source: fileSource, id: z.string().uuid() });
export type FileContentParams = z.infer<typeof fileContentParams>;
export const fileContentQuery = z.object({ inline: z.enum(['1']).optional() });
export type FileContentQuery = z.infer<typeof fileContentQuery>;

/** Text fields of the multipart upload (they come before the files). */
export const fileUploadFields = z.object({ folder: fileStoreFolder, note: note.optional() }).strict();
export type FileUploadFields = z.infer<typeof fileUploadFields>;

export const updateFileBody = z
  .object({ fileName: z.string().trim().min(1).max(FILE_NAME_MAX).optional(), folder: fileStoreFolder.optional(), note: note.nullable().optional() })
  .strict()
  .refine((v) => v.fileName !== undefined || v.folder !== undefined || v.note !== undefined, { message: 'NOTHING_TO_UPDATE' });
export type UpdateFileBody = z.infer<typeof updateFileBody>;

export const fileView = z.object({
  source: fileSource,
  id: z.string().uuid(),
  folder: fileFolder,
  fileName: z.string(),
  contentType: z.string(),
  sizeBytes: z.number().int(),
  note: z.string().nullable(),
  uploadedBy: reviewActor,
  createdAt: z.string(),
  /** What the file belongs to (a bill, an expense, a request ...); null for a paper kept here directly. */
  parent: z.object({ type: z.string(), id: z.string().uuid(), label: z.string().nullable() }).nullable(),
  /** The accountant's own note file; only ever sent to the practice side. */
  internal: z.boolean(),
  canOpen: z.boolean(),
  canEdit: z.boolean(),
  canRemove: z.boolean(),
});
export type FileView = z.infer<typeof fileView>;
export const fileListResponse = paginated(fileView);
export type FileListResponse = z.infer<typeof fileListResponse>;

export const fileFoldersView = z.object({
  /** Only the folders the caller may see; a folder with no files has count 0. */
  folders: z.array(z.object({ folder: fileFolder, count: z.number().int(), canAdd: z.boolean() })),
  total: z.number().int(),
});
export type FileFoldersView = z.infer<typeof fileFoldersView>;

export const fileUploadResponse = z.object({ files: z.array(fileView) });
export type FileUploadResponse = z.infer<typeof fileUploadResponse>;
