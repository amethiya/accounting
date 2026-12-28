import { FOREIGN_STATE_CODE, PARTY_STATES } from '@books/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { addCustomer, listCustomers } from '../../shared/api/endpoints';
import { enumText, errorText, useT } from '../../shared/i18n';
import { useDebounced } from '../../shared/lib/useDebounced';
import { usePages } from '../../shared/lib/usePages';
import { useAccess, useWorkspaceKey } from '../../shared/session/useAccess';
import { Button, Choices, Field, ListRow, Notice, Screen } from '../../shared/ui';
import { Pages } from '../../shared/ui/Pages';

const stateName = (code: string): string => enumText('indianState', code);

export interface Customer {
  id: string;
  name: string;
}

/** Only what a counter knows: a name, a phone number, and the state, which decides the kind of GST. */
function NewCustomer({ name: typed, homeState, onBack, onPick }: { name: string; homeState: string | null; onBack: () => void; onPick: (c: Customer) => void }) {
  const { t } = useT();
  const key = useWorkspaceKey();
  const queryClient = useQueryClient();
  const [name, setName] = useState(typed);
  const [phone, setPhone] = useState('');
  const [state, setState] = useState(homeState);
  const [states, setStates] = useState(homeState === null);
  const [tried, setTried] = useState(false);
  const wrongPhone = phone.trim() !== '' && !/^\+?\d{8,15}$/.test(phone.replace(/[\s()-]/g, ''));
  const add = useMutation({
    mutationFn: (stateCode: string) => addCustomer({ name: name.trim(), partyType: 'customer', stateCode, ...(phone.trim() ? { phone: phone.trim() } : {}) }),
    onSuccess: (c) => onPick({ id: c.id, name: c.name }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: [...key, 'customers'] }),
  });
  const submit = () => {
    setTried(true);
    if (name.trim() && !wrongPhone && state) add.mutate(state);
  };
  return (
    <Screen title={t('newBill.newCustomer')} onBack={onBack} footer={<Button style={{ flex: 1 }} label={t('newBill.addCustomer')} busy={add.isPending} onPress={submit} />}>
      {add.isError ? <Notice tone="danger">{errorText(add.error)}</Notice> : null}
      <Field label={t('newBill.customerName')} value={name} onChangeText={setName} maxLength={200} error={tried && !name.trim() ? t('newBill.nameMissing') : null} />
      <Field label={t('newBill.phone')} hint={t('notices.optional')} value={phone} onChangeText={setPhone} keyboardType="phone-pad" maxLength={30} error={tried && wrongPhone ? t('newBill.phoneWrong') : null} />
      {states ? (
        <Choices label={t('newBill.state')} value={state} onChange={setState} options={PARTY_STATES.filter((s) => s.code !== FOREIGN_STATE_CODE).map((s) => ({ key: s.code, label: stateName(s.code) }))} />
      ) : (
        <ListRow title={stateName(state ?? '')} caption={t('newBill.otherState')} onPress={() => setStates(true)} />
      )}
      {tried && !state ? <Notice tone="danger">{t('newBill.stateMissing')}</Notice> : null}
    </Screen>
  );
}

export function PickCustomer({ homeState, onBack, onPick }: { homeState: string | null; onBack: () => void; onPick: (c: Customer) => void }) {
  const { t } = useT();
  const key = useWorkspaceKey();
  const { can } = useAccess();
  const [search, setSearch] = useState('');
  const mayAdd = can('masters.create');
  const [adding, setAdding] = useState(false);
  const term = useDebounced(search.trim());
  const pages = usePages([...key, 'customers', term], (page, signal) => listCustomers({ search: term, page }, signal));
  if (adding) return <NewCustomer name={search.trim()} homeState={homeState} onBack={() => setAdding(false)} onPick={onPick} />;
  return (
    <Screen title={t('newBill.pickCustomer')} onBack={onBack}>
      <Field label={t('newBill.searchCustomer')} value={search} onChangeText={setSearch} autoCorrect={false} />
      {mayAdd ? <Button kind="secondary" label={t('newBill.newCustomer')} onPress={() => setAdding(true)} /> : null}
      <Pages pages={pages} empty={t('newBill.noCustomer')}>{(c) => <ListRow key={c.id} title={c.name} {...(c.phone ? { caption: c.phone } : {})} onPress={() => onPick({ id: c.id, name: c.name })} />}</Pages>
    </Screen>
  );
}
