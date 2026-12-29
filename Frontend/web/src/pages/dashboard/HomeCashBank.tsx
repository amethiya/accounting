import { lazy, Suspense } from 'react';

import { useCanViewCashBank } from './useCanViewCashBank.js';
import { CardSkeleton } from '../../shared/ui/index.js';

// The cash and bank chart pulls in the charting library (~0.5 MB), so it loads after the first paint (T-4219).
const CashBankCard = lazy(() => import('./CashBankCard.js').then((m) => ({ default: m.CashBankCard })));

/** The cash and bank card, mounted only when permitted. */
export function HomeCashBank() {
  const allowed = useCanViewCashBank();
  if (!allowed) return null;
  return (
    <Suspense fallback={<CardSkeleton className="h-72" />}>
      <CashBankCard />
    </Suspense>
  );
}
