import type { ItemResponse } from '@books/shared';
import { useState } from 'react';

import { listItems } from '../../shared/api/endpoints';
import { useT } from '../../shared/i18n';
import { formatMoney } from '../../shared/lib/money';
import { useDebounced } from '../../shared/lib/useDebounced';
import { usePages } from '../../shared/lib/usePages';
import { useWorkspaceKey } from '../../shared/session/useAccess';
import { Field, ListRow, Screen, Txt } from '../../shared/ui';
import { Pages } from '../../shared/ui/Pages';

export function PickItem({ onBack, onPick }: { onBack: () => void; onPick: (item: ItemResponse) => void }) {
  const { t } = useT();
  const key = useWorkspaceKey();
  const [search, setSearch] = useState('');
  const term = useDebounced(search.trim());
  const pages = usePages([...key, 'items', term], (page, signal) => listItems({ search: term, page }, signal));
  return (
    <Screen title={t('newBill.pickItem')} onBack={onBack}>
      <Field label={t('newBill.searchItem')} value={search} onChangeText={setSearch} autoCorrect={false} />
      <Pages pages={pages} empty={t('newBill.noItem')}>
        {(i) => <ListRow key={i.id} title={i.name} caption={i.unit} {...(i.saleRate && /[1-9]/.test(i.saleRate) ? { amount: formatMoney(i.saleRate) } : {})} onPress={() => onPick(i)} />}
      </Pages>
      <Txt as="small" color="textMuted">{t('newBill.itemsOnWebsite')}</Txt>
    </Screen>
  );
}
