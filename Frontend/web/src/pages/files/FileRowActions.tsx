import type { FileView } from '@books/shared';
import { Download, Eye, MoreHorizontal, Pencil, Trash2 } from 'lucide-react';

import { isViewable } from '../../entities/company-file/index.js';
import { useFilesTranslation } from '../../shared/i18n/index.js';
import {
  BREAKPOINTS,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
  useMediaQuery,
} from '../../shared/ui/index.js';

export interface FileRowActionsProps {
  file: FileView;
  onView: () => void;
  onDownload: () => void;
  onEdit: () => void;
  onRemove: () => void;
}

/** What this person may do with one file. On a phone the table already wraps these in its own menu, so only the items are returned. */
export function FileRowActions({ file, onView, onDownload, onEdit, onRemove }: FileRowActionsProps) {
  const { t } = useFilesTranslation();
  const isDesktop = useMediaQuery(BREAKPOINTS.md);
  const any = file.canOpen || file.canEdit || file.canRemove;

  const items = any ? (
    <>
      {file.canOpen && isViewable(file.contentType) ? (
        <DropdownMenuItem onSelect={onView}>
          <Eye aria-hidden="true" className="h-4 w-4" />
          {t('files:actions.view')}
        </DropdownMenuItem>
      ) : null}
      {file.canOpen ? (
        <DropdownMenuItem onSelect={onDownload}>
          <Download aria-hidden="true" className="h-4 w-4" />
          {t('files:actions.download')}
        </DropdownMenuItem>
      ) : null}
      {file.canEdit ? (
        <DropdownMenuItem onSelect={onEdit}>
          <Pencil aria-hidden="true" className="h-4 w-4" />
          {t('files:actions.edit')}
        </DropdownMenuItem>
      ) : null}
      {file.canRemove ? (
        <DropdownMenuItem destructive onSelect={onRemove}>
          <Trash2 aria-hidden="true" className="h-4 w-4" />
          {t('files:actions.remove')}
        </DropdownMenuItem>
      ) : null}
    </>
  ) : null;

  if (!isDesktop) return items ?? <DropdownMenuLabel className="max-w-56 font-normal">{t('files:cannotOpen')}</DropdownMenuLabel>;
  if (!items) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="ghost" size="icon" aria-label={t('files:actions.menu', { name: file.fileName })}>
          <MoreHorizontal aria-hidden="true" className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">{items}</DropdownMenuContent>
    </DropdownMenu>
  );
}
