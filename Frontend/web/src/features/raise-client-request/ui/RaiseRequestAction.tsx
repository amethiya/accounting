import { MessageCirclePlus, MessageCircleQuestion } from 'lucide-react';
import { useState } from 'react';

import { RaiseRequestDialog } from './RaiseRequestDialog.js';
import type { RaiseRequestLink } from './RaiseRequestDialog.js';
import { useClientContext, useRequestSide } from '../../../entities/client-request/index.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { useRequestsTranslation } from '../../../shared/i18n/index.js';
import { Button } from '../../../shared/ui/index.js';

export interface RaiseRequestActionProps {
  /** `primary`: the page action on `/requests`. `menu`: a row in a "More" menu, worded "about this" when a link is given. */
  variant?: 'primary' | 'menu';
  link?: RaiseRequestLink | undefined;
  /** Starts the practice dialog on a document request and words the button "Request documents". */
  initialKind?: 'query' | 'document' | undefined;
  /** Opens the dialog from outside (the `/requests?new=1` deep link). */
  open?: boolean | undefined;
  onOpenChange?: ((open: boolean) => void) | undefined;
}

/**
 * Ask-the-client / ask-your-accountant entry (T-1812 D4). Fail-closed: hidden without `tasks.create`, and on the
 * client side hidden unless the company has a managing firm (unknown while loading counts as none).
 */
export function RaiseRequestAction({ variant = 'primary', link, initialKind, open, onOpenChange }: RaiseRequestActionProps) {
  const { t } = useRequestsTranslation();
  const side = useRequestSide();
  const allowed = usePermission('tasks.create');
  const { context } = useClientContext({ enabled: allowed && side === 'client' });
  const [localOpen, setLocalOpen] = useState(false);
  const isOpen = open ?? localOpen;
  const setOpen = (next: boolean) => {
    setLocalOpen(next);
    onOpenChange?.(next);
  };

  const practice = side === 'practice';
  const visible = allowed && (practice || context?.managingFirm != null);
  if (!visible) return null;

  const label = link
    ? t(practice ? 'requests:raise.askClientAbout' : 'requests:raise.askAccountantAbout')
    : practice && initialKind === 'document'
      ? t('requests:raise.requestDocuments')
      : t(practice ? 'requests:raise.newRequest' : 'requests:raise.askAccountant');
  const Icon = practice ? MessageCirclePlus : MessageCircleQuestion;

  return (
    <>
      <Button type="button" variant={variant === 'primary' ? 'primary' : 'outline'} onClick={() => setOpen(true)}>
        <Icon aria-hidden="true" className="h-4 w-4" />
        {label}
      </Button>
      <RaiseRequestDialog open={isOpen} onOpenChange={setOpen} link={link} initialKind={initialKind} />
    </>
  );
}
