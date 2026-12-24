import type { TxnSelection } from '@books/shared';
import { useState } from 'react';

import { PostTxnsDialog } from './PostTxnsDialog.js';
import { useStatementTranslation } from '../../../shared/i18n/index.js';
import { Button, Can } from '../../../shared/ui/index.js';

export interface PostStatementTxnsActionProps {
  selection: TxnSelection;
  count: number;
  onPosted: () => void;
}

/** "Post to books" (`statement.approve` and `accounting.create`): opens the preview-then-confirm dialog. */
export function PostStatementTxnsAction({ selection, count, onPosted }: PostStatementTxnsActionProps) {
  const { t } = useStatementTranslation();
  const [open, setOpen] = useState(false);
  return (
    <Can permission="statement.approve">
      <Can permission="accounting.create">
        <Button type="button" onClick={() => setOpen(true)}>
          {t('statement:posting.action.post')}
        </Button>
        {open ? <PostTxnsDialog open={open} onOpenChange={setOpen} selection={selection} count={count} onPosted={onPosted} /> : null}
      </Can>
    </Can>
  );
}
