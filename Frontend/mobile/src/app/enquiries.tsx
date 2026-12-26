import { websiteLeadStatus } from '@books/shared';
import type { WebsiteLead, WebsiteLeadStatus } from '@books/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Linking } from 'react-native';

import { listEnquiries, setEnquiry } from '../shared/api/endpoints';
import { errorText, platformText, useT } from '../shared/i18n';
import { formatDateTime } from '../shared/lib/dates';
import { useDebounced } from '../shared/lib/useDebounced';
import { usePages } from '../shared/lib/usePages';
import { useAccess, useWorkspaceKey } from '../shared/session/useAccess';
import { useBack } from '../shared/session/useBack';
import { useReload } from '../shared/session/useReload';
import { useTheme } from '../shared/theme';
import { Button, Card, Chip, Field, Notice, PhoneIcon, Screen, Segments, Txt } from '../shared/ui';
import { Pages } from '../shared/ui/Pages';

const NEXT: Record<WebsiteLeadStatus, { to: WebsiteLeadStatus; label: 'platform.contacted' | 'platform.closeEnquiry' | 'platform.reopenEnquiry' }> = {
  new: { to: 'contacted', label: 'platform.contacted' },
  contacted: { to: 'closed', label: 'platform.closeEnquiry' },
  closed: { to: 'new', label: 'platform.reopenEnquiry' },
};

function Enquiry({ lead, mayEdit }: { lead: WebsiteLead; mayEdit: boolean }) {
  const { t } = useT();
  const { colors } = useTheme();
  const key = useWorkspaceKey();
  const queryClient = useQueryClient();
  const next = NEXT[lead.status];
  const move = useMutation({ mutationFn: () => setEnquiry(lead.id, next.to), onSettled: () => queryClient.invalidateQueries({ queryKey: [...key] }) });
  return (
    <Card>
      <Txt style={{ fontWeight: '600' }}>{lead.name}</Txt>
      <Txt as="small" color="textMuted">{[lead.organisation, formatDateTime(lead.createdAt)].filter(Boolean).join('\n')}</Txt>
      <Chip label={platformText(`leadAudience.${lead.audience}`)} />
      {lead.message ? <Txt as="small">{lead.message}</Txt> : null}
      {lead.phone ? (
        <Button label={t('platform.call', { phone: lead.phone })} icon={<PhoneIcon color={colors.primaryForeground} size={20} />} onPress={() => void Linking.openURL(`tel:${lead.phone?.replace(/[^\d+]/g, '') ?? ''}`)} />
      ) : null}
      <Button kind="secondary" label={t('platform.write', { email: lead.email })} onPress={() => void Linking.openURL(`mailto:${lead.email}`)} />
      {move.isError ? <Notice tone="danger">{errorText(move.error)}</Notice> : null}
      {mayEdit ? <Button kind="plain" label={t(next.label)} busy={move.isPending} onPress={() => move.mutate()} /> : null}
    </Card>
  );
}

/** People who asked for a demo on the public website. */
export default function Enquiries() {
  const { t } = useT();
  const back = useBack();
  const key = useWorkspaceKey();
  const { can } = useAccess();
  const reload = useReload('enquiries');
  const [status, setStatus] = useState<WebsiteLeadStatus>('new');
  const [search, setSearch] = useState('');
  const term = useDebounced(search.trim());
  const pages = usePages([...key, 'enquiries', status, term], (page, signal) => listEnquiries({ status, search: term, page }, signal));
  return (
    <Screen title={t('platform.enquiries')} onBack={back} {...reload}>
      <Segments value={status} onChange={setStatus} options={websiteLeadStatus.options.map((s) => ({ key: s, label: platformText(`lead.${s}`) }))} />
      <Field label={t('platform.searchEnquiries')} value={search} onChangeText={setSearch} autoCorrect={false} />
      <Pages pages={pages} empty={t(status === 'new' && !term ? 'platform.noNewEnquiries' : 'platform.noMatch')}>{(l) => <Enquiry key={l.id} lead={l} mayEdit={can('tasks.edit')} />}</Pages>
    </Screen>
  );
}
