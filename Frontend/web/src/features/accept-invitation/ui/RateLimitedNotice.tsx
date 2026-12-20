import { useEffect, useState } from 'react';

import { useAppTranslation } from '../../../shared/i18n/index.js';
import { Alert } from '../../../shared/ui/index.js';

/** "Too many attempts. Try again in N seconds": counts down once a second and then says it is fine to retry. */
export function RateLimitedNotice({ seconds }: { seconds: number }) {
  const { t } = useAppTranslation('auth');
  const [left, setLeft] = useState(seconds);
  useEffect(() => {
    setLeft(seconds);
    const timer = setInterval(() => setLeft((current) => Math.max(current - 1, 0)), 1000);
    return () => clearInterval(timer);
  }, [seconds]);
  return (
    <Alert
      tone="warning"
      title={t('invite.rateLimited.title')}
      description={left > 0 ? t('invite.rateLimited.wait', { count: left, seconds: left }) : t('invite.rateLimited.ready')}
    />
  );
}
