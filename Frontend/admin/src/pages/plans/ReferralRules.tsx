import { referralSettingsRequest } from '@books/shared';
import type { ReferralSettingsView } from '@books/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { CardsLoading, LoadFailed } from './PlansFrame.js';
import { REFERRAL_KEY } from './referralKeys.js';
import { getReferralSettings, saveReferralSettings } from '../../shared/api/index.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { Alert, Button, Checkbox, FormField, FormGrid, Input, SectionCard, toast } from '../../shared/ui/index.js';

const KEY = [...REFERRAL_KEY, 'settings'];

/** The offer's rules: on or off, and the two amounts. */
export function ReferralRules() {
  const query = useQuery({ queryKey: KEY, queryFn: ({ signal }) => getReferralSettings(signal) });
  if (query.data) return <RulesForm key={query.data.version} settings={query.data} />;
  return query.isError ? <LoadFailed query={query} /> : <CardsLoading />;
}

function RulesForm({ settings }: { settings: ReferralSettingsView }) {
  const { t } = useAppTranslation('referral');
  const queryClient = useQueryClient();
  const canEdit = usePermission('plans.approve');
  const [enabled, setEnabled] = useState(settings.enabled);
  const [referrer, setReferrer] = useState(settings.referrerReward);
  const [friend, setFriend] = useState(settings.friendReward);
  const [tried, setTried] = useState(false);

  // People type "1,000" and leave gaps around it.
  const amount = (text: string) => text.replace(/[\s,]/g, '');
  const checked = referralSettingsRequest.safeParse({ enabled, referrerReward: amount(referrer), friendReward: amount(friend), version: settings.version });
  const wrong = new Map(checked.success ? [] : checked.error.issues.map((issue) => [issue.path[0], issue.code]));
  const errorOf = (field: 'referrerReward' | 'friendReward') =>
    tried && wrong.has(field) ? { error: t(wrong.get(field) === 'custom' ? 'staff.rules.referrerError' : 'staff.rules.amountError') } : {};
  const errors = { referrer: errorOf('referrerReward'), friend: errorOf('friendReward') };

  const save = useMutation({
    mutationFn: saveReferralSettings,
    onSuccess: (saved) => {
      queryClient.setQueryData(KEY, saved);
      toast({ tone: 'success', title: t('staff.rules.saved') });
    },
  });

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (checked.success) save.mutate(checked.data);
      }}
    >
      <Alert tone={settings.enabled ? 'success' : 'info'} title={t(settings.enabled ? 'staff.on' : 'staff.off')} />
      {save.error ? <Alert tone="danger" title={translateApiError(save.error)} /> : null}
      <SectionCard title={t('staff.rules.title')} description={t('staff.rules.description')}>
        <fieldset disabled={!canEdit} className="flex flex-col gap-4">
          <label className="flex items-start gap-3 text-sm">
            <Checkbox checked={enabled} disabled={!canEdit} onChange={(e) => setEnabled(e.target.checked)} />
            <span>
              <span className="block font-medium text-text">{t('staff.rules.enabled')}</span>
              <span className="text-text-muted">{t('staff.rules.enabledHint')}</span>
            </span>
          </label>
          <FormGrid>
            <FormField label={t('staff.rules.referrer')} required hint={t('staff.rules.referrerHint')} {...errors.referrer}>
              <Input inputMode="decimal" maxLength={12} value={referrer} onChange={(e) => setReferrer(e.target.value)} />
            </FormField>
            <FormField label={t('staff.rules.friend')} required hint={t('staff.rules.friendHint')} {...errors.friend}>
              <Input inputMode="decimal" maxLength={12} value={friend} onChange={(e) => setFriend(e.target.value)} />
            </FormField>
          </FormGrid>
          {canEdit ? (
            <div>
              <Button type="submit" loading={save.isPending}>
                {t('staff.rules.save')}
              </Button>
            </div>
          ) : null}
        </fieldset>
      </SectionCard>
    </form>
  );
}
