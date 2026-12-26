import { useState } from 'react';

import { listCompanies } from '../../shared/api/endpoints';
import { useT } from '../../shared/i18n';
import { useDebounced } from '../../shared/lib/useDebounced';
import { usePages } from '../../shared/lib/usePages';
import { useSession } from '../../shared/session/store';
import { Field, ListRow, Screen } from '../../shared/ui';
import { Pages } from '../../shared/ui/Pages';

/** An accountant picks one of the clients. */
export function PickCompany({ title, onBack, onPick }: { title: string; onBack: () => void; onPick: (company: { id: string; name: string }) => void }) {
  const { t } = useT();
  const userId = useSession((s) => s.user?.id);
  const [search, setSearch] = useState('');
  const term = useDebounced(search.trim());
  const pages = usePages([userId, 'companies', term], (page, signal) => listCompanies(term, page, signal));
  return (
    <Screen title={title} onBack={onBack}>
      <Field label={t('workspace.search')} value={search} onChangeText={setSearch} autoCorrect={false} />
      <Pages pages={pages} empty={t('state.empty')}>{(c) => <ListRow key={c.id} title={c.name} {...(c.gstin ? { caption: c.gstin } : {})} onPress={() => onPick({ id: c.id, name: c.name })} />}</Pages>
    </Screen>
  );
}
