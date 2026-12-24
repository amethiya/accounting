import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { AgreementDialog } from './AgreementDialog.js';
import { useAiStatus, useAiStatusKey } from '../../entities/ai/index.js';
import { setAiAgreement } from '../../shared/api/ai.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { Button, SectionCard, StatusChip, toast } from '../../shared/ui/index.js';

/** Says whether this business agreed to AI, who said so and when, and takes it back at any time. */
export function AgreementCard({ className }: { className?: string | undefined }) {
  const { t } = useAppTranslation('ai');
  const queryClient = useQueryClient();
  const key = useAiStatusKey();
  const { shown, company } = useAiStatus();
  const [open, setOpen] = useState(false);
  const stop = useMutation({
    mutationFn: () => setAiAgreement({ agreed: false }),
    onSuccess: (status) => {
      queryClient.setQueryData(key, status);
      toast({ tone: 'success', title: t('agree.stopped') });
    },
    onError: (error) => toast({ tone: 'danger', title: translateApiError(error) }),
  });
  if (!shown || !company) return null;
  return (
    <SectionCard
      {...(className ? { className } : {})}
      title={t('agree.card')}
      description={t('agree.cardHint')}
      actions={<StatusChip tone={company.agreed ? 'success' : 'neutral'}>{t(company.agreed ? 'agree.on' : 'agree.off')}</StatusChip>}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-text-muted">
          {company.at && company.name ? t(company.agreed ? (company.by === 'firm' ? 'agree.byFirm' : 'agree.byOwner') : 'agree.stoppedBy', { name: company.name, date: formatDate(company.at) }) : t('agree.never')}
        </p>
        {company.canChange ? (
          <Button type="button" variant="secondary" loading={stop.isPending} onClick={() => (company.agreed ? stop.mutate() : setOpen(true))}>
            {t(company.agreed ? 'agree.turnOff' : 'agree.turnOn')}
          </Button>
        ) : null}
      </div>
      {open ? <AgreementDialog onClose={() => setOpen(false)} onAgreed={() => setOpen(false)} /> : null}
    </SectionCard>
  );
}
