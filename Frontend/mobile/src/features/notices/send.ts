import { addNoticeFile } from '../../shared/api/endpoints';
import { papersBody } from '../../shared/lib/files';
import type { PickedFile } from '../../shared/lib/files';

/** Photos taken here are of the notice itself; a reply and other papers are sorted on the website. */
export const sendNoticeFiles = (id: string, files: readonly PickedFile[], companyId: string | undefined): Promise<unknown> => addNoticeFile(id, papersBody({ kind: 'notice' }, files), companyId);
