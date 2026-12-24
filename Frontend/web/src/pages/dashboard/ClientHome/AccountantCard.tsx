import { MessagesSquare } from 'lucide-react';
import { Link } from 'react-router-dom';

import { MemberAvatar } from '../../../entities/member/index.js';
import { RaiseRequestAction } from '../../../features/raise-client-request/index.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { Button, Card } from '../../../shared/ui/index.js';

export interface AccountantCardProps {
  firmName: string;
  reviewPolicy: 'practice' | 'internal' | 'none';
}

/** Who the accountant is and how documents reach the books, with the two things a client does next (T-1814 D2). */
export function AccountantCard({ firmName, reviewPolicy }: AccountantCardProps) {
  const { t } = useAppTranslation('dashboard');
  const canViewRequests = usePermission('tasks.view');
  return (
    <Card className="flex h-full flex-col gap-4 p-5">
      <p className="text-sm font-medium text-text-muted">{t('client.accountant.title')}</p>
      <div className="flex items-center gap-3">
        <MemberAvatar name={firmName} className="h-12 w-12 text-sm" />
        <h2 className="min-w-0 break-words text-lg font-semibold text-text">{firmName}</h2>
      </div>
      <p className="text-sm text-text-muted">
        {reviewPolicy === 'practice' ? t('client.accountant.policyPractice', { firm: firmName }) : t('client.accountant.policyOther')}
      </p>
      <div className="mt-auto flex flex-wrap gap-2">
        <RaiseRequestAction />
        {canViewRequests ? (
          <Button asChild variant="outline">
            <Link to="/requests">
              <MessagesSquare aria-hidden="true" className="h-4 w-4" />
              {t('client.accountant.viewRequests')}
            </Link>
          </Button>
        ) : null}
      </div>
    </Card>
  );
}
