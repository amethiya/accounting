import { CheckCheck, Download, Eye, MoreHorizontal, Trash2 } from 'lucide-react';

import type { PaperItem } from '../../entities/customer-paper/index.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { BREAKPOINTS, Button, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, useMediaQuery } from '../../shared/ui/index.js';

export interface PaperRowActionsProps {
  paper: PaperItem;
  canMark: boolean;
  onOpen: () => void;
  onDownload: () => void;
  onDone: () => void;
  onRemove: () => void;
}

/** What can be done with one paper from the list. On a phone the table already wraps these in its own menu, so only the items are returned. */
export function PaperRowActions({ paper, canMark, onOpen, onDownload, onDone, onRemove }: PaperRowActionsProps) {
  const { t } = useAppTranslation('portal');
  const isDesktop = useMediaQuery(BREAKPOINTS.md);
  const items = (
    <>
      <DropdownMenuItem onSelect={onOpen}>
        <Eye aria-hidden="true" className="h-4 w-4" />
        {t('viewer.open')}
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={onDownload}>
        <Download aria-hidden="true" className="h-4 w-4" />
        {t('viewer.download')}
      </DropdownMenuItem>
      {canMark && paper.status !== 'done' ? (
        <DropdownMenuItem onSelect={onDone}>
          <CheckCheck aria-hidden="true" className="h-4 w-4" />
          {t('mark.asDone')}
        </DropdownMenuItem>
      ) : null}
      {paper.canRemove ? (
        <DropdownMenuItem destructive onSelect={onRemove}>
          <Trash2 aria-hidden="true" className="h-4 w-4" />
          {t('remove.open')}
        </DropdownMenuItem>
      ) : null}
    </>
  );
  if (!isDesktop) return items;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="ghost" size="icon" aria-label={t('rowMenu', { name: paper.fileName })}>
          <MoreHorizontal aria-hidden="true" className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">{items}</DropdownMenuContent>
    </DropdownMenu>
  );
}
