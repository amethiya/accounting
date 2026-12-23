import { Link, useNavigate, useParams } from 'react-router-dom';

import { usePapersCompanyId } from '../../entities/customer-paper/index.js';
import { PRACTICE_SIGN_OFFS_PATH, SIGN_OFFS_PATH } from '../../entities/sign-off/index.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { Breadcrumbs, Button, EmptyState, PageContainer } from '../../shared/ui/index.js';
import { CrumbLink } from '../../widgets/app-shell/index.js';
import { SignOffDetail } from '../../widgets/sign-off-detail/index.js';

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function OneSignOff({ companyId, id, list }: { companyId: string; id: string; list: string }) {
  const { t } = useAppTranslation('signOff');
  const navigate = useNavigate();
  return (
    <PageContainer width="wide">
      {UUID.test(id) && UUID.test(companyId) ? (
        <SignOffDetail
          key={id}
          companyId={companyId}
          id={id}
          breadcrumbs={<Breadcrumbs linkComponent={CrumbLink} items={[{ label: t('title'), to: list }, { label: t('one') }]} />}
          onSent={(sent) => void navigate(list === SIGN_OFFS_PATH ? `${list}/${sent.id}` : `${list}/${sent.company.id}/${sent.id}`)}
        />
      ) : (
        <EmptyState
          title={t('notFound')}
          action={
            <Button asChild>
              <Link to={list}>{t('back')}</Link>
            </Button>
          }
        />
      )}
    </PageContainer>
  );
}

/** `/sign-offs/:id`, inside one company. */
export function SignOffPage() {
  const { id = '' } = useParams();
  const companyId = usePapersCompanyId();
  return companyId === '' ? null : <OneSignOff companyId={companyId} id={id} list={SIGN_OFFS_PATH} />;
}

/** `/practice/sign-offs/:companyId/:id`, from the firm. */
export function PracticeSignOffPage() {
  const { companyId = '', id = '' } = useParams();
  return <OneSignOff companyId={companyId} id={id} list={PRACTICE_SIGN_OFFS_PATH} />;
}
