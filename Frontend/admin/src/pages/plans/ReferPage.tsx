import { useQuery, useQueryClient } from '@tanstack/react-query';

import { CardsLoading, LoadFailed, PlansFrame, useSeller } from './PlansFrame.js';
import { ReferralRules } from './ReferralRules.js';
import { ReferralTable } from './ReferralTable.js';
import { MY_BILLING_KEY } from '../../entities/billing/index.js';
import { ReferralPanel } from '../../entities/referral/index.js';
import { applyMyReferralCode, getMyReferral } from '../../shared/api/index.js';
import { usePermission } from '../../shared/hooks/usePermission.js';

const MINE = [...MY_BILLING_KEY, 'referral'];

/** `/plans/refer`: the platform sets the rules and sees every referral; a partner sees its own code and money off. */
export function ReferPage() {
  const seller = useSeller();
  return (
    <PlansFrame tab="refer">
      {seller === 'partner' ? (
        <MyReferral />
      ) : (
        <>
          <ReferralRules />
          <ReferralTable />
        </>
      )}
    </PlansFrame>
  );
}

function MyReferral() {
  const queryClient = useQueryClient();
  const canEdit = usePermission('plans.edit');
  const query = useQuery({ queryKey: MINE, queryFn: ({ signal }) => getMyReferral(signal) });
  const useCode = async (code: string) => queryClient.setQueryData(MINE, await applyMyReferralCode(code));
  if (query.data) return <ReferralPanel overview={query.data} onUseCode={canEdit ? useCode : undefined} />;
  return query.isError ? <LoadFailed query={query} /> : <CardsLoading />;
}
