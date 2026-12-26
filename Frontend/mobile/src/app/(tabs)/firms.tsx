import { firmHealth } from '@books/shared';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';

import { healthTone } from '../../features/platform/tones';
import { adminFirms } from '../../shared/api/endpoints';
import { platformText, useT } from '../../shared/i18n';
import { formatDate } from '../../shared/lib/dates';
import { useDebounced } from '../../shared/lib/useDebounced';
import { usePages } from '../../shared/lib/usePages';
import { useWorkspaceKey } from '../../shared/session/useAccess';
import { useReload } from '../../shared/session/useReload';
import { Chip, Choices, Field, ListRow, Screen } from '../../shared/ui';
import { Pages } from '../../shared/ui/Pages';

/** Every accounting firm. The choice lives in the address, so Home can open the list already narrowed down. */
export default function Firms() {
  const { t } = useT();
  const router = useRouter();
  const key = useWorkspaceKey();
  const reload = useReload('firms');
  const health = firmHealth.safeParse(useLocalSearchParams<{ health?: string }>().health).data;
  const [search, setSearch] = useState('');
  const term = useDebounced(search.trim());
  const pages = usePages([...key, 'firms', term, health], (page, signal) => adminFirms({ search: term, page, ...(health ? { health } : {}) }, signal));
  return (
    <Screen inTabs title={t('tabs.firms')} {...reload}>
      <Field label={t('platform.searchFirms')} value={search} onChangeText={setSearch} autoCorrect={false} />
      <Choices
        label={t('platform.show')}
        value={health ?? 'all'}
        onChange={(next) => router.setParams({ health: next })}
        options={[{ key: 'all', label: t('platform.all') }, ...firmHealth.options.map((h) => ({ key: h, label: platformText(`health.${h}`) }))]}
      />
      <Pages pages={pages} empty={t('platform.noMatch')}>
        {(f) => (
          <ListRow
            key={f.id}
            title={f.name}
            caption={[t('platform.clients', { count: f.clientCount }), f.lastActiveOn ? t('platform.lastUsed', { date: formatDate(f.lastActiveOn) }) : null].filter(Boolean).join('\n')}
            chips={
              <>
                {f.health ? <Chip tone={healthTone[f.health]} label={platformText(`health.${f.health}`)} /> : null}
                {f.plan ? <Chip label={f.plan.planName} /> : null}
              </>
            }
            onPress={() => router.push({ pathname: '/firm/[id]', params: { id: f.id } })}
          />
        )}
      </Pages>
    </Screen>
  );
}
