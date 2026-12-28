import { useState } from 'react';
import { View } from 'react-native';

import { removeOutgoing, sendWaiting, tryAgain, useOutbox } from './outbox';
import type { Outgoing } from './outbox';
import { ApiError } from '../../shared/api/client';
import { errorText, useT } from '../../shared/i18n';
import type { AppKey } from '../../shared/i18n';
import { useSession } from '../../shared/session/store';
import { Button, Card, Chip, Notice, Sheet, Txt } from '../../shared/ui';
import { periodText } from '../alerts/sentence';

function Item({ item, onRemove }: { item: Outgoing; onRemove: () => void }) {
  const { t, language } = useT();
  const { kind, period } = item.fields;
  const about = kind && period ? `${t(`papers.kind.${kind}` as AppKey)}, ${periodText(period, language)}` : t('outbox.receipt');
  const no = item.refused;
  return (
    <Card>
      <Txt style={{ fontWeight: '600' }}>{about}</Txt>
      <Txt as="small" color="textMuted">{t('outbox.files', { count: item.files.length })}</Txt>
      {no ? <Notice tone="danger">{errorText(new ApiError(no.status, no.code, no.reason, no.params))}</Notice> : <Chip tone="warning" label={t('outbox.waiting')} />}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Button style={{ flexGrow: 1 }} kind="secondary" label={t('outbox.now')} onPress={() => void (no ? tryAgain(item.id) : sendWaiting())} />
        <Button style={{ flexGrow: 1 }} kind="plain" label={t('papers.remove')} onPress={onRemove} />
      </View>
    </Card>
  );
}

/** What is still on this phone because there was no internet. Nothing when all was sent. */
export function WaitingToSend({ kind }: { kind: Outgoing['kind'] }) {
  const { t } = useT();
  const companyId = useSession((s) => s.workspace?.id);
  const items = useOutbox((s) => s.items).filter((i) => i.kind === kind && i.companyId === companyId);
  const [removing, setRemoving] = useState<string | null>(null);
  if (items.length === 0) return null;
  return (
    <>
      <Txt as="heading">{t('outbox.title')}</Txt>
      <Txt as="small" color="textMuted">{t('outbox.body')}</Txt>
      {items.map((i) => (
        <Item key={i.id} item={i} onRemove={() => setRemoving(i.id)} />
      ))}
      <Sheet open={removing !== null} title={t('outbox.removeTitle')} onClose={() => setRemoving(null)}>
        <Txt>{t('outbox.removeBody')}</Txt>
        <Button
          kind="danger"
          label={t('papers.remove')}
          onPress={() => {
            if (removing) removeOutgoing(removing);
            setRemoving(null);
          }}
        />
        <Button kind="plain" label={t('actions.cancel')} onPress={() => setRemoving(null)} />
      </Sheet>
    </>
  );
}
